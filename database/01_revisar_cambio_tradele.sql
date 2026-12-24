-- SOLO LECTURA. No modifica citas, cola, permisos ni configuración.
with negocio as (select 'negocio-38de0e4f-34a3-4a07-8e12-960953f668ea'::text as id)
select
  exists (select 1 from public.jalo_tradele_config c
    where c.business_id=n.id and c.enabled) as tradele_activo,
  (select count(*) from public.jalo_tradele_queue q
    where q.business_id=n.id and q.state is distinct from 'ok') as sin_resolver,
  (select count(*) from public.jalo_tradele_queue q
    where q.business_id=n.id and (q.applied is not null or q.desired is not null)) as referencias_copia,
  (select count(*) from public.appointments a
    where a.business_id=n.id and a.status is distinct from 'cancelada' and a.ends_at>now()) as citas_vigentes
from negocio n;
-- Para el cambio directo se requiere true,0,0,0. Si hay referencias o citas, no borrarlas.
