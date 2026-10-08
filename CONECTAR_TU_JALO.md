# Conectar JALO 1.2

Proyecto: https://github.com/osneltech-ship-it/JALO
Aplicación: https://jalo-sigma.vercel.app
Administrador autorizado: osneltech@gmail.com

## 1. Actualiza primero el código

Copia el contenido de JALO del ZIP sobre tu carpeta actual, conservando `.git` y cualquier `.env.local`. En su terminal:

```bash
npm install
npm test
npm run build
git add .
git commit -m "JALO: conectar claves actuales de Supabase"
git push
```

Espera a que Vercel termine el nuevo despliegue. Este paquete mantiene compatibilidad con claves antiguas y admite `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY`.

## 2. Crea el esquema en el proyecto Supabase nuevo

Abre SQL Editor, New query. Copia todo `database/01_schema.sql` y pulsa Run. Hazlo una sola vez sobre tu proyecto nuevo. Si aparece un error, conserva su texto y corrígelo antes de seguir; no borres tablas como solución.

## 3. Configura Vercel

En el proyecto conectado a este repositorio: Settings, Environment Variables. Añade para Production:

| Nombre | Valor |
|---|---|
| SUPABASE_URL | URL del proyecto Supabase, sin barra final |
| SUPABASE_PUBLISHABLE_KEY | Clave Publishable de Supabase, comienza por sb_publishable_ |
| SUPABASE_SECRET_KEY | Clave Secret de Supabase, comienza por sb_secret_ |
| ADMIN_EMAILS | osneltech@gmail.com |
| APP_URL | https://jalo-sigma.vercel.app |
| COOKIE_SECRET | Secreto aleatorio propio, mínimo 32 caracteres |
| CRON_SECRET | Otro secreto aleatorio, distinto al anterior |

Supabase: busca la URL del proyecto en Connect o Data API y las claves en Settings, API Keys. Las claves privadas se introducen solo en Vercel y en tu `.env.local` si pruebas localmente. No se pegan en conversaciones, archivos públicos ni GitHub.

Para generar los dos secretos, ejecuta dos veces este comando en tu terminal y usa un resultado diferente para cada variable:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Después de guardar las variables, abre Deployments y haz Redeploy del último despliegue de producción. No pongas valores con comillas alrededor.

## 4. Configura el acceso y el correo

Supabase, Authentication, URL Configuration:

- Site URL: https://jalo-sigma.vercel.app
- Redirect URLs: https://jalo-sigma.vercel.app y https://jalo-sigma.vercel.app/**
- Añade http://localhost:5173 y http://localhost:5173/** solo si usarás el desarrollo local.

Mantén habilitada la confirmación del correo. Para registrar clientes reales, configura Custom SMTP con un proveedor de correo y un remitente verificado. El correo predeterminado de Supabase tiene restricciones; no es una solución de envío público para esta plataforma. No desactives la confirmación para ocultar un problema de entrega.

## 5. Comprueba la conexión y tu acceso

Abre https://jalo-sigma.vercel.app/api/index?action=config. Debe mostrar mode: connected. Esta respuesta solo comprueba que existen las variables básicas; no prueba que las claves ni el esquema funcionen. Después abre JALO, crea una cuenta de cliente con osneltech@gmail.com, confirma el correo e inicia sesión. La API la convertirá en administrador porque el correo verificado coincide con ADMIN_EMAILS.

Crea después otra cuenta para el primer negocio, verifica su correo, registra el negocio y apruébalo desde administración. Configura servicios, precios, duración, profesionales, horarios, imágenes, dirección, coordenadas y fidelidad. Ajusta la mensualidad y penalización antes de cobrar: los valores iniciales de $499 y $50 necesitan tu aprobación comercial.

## 6. Activa las tareas automáticas

En Supabase Vault crea `jalo_app_url` con https://jalo-sigma.vercel.app y `jalo_cron_secret` con el mismo CRON_SECRET de Vercel. Después ejecuta `database/02_cron.sql`. Revisa los resultados de las solicitudes programadas. Esto procesa cobros, estados y recordatorios pendientes aunque no haya un navegador abierto.

## 7. Completa las integraciones

Sigue README.md para configurar por separado:

- SMTP: correo real de alta y recuperación.
- Push: `npm run vapid`, guardar las dos claves en Vercel y establecer VAPID_SUBJECT. Redeploy y suscribir el dispositivo desde JALO.
- Meta WhatsApp: número comercial, token vigente, secreto de aplicación, webhook verificado y plantillas aprobadas con los parámetros que usa server/jobs.js. No uses el número de prueba para prometer envíos a todos los clientes.
- Google Calendar: cliente OAuth, secreto, audiencia autorizada y callback https://jalo-sigma.vercel.app/api/index?action=google-callback. Cada usuario conecta su calendario. iPhone puede importar .ics; eso no equivale a una sincronización bidireccional con iCloud.

## 8. Verificación antes de anunciar el lanzamiento

Comprueba en producción con dos cuentas y dos dispositivos: aislamiento de los negocios, publicación, subida de imágenes, reserva de invitado y de cuenta, conflicto de horario, cancelación, completado, sello único, canje, reporte de transferencia, solicitud de efectivo, validación del administrador, comprobante, corte, aviso, suspensión, bloqueo del enlace y reactivación. Verifica recepción real de correos y recordatorios y revisa errores del cron. Los recordatorios cuya fecha ya pasó al reservar no se envían retrospectivamente.

La cercanía se consulta con permiso y la PWA abierta. No hay geofencing garantizado con la app cerrada. El comprobante de JALO es un estado de cuenta; este proyecto no incluye timbrado fiscal CFDI. La plataforma no está validada integralmente hasta completar las pruebas con los servicios reales.
