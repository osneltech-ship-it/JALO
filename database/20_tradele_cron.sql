-- Ejecutar una vez, después de publicar Vercel. No sustituye el cron de WhatsApp.
-- Vault: jalo_app_url (https://jalocitas.com, sin barra final) y jalo_cron_secret (= CRON_SECRET de Vercel).
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
begin
 if not exists(select 1 from vault.decrypted_secrets where name='jalo_app_url' and decrypted_secret in ('https://jalocitas.com','https://www.jalocitas.com'))
   or not exists(select 1 from vault.decrypted_secrets where name='jalo_cron_secret' and length(decrypted_secret)>=32) then
   raise exception 'Revisa jalo_app_url y jalo_cron_secret en Vault antes de continuar';
 end if;
end $$;
select cron.schedule('jalo-tradele-sync','* * * * *',$$
 select net.http_post(
   url:=(select decrypted_secret from vault.decrypted_secrets where name='jalo_app_url')||'/api/index?action=tradele-sync',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='jalo_cron_secret')),
   body:='{}'::jsonb,timeout_milliseconds:=55000
 );
$$);
-- Pausar solamente este trabajo: select cron.unschedule('jalo-tradele-sync');
