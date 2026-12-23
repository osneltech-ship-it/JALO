begin;
create or replace function public.jalo_admin_find_account(p_actor uuid,p_email text)
returns uuid language plpgsql security definer set search_path=public as $$
declare uid uuid;
begin
 if not exists(select 1 from public.admin_control where owner_id=p_actor) then raise exception 'Acceso no autorizado'; end if;
 select id into strict uid from auth.users where lower(email)=lower(trim(p_email));
 return uid;
exception when no_data_found then return null;
end $$;
revoke all on function public.jalo_admin_find_account(uuid,text) from public,anon,authenticated;
grant execute on function public.jalo_admin_find_account(uuid,text) to service_role;

create or replace function public.jalo_admin_create_business_quick_v2(p_actor uuid,p_user uuid,p_business text,p_body jsonb,p_monthly bigint,p_opening bigint,p_existing boolean)
returns text language plpgsql security definer set search_path=public as $$
declare p public.profiles%rowtype;
begin
 if not exists(select 1 from public.admin_control where owner_id=p_actor) or p_actor=p_user then raise exception 'Acceso no autorizado'; end if;
 -- Serializa altas para la misma cuenta; no elimina ni reemplaza perfiles.
 perform 1 from auth.users where id=p_user for update;
 if not found then raise exception 'La cuenta no existe'; end if;
 select * into p from public.profiles where id=p_user for update;
 if found then
   if p.role <> 'cliente' or p.disabled or p.deleted_at is not null then raise exception 'La cuenta no es un cliente activo disponible'; end if;
 elsif p_existing then raise exception 'La cuenta existente no tiene perfil disponible';
 end if;
 if exists(select 1 from public.businesses where owner_id=p_user) then raise exception 'La cuenta ya tiene un negocio vinculado'; end if;
 insert into public.profiles(id,name,phone,role,business_pending,must_change_password)
 values(p_user,p_body->>'name',p_body->>'phone','negocio',false,not p_existing)
 on conflict(id) do update set role='negocio',business_pending=false,
 must_change_password=case when p_existing then profiles.must_change_password else true end,
 name=case when p_existing then profiles.name else excluded.name end,
 phone=case when p_existing then profiles.phone else excluded.phone end
 where profiles.role='cliente' and not profiles.disabled and profiles.deleted_at is null;
 if not found then raise exception 'La cuenta no está disponible'; end if;
 insert into public.businesses(id,owner_id,body,approved,monthly_cents,penalty_cents,annual_cents)
 values(p_business,p_user,p_body||jsonb_build_object('setupPending',true),false,0,5000,p_opening);
 insert into public.business_charges(business_id,kind,amount_cents) values(p_business,'apertura',p_opening);
 update public.business_charges set status='pagado',paid_at=coalesce(paid_at,now()),payment_method='transferencia' where business_id=p_business and kind='apertura';
 if not found then raise exception 'No se registró el cargo de apertura'; end if;
 insert into public.audit(actor_id,action,entity_id,details) values(p_actor,'negocio_creado_por_administrador',p_business,jsonb_build_object('owner',p_user,'existingAccount',p_existing));
 return p_business;
end $$;
revoke all on function public.jalo_admin_create_business_quick_v2(uuid,uuid,text,jsonb,bigint,bigint,boolean) from public,anon,authenticated;
grant execute on function public.jalo_admin_create_business_quick_v2(uuid,uuid,text,jsonb,bigint,bigint,boolean) to service_role;
commit;
