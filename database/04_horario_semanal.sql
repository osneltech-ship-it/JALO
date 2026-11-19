-- Validación transversal nueva para las citas que se insertan o cambian de horario.
begin;

create or replace function public.jalo_validate_appointment_weekly_hours()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  business_hours jsonb;
  day_hours jsonb;
  local_start timestamp;
  local_end timestamp;
begin
  if new.status = 'cancelada' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if (new.business_id, new.staff, new.starts_at, new.ends_at)
       is not distinct from (old.business_id, old.staff, old.starts_at, old.ends_at) then
      return new;
    end if;
  end if;

  select body->'hours' into business_hours from public.businesses where id = new.business_id;
  if jsonb_typeof(business_hours->'weekly') is distinct from 'object' then
    return new;
  end if;
  local_start := new.starts_at at time zone 'America/Hermosillo';
  local_end := new.ends_at at time zone 'America/Hermosillo';
  day_hours := business_hours->'weekly'->(extract(dow from local_start)::int::text);
  if day_hours->>'closed' is distinct from 'false'
     or day_hours->>'open' is null
     or day_hours->>'close' is null
     or local_start::date <> local_end::date
     or local_start::time < (day_hours->>'open')::time
     or local_end::time > (day_hours->>'close')::time then
    raise exception using message = 'Ese horario está fuera del horario semanal del negocio', errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists jalo_validate_appointment_weekly_hours on public.appointments;
create trigger jalo_validate_appointment_weekly_hours
before insert or update of business_id, staff, starts_at, ends_at
on public.appointments for each row
execute function public.jalo_validate_appointment_weekly_hours();

commit;
