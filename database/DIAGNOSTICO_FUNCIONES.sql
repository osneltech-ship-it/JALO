-- Solo lectura. Devuelve las funciones requeridas que faltan en este proyecto.
-- Comprueba presencia por nombre. La firma y el comportamiento se verifican con pruebas.
with requeridas(nombre, archivo) as (
  values
    ('jalo_activate_pending_business', 'server/business-workflow.js'),
    ('jalo_ad_campaigns', 'server/ads.js'),
    ('jalo_ad_counts', 'server/ads.js'),
    ('jalo_ad_feed', 'server/ads.js'),
    ('jalo_ad_paid', 'server/ads.js'),
    ('jalo_ad_react', 'server/ads.js'),
    ('jalo_ad_save', 'server/ads.js'),
    ('jalo_ad_thumbnail', 'server/ads.js'),
    ('jalo_ad_view', 'server/ads.js'),
    ('jalo_admin_create_business', 'server/admin.js'),
    ('jalo_appointment_action', 'api/index.js'),
    ('jalo_billing', 'api/index.js, server/business-ledger.js, server/jobs.js'),
    ('jalo_bind_push', 'server/push-action.js'),
    ('jalo_book_multi', 'api/index.js'),
    ('jalo_business_customer_book', 'server/business-tools.js'),
    ('jalo_business_feedback_stats', 'server/client.js, server/feedback.js'),
    ('jalo_business_popularity', 'api/index.js'),
    ('jalo_business_review', 'server/business-workflow.js'),
    ('jalo_business_statement', 'server/business-ledger.js'),
    ('jalo_claim_jobs', 'server/jobs.js'),
    ('jalo_contract_action', 'server/business-lifecycle.js'),
    ('jalo_customer_phone_match', 'server/business-tools.js'),
    ('jalo_deferred_ad_request', 'server/business-ledger.js'),
    ('jalo_device_claim', 'server/device-outbox.js'),
    ('jalo_direct_checkout', 'server/direct-access.js'),
    ('jalo_feedback_action', 'server/feedback.js'),
    ('jalo_feedback_counts', 'server/feedback.js'),
    ('jalo_feedback_react', 'server/feedback.js'),
    ('jalo_manual_whatsapp_seed', 'server/manual-whatsapp.js'),
    ('jalo_manual_whatsapp_v2', 'server/manual-whatsapp.js'),
    ('jalo_notification_inbox', 'server/experience.js'),
    ('jalo_notification_read', 'server/experience.js'),
    ('jalo_queue', 'api/index.js'),
    ('jalo_rating_set', 'server/feedback.js'),
    ('jalo_redeem', 'api/index.js'),
    ('jalo_register_pending_business', 'server/business-workflow.js'),
    ('jalo_review_delete', 'server/business-workflow.js'),
    ('jalo_review_react', 'server/business-workflow.js'),
    ('jalo_review_reaction_counts', 'server/business-workflow.js'),
    ('jalo_review_with_rating', 'server/business-workflow.js'),
    ('jalo_settle', 'api/index.js'),
    ('jalo_transfer_review', 'server/transfer-payments.js'),
    ('jalo_transfer_submit', 'server/transfer-payments.js'),
    ('jalo_username_change', 'server/usernames.js')
)
select r.nombre, r.archivo
from requeridas r
where not exists (
  select 1 from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = r.nombre
)
order by r.nombre;
