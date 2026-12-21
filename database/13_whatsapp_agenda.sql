begin;
-- No backfill of consent or historical notifications.
alter table public.user_preferences add column if not exists wa_explicit_optout boolean;
-- Existing explicit preference cannot be distinguished from a default; preserve false conservatively.
update public.user_preferences set wa_explicit_optout=(whatsapp_reminders is false) where wa_explicit_optout is null;
alter table public.user_preferences alter column wa_explicit_optout set default false;
alter table public.user_preferences alter column wa_explicit_optout set not null;
alter table public.appointments add column if not exists wa_revision bigint not null default 0;
alter table public.appointments add column if not exists wa_changed_at timestamptz;
alter table public.jalo_wa_jobs add column if not exists revision bigint not null default 0;
alter table public.jalo_wa_jobs add column if not exists claimed_at timestamptz;
alter table public.jalo_wa_jobs add column if not exists provider_id text;
alter table public.jalo_wa_jobs drop constraint if exists jalo_wa_jobs_appointment_id_kind_starts_at_key;
create unique index if not exists jalo_wa_revision_unique on public.jalo_wa_jobs(appointment_id,kind,starts_at,revision);
create index if not exists jalo_wa_due_idx on public.jalo_wa_jobs(due_at,id) where state='pending';
-- Verify database-level exclusion is present; never silently allow overlapping writes.
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.appointments'::regclass and contype='x') then
 alter table public.appointments add constraint jalo_no_overlap exclude using gist (business_id with =,staff with =,tstzrange(starts_at,ends_at,'[)') with &&) where(status<>'cancelada');
 end if;
end $$;
create or replace function public.jalo_wa_revision() returns trigger language plpgsql set search_path=public as $$
begin
 if tg_op='INSERT' then
   if new.body->'whatsappConsent'='true'::jsonb then new.body:=new.body||jsonb_build_object('waBookingNotice',true); end if;
 elsif (old.starts_at,old.ends_at,old.staff,old.status,old.body->>'phone',old.body->>'service') is distinct from (new.starts_at,new.ends_at,new.staff,new.status,new.body->>'phone',new.body->>'service') then
   new.wa_revision:=old.wa_revision+1; new.wa_changed_at:=now();
 end if;
 return new;
end $$;
drop trigger if exists jalo_wa_revision on public.appointments;
create trigger jalo_wa_revision before insert or update on public.appointments for each row execute function public.jalo_wa_revision();
create or replace function public.jalo_wa_enqueue() returns trigger language plpgsql security definer set search_path=public as $$
declare k text;
begin
 if tg_op='INSERT' then if new.status='confirmada' then k:='confirmation'; end if;
 elsif new.wa_revision<>old.wa_revision then
   update jalo_wa_jobs set state='skipped' where appointment_id=new.id and state='pending' and revision<>new.wa_revision;
   if new.status='cancelada' then k:='cancel'; elsif new.status='confirmada' then k:='change'; end if;
 end if;
 if k is not null and new.body->'whatsappConsent'='true'::jsonb then
 insert into jalo_wa_jobs(appointment_id,kind,starts_at,revision) values(new.id,k,new.starts_at,new.wa_revision) on conflict do nothing;
 end if;
 return new;
end $$;
create or replace function public.jalo_wa_seed() returns void language sql security definer set search_path=public as $$
 update jalo_wa_jobs set state='uncertain' where state='sending' and coalesce(claimed_at,created_at)<now()-interval '10 minutes';
 update jalo_wa_jobs set state='skipped' where state='pending' and due_at<now()-case when kind like 'reminder%' then interval '1 hour' else interval '24 hours' end;
 insert into jalo_wa_jobs(appointment_id,kind,starts_at,due_at,revision)
 select a.id,v.kind,a.starts_at,a.starts_at-v.delta,a.wa_revision from appointments a cross join (values ('reminder24',interval '24 hours'),('reminder2',interval '2 hours')) v(kind,delta)
 where a.status='confirmada' and a.body->'whatsappConsent'='true'::jsonb and a.starts_at>now() and a.starts_at-v.delta<=now() and a.starts_at-v.delta>now()-interval '1 hour' and coalesce(a.wa_changed_at,a.created_at)<=a.starts_at-v.delta
 on conflict do nothing;
