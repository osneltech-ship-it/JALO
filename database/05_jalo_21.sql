begin;
-- Existing signed contracts and issued invoices are deliberately preserved.
alter table public.settings add column if not exists annual_cents bigint not null default 19900 check (annual_cents >= 0);
alter table public.businesses add column if not exists annual_cents bigint check (annual_cents >= 0), add column if not exists trial_started_at timestamptz, add column if not exists commission_enabled boolean not null default true;
alter table public.business_applications add column if not exists annual_cents bigint;
alter table public.appointments add column if not exists commission_eligible boolean;
create or replace function public.jalo21_start_trial() returns trigger language plpgsql set search_path=public as $$
begin
 if new.annual_cents is not null and new.approved and new.owner_id is not null and new.trial_started_at is null then
 new.trial_started_at:=now(); new.opened:=(now() at time zone 'America/Hermosillo')::date;
 end if; return new;
end $$;
drop trigger if exists jalo21_start_trial on public.businesses;
create trigger jalo21_start_trial before insert or update on public.businesses for each row execute function public.jalo21_start_trial();
create or replace function public.jalo21_commission_snapshot() returns trigger language plpgsql set search_path=public as $$
declare b public.businesses;
begin
 select * into b from public.businesses where id=new.business_id for share;
 new.commission_eligible:=case when b.annual_cents is null then true else b.commission_enabled and b.trial_started_at is not null and new.created_at >= b.trial_started_at + interval '3 months' end;
 return new;
end $$;
drop trigger if exists jalo21_commission_snapshot on public.appointments;
create trigger jalo21_commission_snapshot before insert on public.appointments for each row execute function public.jalo21_commission_snapshot();
CREATE OR REPLACE FUNCTION public.jalo_billing()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b businesses; inv invoices; cutoff_date date; start_date date; n int;today_date date:=(now()at time zone'America/Hermosillo')::date;tot bigint;eligible bigint;fixed bigint;ads bigint;ct int;ids uuid[];msg text;target text;
begin
 -- Un solo procesador de cobranza por transacción.
 perform pg_advisory_xact_lock(6218401);
 for b in select * from businesses where approved and (annual_cents is null or trial_started_at is not null) and not exists(select 1 from business_contract_lifecycle lc where lc.business_id=businesses.id and lc.state<>'active') loop
  n:=1;loop
   -- Siempre se calcula desde el día original; 31 enero -> 28 febrero -> 31 marzo.
   cutoff_date:=(b.opened+(n||' months')::interval)::date;
   exit when cutoff_date>=today_date;
   start_date:=(b.opened+((n-1)||' months')::interval)::date+case when n=1 or exists(select 1 from invoices legacy where legacy.business_id=b.id and legacy.cutoff=(b.opened+((n-1)||' months')::interval)::date and not legacy.cutoff_inclusive) then 0 else 1 end;
   if not exists(select 1 from invoices where id=b.id||'-'||cutoff_date)then
    select coalesce(sum(price_cents),0),count(*),coalesce(array_agg(id),'{}') into tot,ct,ids from appointments where business_id=b.id and (created_at at time zone'America/Hermosillo')::date>=start_date and(created_at at time zone'America/Hermosillo')::date<=cutoff_date;
    select coalesce(sum(amount_cents),0) into ads from business_charges where business_id=b.id and bill_next_cycle and invoice_id is null and (created_at at time zone 'America/Hermosillo')::date>=start_date and (created_at at time zone 'America/Hermosillo')::date<=cutoff_date;
    select coalesce(sum(price_cents),0) into eligible from appointments where id=any(ids) and coalesce(commission_eligible,true);
    fixed:=case when b.annual_cents is null then b.monthly_cents when n%12=0 then b.annual_cents else 0 end;
    -- base_cents mantiene el subtotal fijo cobrable: mensualidad + publicidad.
    -- Así los cobros, sanciones y totales existentes incluyen publicidad sin omitirla.
    insert into invoices(id,business_id,period_start,cutoff,base_cents,commission_cents,booked_cents,count,booking_ids,penalty_cents,monthly_base_cents,ads_cents,cutoff_inclusive)
    values(b.id||'-'||cutoff_date,b.id,start_date,cutoff_date,fixed+ads,round(eligible::numeric*.01),tot,ct,ids,b.penalty_cents,fixed,ads,true);
    update invoices set status='pagado',paid_at=now() where id=b.id||'-'||cutoff_date and base_cents+commission_cents=0 and b.annual_cents is not null;
    update business_charges set invoice_id=b.id||'-'||cutoff_date where business_id=b.id and bill_next_cycle and invoice_id is null and (created_at at time zone 'America/Hermosillo')::date>=start_date and (created_at at time zone 'America/Hermosillo')::date<=cutoff_date;
    target:=coalesce(b.owner_id::text,'creador');msg:='Estado de cuenta con corte '||cutoff_date||'. Cuota, publicidad y comisión aplicable: $'||((fixed+ads+round(eligible::numeric*.01))/100)::text||' MXN.';
    insert into notifications(target_key,business_id,title,text)values(target,b.id,'Estado de cuenta emitido',msg);
    perform jalo_queue('invoice-'||b.id||'-'||cutoff_date,target,b.id,b.body->>'phone',jsonb_build_object('kind','billing','name',b.body->>'name','text',msg),now(),coalesce((b.body->>'whatsappConsent')::boolean,false));
   end if;n:=n+1;
  end loop;
 end loop;
 for inv in select * from invoices where status<>'pagado' and cutoff+10<=today_date for update loop
  select * into b from businesses where id=inv.business_id;target:=coalesce(b.owner_id::text,'creador');
  if inv.warned_at is null then
   msg:='Pago pendiente: $'||((inv.base_cents+inv.commission_cents+inv.late_cents)::numeric/100)::text||' MXN. Corte '||inv.cutoff||'. Tu negocio se suspenderá el '||(inv.cutoff+12)||'. Puedes reportar transferencia o solicitar recogida de efectivo.';
   update invoices set warned_at=now()where id=inv.id;
   insert into notifications(target_key,business_id,title,text)values(target,b.id,'Aviso de deuda',msg);
   perform jalo_queue('debt-'||inv.id,target,b.id,b.body->>'phone',jsonb_build_object('kind','billing','name',b.body->>'name','text',msg),now(),coalesce((b.body->>'whatsappConsent')::boolean,false));
  end if;
  if inv.cutoff+12<=today_date and not inv.penalty_applied then
   update invoices set late_cents=penalty_cents,penalty_applied=true where id=inv.id;
   msg:='Tu negocio está suspendido por falta de pago. Saldo con penalización: $'||((inv.base_cents+inv.commission_cents+inv.penalty_cents)::numeric/100)::text||' MXN. Reactivación al validar el pago.';
   insert into notifications(target_key,business_id,title,text)values(target,b.id,'Negocio suspendido',msg);
   perform jalo_queue('blocked-'||inv.id,target,b.id,b.body->>'phone',jsonb_build_object('kind','billing','name',b.body->>'name','text',msg),now(),coalesce((b.body->>'whatsappConsent')::boolean,false));
  end if;
 end loop;
