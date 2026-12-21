# JALO · Anticipos por transferencia — candidato a pruebas

Base: JALO(8).zip. Parche de archivos, no reemplaza el repositorio completo.

1. Haz copia de seguridad de Git y Supabase. Mantén WA_DEPOSITS_ENABLED=false.
2. Ejecuta database/14_anticipos.sql en SQL Editor. Es transaccional; si falla, detente.
3. Extrae este ZIP en ~/JALO. Revisa git diff y git status. Sube únicamente los archivos del parche. No cambies Baileys ni las claves de sesión.
4. Espera despliegues de Vercel y Northflank. En el resumen del negocio aparece Configurar anticipos. Activa únicamente un negocio de prueba, registra datos bancarios y número WhatsApp del negocio.
5. En Northflank configura WA_DEPOSITS_ENABLED=true después de validar SQL y despliegue. Mantén las variables anteriores. Para piloto usa WA_ALLOW_ALL=false y WA_TEST_PHONE igual al número del negocio de prueba (para comprobar mensaje al cliente, su número debe coincidir también o hacer una prueba separada). No habilites envíos generales nuevos hasta validar.
6. Reserva un servicio de $210 al 30%: debe pedir $70. Comprueba que el horario se bloquea y que otra cuenta no puede reservarlo. Adjunta JPG/PNG de hasta 1 MB. Debe quedar en revisión, sin confirmación previa. Verifica WhatsApp del negocio y abre el comprobante desde la agenda. Confirma el abono real; verifica aviso al cliente. Prueba rechazo y vencimiento de 15 minutos, reinicio sin duplicados y negocio sin anticipos.

Limitaciones: no se ha ejecutado SQL en Supabase ni probado navegador/WhatsApp real. No es una liberación certificada. PDF no admitido; rechazo cancela y requiere nueva reserva, sin reenvío de comprobante ni motivo personalizado. No se implementa devolución automática, edición de cita pendiente, ni sincronización de calendario al aprobar. La protección SQL puede bloquear creación manual de citas con cliente asociado en negocios con anticipos; probar antes de habilitar. El vencimiento se procesa al consultar agenda/reservar o por worker habilitado, no por cron independiente. Si se paga después del vencimiento, contactar al negocio; no repetir transferencia. El enlace de WhatsApp requiere sesión y puede necesitar abrir la agenda manualmente tras iniciar sesión. No se implementó retención automática de comprobantes ni recuperación de envíos inciertos; revisar manualmente. El worker conserva las bajas. La cola de anticipos en piloto puede quedar detrás de otros destinatarios. No se garantiza entrega de WhatsApp no oficial.

Para pausar: WA_DEPOSITS_ENABLED=false y desactivar anticipos en cada negocio. No revertir el SQL eliminando tablas con pagos pendientes. Mantener revisión manual de los existentes.