$$;
create or replace function public.jalo_wa_due(p_phone text) returns setof public.jalo_wa_jobs language sql security definer set search_path=public as $$
 select j.* from jalo_wa_jobs j join appointments a on a.id=j.appointment_id
 cross join lateral (select regexp_replace(coalesce(a.body->>'phone',''),'[^0-9]','','g') as digits) d
 where j.state='pending' and j.due_at<=now() and (p_phone is null or p_phone=case when length(d.digits)=10 then '52'||d.digits when d.digits~'^521[0-9]{10}$' then '52'||right(d.digits,10) else d.digits end)
 order by j.due_at,j.id limit 20;
$$;
revoke all on function public.jalo_wa_due(text) from public,anon,authenticated;
grant execute on function public.jalo_wa_due(text) to service_role;
create or replace function public.jalo_edit_appointment(p_id uuid,p_actor uuid,p_date date,p_time time,p_staff text,p_notes text) returns void language plpgsql security definer set search_path=public as $$
declare a appointments; b businesses; r text; s timestamptz; f timestamptz; h jsonb; daykey text; target text; msg text;
begin
 select * into a from appointments where id=p_id for update;
 if not found then raise exception 'Cita no encontrada'; end if;
 select * into b from businesses where id=a.business_id for share;
 select role into r from profiles where id=p_actor and not disabled;
 if r is null or not (r='creador' or coalesce(b.owner_id=p_actor,false) or coalesce(a.customer_id=p_actor,false)) then raise exception 'No autorizado'; end if;
 if a.status<>'confirmada' or a.starts_at<=now() then raise exception 'Solo se pueden editar citas futuras confirmadas'; end if;
 if not b.approved or b.manual_blocked or exists(select 1 from invoices where business_id=b.id and status<>'pagado' and cutoff+12<=(now() at time zone 'America/Hermosillo')::date) then raise exception 'Negocio no disponible'; end if;
 if not coalesce((b.body->'staff') ? p_staff,false) then raise exception 'Profesional inválido'; end if;
 s:=(p_date+p_time) at time zone 'America/Hermosillo'; f:=s+(a.ends_at-a.starts_at);
 if s is null or s<=now() or p_date>(now() at time zone 'America/Hermosillo')::date+365 then raise exception 'Fecha fuera del período permitido'; end if;
 daykey:=extract(dow from p_date)::int::text; h:=b.body->'hours';
 if h->'weekly' is not null then
 h:=h->'weekly'->daykey;
 if h is null or coalesce((h->>'closed')::boolean,true) then raise exception 'Negocio cerrado'; end if;
 elsif not coalesce((h->'days') @> to_jsonb(array[daykey::int]),false) then raise exception 'Negocio cerrado'; end if;
 if h->>'open' is null or h->>'close' is null or p_time<(h->>'open')::time or (f at time zone 'America/Hermosillo')::date<>p_date or (f at time zone 'America/Hermosillo')::time>(h->>'close')::time then raise exception 'Fuera del horario del negocio'; end if;
 if (a.starts_at,a.staff,coalesce(a.body->>'notes','')) is not distinct from (s,p_staff,coalesce(p_notes,'')) then return; end if;
 update appointments set starts_at=s,ends_at=f,staff=p_staff,body=body||jsonb_build_object('date',p_date,'time',to_char(p_time,'HH24:MI'),'staff',p_staff,'notes',left(coalesce(p_notes,''),500)) where id=p_id;
 if (a.starts_at,a.staff) is distinct from (s,p_staff) then
 update jobs set status='cancelled' where appointment_id=p_id and status='pending';
 target:=coalesce(a.customer_id::text,a.visitor_id::text);
 msg:='Tu cita en '||coalesce(b.body->>'name','el negocio')||' se actualizó: '||p_date||' a las '||to_char(p_time,'HH24:MI');
 insert into notifications(target_key,business_id,title,text) values(target,b.id,'Cita actualizada',msg);
 if b.owner_id is not null and b.owner_id::text<>target then insert into notifications(target_key,business_id,title,text) values(b.owner_id::text,b.id,'Cita actualizada',msg); end if;
 end if;
 insert into audit(actor_id,action,entity_id) values(p_actor,'cita_editar',p_id::text);
end $$;
revoke all on function public.jalo_edit_appointment(uuid,uuid,date,time,text,text) from public,anon,authenticated;
grant execute on function public.jalo_edit_appointment(uuid,uuid,date,time,text,text) to service_role;
commit;
