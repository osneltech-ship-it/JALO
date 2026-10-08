-- JALO 2.0 · Ejecutar después de 01_schema.sql, también en proyectos existentes.
begin;
alter table public.profiles add column if not exists first_name text not null default '';
alter table public.profiles add column if not exists last_name text not null default '';
alter table public.profiles add column if not exists avatar_path text;
alter table public.notifications add column if not exists job_id uuid;
create unique index if not exists notifications_job on public.notifications(job_id);
create table if not exists public.offers (
 id uuid primary key default gen_random_uuid(),business_id text not null references public.businesses(id),
 title text not null,description text not null default '',discount integer not null default 0 check(discount between 0 and 100),
 starts_on date not null,ends_on date not null,active boolean not null default true,created_at timestamptz not null default now(),check(ends_on>=starts_on)
);
create table if not exists public.business_reports (
 id uuid primary key default gen_random_uuid(),business_id text not null references public.businesses(id),
 customer_id uuid not null references public.profiles(id),reason text not null,description text not null,
 status text not null default 'pendiente' check(status in('pendiente','en revisión','resuelta')),created_at timestamptz not null default now()
);
alter table public.offers enable row level security;
alter table public.business_reports enable row level security;
revoke all on public.offers,public.business_reports from anon,authenticated;
grant all on public.offers,public.business_reports to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)values('jalo-profile-images','jalo-profile-images',false,1048576,array['image/jpeg','image/png','image/webp'])on conflict(id)do nothing;
create or replace function public.jalo_book(p_business text,p_service int,p_staff text,p_date date,p_time time,p_name text,p_phone text,p_notes text,p_customer uuid,p_visitor uuid,p_consent boolean,p_gender text default'Sin especificar',p_colony text default'Sin especificar')returns jsonb language plpgsql security definer set search_path=public as $$
declare b businesses;s jsonb;a appointments;start_time timestamptz;finish_time timestamptz;duration int;target text;payload jsonb;due timestamptz;hours int;kind text;body_value jsonb;
begin
 if p_customer is null then raise exception 'Inicia sesión para reservar';end if;
 perform jalo_billing();select * into b from businesses where id=p_business for share;
 if b.id is null or not b.approved or b.manual_blocked or exists(select 1 from invoices where business_id=p_business and status<>'pagado' and cutoff+12<=(now()at time zone'America/Hermosillo')::date)then raise exception 'Negocio no disponible';end if;
 if not ((b.body->'staff') ? p_staff) then raise exception 'Profesional inválido';end if;
 s:=b.body->'services'->p_service;if s is null then raise exception 'Servicio inválido';end if;
 duration:=(s->>'duration')::int;start_time:=(p_date+p_time)at time zone'America/Hermosillo';finish_time:=start_time+make_interval(mins=>duration);
 if start_time<=now()or p_date>(now()at time zone'America/Hermosillo')::date+365 then raise exception 'Fecha fuera del período permitido';end if;
 if not ((b.body->'hours'->'days') @> to_jsonb(array[extract(dow from p_date)::int]))or p_time<(b.body->'hours'->>'open')::time or (finish_time at time zone'America/Hermosillo')::date<>p_date or (finish_time at time zone'America/Hermosillo')::time>(b.body->'hours'->>'close')::time then raise exception 'Fuera del horario del negocio';end if;
 target:=coalesce(p_customer::text,p_visitor::text);
 if (select count(*)from appointments where coalesce(customer_id::text,visitor_id::text)=target and created_at>now()-interval'1 hour')>=10 then raise exception 'Demasiadas reservas recientes';end if;
 body_value:=jsonb_build_object('business',p_business,'businessName',b.body->>'name','service',s->>'name','duration',duration,'price',(s->>'price')::numeric,'date',p_date,'time',to_char(p_time,'HH24:MI'),'staff',p_staff,'vatRate',b.body->'vatRate','name',p_name,'phone',p_phone,'notes',p_notes,'whatsappConsent',p_consent,'gender',p_gender,'colony',p_colony,'customerKey',target);
 insert into appointments(business_id,customer_id,visitor_id,staff,starts_at,ends_at,price_cents,body)values(p_business,p_customer,case when p_customer is null then p_visitor end,p_staff,start_time,finish_time,round((s->>'price')::numeric*100),body_value)returning * into a;
 payload:=jsonb_build_object('kind','appointment','vatRate',b.body->'vatRate','name',p_name,'text',(s->>'name')||' en '||(b.body->>'name')||', '||p_date||' a las '||to_char(p_time,'HH24:MI')||'. Pago en efectivo: $'||(s->>'price')||' MXN.');
 insert into notifications(target_key,business_id,title,text)values(target,p_business,'Cita confirmada',payload->>'text');
 perform jalo_queue('confirmation-'||a.id,target,p_business,p_phone,payload,now(),p_consent,a.id);
 foreach hours in array array[72,24]loop
  due:=start_time-make_interval(hours=>hours);if due>now()then perform jalo_queue('reminder-'||hours||'-'||a.id,target,p_business,p_phone,payload||jsonb_build_object('text','Recordatorio: '||(payload->>'text')),due,p_consent,a.id);end if;
 end loop;
 due:=(p_date+time '07:00')at time zone'America/Hermosillo';
 if due>now()then perform jalo_queue('reminder-7am-'||a.id,target,p_business,p_phone,payload||jsonb_build_object('text','Hoy es tu cita: '||(payload->>'text')),due,p_consent,a.id);end if;
 if b.owner_id is not null then
  insert into notifications(target_key,business_id,title,text)values(b.owner_id::text,p_business,'Nueva cita',p_name||': '||(payload->>'text'));
  perform jalo_queue('business-new-'||a.id,b.owner_id::text,p_business,b.body->>'phone',payload||jsonb_build_object('name',b.body->>'name','text','Nueva cita de '||p_name||': '||(payload->>'text')),now(),coalesce((b.body->>'whatsappConsent')::boolean,false),a.id);
 end if;
 return a.body||jsonb_build_object('id',a.id,'status',a.status,'createdAt',a.created_at);
