-- Ejecutar tras 19_disponibilidad.sql. Instala inactivo. No añade filas a appointments.
begin;
create table if not exists public.jalo_tradele_config (
  singleton boolean primary key default true check(singleton),
  business_id text not null unique references public.businesses(id),
  enabled boolean not null default false
);
create table if not exists public.jalo_tradele_queue (
  appointment_id uuid primary key, -- sin FK: la última orden debe sobrevivir a un DELETE
  business_id text not null,
  desired jsonb,
  applied jsonb,
  revision bigint not null default 1,
  state text not null default 'pending' check(state in ('pending','working','ok','conflict')),
  next_run timestamptz not null default now(),
  lease uuid,
  attempts integer not null default 0,
  last_error text,
  updated_at timestamptz not null default now()
);
create index if not exists jalo_tradele_next on public.jalo_tradele_queue(business_id,next_run) where state in ('pending','working');
alter table public.jalo_tradele_queue enable row level security;
alter table public.jalo_tradele_config enable row level security;
revoke all on public.jalo_tradele_config,public.jalo_tradele_queue from public,anon,authenticated;
grant select on public.jalo_tradele_config,public.jalo_tradele_queue to service_role;

create or replace function public.jalo_tradele_person(p text) returns integer
language sql immutable set search_path=pg_catalog as $$
  select case lower(btrim(p)) when 'edga' then 0 when 'edgar' then 0 when 'dulce' then 1 when 'manuel' then 2 else -1 end
$$;

-- El permiso dura sólo la transacción que ejecuta el RPC original. No se puede
-- reutilizar tras un error, ni trasladar a otra hora, profesional o negocio.
create or replace function public.jalo_tradele_guard() returns trigger language plpgsql
security definer set search_path=public,pg_temp as $$
declare local_start timestamp; target text; proof jsonb; person integer;
begin
  if tg_op='UPDATE' then
    if new.business_id is distinct from old.business_id and exists(
        select 1 from public.jalo_tradele_config c where c.business_id in (old.business_id,new.business_id) and c.enabled
    ) then raise exception 'No se puede trasladar una cita de TRADELE a otro negocio'; end if;
    if old.status<>'cancelada' and (new.business_id,new.staff,new.starts_at,new.ends_at)
       is not distinct from (old.business_id,old.staff,old.starts_at,old.ends_at) then return new; end if;
  end if;
  if new.status='cancelada' then return new; end if;
  select c.business_id into target from public.jalo_tradele_config c where c.enabled and c.business_id=new.business_id;
  if not found then return new; end if;
  local_start:=new.starts_at at time zone 'America/Hermosillo';
  person:=public.jalo_tradele_person(new.staff);
  if person<0 or new.ends_at-new.starts_at<>interval '1 hour' or local_start<>date_trunc('hour',local_start)
    or extract(hour from local_start) not between 8 and 19 or extract(dow from local_start)=0
    or nullif(btrim(new.body->>'name'),'') is null then
    raise exception 'TRADELE: elige un profesional y una cita de una hora en punto';
  end if;
  proof:=nullif(current_setting('jalo.tradele_slot',true),'')::jsonb;
  if proof is null or proof->>'business' is distinct from new.business_id or proof->>'staff' is distinct from new.staff
    or proof->>'start' is distinct from to_char(local_start,'YYYY-MM-DD HH24:MI')
    or (tg_op='UPDATE' and proof->>'id' is distinct from new.id::text)
    or (tg_op='INSERT' and proof->>'customer' is distinct from new.customer_id::text) then
    raise exception 'TRADELE: vuelve a consultar la agenda antes de reservar';
  end if;
  perform set_config('jalo.tradele_slot','',true);
  -- La exclusión original usa el texto del profesional. Edga y Edgar son la misma fila.
  perform pg_advisory_xact_lock(hashtextextended(target||':'||person::text||':'||to_char(local_start,'YYYY-MM-DD HH24:MI'),20));
  if exists(select 1 from public.appointments a where a.business_id=target and a.id<>new.id
      and a.status<>'cancelada' and public.jalo_tradele_person(a.staff)=person
      and a.starts_at<new.ends_at and a.ends_at>new.starts_at) then
    raise exception 'TRADELE: ese horario ya está ocupado';
  end if;
  return new;
end $$;

