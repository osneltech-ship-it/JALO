begin;
-- Se conserva fuera de body para que guardar el perfil no borre la disponibilidad.
alter table public.businesses add column if not exists booking_schedule jsonb not null
 default '{"revision":0,"blocks":[],"staff":[]}'::jsonb;

-- Función común: calendario del negocio, cierres por fecha y jornada profesional.
create or replace function public.jalo_schedule_allows(p_body jsonb,p_schedule jsonb,p_staff text,p_start timestamptz,p_end timestamptz)
returns boolean language plpgsql stable set search_path=public,pg_temp as $$
declare h jsonb; d text; st timestamp; en timestamp; x jsonb; prof jsonb;
begin
 if p_start is null or p_end is null or p_start>=p_end or not coalesce((p_body->'staff') ? p_staff,false) then return false; end if;
 st:=p_start at time zone 'America/Hermosillo'; en:=p_end at time zone 'America/Hermosillo';
 if st::date<>en::date then return false; end if;
 d:=extract(dow from st)::int::text; h:=p_body->'hours';
 if h->'weekly' is not null then
   h:=h->'weekly'->d;
   if h is null or coalesce((h->>'closed')::boolean,true) then return false; end if;
 elsif not coalesce((h->'days') @> to_jsonb(array[d::int]),false) then return false; end if;
 if h->>'open' is null or h->>'close' is null or st::time<(h->>'open')::time or en::time>(h->>'close')::time then return false; end if;
 if h->>'breakStart' is not null and st::time<(h->>'breakEnd')::time and en::time>(h->>'breakStart')::time then return false; end if;
 for x in select value from jsonb_array_elements(coalesce(p_schedule->'blocks','[]'::jsonb)) loop
  if x->>'date'=to_char(st,'YYYY-MM-DD') and (coalesce((x->>'full')::boolean,false) or (st::time<(x->>'end')::time and en::time>(x->>'start')::time)) then return false; end if;
 end loop;
 select value into prof from jsonb_array_elements(coalesce(p_schedule->'staff','[]'::jsonb)) where value->>'name'=p_staff limit 1;
 if prof is not null then
  return exists(select 1 from jsonb_array_elements(coalesce(prof->'days'->d,'[]'::jsonb)) w(value)
     where st::time>=(w.value->>'start')::time and en::time<=(w.value->>'end')::time);
 end if;
 return true;
end $$;

-- Todas las reservas, anticipos y cambios de cita pasan por esta defensa.
create or replace function public.jalo_check_split_hours() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare b public.businesses%rowtype;
begin
 if new.status not in ('confirmada','anticipo','revision') then return new; end if;
 if tg_op='UPDATE' then
  if (new.business_id,new.starts_at,new.ends_at,new.staff) is not distinct from (old.business_id,old.starts_at,old.ends_at,old.staff)
    and old.status in ('confirmada','anticipo','revision') then return new; end if;
 end if;
 select * into b from public.businesses where id=new.business_id for share;
 if not found or not public.jalo_schedule_allows(b.body,b.booking_schedule,new.staff,new.starts_at,new.ends_at) then
   raise exception 'Horario no disponible: revisa los días no laborables, bloqueos y horario del profesional.';
 end if;
 return new;
end $$;
drop trigger if exists jalo_check_split_hours on public.appointments;
create trigger jalo_check_split_hours before insert or update of business_id,starts_at,ends_at,staff,status on public.appointments for each row execute function public.jalo_check_split_hours();

-- Nunca cancelar ni mover citas automáticamente. La configuración se rechaza si
-- deja fuera una cita futura activa antes válida; los bloqueos y reservas se
-- serializan mediante el bloqueo de fila de businesses.
create or replace function public.jalo_protect_schedule_change() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.booking_schedule is not distinct from old.booking_schedule and new.body->'hours' is not distinct from old.body->'hours' and new.body->'staff' is not distinct from old.body->'staff' then return new; end if;
 if exists(select 1 from public.appointments a
   where a.business_id=new.id and a.status in ('confirmada','anticipo','revision') and a.ends_at>now()
   and public.jalo_schedule_allows(old.body,old.booking_schedule,a.staff,a.starts_at,a.ends_at)
   and not public.jalo_schedule_allows(new.body,new.booking_schedule,a.staff,a.starts_at,a.ends_at)) then
  raise exception 'El cambio afecta citas activas. Reprograma o cancela esas citas antes de bloquear el horario.';
 end if;
 return new;