end$$;
create or replace function public.jalo_appointment_action(p_id uuid,p_action text,p_actor uuid,p_visitor uuid)returns void language plpgsql security definer set search_path=public as $$
declare a appointments;b businesses;r text;k text;
begin
 select * into a from appointments where id=p_id for update;if a.id is null then raise exception 'Cita no encontrada';end if;select * into b from businesses where id=a.business_id;select role into r from profiles where id=p_actor and not disabled;
 if not(coalesce(r='creador',false)or coalesce(b.owner_id=p_actor,false)or(p_action='cancelar'and(coalesce(a.customer_id=p_actor,false)or(a.customer_id is null and a.visitor_id=p_visitor))))then raise exception 'No autorizado';end if;
 if a.status<>'confirmada'then raise exception 'La cita ya fue procesada';end if;
 if p_action='cancelar'then update appointments set status='cancelada'where id=p_id;update jobs set status='cancelled'where appointment_id=p_id and status='pending';
 elsif p_action='completar'then update appointments set status='completada',body=body||jsonb_build_object('completedAt',now())where id=p_id;update jobs set status='cancelled'where appointment_id=p_id and status='pending';
  if coalesce(b.body->>'reward','')<>''then k:=coalesce(a.customer_id::text,a.visitor_id::text);insert into loyalty(business_id,customer_key,customer_name,stamps)values(b.id,k,a.body->>'name',1)on conflict(business_id,customer_key)do update set stamps=loyalty.stamps+1;end if;
 else raise exception 'Acción inválida';end if;
 insert into audit(actor_id,action,entity_id)values(p_actor,'cita_'||p_action,p_id::text);
end$$;

commit;
-- Los recordatorios ya encolados se cancelan conservando su historial.
update public.jobs set status='cancelled' where dedupe_key like 'reminder-2-%' and status='pending';
-- Añade el recordatorio de las 07:00 a reservas futuras existentes, sin duplicarlo.
do $$declare a public.appointments;due timestamptz;begin
 for a in select * from public.appointments where status='confirmada' and customer_id is not null loop
  due:=((a.body->>'date')::date+time '07:00')at time zone'America/Hermosillo';
  if due>now() then perform public.jalo_queue('reminder-7am-'||a.id,a.customer_id::text,a.business_id,a.body->>'phone',jsonb_build_object('kind','appointment','name',a.body->>'name','text','Hoy tienes cita en '||(a.body->>'businessName')||' a las '||(a.body->>'time')),due,coalesce((a.body->>'whatsappConsent')::boolean,false),a.id);end if;
 end loop;
end$$;
