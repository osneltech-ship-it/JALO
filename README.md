# JALO · Navojoa

PWA de negocios, citas y fidelidad, preparada para VS Code, GitHub y Vercel. Usa el logo original proporcionado en `public/logo-jalo.png`; el icono de instalación usa una J legible a tamaño pequeño.

## 1. Abrir y probar en tu Chromebook

1. Descomprime `JALO-proyecto-completo.zip` dentro de tu carpeta Linux, por ejemplo `~/JALO`.
2. En VS Code: **Archivo → Abrir carpeta → JALO**. Debes ver `package.json` en la raíz. No abras solamente `public/` o `dist/`.
3. Abre **Terminal → Nueva terminal** y ejecuta:

```bash
npm install
npm run dev
```

4. Abre **http://localhost:5173**. Para detener el servidor: `Ctrl+C`.
5. Abre JALO. Sin variables de entorno verás la interfaz oficial con catálogo vacío. No se crean cuentas, reservas ni pagos locales. Las vistas privadas se habilitan después de conectar la base de datos y autenticar una cuenta autorizada.

Requisito: Node 20.19 o posterior. `node -v` muestra tu versión. Si tu versión no admite `--env-file-if-exists`, actualiza Node antes de activar el servidor conectado.

## 2. Subir a GitHub

En la terminal, estando dentro de **JALO**:

```bash
git init
git add .
git commit -m "Crear JALO"
git branch -M main
```

En GitHub crea un repositorio vacío llamado **jalo**. No añadas README ni `.gitignore`, porque ya están incluidos. Sustituye `TU_USUARIO` por tu nombre de GitHub:

```bash
git remote add origin https://github.com/TU_USUARIO/jalo.git
git push -u origin main
```

Si GitHub solicita autenticación, usa GitHub CLI (`gh auth login`) o el mecanismo de credenciales de Git. Una contraseña normal de GitHub no funciona como token de Git.

## 3. Publicar en Vercel

1. En Vercel: **Add New → Project → Import Git Repository → jalo**.
2. Framework: **Other**.
3. Root Directory: la carpeta que contiene `package.json`.
4. Build Command: `npm run build`.
5. Output Directory: `dist`.
6. Install Command: `npm install`.
7. Pulsa **Deploy**.

`vercel.json` ya contiene la configuración. Las funciones del servidor están en `api/`; no subas solamente `dist/`, porque perderías el backend. Para usar el sitio como catálogo público revisa que Deployment Protection no esté limitando el acceso de visitantes.

Cada `git push` a `main` generará una nueva publicación si conectaste el repositorio a Vercel. Para cambios:

```bash
git add .
git commit -m "Actualizar JALO"
git push
```

## 4. Activar cuentas y datos compartidos

Esta versión no incluye negocios ficticios ni selector de roles. Los permisos proceden de la sesión verificada por el servidor. Ningún dato local de versiones anteriores se importa a producción.

1. Crea un proyecto nuevo en Supabase.
2. Abre **SQL Editor**, pega y ejecuta todo `database/01_schema.sql` **una sola vez**. Crea tablas, reglas, funciones de reserva, estados de cuenta y buckets de imágenes.
3. En Supabase obtiene la **Project URL**, la clave pública **Publishable** y la clave **Secret**. `Secret` es un secreto: jamás va en `public/`, en código del navegador ni en GitHub.
4. Copia `.env.example` a `.env.local` para probar localmente:

```bash
cp .env.example .env.local
```

5. Completa las siguientes variables en `.env.local`. En Vercel añádelas también en **Settings → Environment Variables**:

| Variable | Qué colocar |
|---|---|
| `SUPABASE_URL` | URL del proyecto Supabase, sin barra final |
| `SUPABASE_PUBLISHABLE_KEY` | Clave pública sb_publishable_ del proyecto |
| `SUPABASE_SECRET_KEY` | Clave secreta sb_secret_ del proyecto |
| `ADMIN_EMAILS` | Tu correo; si hay más administradores, sepáralos por coma |
| `APP_URL` | URL pública de Vercel, sin barra final; local: `http://localhost:5173` |
| `COOKIE_SECRET` | Secreto aleatorio largo, mínimo 32 caracteres |
| `CRON_SECRET` | Otro secreto aleatorio para el programador |

Genera cada secreto por separado con:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

