-- Sólo corrige el mapeo de nombres de TRADELE. No activa, borra ni modifica citas.
-- Ejecutar después de database/20_tradele.sql. No volver a desplegar el SQL anterior.
begin;
do $$
begin
  if to_regprocedure('public.jalo_tradele_person(text)') is null
     or to_regclass('public.jalo_tradele_config') is null then
    raise exception 'Primero comprueba que se instaló 20_tradele.sql en este proyecto';
  end if;
end $$;
create or replace function public.jalo_tradele_person(p text) returns integer
language sql immutable set search_path=pg_catalog as $$
  select case translate(lower(btrim(regexp_replace(p,'[[:space:]]+',' ','g'))),'áéíóúü','aeiouu')
    when 'edga' then 0 when 'edgar' then 0 when 'edgar gamez' then 0
    when 'dulce' then 1 when 'dulce millan' then 1
    when 'manuel' then 2 when 'manuel lopez' then 2
    else -1 end
$$;
revoke all on function public.jalo_tradele_person(text) from public,anon,authenticated;
do $$
begin
  if public.jalo_tradele_person('Edgar Gámez')<>0
     or public.jalo_tradele_person('Dulce Millan')<>1
     or public.jalo_tradele_person('Manuel López')<>2
     or public.jalo_tradele_person('Edgar García')<>-1 then
    raise exception 'La validación de los nombres no coincidió. Se conservará la función anterior.';
  end if;
end $$;
commit;
-- Sólo lectura: comprueba que las tres filas corresponden a las personas reales.
select b.id as negocio, s.nombre as profesional, public.jalo_tradele_person(s.nombre) as fila,
       coalesce(c.enabled,false) as activo
from public.businesses b
cross join lateral jsonb_array_elements_text(b.body->'staff') as s(nombre)
left join public.jalo_tradele_config c on c.business_id=b.id
where b.deleted_at is null and b.body->>'name' ilike '%tradele%'
order by b.id,fila;