create or replace function public.jalo_tradele_record() returns trigger language plpgsql
security definer set search_path=public,pg_temp as $$
declare booking_id uuid; target text; desired_slot jsonb; local_start timestamp;
begin
  if tg_op='DELETE' then
    booking_id:=old.id; target:=old.business_id;
  else
    booking_id:=new.id; target:=new.business_id;
    if new.status<>'cancelada' then
      local_start:=new.starts_at at time zone 'America/Hermosillo';
      desired_slot:=jsonb_build_object('date',to_char(local_start,'YYYY-MM-DD'),'time',to_char(local_start,'HH24:MI'),
        'person',public.jalo_tradele_person(new.staff),'name',btrim(new.body->>'name'));
    end if;
  end if;
  if not exists(select 1 from public.jalo_tradele_config c where c.enabled and c.business_id=target) then return null; end if;
  if desired_slot is null and not exists(select 1 from public.jalo_tradele_queue q where q.appointment_id=booking_id) then return null; end if;
  insert into public.jalo_tradele_queue as q(appointment_id,business_id,desired)
  values(booking_id,target,desired_slot)
  on conflict(appointment_id) do update set desired=excluded.desired,revision=q.revision+1,
    state=case when q.state='working' then 'working' else 'pending' end,
    next_run=case when q.state='working' then q.next_run else now() end,
    updated_at=now(),attempts=0,last_error=null
  where q.desired is distinct from excluded.desired;
  return null;
end $$;

drop trigger if exists jalo_tradele_guard on public.appointments;
create trigger jalo_tradele_guard before insert or update of business_id,staff,starts_at,ends_at,status
on public.appointments for each row execute function public.jalo_tradele_guard();
drop trigger if exists jalo_tradele_record on public.appointments;
create trigger jalo_tradele_record after insert or update or delete
on public.appointments for each row execute function public.jalo_tradele_record();