6. En Supabase **Authentication → URL Configuration** pon la URL pública como **Site URL** y añade `http://localhost:5173` y tu dominio Vercel a las Redirect URLs autorizadas. Mantén la confirmación de correo activada.
7. Configura un proveedor SMTP propio en Supabase para correo de registro y recuperación cuando pases a uso real. El correo de pruebas del proveedor tiene límites.
8. Reinicia `npm run dev` después de cambiar `.env.local`, o haz **Redeploy** en Vercel después de añadir variables.
9. Crea tu cuenta con el correo de `ADMIN_EMAILS`, confirma el correo e inicia sesión. La API te asignará **Creador** a partir del correo verificado; no basta con escribir un rol en el navegador.
10. El negocio crea su cuenta, confirma el correo y registra su propio negocio. Tú lo apruebas desde **Creador → Negocios → Editar → Aprobado y publicable**. También puedes asignar un negocio creado por ti a una cuenta ya registrada.

El modo conectado elimina el selector libre de roles. El servidor valida permisos y la base de datos impide reservas que se solapen para el mismo profesional. Los visitantes pueden explorar y reservar sin una cuenta; sus reservas se vinculan a una cookie firmada. Si borran esa cookie, no recuperan automáticamente las reservas de invitado. Una cuenta permite conservar reservas entre dispositivos.

## 5. Mensualidades y cobranza

- Tarifa inicial **de ejemplo**: $499 MXN al mes; penalización fija de ejemplo: $50 MXN. Cámbialas antes de ofrecer el servicio.
- Comisión: **1% del precio del servicio de cada cita agendada**, con redondeo a centavos sobre el total del período. Una cita cancelada sigue contando, conforme a la regla solicitada. Si deseas excluir cancelaciones, se debe cambiar esa política explícitamente.
- El primer corte es un mes después de la fecha de apertura. Si la apertura fue el 31, en meses cortos el corte es el último día; el siguiente mes vuelve al día original.
- El período cobra las citas por **fecha de creación**, no por fecha de atención.
- Al corte se emite el estado de cuenta y se prepara la notificación.
- Día **+10**: aviso de deuda en la app y WhatsApp, si hay consentimiento y proveedor configurado.
- Día **+12**: catálogo y enlace quedan bloqueados; se aplica la penalización una sola vez.
- Una transferencia reportada o una solicitud de efectivo **no** marca el saldo como pagado.
- Solo **Creador** puede confirmar el cobro completo. El negocio se reactiva si no queda otra deuda suspendida ni suspensión manual.
- El comprobante adjunto se guarda en un bucket privado; solo el titular autorizado o el creador obtiene un enlace temporal.
- Los estados de cuenta se pueden imprimir o guardar como PDF. Son comprobantes internos; **no son CFDI**.
- Los importes ya emitidos no cambian al modificar una tarifa. Con facturación ya emitida se conserva el ancla de apertura para evitar períodos duplicados.

## 6. WhatsApp automático

Se utiliza **WhatsApp Business Platform / Cloud API**, no automatización de una sesión personal de WhatsApp Web. El negocio puede recibir los avisos en un número personal de WhatsApp; el número remitente de la plataforma debe estar habilitado por Meta.

1. Crea/configura tu aplicación en Meta y habilita WhatsApp Business.
2. Obtén un token con vigencia y permisos adecuados, Phone Number ID y una versión soportada de Graph API.
3. Crea y consigue aprobación de tres plantillas: `jalo_cita`, `jalo_cobranza`, `jalo_invitacion`, en el idioma que configures.
4. Cada plantilla debe tener **tres parámetros de texto de cuerpo**: nombre, mensaje de detalle y URL de JALO. El nombre, idioma y parámetros deben coincidir exactamente con la plantilla aprobada. Meta decide la categoría y aprobación; si rechaza una plantilla genérica, usa el diseño permitido por Meta y adapta el payload en `server/jobs.js`.
5. Añade a Vercel las variables `WHATSAPP_*` indicadas en `.env.example`.
6. Configura opcionalmente el webhook de Meta: `https://TU-DOMINIO/api/webhook`, con `WHATSAPP_VERIFY_TOKEN` y `WHATSAPP_APP_SECRET`. Se verifica la firma con el cuerpo original. Los eventos de entrega actualizan el error del envío; “enviado al proveedor” no equivale a “leído”.
7. Activa el programador del apartado siguiente.

