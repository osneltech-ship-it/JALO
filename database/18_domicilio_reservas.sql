begin;
-- Verificación de requisitos: si falta una migración, no se aplica ningún cambio.
do $$ begin
 if to_regclass('public.deposit_settings') is null or to_regclass('public.appointment_deposits') is null or to_regclass('public.device_outbox') is null
 or to_regclass('public.user_preferences') is null or to_regclass('public.business_contract_lifecycle') is null
 or to_regprocedure('public.jalo_deposit_expire()') is null or to_regprocedure('public.jalo_check_split_hours()') is null
 or not exists(select 1 from pg_constraint where conrelid='public.appointments'::regclass and contype='x')
 then raise exception 'Faltan migraciones previas de JALO (anticipos, agenda push, horarios o exclusión de citas). No se aplicaron cambios.'; end if;
end $$;
-- Nuevas reservas: mismo camino para cliente registrado y enlace directo.
-- No modifica citas ni comprobantes existentes.
alter table public.appointments add column if not exists booking_request_key uuid;
create unique index if not exists jalo_booking_request_unique on public.appointments(customer_id,booking_request_key) where booking_request_key is not null;
create or replace function public.jalo_book_v18(p_business text,p_services integer[],p_staff text,p_date date,p_time time,p_name text,p_phone text,p_notes text,p_customer uuid,p_visitor uuid,p_consent boolean,p_mode text,p_address text,p_key uuid,p_terms text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare b businesses; d deposit_settings; a appointments; ad appointment_deposits; s jsonb; i integer; mins integer:=0; tot numeric:=0; names text[]:='{}'; groups text[]:='{}'; g text; st timestamptz; en timestamptz; h jsonb; daykey text; amount bigint; state text; payload jsonb; mode text; due timestamptz;
begin
 if p_key is null or not exists(select 1 from profiles where id=p_customer and not disabled and role='cliente') then raise exception 'Inicia sesión como cliente'; end if;
 if p_terms is not null then
  if p_terms<>'2026-10-09.1' then raise exception 'Acepta los términos vigentes'; end if;
  insert into user_preferences(user_id,terms_status,terms_version,accepted_at,updated_at,whatsapp_reminders,marketing,wa_explicit_optout)
  values(p_customer,'accepted',p_terms,now(),now(),true,false,false)
  on conflict(user_id) do update set terms_status='accepted',terms_version=excluded.terms_version,accepted_at=case when user_preferences.terms_status='accepted' and user_preferences.terms_version=excluded.terms_version then user_preferences.accepted_at else now() end,updated_at=now();
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_customer::text||':'||p_key::text,841));
 perform jalo_deposit_expire();
 select * into a from appointments where customer_id=p_customer and booking_request_key=p_key;
 if found then
  if a.business_id<>p_business then raise exception 'Solicitud ya utilizada para otro negocio'; end if;
  if a.status='anticipo' then
   select * into ad from appointment_deposits where appointment_id=a.id;
   return jsonb_build_object('id',a.id,'status',a.status,'depositCents',ad.amount_cents,'bank',ad.bank,'holder',ad.holder,'account',ad.account,'total',a.price_cents/100.0,'expiresAt',ad.expires_at);
  end if;
  return jsonb_build_object('id',a.id,'status',a.status);
 end if;
 select * into b from businesses where id=p_business for share;
 if b.id is null or b.deleted_at is not null or not b.approved or b.manual_blocked or exists(select 1 from invoices where business_id=b.id and status<>'pagado' and cutoff+12<=(now() at time zone 'America/Hermosillo')::date) or exists(select 1 from business_contract_lifecycle where business_id=b.id and state<>'active') then raise exception 'Negocio no disponible'; end if;
 if p_mode is null or p_mode not in ('local','domicilio') or (p_mode='domicilio' and length(trim(coalesce(p_address,''))) not between 8 and 400) then raise exception 'Completa la modalidad y dirección'; end if;
 if nullif(trim(p_name),'') is null or p_phone !~ '^[0-9]{11,15}$' or not coalesce((b.body->'staff') ? p_staff,false) or coalesce(cardinality(p_services),0) not between 1 and 10 or cardinality(p_services)<>(select count(distinct x) from unnest(p_services) x) then raise exception 'Reserva inválida'; end if;
 if (select count(*) from appointments where customer_id=p_customer and created_at>now()-interval '1 hour')>=10 then raise exception 'Demasiadas reservas recientes'; end if;
 foreach i in array p_services loop
  s:=b.body->'services'->i; if i<0 or s is null then raise exception 'Servicio inválido'; end if;
  mode:=coalesce(s->>'modality','local');
  if mode not in (p_mode,'ambos') then raise exception 'Los servicios seleccionados no están disponibles en esta modalidad'; end if;
  g:=jsonb_build_array(coalesce(s->>'category',''),coalesce(s->>'serviceName',s->>'name'))::text;
  if g=any(groups) then raise exception 'Selecciona una sola opción de precio por servicio'; end if;
  groups:=array_append(groups,g); mins:=mins+(s->>'duration')::int; tot:=tot+(s->>'price')::numeric; names:=array_append(names,s->>'name');
 end loop;
 st:=(p_date+p_time) at time zone 'America/Hermosillo'; en:=st+make_interval(mins=>mins); daykey:=extract(dow from p_date)::int::text; h:=b.body->'hours';
 if h->'weekly' is not null then h:=h->'weekly'->daykey; if h is null or coalesce((h->>'closed')::boolean,true) then raise exception 'Negocio cerrado'; end if;
 elsif not coalesce((h->'days') @> to_jsonb(array[daykey::int]),false) then raise exception 'Negocio cerrado'; end if;
 if st is null or st<=now() or p_date>(now() at time zone 'America/Hermosillo')::date+365 or mins<=0 or tot<0 or h->>'open' is null or h->>'close' is null or p_time<(h->>'open')::time or (en at time zone 'America/Hermosillo')::date<>p_date or (en at time zone 'America/Hermosillo')::time>(h->>'close')::time then raise exception 'Horario o importe inválido'; end if;
 if h->>'breakStart' is not null and p_time<(h->>'breakEnd')::time and (en at time zone 'America/Hermosillo')::time>(h->>'breakStart')::time then raise exception 'La cita coincide con la pausa del negocio'; end if;
 -- La exclusión GiST existente impide solapamientos incluso con dos solicitudes simultáneas.
 select * into d from deposit_settings where business_id=b.id and enabled for share;
 state:=case when d.business_id is not null and tot>0 then 'anticipo' when p_mode='domicilio' then 'revision' else 'confirmada' end;
 if state='anticipo' then amount:=least(round(tot*100),ceil(tot*d.percentage/1000)*1000); end if;
 insert into appointments(business_id,customer_id,staff,starts_at,ends_at,price_cents,status,booking_request_key,body)
 values(b.id,p_customer,p_staff,st,en,round(tot*100),state,p_key,jsonb_strip_nulls(jsonb_build_object('business',b.id,'businessName',b.body->>'name','service',array_to_string(names,', '),'duration',mins,'price',tot,'date',p_date,'time',to_char(p_time,'HH24:MI'),'staff',p_staff,'name',left(p_name,80),'phone',p_phone,'notes',left(coalesce(p_notes,''),500),'whatsappConsent',coalesce(p_consent,false),'customerKey',p_customer,'vatRate',b.body->'vatRate','mode',p_mode,'homeAddress',case when p_mode='domicilio' then p_address end,'depositCents',amount))) returning * into a;
 if state='anticipo' then
  insert into appointment_deposits(appointment_id,amount_cents,bank,holder,account,expires_at) values(a.id,amount,d.bank,d.holder,d.account,least(now()+interval '30 minutes',st)) returning * into ad;
  return jsonb_build_object('id',a.id,'status',a.status,'depositCents',amount,'bank',d.bank,'holder',d.holder,'account',d.account,'total',tot,'expiresAt',ad.expires_at);
 end if;
 if state='confirmada' then
  payload:=jsonb_build_object('kind','appointment','name',p_name,'text',array_to_string(names,', ')||' en '||(b.body->>'name')||', '||p_date||' a las '||to_char(p_time,'HH24:MI')||'. Importe estimado: $'||tot||' MXN.');
  insert into notifications(target_key,business_id,title,text)values(p_customer::text,b.id,'Cita confirmada',payload->>'text');
  perform jalo_queue('confirmation-'||a.id,p_customer::text,b.id,p_phone,payload,now(),p_consent,a.id);
  foreach i in array array[72,24] loop due:=st-make_interval(hours=>i); if due>now() then perform jalo_queue('reminder-'||i||'-'||a.id,p_customer::text,b.id,p_phone,payload,due,p_consent,a.id); end if; end loop;
  due:=(p_date+time '07:00') at time zone 'America/Hermosillo'; if due>now() then perform jalo_queue('reminder-7am-'||a.id,p_customer::text,b.id,p_phone,payload,due,p_consent,a.id); end if;
 else
  insert into notifications(target_key,business_id,title,text) values(p_customer::text,b.id,'Solicitud recibida','El negocio debe confirmar el servicio a domicilio.');
 end if;
 return jsonb_build_object('id',a.id,'status',a.status);
