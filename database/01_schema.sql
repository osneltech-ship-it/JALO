-- Ejecutar una vez en el SQL Editor de un proyecto NUEVO de Supabase.
create extension if not exists btree_gist;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null default '', phone text not null default '',
 role text not null default 'cliente' check(role in ('cliente','negocio','creador')),
 gender text not null default 'Sin especificar', colony text not null default 'Sin especificar',
 invites boolean not null default false, disabled boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.businesses (
 id text primary key, owner_id uuid references public.profiles(id),
 approved boolean not null default false, manual_blocked boolean not null default false,
 opened date not null default (now() at time zone 'America/Hermosillo')::date,
 monthly_cents bigint not null default 49900 check(monthly_cents>=0),
 penalty_cents bigint not null default 5000 check(penalty_cents>=0),
 body jsonb not null, created_at timestamptz not null default now()
);
create table public.appointments (
 id uuid primary key default gen_random_uuid(), business_id text not null references public.businesses(id),
 customer_id uuid references public.profiles(id), visitor_id uuid,
 staff text not null, starts_at timestamptz not null, ends_at timestamptz not null,
 price_cents bigint not null check(price_cents>=0),
 status text not null default 'confirmada' check(status in ('confirmada','cancelada','completada')),
 body jsonb not null, created_at timestamptz not null default now(),
 check(ends_at>starts_at), check(customer_id is not null or visitor_id is not null),
 exclude using gist (business_id with =,staff with =,tstzrange(starts_at,ends_at,'[)') with &&) where(status<>'cancelada')
);
create index appointments_customer on public.appointments(customer_id,created_at desc);
create index appointments_visitor on public.appointments(visitor_id,created_at desc);
create index appointments_business on public.appointments(business_id,created_at desc);
create table public.invoices (
 id text primary key,business_id text not null references public.businesses(id),
 period_start date not null,cutoff date not null,base_cents bigint not null,commission_cents bigint not null,
 booked_cents bigint not null,count integer not null,booking_ids uuid[] not null default '{}',
 penalty_cents bigint not null,late_cents bigint not null default 0,
 status text not null default 'pendiente' check(status in ('pendiente','pagado')),
 reported jsonb,paid_at timestamptz,payment_method text,payment_reference text,
 warned_at timestamptz,penalty_applied boolean not null default false,created_at timestamptz not null default now()
);
create index invoices_business on public.invoices(business_id,cutoff desc);
create table public.loyalty (
 id uuid primary key default gen_random_uuid(), business_id text not null references public.businesses(id),
 customer_key text not null,customer_name text not null,stamps integer not null default 0 check(stamps>=0),
 unique(business_id,customer_key)
);
create table public.favorites (customer_key text not null,business_id text not null references public.businesses(id),primary key(customer_key,business_id));
create table public.sessions (
 id uuid primary key,visitor_id uuid not null,user_id uuid references public.profiles(id),
 gender text not null default 'Sin especificar',colony text not null default 'Sin especificar',
 active_seconds integer not null default 0 check(active_seconds between 0 and 86400),
 started_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.page_views(id uuid primary key default gen_random_uuid(),business_id text not null references public.businesses(id),visitor_id uuid not null,session_id uuid references public.sessions(id),gender text not null default 'Sin especificar',colony text not null default 'Sin especificar',created_at timestamptz not null default now());
create table public.notifications(id uuid primary key default gen_random_uuid(),target_key text not null,business_id text,title text not null,text text not null,created_at timestamptz not null default now());
create table public.push_subscriptions(id uuid primary key default gen_random_uuid(),customer_key text not null,subscription jsonb not null,unique(customer_key,subscription));
create table public.jobs (
 id uuid primary key default gen_random_uuid(),dedupe_key text not null,channel text not null check(channel in ('whatsapp','push')),
 target_key text not null,business_id text,appointment_id uuid references public.appointments(id),
 phone text not null default '',payload jsonb not null,due_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','processing','sent','skipped','failed','uncertain','cancelled')),
 attempts integer not null default 0,lease_until timestamptz,provider_id text,last_error text,created_at timestamptz not null default now(),unique(dedupe_key,channel)
);
create index jobs_due on public.jobs(due_at) where(status='pending');
create table public.audit(id uuid primary key default gen_random_uuid(),actor_id uuid,action text not null,entity_id text,details jsonb not null default '{}',created_at timestamptz not null default now());
create table public.calendar_tokens(user_id uuid primary key references public.profiles(id),tokens jsonb not null,updated_at timestamptz not null default now());
create table public.settings(id integer primary key default 1 check(id=1),monthly_cents bigint not null default 49900,penalty_cents bigint not null default 5000);
insert into public.settings(id)values(1);
-- Sin políticas de acceso directo: el navegador NO puede leer estas tablas.
-- La API comprueba identidad/propiedad y utiliza service_role exclusivamente en servidor.
do $$declare t text;begin foreach t in array array['profiles','businesses','appointments','invoices','loyalty','favorites','sessions','page_views','notifications','push_subscriptions','jobs','audit','calendar_tokens','settings']loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from anon, authenticated',t);execute format('grant all on public.%I to service_role',t);end loop;end$$;
create function public.jalo_queue(p_key text,p_target text,p_business text,p_phone text,p_payload jsonb,p_due timestamptz,p_whatsapp boolean,p_appointment uuid default null)returns void language plpgsql security definer set search_path=public as $$
begin
 if p_whatsapp and length(p_phone)>=11 then insert into jobs(dedupe_key,channel,target_key,business_id,phone,payload,due_at,appointment_id)values(p_key,'whatsapp',p_target,p_business,p_phone,p_payload,p_due,p_appointment)on conflict do nothing;end if;
 insert into jobs(dedupe_key,channel,target_key,business_id,payload,due_at,appointment_id)values(p_key,'push',p_target,p_business,p_payload,p_due,p_appointment)on conflict do nothing;
end$$;
create function public.jalo_billing()returns void language plpgsql security definer set search_path=public as $$
declare b businesses; inv invoices; cutoff_date date; start_date date; n int;today_date date:=(now()at time zone'America/Hermosillo')::date;tot bigint;ct int;ids uuid[];msg text;target text;
begin
 -- Un solo procesador de cobranza por transacción.
 perform pg_advisory_xact_lock(6218401);
 for b in select * from businesses where approved loop
  n:=1;loop
   -- Siempre se calcula desde el día original; 31 enero -> 28 febrero -> 31 marzo.
   cutoff_date:=(b.opened+(n||' months')::interval)::date;
   exit when cutoff_date>today_date;
   start_date:=(b.opened+((n-1)||' months')::interval)::date;
   if not exists(select 1 from invoices where id=b.id||'-'||cutoff_date)then
    select coalesce(sum(price_cents),0),count(*),coalesce(array_agg(id),'{}') into tot,ct,ids from appointments where business_id=b.id and (created_at at time zone'America/Hermosillo')::date>=start_date and(created_at at time zone'America/Hermosillo')::date<cutoff_date;
    insert into invoices(id,business_id,period_start,cutoff,base_cents,commission_cents,booked_cents,count,booking_ids,penalty_cents)values(b.id||'-'||cutoff_date,b.id,start_date,cutoff_date,b.monthly_cents,round(tot::numeric*.01),tot,ct,ids,b.penalty_cents);
    target:=coalesce(b.owner_id::text,'creador');msg:='Estado de cuenta con corte '||cutoff_date||'. Mensualidad y comisión 1%: $'||((b.monthly_cents+round(tot::numeric*.01))/100)::text||' MXN.';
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
end$$;
create function public.jalo_book(p_business text,p_service int,p_staff text,p_date date,p_time time,p_name text,p_phone text,p_notes text,p_customer uuid,p_visitor uuid,p_consent boolean,p_gender text default'Sin especificar',p_colony text default'Sin especificar')returns jsonb language plpgsql security definer set search_path=public as $$
declare b businesses;s jsonb;a appointments;start_time timestamptz;finish_time timestamptz;duration int;target text;payload jsonb;due timestamptz;hours int;kind text;body_value jsonb;
begin
 perform jalo_billing();select * into b from businesses where id=p_business for share;
 if b.id is null or not b.approved or b.manual_blocked or exists(select 1 from invoices where business_id=p_business and status<>'pagado' and cutoff+12<=(now()at time zone'America/Hermosillo')::date)then raise exception 'Negocio no disponible';end if;
 if not ((b.body->'staff') ? p_staff) then raise exception 'Profesional inválido';end if;
 s:=b.body->'services'->p_service;if s is null then raise exception 'Servicio inválido';end if;
 duration:=(s->>'duration')::int;start_time:=(p_date+p_time)at time zone'America/Hermosillo';finish_time:=start_time+make_interval(mins=>duration);
 if start_time<=now()or p_date>(now()at time zone'America/Hermosillo')::date+365 then raise exception 'Fecha fuera del período permitido';end if;
 if not ((b.body->'hours'->'days') @> to_jsonb(array[extract(dow from p_date)::int]))or p_time<(b.body->'hours'->>'open')::time or (finish_time at time zone'America/Hermosillo')::date<>p_date or (finish_time at time zone'America/Hermosillo')::time>(b.body->'hours'->>'close')::time then raise exception 'Fuera del horario del negocio';end if;
 target:=coalesce(p_customer::text,p_visitor::text);
 if (select count(*)from appointments where coalesce(customer_id::text,visitor_id::text)=target and created_at>now()-interval'1 hour')>=10 then raise exception 'Demasiadas reservas recientes';end if;
 body_value:=jsonb_build_object('business',p_business,'businessName',b.body->>'name','service',s->>'name','duration',duration,'price',(s->>'price')::numeric,'date',p_date,'time',to_char(p_time,'HH24:MI'),'staff',p_staff,'name',p_name,'phone',p_phone,'notes',p_notes,'whatsappConsent',p_consent,'gender',p_gender,'colony',p_colony,'customerKey',target);
 insert into appointments(business_id,customer_id,visitor_id,staff,starts_at,ends_at,price_cents,body)values(p_business,p_customer,case when p_customer is null then p_visitor end,p_staff,start_time,finish_time,round((s->>'price')::numeric*100),body_value)returning * into a;
 payload:=jsonb_build_object('kind','appointment','name',p_name,'text',(s->>'name')||' en '||(b.body->>'name')||', '||p_date||' a las '||to_char(p_time,'HH24:MI')||'. Pago en efectivo: $'||(s->>'price')||' MXN.');
 insert into notifications(target_key,business_id,title,text)values(target,p_business,'Cita confirmada',payload->>'text');
 perform jalo_queue('confirmation-'||a.id,target,p_business,p_phone,payload,now(),p_consent,a.id);
 foreach hours in array array[72,24,2]loop
  due:=start_time-make_interval(hours=>hours);if due>now()then perform jalo_queue('reminder-'||hours||'-'||a.id,target,p_business,p_phone,payload||jsonb_build_object('text','Recordatorio: '||(payload->>'text')),due,p_consent,a.id);end if;
 end loop;
 if b.owner_id is not null then
  insert into notifications(target_key,business_id,title,text)values(b.owner_id::text,p_business,'Nueva cita',p_name||': '||(payload->>'text'));
  perform jalo_queue('business-new-'||a.id,b.owner_id::text,p_business,b.body->>'phone',payload||jsonb_build_object('name',b.body->>'name','text','Nueva cita de '||p_name||': '||(payload->>'text')),now(),coalesce((b.body->>'whatsappConsent')::boolean,false),a.id);
 end if;
 return a.body||jsonb_build_object('id',a.id,'status',a.status,'createdAt',a.created_at);
end$$;
create function public.jalo_appointment_action(p_id uuid,p_action text,p_actor uuid,p_visitor uuid)returns void language plpgsql security definer set search_path=public as $$
declare a appointments;b businesses;r text;k text;
begin
 select * into a from appointments where id=p_id for update;if a.id is null then raise exception 'Cita no encontrada';end if;select * into b from businesses where id=a.business_id;select role into r from profiles where id=p_actor and not disabled;
 if not(coalesce(r='creador',false)or coalesce(b.owner_id=p_actor,false)or(p_action='cancelar'and(coalesce(a.customer_id=p_actor,false)or(a.customer_id is null and a.visitor_id=p_visitor))))then raise exception 'No autorizado';end if;
 if a.status<>'confirmada'then raise exception 'La cita ya fue procesada';end if;
 if p_action='cancelar'then update appointments set status='cancelada'where id=p_id;update jobs set status='cancelled'where appointment_id=p_id and status='pending';
 elsif p_action='completar'then update appointments set status='completada'where id=p_id;update jobs set status='cancelled'where appointment_id=p_id and status='pending';
  if coalesce(b.body->>'reward','')<>''then k:=coalesce(a.customer_id::text,a.visitor_id::text);insert into loyalty(business_id,customer_key,customer_name,stamps)values(b.id,k,a.body->>'name',1)on conflict(business_id,customer_key)do update set stamps=loyalty.stamps+1;end if;
 else raise exception 'Acción inválida';end if;
 insert into audit(actor_id,action,entity_id)values(p_actor,'cita_'||p_action,p_id::text);
end$$;
create function public.jalo_redeem(p_business text,p_customer text,p_actor uuid)returns void language plpgsql security definer set search_path=public as $$
declare b businesses;l loyalty;r text;goal int;
begin select * into b from businesses where id=p_business;select role into r from profiles where id=p_actor and not disabled;
 if not(coalesce(r='creador',false)or coalesce(b.owner_id=p_actor,false))then raise exception 'No autorizado';end if;
 goal:=(b.body->>'goal')::int;if coalesce(b.body->>'reward','')=''then raise exception 'Sin programa de fidelidad';end if;
 select * into l from loyalty where business_id=p_business and customer_key=p_customer for update;if l.id is null or l.stamps<goal then raise exception 'Sellos insuficientes';end if;
 update loyalty set stamps=stamps-goal where id=l.id;insert into audit(actor_id,action,entity_id,details)values(p_actor,'canje',p_business,jsonb_build_object('customer',p_customer,'stamps',goal));end$$;
create function public.jalo_settle(p_invoice text,p_actor uuid,p_method text,p_reference text)returns void language plpgsql security definer set search_path=public as $$
declare i invoices;b businesses;
begin
 if not exists(select 1 from profiles where id=p_actor and role='creador'and not disabled)then raise exception 'No autorizado';end if;
 select * into i from invoices where id=p_invoice for update;if i.id is null or i.status='pagado'then raise exception 'Estado de cuenta ya procesado';end if;
 update invoices set status='pagado',paid_at=now(),payment_method=p_method,payment_reference=p_reference where id=i.id;
 select * into b from businesses where id=i.business_id;
 insert into notifications(target_key,business_id,title,text)values(coalesce(b.owner_id::text,'creador'),b.id,'Pago validado','Pago registrado. Tu negocio se reactiva si no tiene otros saldos suspendidos ni una suspensión manual.');
 insert into audit(actor_id,action,entity_id,details)values(p_actor,'pago_validado',i.id,jsonb_build_object('method',p_method,'reference',p_reference,'cents',i.base_cents+i.commission_cents+i.late_cents));
end$$;
create function public.jalo_claim_jobs(p_limit int default 20)returns setof jobs language plpgsql security definer set search_path=public as $$
begin
 -- Un envío interrumpido no se reintenta a ciegas: evita duplicados de proveedor.
 update jobs set status='uncertain',last_error='Proceso interrumpido; revisar antes de reenviar'where status='processing'and lease_until<now();
 return query update jobs set status='processing',lease_until=now()+interval'10 minutes',attempts=attempts+1 where id in(select id from jobs where status='pending'and due_at<=now()order by due_at for update skip locked limit least(p_limit,50))returning *;
end$$;
-- RPC internas: únicamente service_role. Nunca ejecutables por un cliente.
do $$declare r record;begin for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname like'jalo_%'loop execute 'revoke all on function '||r.sig||' from public, anon, authenticated';execute 'grant execute on function '||r.sig||' to service_role';end loop;end$$;
-- Imágenes públicas y comprobantes privados. No se concede escritura directa a navegadores.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)values('jalo-assets','jalo-assets',true,1048576,array['image/png','image/jpeg','image/webp']),('jalo-receipts','jalo-receipts',false,1048576,array['image/png','image/jpeg','image/webp']);
create table public.calendar_links(appointment_id uuid not null references public.appointments(id),user_id uuid not null references public.profiles(id),event_id text not null,primary key(appointment_id,user_id));
alter table public.calendar_links enable row level security;
revoke all on public.calendar_links from anon,authenticated;
grant all on public.calendar_links to service_role;
