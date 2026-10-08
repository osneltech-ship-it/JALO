-- 1. Activa pg_cron y pg_net en Database > Extensions (o ejecuta):
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- 2. En Supabase > Vault crea dos secretos:
-- jalo_app_url = https://TU-PROYECTO.vercel.app  (sin / final)
-- jalo_cron_secret = el MISMO valor que CRON_SECRET en Vercel.
-- 3. Ejecuta esto DESPUÉS de configurar Vault y publicar Vercel.
select cron.schedule('jalo-notificaciones','* * * * *',$$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='jalo_app_url') || '/api/index?action=jobs',
  headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='jalo_cron_secret')),
  body := '{}'::jsonb, timeout_milliseconds := 55000
 );
$$);
-- Para detener: select cron.unschedule('jalo-notificaciones');
-- Supervisar resultados: select * from net._http_response order by created desc limit 20;
-- La ejecución es cada minuto; no garantiza entrega al segundo exacto.