end$function$
;
CREATE OR REPLACE FUNCTION public.jalo_business_statement(p_actor uuid, p_business text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b public.businesses;cut date;first_day date;n int:=1;day date:=(now() at time zone 'America/Hermosillo')::date;booked bigint;fixed bigint;commission bigint;ads bigint;result jsonb;
begin
 select * into b from businesses where id=p_business;
 if not found or not exists(select 1 from profiles where id=p_actor and not disabled and (role='creador' or (role='negocio' and b.owner_id=p_actor))) then raise exception 'Negocio no autorizado';end if;
 loop cut:=(b.opened+(n||' months')::interval)::date;exit when cut>=day;n:=n+1;end loop;
 first_day:=(b.opened+((n-1)||' months')::interval)::date+case when n=1 or exists(select 1 from invoices legacy where legacy.business_id=b.id and legacy.cutoff=(b.opened+((n-1)||' months')::interval)::date and not legacy.cutoff_inclusive) then 0 else 1 end;
 select coalesce(sum(price_cents),0) into booked from appointments where business_id=b.id and (created_at at time zone 'America/Hermosillo')::date between first_day and cut;
 select round(coalesce(sum(price_cents),0)::numeric*.01) into commission from appointments where business_id=b.id and coalesce(commission_eligible,true) and (created_at at time zone 'America/Hermosillo')::date between first_day and cut;
 fixed:=case when b.annual_cents is null then b.monthly_cents when n%12=0 then b.annual_cents else 0 end;
 select coalesce(sum(amount_cents),0) into ads from business_charges where business_id=b.id and bill_next_cycle and invoice_id is null and (created_at at time zone 'America/Hermosillo')::date between first_day and cut;
 result:=jsonb_build_object('from',first_day,'cutoff',cut,'monthlyCents',fixed,'commissionCents',commission,'adsCents',ads,'estimatedCents',fixed+commission+ads,'outstandingCents',(select coalesce(sum(base_cents+commission_cents+late_cents),0) from invoices where business_id=b.id and status<>'pagado'),
 'invoices',coalesce((select jsonb_agg(x order by x.cutoff desc) from (select * from invoices where business_id=b.id order by cutoff desc limit 24)x),'[]'::jsonb),
 'charges',coalesce((select jsonb_agg(x order by x.created_at desc) from (select * from business_charges where business_id=b.id order by created_at desc limit 50)x),'[]'::jsonb));
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.jalo_ad_feed(p_page integer)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 select to_jsonb(a)||jsonb_build_object('businessName',b.body->>'name','logo',b.body->>'logo','endsAt',p.ends_at)
 from public.business_ads a join public.businesses b on b.id=a.business_id
 join public.business_promotions p on p.id=a.promotion_id
 where a.active and public.jalo_ad_paid(b.owner_id,p.id::text)
 order by p.blocks desc,a.created_at desc,a.id desc limit 31 offset ((greatest(1,least(coalesce(p_page,1),10000))-1)*30);
$function$
;
CREATE OR REPLACE FUNCTION public.jalo_admin_create_business(p_actor uuid, p_user uuid, p_business text, p_body jsonb, p_monthly bigint, p_opening bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.admin_control
    WHERE owner_id = p_actor
  ) THEN
    RAISE EXCEPTION 'Solo el propietario puede realizar esta operación';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = p_user
  ) THEN
    RAISE EXCEPTION 'La cuenta no existe';
  END IF;

  INSERT INTO public.profiles (
    id, name, phone, role,
    business_pending, must_change_password
  )
  VALUES (
    p_user,
    p_body->>'name',
    p_body->>'phone',
    'negocio',
    false,
    true
  );

  INSERT INTO public.businesses (
    id, owner_id, body, approved,
    monthly_cents, penalty_cents, annual_cents
  )
  VALUES (
    p_business,
    p_user,
    p_body,
    false,
    0,
    5000, p_opening
  );

  INSERT INTO public.business_charges (
    business_id, kind, amount_cents
  )
  VALUES (
    p_business, 'apertura', p_opening
  );

  INSERT INTO public.audit (
    actor_id, action, entity_id, details
  )
  VALUES (
    p_actor,
    'negocio_creado_por_administrador',
    p_business,
    jsonb_build_object('owner', p_user)
  );

  RETURN p_business;
END;
$function$
;
commit;