end $$;

-- Permite citas de importe cero si el negocio pide anticipo; ninguna transferencia es necesaria.
create or replace function public.jalo_deposit_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if new.status='confirmada' and new.customer_id is not null and new.price_cents>0 and exists(select 1 from deposit_settings where business_id=new.business_id and enabled) then raise exception 'Este negocio requiere anticipo'; end if;
 return new;
end $$;

create or replace function public.jalo_home_review(p_id uuid,p_actor uuid,p_approve boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare a appointments; b businesses;
begin
 select * into a from appointments where id=p_id for update;
 select * into b from businesses where id=a.business_id;
 if a.id is null or not exists(select 1 from profiles where id=p_actor and not disabled and (role='creador' or (role='negocio' and b.owner_id=p_actor))) then raise exception 'No autorizado'; end if;
 if a.status<>'revision' or a.body->>'mode' is distinct from 'domicilio' or exists(select 1 from appointment_deposits where appointment_id=a.id) then raise exception 'Solicitud ya procesada o requiere verificar anticipo'; end if;
 if p_approve and (a.starts_at<=now() or not b.approved or b.manual_blocked or b.deleted_at is not null) then raise exception 'La solicitud ya no está disponible'; end if;
 update appointments set status=case when p_approve then 'confirmada' else 'cancelada' end where id=a.id;
 insert into notifications(target_key,business_id,title,text) values(a.customer_id::text,b.id,case when p_approve then 'Cita a domicilio confirmada' else 'Solicitud a domicilio rechazada' end,case when p_approve then 'El negocio confirmó que acudirá a tu domicilio.' else 'El negocio no pudo aceptar la solicitud.' end);
end $$;

-- Cola privada para avisos de domicilio sin anticipo. Las reservas con anticipo usan la cola existente.
create table if not exists public.jalo_home_alerts(appointment_id uuid primary key references public.appointments(id) on delete cascade,state text not null default 'pending',claimed_at timestamptz,created_at timestamptz not null default now());
alter table public.jalo_home_alerts enable row level security;
revoke all on public.jalo_home_alerts from public,anon,authenticated;
grant all on public.jalo_home_alerts to service_role;
create or replace function public.jalo_home_alert_enqueue() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status='revision' and new.body->>'mode'='domicilio' and not (new.body ? 'depositCents') then insert into jalo_home_alerts(appointment_id) values(new.id) on conflict do nothing; end if;
 return new;
end $$;
drop trigger if exists jalo_home_alert_enqueue on public.appointments;
create trigger jalo_home_alert_enqueue after insert on public.appointments for each row execute function public.jalo_home_alert_enqueue();

-- Aviso push para las solicitudes de domicilio, tanto con anticipo como sin él.
create or replace function public.jalo_business_booking_push() returns trigger language plpgsql security definer set search_path=public as $$
declare owner_key text; notice_id uuid; heading text; msg text;
begin
 if tg_op='INSERT' then
  if new.status not in ('confirmada','revision') then return new; end if;
 elsif not (old.status='anticipo' and new.status='revision') then return new;
 end if;
 select owner_id::text into owner_key from businesses where id=new.business_id;
 if owner_key is null then return new; end if;
 heading:=case when new.status='revision' and new.body->>'mode'='domicilio' then 'Nueva solicitud a domicilio' when new.status='revision' then 'Nueva reserva · anticipo por revisar' else 'Nueva reservación' end;
 msg:=left(coalesce(nullif(new.body->>'name',''),'Cliente'),80)||' · '||to_char(new.starts_at at time zone 'America/Hermosillo','DD/MM/YYYY HH24:MI');
 insert into notifications(target_key,business_id,title,text,device_silent) values(owner_key,new.business_id,heading,msg,false) returning id into notice_id;
 -- Si el trigger existente ya creó la fila, solo añadimos el enlace exacto.
 update device_outbox set appointment_id=new.id where notification_id=notice_id;
 if not found then
  insert into device_outbox(notification_id,target_key,title,body,status,due_at,appointment_id) values(notice_id,owner_key,heading,msg,'pending',now(),new.id);
 end if;
 return new;
end $$;

revoke all on function public.jalo_book_v18(text,integer[],text,date,time,text,text,text,uuid,uuid,boolean,text,text,uuid,text),public.jalo_home_review(uuid,uuid,boolean),public.jalo_home_alert_enqueue() from public,anon,authenticated;
grant execute on function public.jalo_book_v18(text,integer[],text,date,time,text,text,text,uuid,uuid,boolean,text,text,uuid,text),public.jalo_home_review(uuid,uuid,boolean) to service_role;

-- Comisión opcional, solo completadas, conserva facturas anteriores y fecha original.
create or replace function public.jalo21_commission_snapshot() returns trigger language plpgsql set search_path=public as $$
declare b public.businesses;
begin
 select * into b from public.businesses where id=new.business_id for share;
 new.commission_eligible:=b.commission_enabled and (new.created_at at time zone 'America/Hermosillo')::date >= (coalesce((b.trial_started_at at time zone 'America/Hermosillo')::date,b.opened)+interval '3 months')::date;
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
    select coalesce(sum(a.price_cents),0),count(*),coalesce(array_agg(a.id),'{}') into tot,ct,ids from appointments a
    where a.business_id=b.id and a.status='completada'
      and coalesce((a.wa_changed_at at time zone 'America/Hermosillo')::date,(a.created_at at time zone 'America/Hermosillo')::date)<cutoff_date
      and coalesce((a.wa_changed_at at time zone 'America/Hermosillo')::date,(a.created_at at time zone 'America/Hermosillo')::date)>=(b.opened+((n-1)||' months')::interval)::date
      and not exists(select 1 from invoices previous where previous.business_id=b.id and a.id=any(previous.booking_ids));
    select coalesce(sum(amount_cents),0) into ads from business_charges where business_id=b.id and bill_next_cycle and invoice_id is null and (created_at at time zone 'America/Hermosillo')::date>=start_date and (created_at at time zone 'America/Hermosillo')::date<=cutoff_date;
    -- No cobrar durante los tres primeros ciclos, ni citas no completadas.
    select coalesce(sum(a.price_cents),0) into eligible from appointments a
    where a.id=any(ids) and a.commission_eligible is true and (a.created_at at time zone 'America/Hermosillo')::date >= (coalesce((b.trial_started_at at time zone 'America/Hermosillo')::date,b.opened)+interval '3 months')::date;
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
 select round(coalesce(sum(a.price_cents),0)::numeric*.01) into commission from appointments a where a.business_id=b.id and a.status='completada' and a.commission_eligible is true
 and (a.created_at at time zone 'America/Hermosillo')::date >= (coalesce((b.trial_started_at at time zone 'America/Hermosillo')::date,b.opened)+interval '3 months')::date
 and coalesce((a.wa_changed_at at time zone 'America/Hermosillo')::date,(a.created_at at time zone 'America/Hermosillo')::date)>=(b.opened+((n-1)||' months')::interval)::date
 and coalesce((a.wa_changed_at at time zone 'America/Hermosillo')::date,(a.created_at at time zone 'America/Hermosillo')::date)<cut
 and not exists(select 1 from invoices previous where previous.business_id=b.id and a.id=any(previous.booking_ids));
 fixed:=case when b.annual_cents is null then b.monthly_cents when n%12=0 then b.annual_cents else 0 end;
 select coalesce(sum(amount_cents),0) into ads from business_charges where business_id=b.id and bill_next_cycle and invoice_id is null and (created_at at time zone 'America/Hermosillo')::date between first_day and cut;
 result:=jsonb_build_object('from',first_day,'cutoff',cut,'monthlyCents',fixed,'commissionCents',commission,'adsCents',ads,'estimatedCents',fixed+commission+ads,'outstandingCents',(select coalesce(sum(base_cents+commission_cents+late_cents),0) from invoices where business_id=b.id and status<>'pagado'),
 'invoices',coalesce((select jsonb_agg(x order by x.cutoff desc) from (select * from invoices where business_id=b.id order by cutoff desc limit 24)x),'[]'::jsonb),
 'charges',coalesce((select jsonb_agg(x order by x.created_at desc) from (select * from business_charges where business_id=b.id order by created_at desc limit 50)x),'[]'::jsonb));
 return result;
end $function$
;


-- La cola filtra por destinatario ANTES de paginar en modo piloto.
create or replace function public.jalo_alert_number(p_body jsonb) returns text language sql immutable set search_path=public as $$
 select case when length(n)=10 then '52'||n when n~'^521[0-9]{10}$' then '52'||right(n,10) else n end
 from (select regexp_replace(coalesce(case when p_body->>'whatsappAlerts'='secondary' and nullif(p_body->>'whatsapp2','') is not null then p_body->>'whatsapp2' else p_body->>'phone' end,''),'[^0-9]','','g') n)q
$$;
create or replace function public.jalo_home_alert_due(p_phone text) returns setof public.jalo_home_alerts language sql security definer set search_path=public as $$
 select j.* from jalo_home_alerts j join appointments a on a.id=j.appointment_id join businesses b on b.id=a.business_id
 where j.state='pending' and (p_phone is null or jalo_alert_number(b.body)=p_phone) order by j.created_at,j.appointment_id limit 20
$$;
create or replace function public.jalo_deposit_alert_due(p_phone text) returns setof public.appointment_deposits language sql security definer set search_path=public as $$
 select d.* from appointment_deposits d join appointments a on a.id=d.appointment_id join businesses b on b.id=a.business_id
 where d.review_state='submitted' and d.wa_state='pending' and (p_phone is null or jalo_alert_number(b.body)=p_phone) order by d.expires_at,d.appointment_id limit 20
$$;
revoke all on function public.jalo_home_alert_due(text),public.jalo_deposit_alert_due(text),public.jalo_alert_number(jsonb) from public,anon,authenticated;
grant execute on function public.jalo_home_alert_due(text),public.jalo_deposit_alert_due(text) to service_role;
create or replace function public.jalo_deposit_review(p_id uuid,p_actor uuid,p_approve boolean) returns void language plpgsql security definer set search_path=public as $$
declare a appointments; b businesses; r text;
begin select * into a from appointments where id=p_id for update; select * into b from businesses where id=a.business_id; select role into r from profiles where id=p_actor and not disabled;
 if r is null or not (r='creador' or coalesce(b.owner_id=p_actor,false)) or a.status is distinct from 'revision' then raise exception 'No autorizado o cita procesada'; end if;
 if not exists(select 1 from appointment_deposits where appointment_id=a.id and review_state='submitted' and receipt_path is not null) then raise exception 'Comprobante pendiente de envío'; end if;
 if p_approve and (a.starts_at<=now() or b.deleted_at is not null or not b.approved or b.manual_blocked) then raise exception 'La cita ya venció'; end if;
 update appointment_deposits set review_state=case when p_approve then 'approved' else 'rejected' end where appointment_id=p_id;
 update appointments set status=case when p_approve then 'confirmada' else 'cancelada' end where id=p_id;
 insert into notifications(target_key,business_id,title,text) values(a.customer_id::text,b.id,case when p_approve then 'Cita confirmada' else 'Anticipo rechazado' end,case when p_approve then 'El negocio verificó tu anticipo' else 'Contacta al negocio para aclarar tu transferencia' end);
end $$;

commit;