end $$;
drop trigger if exists jalo_protect_schedule_change on public.businesses;
create trigger jalo_protect_schedule_change before update of body,booking_schedule on public.businesses for each row execute function public.jalo_protect_schedule_change();

create or replace function public.jalo_save_booking_schedule(p_actor uuid,p_business text,p_revision integer,p_schedule jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.businesses%rowtype; result jsonb; r text;
begin
 select role into r from public.profiles where id=p_actor and not disabled;
 if r is null or r not in ('creador','negocio') then raise exception 'Negocio no autorizado'; end if;
 perform public.jalo_deposit_expire();
 select * into b from public.businesses where id=p_business for update;
 if b.id is null or r is null or not (r='creador' or (r='negocio' and coalesce(b.owner_id=p_actor,false))) then raise exception 'Negocio no autorizado'; end if;
 if p_revision is null or coalesce((b.booking_schedule->>'revision')::int,0)<>p_revision then raise exception 'El horario cambió en otro dispositivo. Cierra y vuelve a abrir Disponibilidad.'; end if;
 if jsonb_typeof(p_schedule->'blocks') is distinct from 'array' or jsonb_typeof(p_schedule->'staff') is distinct from 'array' then raise exception 'Horario inválido'; end if;
 if exists(select 1 from jsonb_array_elements(p_schedule->'staff') p(v) where not coalesce((b.body->'staff') ? (p.v->>'name'),false)) then raise exception 'La lista de profesionales cambió. Vuelve a abrir Disponibilidad.'; end if;
 result:=jsonb_build_object('revision',p_revision+1,'blocks',p_schedule->'blocks','staff',p_schedule->'staff');
 update public.businesses set booking_schedule=result where id=b.id;
 return result;
end $$;
revoke all on function public.jalo_schedule_allows(jsonb,jsonb,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.jalo_schedule_allows(jsonb,jsonb,text,timestamptz,timestamptz) to service_role;
revoke all on function public.jalo_check_split_hours() from public,anon,authenticated;
revoke all on function public.jalo_protect_schedule_change() from public,anon,authenticated;
revoke all on function public.jalo_save_booking_schedule(uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.jalo_save_booking_schedule(uuid,text,integer,jsonb) to service_role;
-- Pruebas sin escrituras: si algo falla se revierte toda la migración.
do $test$
declare
 body_test jsonb:='{"staff":["Ana","Luz"],"hours":{"open":"08:00","close":"20:00","days":[1]}}';
 cfg jsonb:='{"blocks":[{"date":"2027-01-04","full":false,"start":"13:00","end":"15:00"},{"date":"2027-01-11","full":true}],"staff":[{"name":"Ana","days":{"1":[{"start":"09:00","end":"12:00"}]}}]}';
begin
 if not public.jalo_schedule_allows(body_test,cfg,'Luz','2027-01-04 12:00-07','2027-01-04 13:00-07')
 or not public.jalo_schedule_allows(body_test,cfg,'Luz','2027-01-04 15:00-07','2027-01-04 16:00-07')
 or not public.jalo_schedule_allows(body_test,cfg,'Ana','2027-01-04 11:30-07','2027-01-04 12:00-07')
 or public.jalo_schedule_allows(body_test,cfg,'Ana','2027-01-04 11:30-07','2027-01-04 12:30-07')
 or public.jalo_schedule_allows(body_test,cfg,'Luz','2027-01-04 12:30-07','2027-01-04 13:30-07')
 or public.jalo_schedule_allows(body_test,cfg,'Luz','2027-01-11 15:00-07','2027-01-11 16:00-07')
 then raise exception 'Prueba de disponibilidad fallida. No se aplicó la migración.'; end if;
end $test$;
commit;