Los clientes deben aceptar los recordatorios al reservar. El negocio debe aceptar avisos de citas y cobranza al editar su perfil. La cola crea la confirmación inmediata y los avisos de 72, 24 y 2 horas antes; omite los plazos ya pasados. “Inmediata” significa disponible en la siguiente ejecución del programador, no entrega instantánea garantizada. Cancelar o completar una cita cancela los envíos aún pendientes. Un envío que ya estaba en curso podría haber sido aceptado por el proveedor.

Un fallo con respuesta incierta se marca **Revisar entrega** para evitar reenviar a ciegas. No se garantiza entrega exactamente una vez ante una caída entre el proveedor y la base de datos. Revisa los registros antes de reenviar manualmente. Las tarifas y límites de Meta dependen de la cuenta y del servicio.

## 7. Programador: trabaja con la app cerrada

No dependemos de que un usuario abra la PWA. Usa **Supabase Cron** para llamar al servidor cada minuto:

1. Activa `pg_cron` y `pg_net` en Supabase.
2. En Supabase Vault crea `jalo_app_url` con tu URL pública Vercel y `jalo_cron_secret` con el **mismo** `CRON_SECRET` de Vercel.
3. Ejecuta `database/02_cron.sql` una vez.
4. Revisa el historial de Cron y `net._http_response`.
5. Confirma que Vercel no está bloqueando esta URL con protección de despliegue. El endpoint exige el secreto incluso cuando el sitio sea público.

La tarea procesa un lote limitado por ejecución. Puede haber retrasos si hay mucha cola, un proveedor está caído o alcanzas límites de plataforma. Para mayor tráfico hay que dimensionar trabajadores, límites y frecuencia. No pongas un cron cada minuto en Vercel Hobby: ese plan limita sus crons a una ejecución diaria.

## 8. Notificaciones push e instalación

```bash
npm run vapid
```

Copia las claves generadas en las variables VAPID de Vercel. La privada solo va en el servidor. En la app usa **Mi perfil → Gestionar permisos → Notificaciones**. El servidor guarda la suscripción y el service worker muestra avisos.

En iPhone, añade la PWA a la pantalla de inicio y ábrela desde allí antes de solicitar push. En otros dispositivos usa la opción de instalar del navegador. La ubicación y los avisos son opcionales: no se piden cámara o micrófono.

## 9. Google Calendar y calendario de iPhone

Sin credenciales adicionales ya funcionan:

- Enlace para guardar manualmente una cita en Google Calendar.
- Archivo `.ics` con alertas propuestas de 3 días, 1 día y 2 horas para importar en iPhone u otro calendario. Revisa que la app de calendario conserve las alertas. Importar un archivo no mantiene una sincronización posterior.

Para sincronización de Google:

1. Crea un proyecto Google Cloud, habilita Calendar API y configura la pantalla de consentimiento OAuth.
2. Crea un cliente OAuth de tipo web.
3. Añade exactamente como redirect URI:
   `https://TU-DOMINIO/api/index?action=google-callback`
