begin;
-- Reutiliza la cola Web Push instalada previamente; no toca WhatsApp.
alter table public.notifications add column if not exists device_silent boolean not null default false;
alter table public.device_outbox add column if not exists appointment_id uuid;
-- Los avisos anteriores siguen visibles en la bandeja, pero no se duplican en el teléfono.
create or replace function public.jalo_silence_legacy_booking_push() returns trigger language plpgsql set search_path=public as $$
begin
 if new.title in ('Nueva cita','Anticipo pendiente') and exists(select 1 from businesses b where b.id=new.business_id and b.owner_id::text=new.target_key) then new.device_silent=true; end if;
 return new;
end $$;
drop trigger if exists jalo_silence_legacy_booking_push on public.notifications;
create trigger jalo_silence_legacy_booking_push before insert on public.notifications for each row execute function public.jalo_silence_legacy_booking_push();
create or replace function public.jalo_business_booking_push() returns trigger language plpgsql security definer set search_path=public as $$
declare owner_key text; notice_id uuid; heading text; msg text;
begin
 if tg_op='INSERT' then
  if new.status<>'confirmada' then return new; end if;
 elsif not (old.status='anticipo' and new.status='revision') then return new;
 end if;
 select owner_id::text into owner_key from businesses where id=new.business_id;
 if owner_key is null then return new; end if;
 heading:=case when new.status='revision' then 'Nueva reserva · anticipo por revisar' else 'Nueva reservación' end;
 msg:=left(coalesce(nullif(new.body->>'name',''),'Cliente'),80)||' · '||to_char(new.starts_at at time zone 'America/Hermosillo','DD/MM/YYYY HH24:MI');
 insert into notifications(target_key,business_id,title,text,device_silent) values(owner_key,new.business_id,heading,msg,false) returning id into notice_id;
 -- Si el trigger existente ya creó la fila, solo añadimos el enlace exacto.
 update device_outbox set appointment_id=new.id where notification_id=notice_id;
 if not found then
  insert into device_outbox(notification_id,target_key,title,body,status,due_at,appointment_id) values(notice_id,owner_key,heading,msg,'pending',now(),new.id);
 end if;
 return new;
end $$;
drop trigger if exists jalo_business_booking_push on public.appointments;
create trigger jalo_business_booking_push after insert or update of status on public.appointments for each row execute function public.jalo_business_booking_push();
revoke all on function public.jalo_business_booking_push(),public.jalo_silence_legacy_booking_push() from public,anon,authenticated;
commit;
