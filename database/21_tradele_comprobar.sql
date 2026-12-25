-- SOLO LECTURA. Ejecutar en el SQL Editor de Supabase. No hay datos de pacientes.
with t as (select 'negocio-38de0e4f-34a3-4a07-8e12-960953f668ea'::text id),
q as (select q.* from public.jalo_tradele_queue q join t on q.business_id=t.id)
select
  exists (select 1 from public.jalo_tradele_config c where c.enabled and c.business_id=t.id) as tradele_activo,
  exists (select 1 from cron.job j where j.jobname='jalo-tradele-sync' and j.active) as cron_activo,
  (select count(*) from q where state<>'ok') as sin_resolver,
  (select count(*) from q where (applied is not null or desired is not null)
    and (applied->>'fileId') is distinct from '1Gmb9J3ikEVa4sIGVB_wgvPTmpVGs9Hru') as referencias_anteriores,
  (select count(*) from public.appointments a where a.business_id=t.id and a.status<>'cancelada'
    and a.ends_at>now() and not exists(select 1 from q where q.appointment_id=a.id and q.applied->>'fileId'='1Gmb9J3ikEVa4sIGVB_wgvPTmpVGs9Hru')) as citas_sin_vinculo,
  (select count(*) from q where state='ok' and applied->>'fileId'='1Gmb9J3ikEVa4sIGVB_wgvPTmpVGs9Hru') as citas_en_original
from t;
-- Antes de publicar: true,true,0,0,0,0. No borrar filas para conseguir ese resultado.
-- Después de publicar: citas_en_original puede aumentar. Si hay pendientes esperar y revisar.