-- Este acceso no reemplaza los permisos, horarios, anticipos ni validaciones originales.
create or replace function public.jalo_tradele_commit(p_business text,p_op text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare a jsonb:=p_args; result jsonb; services integer[]; target_id uuid; d date; t time;
begin
  if p_op is null or not exists(select 1 from public.jalo_tradele_config c where c.enabled and c.business_id=p_business) then
    raise exception 'TRADELE: conexión no activada';
  end if;
  if p_op='edit' then
    target_id:=(a->>'p_id')::uuid;
    if not exists(select 1 from public.appointments r where r.id=target_id and r.business_id=p_business) then raise exception 'Cita no encontrada'; end if;
  elsif p_op not in ('book','business') or a->>'p_business' is distinct from p_business then raise exception 'Solicitud no válida';
  end if;
  d:=(a->>'p_date')::date; t:=(a->>'p_time')::time;
  perform set_config('jalo.tradele_slot',jsonb_build_object(
    'business',p_business,'staff',a->>'p_staff','start',to_char(d+t,'YYYY-MM-DD HH24:MI'),
    'id',target_id,'customer',a->>'p_customer')::text,true);
  if p_op='edit' then
    perform public.jalo_edit_appointment(target_id,(a->>'p_actor')::uuid,d,t,a->>'p_staff',a->>'p_notes');
    result:=jsonb_build_object('ok',true,'id',target_id);
  else
    services:=array(select v::integer from jsonb_array_elements_text(a->'p_services') as s(v));
    if p_op='book' then
      result:=public.jalo_book_v18(p_business,services,a->>'p_staff',d,t,a->>'p_name',a->>'p_phone',a->>'p_notes',
        (a->>'p_customer')::uuid,(a->>'p_visitor')::uuid,(a->>'p_consent')::boolean,a->>'p_mode',a->>'p_address',
        (a->>'p_key')::uuid,a->>'p_terms');
    else
      -- Función ya instalada por el módulo de alta con nombre. Se conservan los argumentos por nombre.
      select to_jsonb(public.jalo_business_customer_book_named(p_actor=>(a->>'p_actor')::uuid,p_business=>p_business,
        p_customer=>(a->>'p_customer')::uuid,p_name=>a->>'p_name',p_services=>services,p_staff=>a->>'p_staff',p_date=>d,
        p_time=>t,p_notes=>a->>'p_notes',p_consent=>(a->>'p_consent')::boolean,p_key=>(a->>'p_key')::uuid)) into result;
    end if;
  end if;
  perform set_config('jalo.tradele_slot','',true);
  return result;
end $$;

-- Una sola escritura a la vez. La revisión evita que un reintento antiguo
-- borre una edición posterior. El vencimiento permite recuperar un proceso caído.
create or replace function public.jalo_tradele_claim(p_business text,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare picked public.jalo_tradele_queue;
begin
  if not exists(select 1 from public.jalo_tradele_config c where c.enabled and c.business_id=p_business) then return null; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('tradele:sync:'||p_business,20)) then return null; end if;
  if exists(select 1 from public.jalo_tradele_queue q where q.business_id=p_business and q.state='working' and q.next_run>now()) then return null; end if;
  select * into picked from public.jalo_tradele_queue q where q.business_id=p_business
    and q.state in ('working','pending') and q.next_run<=now() and (p_id is null or q.appointment_id=p_id)
    order by q.next_run,q.appointment_id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.jalo_tradele_queue q set state='working',lease=gen_random_uuid(),next_run=now()+interval '100 seconds',attempts=q.attempts+1
   where q.appointment_id=picked.appointment_id returning * into picked;
  return to_jsonb(picked);
end $$;

create or replace function public.jalo_tradele_finish(p_id uuid,p_lease uuid,p_revision bigint,p_outcome text,p_applied jsonb,p_error text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare changed integer;
begin
  if p_outcome not in ('ok','pending','conflict') then raise exception 'Resultado inválido'; end if;
  update public.jalo_tradele_queue q set
    applied=case when p_outcome='ok' then p_applied else q.applied end,
    state=case when q.revision<>p_revision then 'pending' else p_outcome end,
    lease=null, last_error=case when q.revision<>p_revision then null else left(p_error,40) end,
    next_run=case when q.revision<>p_revision then now() else now()+make_interval(secs=>least(900,15*greatest(1,q.attempts))) end,
    updated_at=now()
    where q.appointment_id=p_id and q.lease=p_lease and q.state='working';
  get diagnostics changed=row_count;
  if changed=1 and p_outcome='conflict' then
    insert into public.notifications(target_key,business_id,title,text)
      select b.owner_id::text,b.id,'Revisa la agenda de TRADELE',
        'Una cita no se pudo reflejar en Google Sheets. No se reemplazó el contenido ajeno. Revisa la agenda antes de ofrecer esa hora.'
      from public.jalo_tradele_queue q join public.businesses b on b.id=q.business_id
      where q.appointment_id=p_id and q.state='conflict' and b.owner_id is not null;
  end if;
  return changed=1;
end $$;

-- Activación explícita. Nunca seleccionar por nombre en una reserva.
create or replace function public.jalo_tradele_enable(p_business text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.businesses; valid_count integer;
begin
  select * into b from public.businesses where id=p_business and deleted_at is null for update;
  if not found or coalesce(b.body->>'name','') !~* '^\s*tradele(\s|$)' then raise exception 'Verifica el ID de TRADELE'; end if;
  select count(distinct public.jalo_tradele_person(n)) into valid_count
    from jsonb_array_elements_text(b.body->'staff') as s(n) where public.jalo_tradele_person(n)>=0;
  if valid_count<>3 or jsonb_array_length(b.body->'staff')<>3 then raise exception 'TRADELE: revisa los nombres de los tres profesionales'; end if;
  if to_regprocedure('public.jalo_book_v18(text,integer[],text,date,time,text,text,text,uuid,uuid,boolean,text,text,uuid,text)') is null
     or to_regprocedure('public.jalo_edit_appointment(uuid,uuid,date,time,text,text)') is null
     or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='jalo_business_customer_book_named') then
    raise exception 'Falta un RPC de reserva de la instalación de JALO. No se activó TRADELE.';
  end if;
  if exists(select 1 from public.jalo_tradele_config c where c.business_id<>p_business) then raise exception 'Ya existe otro ID registrado'; end if;
  insert into public.jalo_tradele_config(singleton,business_id,enabled) values(true,p_business,true)
    on conflict(singleton) do update set enabled=true;
end $$;
revoke all on function public.jalo_tradele_guard(),public.jalo_tradele_record(),public.jalo_tradele_person(text),
  public.jalo_tradele_commit(text,text,jsonb),public.jalo_tradele_claim(text,uuid),
  public.jalo_tradele_finish(uuid,uuid,bigint,text,jsonb,text),public.jalo_tradele_enable(text)
  from public,anon,authenticated;
grant execute on function public.jalo_tradele_commit(text,text,jsonb),public.jalo_tradele_claim(text,uuid),
  public.jalo_tradele_finish(uuid,uuid,bigint,text,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
