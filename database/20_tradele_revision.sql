-- Sólo lectura. Ejecutar en el editor SQL de Supabase. No muestra nombres de pacientes.
select id,body->>'name' as negocio,body->'staff' as profesionales,
  (select count(*) from public.appointments a where a.business_id=b.id and a.status<>'cancelada' and a.starts_at>now()) as citas_futuras
from public.businesses b where b.deleted_at is null and b.body->>'name' ilike '%tradele%';
select business_id,enabled from public.jalo_tradele_config;
select state,last_error,count(*) as total from public.jalo_tradele_queue group by state,last_error order by state;
select appointment_id,state,attempts,last_error,updated_at,desired->>'date' as fecha,desired->>'time' as hora,
  desired->>'person' as fila
from public.jalo_tradele_queue where state<>'ok' order by updated_at desc limit 50;
