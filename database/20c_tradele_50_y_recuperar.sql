-- JALO 20C | TRADELE. Sustituye el 02 anterior, una única ejecución.
-- Requisitos: 20 y 20B, cron activo, lectura 01 con HTTP 200 y connected:true,
-- despliegue del nuevo public/availability.js, C51 libre y revisión de las demás citas futuras.
-- El servicio conserva 50 min. Su intervalo reservado y su celda de Sheets cubren 60 min.
-- No actualiza appointments, no modifica los servicios, no crea citas ni envía WhatsApp.
begin;
set local lock_timeout='5s';
do $validar$
begin
 if not exists (select 1 from pg_trigger t where t.tgrelid='public.appointments'::regclass
    and t.tgname='jalo_tradele_guard' and t.tgenabled in ('O','A')
    and t.tgfoid=to_regprocedure('public.jalo_tradele_guard()'))
   or not exists (select 1 from pg_trigger t where t.tgrelid='public.appointments'::regclass
    and t.tgname='jalo_tradele_record' and t.tgenabled in ('O','A')
    and t.tgfoid=to_regprocedure('public.jalo_tradele_record()')) then
    raise exception 'Faltan las protecciones de Tradele. No se hicieron cambios.';
 end if;
 if public.jalo_tradele_person('Edgar Gámez') is distinct from 0
    or public.jalo_tradele_person('Dulce Millan') is distinct from 1
    or public.jalo_tradele_person('Manuel López') is distinct from 2 then
    raise exception 'Falta aplicar el parche de nombres 20B.';
 end if;
end $validar$;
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
  if person<0 or (
        new.ends_at-new.starts_at is distinct from interval '1 hour'
        and (target<>'negocio-38de0e4f-34a3-4a07-8e12-960953f668ea'
             or new.ends_at-new.starts_at is distinct from interval '50 minutes')
    ) or local_start<>date_trunc('hour',local_start)
    or extract(hour from local_start) not between 8 and 19 or extract(dow from local_start)=0
    or nullif(btrim(new.body->>'name'),'') is null then
    raise exception 'TRADELE: elige un profesional, una hora en punto y un servicio de 50 o 60 minutos';
  end if;
  -- El servicio de 50 min sólo se acepta si hay 60 min disponibles en el turno.
  if new.ends_at-new.starts_at=interval '50 minutes' and not exists(
     select 1 from public.businesses b where b.id=target and b.deleted_at is null
     and public.jalo_schedule_allows(b.body,b.booking_schedule,new.staff,new.starts_at,new.starts_at+interval '1 hour')
  ) then raise exception 'TRADELE: se necesita una hora completa disponible'; end if;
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
      and a.starts_at<new.starts_at+interval '1 hour' and a.ends_at>new.starts_at) then
    raise exception 'TRADELE: ese horario ya está ocupado';
  end if;
  return new;
end $$;

revoke all on function public.jalo_tradele_guard() from public,anon,authenticated;

do $recuperar$
declare
  negocio constant text := 'negocio-38de0e4f-34a3-4a07-8e12-960953f668ea';
  instante constant timestamptz := timestamp '2027-01-14 09:00:00' at time zone 'America/Hermosillo';
  cita public.appointments%rowtype;
  persona text;
begin
  if not exists(select 1 from cron.job j where j.jobname='jalo-tradele-sync' and j.active
    and j.command like '%action=tradele-sync%') then
    raise exception 'El programador de Tradele está inactivo. No se hicieron cambios.';
  end if;
  if public.jalo_tradele_person('Edgar Gámez') is distinct from 0 then
    raise exception 'Falta el parche de nombres 20B.';
  end if;
  if not exists(select 1 from public.businesses b where b.id=negocio
    and b.deleted_at is null and public.jalo_schedule_allows(b.body,b.booking_schedule,
         'Edgar Gámez',instante,instante+interval '1 hour')) then
    raise exception 'El turno de Edgar no cubre la hora completa de 09:00 a 10:00. No se hicieron cambios.';
  end if;
  perform public.jalo_tradele_enable(negocio);
  if not exists(select 1 from public.jalo_tradele_config c where c.business_id=negocio and c.enabled) then
    raise exception 'No se activó la configuración de Tradele.';
  end if;
  select a.* into strict cita from public.appointments a
    where a.business_id=negocio and a.staff='Edgar Gámez'
      and a.starts_at=instante and a.status='confirmada'
    for update;
  if instante<=now() then raise exception 'La reserva ya no es futura. No se hicieron cambios.'; end if;
  persona:=btrim(cita.body->>'name');
  if cita.ends_at is distinct from instante+interval '50 minutes'
      or (cita.body->>'duration') is distinct from '50'
      or persona is null or char_length(persona) not between 1 and 80 then
    raise exception 'La cita ya no coincide con los 50 minutos originales o falta el nombre. No se hicieron cambios.';
  end if;
  if exists(select 1 from public.appointments a where a.id<>cita.id and a.business_id=negocio
      and a.status<>'cancelada' and public.jalo_tradele_person(a.staff)=0
      and a.starts_at<instante+interval '1 hour' and a.ends_at>instante) then
    raise exception 'Hay otra reserva de Edgar que coincide con esa hora. No se hicieron cambios.';
  end if;
  if exists(select 1 from public.jalo_tradele_queue q
      where q.business_id=negocio and q.appointment_id<>cita.id
        and (q.desired @> '{"date":"2027-01-14","time":"09:00","person":0}'::jsonb
          or q.applied @> '{"date":"2027-01-14","time":"09:00","person":0}'::jsonb)) then
    raise exception 'Otra tarea de Tradele utiliza la misma casilla. Se canceló la operación.';
  end if;
  insert into public.jalo_tradele_queue (appointment_id,business_id,desired)
    values(cita.id,negocio,jsonb_build_object(
      'date',to_char(cita.starts_at at time zone 'America/Hermosillo','YYYY-MM-DD'),
      'time',to_char(cita.starts_at at time zone 'America/Hermosillo','HH24:MI'),
      'person',public.jalo_tradele_person(cita.staff),'name',persona))
    on conflict (appointment_id) do nothing;
  if not found then raise exception 'La cita ya está en la cola. Ejecuta la consulta de verificación; no se modificó la tarea.'; end if;
exception
  when no_data_found or too_many_rows then
    raise exception 'No hay exactamente una cita confirmada de Edgar Gámez el 14/01/2027 a las 09:00. Se canceló la operación.';
end $recuperar$;
commit;
select c.enabled as tradele_activo, q.state as sincronizacion, q.desired->>'date' as fecha,
       q.desired->>'time' as hora, 'C51' as destino_previsto
from public.jalo_tradele_config c
join public.jalo_tradele_queue q on q.business_id=c.business_id
join public.appointments a on a.id=q.appointment_id and a.business_id=c.business_id
where c.business_id='negocio-38de0e4f-34a3-4a07-8e12-960953f668ea'
  and a.staff='Edgar Gámez' and a.status='confirmada'
  and a.starts_at=(timestamp '2027-01-14 09:00:00' at time zone 'America/Hermosillo');
