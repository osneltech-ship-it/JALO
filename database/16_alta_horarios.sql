begin;
-- Reutiliza el alta vigente y registra el pago confirmado por el creador.
create or replace function public.jalo_admin_create_business_quick(p_actor uuid,p_user uuid,p_business text,p_body jsonb,p_monthly bigint,p_opening bigint)
returns text language plpgsql security definer set search_path=public as $$
begin
 if not exists(select 1 from admin_control where owner_id=p_actor) then raise exception 'Acceso no autorizado'; end if;
 perform public.jalo_admin_create_business(p_actor,p_user,p_business,p_body,p_monthly,p_opening);
 update public.business_charges set status='pagado',paid_at=coalesce(paid_at,now()),payment_method='transferencia' where business_id=p_business and kind='apertura';
 if not found then raise exception 'No se registró el cargo de apertura'; end if;
 update public.businesses set approved=false,body=body||jsonb_build_object('setupPending',true) where id=p_business;
 return p_business;
end $$;
revoke all on function public.jalo_admin_create_business_quick(uuid,uuid,text,jsonb,bigint,bigint) from public,anon,authenticated;
grant execute on function public.jalo_admin_create_business_quick(uuid,uuid,text,jsonb,bigint,bigint) to service_role;
-- Defensa común a reservas normales, rápidas, anticipos, altas manuales y ediciones.
create or replace function public.jalo_check_split_hours() returns trigger language plpgsql set search_path=public as $$
declare h jsonb; d text; st timestamp; en timestamp;
begin
 if new.status not in ('confirmada','anticipo','revision') then return new; end if;
 if tg_op='UPDATE' then
  if (new.business_id,new.starts_at,new.ends_at,new.staff) is not distinct from (old.business_id,old.starts_at,old.ends_at,old.staff) then return new; end if;
 end if;
 select body->'hours' into h from public.businesses where id=new.business_id for share;
 st:=new.starts_at at time zone 'America/Hermosillo'; en:=new.ends_at at time zone 'America/Hermosillo';
 d:=extract(dow from st)::int::text;
 if h->'weekly' is null then return new; end if;
 h:=h->'weekly'->d;
 if h is null or coalesce((h->>'closed')::boolean,true) or st::date<>en::date or st::time<(h->>'open')::time or en::time>(h->>'close')::time then raise exception 'Horario fuera de atención'; end if;
 if h->>'breakStart' is not null and st::time<(h->>'breakEnd')::time and en::time>(h->>'breakStart')::time then raise exception 'La cita coincide con la pausa del negocio'; end if;
 return new;
end $$;
drop trigger if exists jalo_check_split_hours on public.appointments;
create trigger jalo_check_split_hours before insert or update of business_id,starts_at,ends_at,staff on public.appointments for each row execute function public.jalo_check_split_hours();
revoke all on function public.jalo_check_split_hours() from public,anon,authenticated;
commit;
