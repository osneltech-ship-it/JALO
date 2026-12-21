begin;
do $$ begin if not exists(select 1 from pg_constraint where conrelid='public.appointments'::regclass and contype='x') then raise exception 'Instala primero 13_whatsapp_agenda.sql'; end if; end $$;
alter table appointments drop constraint if exists appointments_status_check;
alter table appointments add constraint appointments_status_check check(status in ('confirmada','cancelada','completada','anticipo','revision'));
create table if not exists deposit_settings(business_id text primary key references businesses(id),enabled boolean not null default false,percentage integer not null check(percentage between 1 and 100),bank text not null,holder text not null,account text not null);
create table if not exists appointment_deposits(appointment_id uuid primary key references appointments(id),amount_cents bigint not null,bank text not null,holder text not null,account text not null,expires_at timestamptz not null,receipt_path text,receipt_mime text,review_state text not null default 'waiting',wa_state text not null default 'pending',wa_claimed_at timestamptz);
alter table deposit_settings enable row level security;
alter table appointment_deposits enable row level security;
revoke all on deposit_settings,appointment_deposits from anon,authenticated;
grant all on deposit_settings,appointment_deposits to service_role;
insert into storage.buckets(id,name,public) values('jalo-deposits','jalo-deposits',false) on conflict(id) do nothing;
create or replace function jalo_deposit_expire() returns void language sql security definer set search_path=public as $$
 update appointments a set status='cancelada' from appointment_deposits d where a.id=d.appointment_id and a.status='anticipo' and d.expires_at<=now();
$$;
create or replace function jalo_deposit_guard() returns trigger language plpgsql set search_path=public as $$ begin
 if new.status='confirmada' and tg_op='INSERT' and new.customer_id is not null and exists(select 1 from deposit_settings where business_id=new.business_id and enabled) then raise exception 'Este negocio requiere anticipo'; end if;
 return new; end $$;
drop trigger if exists jalo_deposit_guard on appointments;
create trigger jalo_deposit_guard before insert on appointments for each row execute function jalo_deposit_guard();
create or replace function jalo_deposit_hold(p_business text,p_services integer[],p_staff text,p_date date,p_time time,p_name text,p_phone text,p_notes text,p_customer uuid,p_consent boolean) returns jsonb language plpgsql security definer set search_path=public as $$
declare b businesses; d deposit_settings; a appointments; s jsonb; i integer; mins integer:=0; total numeric:=0; names text[]:='{}'; st timestamptz; en timestamptz; h jsonb; daykey text; amount bigint;
begin
 perform jalo_deposit_expire();
 select * into b from businesses where id=p_business for share;
 select * into d from deposit_settings where business_id=p_business and enabled for share;
 if d.business_id is null or b.id is null or not b.approved or b.manual_blocked or exists(select 1 from invoices where business_id=b.id and status<>'pagado' and cutoff+12<=(now() at time zone 'America/Hermosillo')::date) then raise exception 'Negocio no disponible'; end if;
 if not coalesce((b.body->'staff') ? p_staff,false) or cardinality(p_services) not between 1 and 10 or p_customer is null then raise exception 'Reserva inválida'; end if;
 if (select count(*) from appointments where customer_id=p_customer and created_at>now()-interval '1 hour')>=10 then raise exception 'Demasiadas reservas recientes'; end if;
 foreach i in array p_services loop s:=b.body->'services'->i; if i<0 or s is null then raise exception 'Servicio inválido'; end if; mins:=mins+(s->>'duration')::integer; total:=total+(s->>'price')::numeric; names:=array_append(names,s->>'name'); end loop;
 st:=(p_date+p_time) at time zone 'America/Hermosillo'; en:=st+make_interval(mins=>mins); daykey:=extract(dow from p_date)::int::text; h:=b.body->'hours';
 if h->'weekly' is not null then h:=h->'weekly'->daykey; if h is null or coalesce((h->>'closed')::boolean,true) then raise exception 'Negocio cerrado'; end if; elsif not coalesce((h->'days') @> to_jsonb(array[daykey::int]),false) then raise exception 'Negocio cerrado'; end if;
 if st<=now()+interval '15 minutes' or p_date>(now() at time zone 'America/Hermosillo')::date+365 or mins<=0 or total<=0 or h->>'open' is null or h->>'close' is null or p_time<(h->>'open')::time or (en at time zone 'America/Hermosillo')::date<>p_date or (en at time zone 'America/Hermosillo')::time>(h->>'close')::time then raise exception 'Horario o importe inválido'; end if;
 amount:=least(round(total*100),ceil(total*d.percentage/1000)*1000);
 insert into appointments(business_id,customer_id,staff,starts_at,ends_at,price_cents,status,body) values(b.id,p_customer,p_staff,st,en,round(total*100),'anticipo',jsonb_build_object('business',b.id,'businessName',b.body->>'name','service',array_to_string(names,', '),'duration',mins,'price',total,'date',p_date,'time',to_char(p_time,'HH24:MI'),'staff',p_staff,'name',p_name,'phone',p_phone,'notes',p_notes,'whatsappConsent',p_consent,'customerKey',p_customer,'depositCents',amount)) returning * into a;
 insert into appointment_deposits(appointment_id,amount_cents,bank,holder,account,expires_at) values(a.id,amount,d.bank,d.holder,d.account,now()+interval '15 minutes');
 return jsonb_build_object('id',a.id,'status',a.status,'depositCents',amount,'bank',d.bank,'holder',d.holder,'account',d.account,'total',total,'expiresAt',now()+interval '15 minutes');