4. Configura `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en Vercel.
5. En JALO pulsa **Conectar Google Calendar** y autoriza tu cuenta.

Se guardan tokens cifrados en el servidor. Las nuevas reservas se agregan al calendario conectado del cliente y del titular del negocio; las cancelaciones intentan retirar esos eventos. Las cuentas en modo de prueba de Google necesitan usuarios de prueba y pueden tener autorizaciones con caducidad. Para público general debes completar la configuración/verificación exigida por Google.

Los fallos de sincronización se registran en la tabla `audit` como `calendar_sync_failed`; la reserva en JALO no se pierde. Puedes volver a sincronizar con el botón Google Calendar de la cita. Rotar `COOKIE_SECRET` invalida cookies y la lectura de tokens de Calendar existentes: vuelve a autorizar calendarios.

La sincronización directa bidireccional con una cuenta iCloud/Apple Calendar **no está implementada**. El soporte incluido para iPhone es la importación `.ics`; no requiere solicitar credenciales de iCloud.

## 10. Cerca de mí y visitas por colonia/género

- Los negocios deben configurar latitud/longitud y horarios para aparecer en “Cerca de mí” y “Abiertos ahora”.
- Se solicita ubicación cuando la persona pulsa la acción; el usuario puede rechazarla.
- Las invitaciones de regreso requieren cuenta, consentimiento, una visita completada y cercanía de hasta 300 m. No se aplican a consultorios y se limita a una invitación por negocio/día.
- **No hay geofencing fiable con la PWA cerrada.** La invitación por cercanía se comprueba al usar esa función con la app abierta. Una app nativa con permisos específicos sería otra fase.
- Colonia y género son opcionales y declarados por la persona. No se adivinan por nombre, imagen o GPS. Quien no declara el dato aparece como “Sin especificar”.
- Visitantes únicos = cookies/navegadores, no una cuenta exacta de personas. Tiempo promedio = tiempo visible y activo medido por señales periódicas. Se detiene al ocultarse la app o tras inactividad.

## 11. Dónde está cada parte

| Carpeta / archivo | Contenido |
|---|---|
| `public/index.html` | Entrada de la PWA |
| `public/app.js` | Componentes, búsqueda, reservas y navegación base |
| `public/platform.js` | Componentes de las tres vistas |
| `public/cloud.js` | Autenticación y conexión de la interfaz con la API real |
| `public/styles.css`, `public/platform.css` | Diseño responsive |
| `public/sw.js`, `public/manifest.webmanifest` | Instalación, caché pública y push |
| `api/index.js` | API, permisos, datos, operaciones y cola programada |
| `api/webhook.js` | Verificación de webhooks de Meta |
| `server/core.js` | Validación y reglas de importes/estados |
| `server/db.js` | Supabase REST y validación de identidad |
| `server/jobs.js` | Envíos WhatsApp y push |
| `server/calendar.js` | OAuth y sincronización de Calendar |
| `database/01_schema.sql` | Tablas, seguridad y operaciones atómicas |
| `database/02_cron.sql` | Programador cada minuto |
| `tests/` | Pruebas automatizadas |
| `.env.example` | Plantilla de configuración, sin credenciales reales |

## 12. Verificación y límites de esta entrega

```bash
npm test
npm run smoke
npm run build
```

Se comprobaron reglas monetarias, fases de atraso, aislamiento de permisos en API con respuestas simuladas, cookie de invitado, validación de negocios, exposición de configuración, carga de las vistas y compilación. Se analizó la sintaxis SQL/PLpgSQL. **No se ejecutaron pruebas integrales contra tus cuentas Supabase, Meta, Google o Vercel**, porque no están conectadas en esta entrega. Antes de admitir clientes reales prueba con dos cuentas, dos dispositivos y un negocio de prueba.

Las tablas tienen RLS y no conceden acceso directo al navegador. La API usa service_role solo en servidor. Las reservas simultáneas se resuelven mediante una restricción de exclusión de PostgreSQL. El modo conectado consulta cambios al cargar, después de operaciones y cada 30 segundos en agendas y paneles activos. No utiliza WebSockets; puede haber hasta 30 segundos de espera para ver una reserva creada desde otro dispositivo.

Para producción con muchos negocios conviene agregar paginación específica por fechas y paneles, retención de analítica y alertas operativas. El límite de lectura actual es de 100.000 registros por consulta; Vercel también limita el tamaño de respuesta y duración. No se afirma capacidad ilimitada.

No se creó ni publicó un repositorio en tu cuenta GitHub o un despliegue en tu cuenta Vercel. El archivo está listo para que los importes con las instrucciones anteriores.

## 13. Costos que debes considerar

JALO es un proyecto comercial si cobra a negocios. Vercel restringe Hobby al uso personal no comercial; revisa Pro/Enterprise antes de operar comercialmente. Las cuentas, límites, dominios, SMTP, Supabase, WhatsApp y otros servicios pueden generar costos. No se promete operación comercial gratuita ni se han contratado servicios.

Fuentes oficiales consultadas:
- https://vercel.com/docs/project-configuration/vercel-json
- https://vercel.com/docs/limits/fair-use-guidelines
- https://vercel.com/docs/cron-jobs/usage-and-pricing
- https://supabase.com/docs/guides/auth/redirect-urls
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/functions/schedule-functions
- https://developers.google.com/workspace/calendar/api/guides/create-events
- https://developers.facebook.com/docs/whatsapp/cloud-api/overview
- https://github.com/web-push-libs/web-push
- https://www.w3.org/TR/geolocation/
