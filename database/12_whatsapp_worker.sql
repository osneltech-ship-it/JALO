begin;
create table if not exists public.jalo_wa_jobs (
 id bigint generated always as identity primary key,
 appointment_id uuid not null references public.appointments(id) on delete cascade,
 kind text not null check(kind in ('confirmation','change','cancel','reminder24','reminder2')),
 starts_at timestamptz not null, due_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','sending','sent','skipped','uncertain')),
 created_at timestamptz not null default now(), unique(appointment_id,kind,starts_at)
);
create table if not exists public.jalo_wa_session (id text primary key, ciphertext text not null);
alter table public.jalo_wa_jobs enable row level security;
alter table public.jalo_wa_session enable row level security;
revoke all on public.jalo_wa_jobs,public.jalo_wa_session from anon,authenticated;
grant all on public.jalo_wa_jobs,public.jalo_wa_session to service_role;
grant usage,select on sequence public.jalo_wa_jobs_id_seq to service_role;
create or replace function public.jalo_wa_enqueue() returns trigger language plpgsql security definer set search_path=public as $$
declare k text;
begin
 if TG_OP='INSERT' then if new.status='confirmada' then k:='confirmation'; end if;
 elsif new.status='cancelada' and old.status is distinct from new.status then k:='cancel';
 elsif new.status='confirmada' and (old.starts_at is distinct from new.starts_at or old.status is distinct from new.status) then k:='change'; end if;
 if k is not null and new.body->'whatsappConsent'='true'::jsonb then
 insert into jalo_wa_jobs(appointment_id,kind,starts_at) values(new.id,k,new.starts_at) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function public.jalo_wa_enqueue() from public;
drop trigger if exists jalo_wa_enqueue on public.appointments;
create trigger jalo_wa_enqueue after insert or update on public.appointments for each row execute function public.jalo_wa_enqueue();
create or replace function public.jalo_wa_seed() returns void language sql security definer set search_path=public as $$
 insert into jalo_wa_jobs(appointment_id,kind,starts_at,due_at)
 select a.id,v.kind,a.starts_at,a.starts_at-v.delta from appointments a cross join (values ('reminder24',interval '24 hours'),('reminder2',interval '2 hours')) v(kind,delta)
 where a.status='confirmada' and a.body->'whatsappConsent'='true'::jsonb and a.starts_at>now() and a.starts_at-v.delta<=now() and a.starts_at-v.delta>now()-interval '15 minutes' and a.created_at<=a.starts_at-v.delta
 on conflict do nothing;
$$;
revoke all on function public.jalo_wa_seed() from public,anon,authenticated;
grant execute on function public.jalo_wa_seed() to service_role;
commit;