end $$;
create or replace function jalo_deposit_submit(p_id uuid,p_actor uuid,p_path text,p_mime text) returns void language plpgsql security definer set search_path=public as $$
declare a appointments; d appointment_deposits; b businesses;
begin select * into a from appointments where id=p_id for update; select * into d from appointment_deposits where appointment_id=p_id for update;
 if a.customer_id is distinct from p_actor or a.status is distinct from 'anticipo' or d.expires_at<=now() then raise exception 'Reserva vencida o no autorizada'; end if;
 update appointment_deposits set receipt_path=p_path,receipt_mime=p_mime,review_state='submitted',wa_state='pending' where appointment_id=p_id;
 update appointments set status='revision' where id=p_id;
 select * into b from businesses where id=a.business_id;
 if b.owner_id is not null then insert into notifications(target_key,business_id,title,text) values(b.owner_id::text,b.id,'Anticipo pendiente','Revisa el comprobante de una nueva cita'); end if;
end $$;
create or replace function jalo_deposit_review(p_id uuid,p_actor uuid,p_approve boolean) returns void language plpgsql security definer set search_path=public as $$
declare a appointments; b businesses; r text;
begin select * into a from appointments where id=p_id for update; select * into b from businesses where id=a.business_id; select role into r from profiles where id=p_actor and not disabled;
 if r is null or not (r='creador' or coalesce(b.owner_id=p_actor,false)) or a.status is distinct from 'revision' then raise exception 'No autorizado o cita procesada'; end if;
 if p_approve and a.starts_at<=now() then raise exception 'La cita ya venció'; end if;
 update appointment_deposits set review_state=case when p_approve then 'approved' else 'rejected' end where appointment_id=p_id;
 update appointments set status=case when p_approve then 'confirmada' else 'cancelada' end where id=p_id;
 insert into notifications(target_key,business_id,title,text) values(a.customer_id::text,b.id,case when p_approve then 'Cita confirmada' else 'Anticipo rechazado' end,case when p_approve then 'El negocio verificó tu anticipo' else 'Contacta al negocio para aclarar tu transferencia' end);
end $$;
revoke all on function jalo_deposit_expire(),jalo_deposit_hold(text,integer[],text,date,time,text,text,text,uuid,boolean),jalo_deposit_submit(uuid,uuid,text,text),jalo_deposit_review(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function jalo_deposit_expire(),jalo_deposit_hold(text,integer[],text,date,time,text,text,text,uuid,boolean),jalo_deposit_submit(uuid,uuid,text,text),jalo_deposit_review(uuid,uuid,boolean) to service_role;
create or replace function public.jalo_wa_enqueue() returns trigger language plpgsql security definer set search_path=public as $$
declare k text;
begin
 if tg_op='INSERT' then if new.status='confirmada' then k:='confirmation'; end if;
 elsif new.wa_revision<>old.wa_revision then
 update jalo_wa_jobs set state='skipped' where appointment_id=new.id and state='pending' and revision<>new.wa_revision;
 if new.status='cancelada' and old.status<>'anticipo' then k:='cancel'; elsif new.status='confirmada' then k:=case when old.status='revision' then 'confirmation' else 'change' end; end if;
 end if;
 if k is not null and new.body->'whatsappConsent'='true'::jsonb then insert into jalo_wa_jobs(appointment_id,kind,starts_at,revision) values(new.id,k,new.starts_at,new.wa_revision) on conflict do nothing; end if;
 return new;
end $$;
commit;
