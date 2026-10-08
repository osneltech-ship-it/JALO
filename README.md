# JALO 2.0 · Cliente, negocios y administración

Proyecto completo para VS Code, GitHub y Vercel. Dominio previsto: https://jalo-sigma.vercel.app. El logo original se conserva en public/logo-jalo.png.

## Abrir en VS Code

Descomprime el paquete. Abre la carpeta JALO que contiene package.json:

```bash
npm install
npm test
npm run build
npm run dev
```

Node 20.19 o posterior. Aplicación: http://localhost:5173. Vistas provisionales: http://localhost:5173/preview.html. También hay un enlace al pie de la aplicación. Cliente, invitado, negocio y creador se revisan con datos de muestra; no crean cuentas, reservas ni cambios en el servidor.

## Actualizar sin perder tus datos

1. Haz una copia de tu proyecto. Copia los archivos del ZIP sobre tu carpeta existente, conservando .git y .env.local.
2. Si YA ejecutaste database/01_schema.sql, NO lo repitas. Ejecuta únicamente database/03_cliente_v2.sql en SQL Editor de Supabase.
3. Si Supabase está NUEVO, ejecuta primero 01_schema.sql y después 03_cliente_v2.sql.
4. Configura Supabase Auth como se describe abajo.
5. Prueba, compila y sube:

```bash
git add .
git commit -m "JALO 2: perfil cliente y vistas provisionales"
git push
```

Vercel: preset Other, build npm run build, output dist. Conserva api y server en el repositorio. No publiques solo dist: perderías la API.

## Registro sin verificación

En Supabase Authentication, configuración del proveedor Email, desactiva Confirm email. Si aparece Secure email change / confirmar cambios de correo, desactiva la confirmación para cumplir el cambio de correo sin códigos solicitado. No se utiliza verificación SMS. El correo debe tener formato de correo porque Supabase lo usa como identificador; no se comprueba que pertenezca al usuario. No se verifica la posesión del teléfono.

Campos de registro: nombre, apellidos, teléfono mexicano sin prefijo, correo, contraseña (mínimo 12 caracteres) y repetición. El usuario para iniciar sesión es el correo. Después del alta JALO pide iniciar sesión; no adopta la sesión devuelta por signup. Nombre, apellidos y teléfono se guardan en metadata de Auth y se copian al perfil en el primer acceso autenticado.

Para recuperación de contraseña aún se necesita acceso al correo y un proveedor SMTP. Un correo inexistente no puede recibir enlaces de recuperación ni garantizar identidad.

Site URL: https://jalo-sigma.vercel.app. Redirect URLs: https://jalo-sigma.vercel.app/**. Para desarrollo añade http://localhost:5173/**.

## Administrador: asignación por UUID

El rol ya NO se concede por escribir osneltech@gmail.com. Sin verificación, cualquiera podría escribir ese correo. Conservamos el acceso de los administradores existentes; para una cuenta nueva:

1. Crea tu cuenta y entra una vez para que exista profiles.
2. Busca TU cuenta en Authentication, Users y copia su User UID. Confirma que es la cuenta que acabas de registrar.
3. En SQL Editor ejecuta, sustituyendo el UUID:

```sql
update public.profiles
set role = 'creador'
where id = 'UUID_DE_TU_CUENTA';
```

4. Cierra sesión y entra de nuevo. ADMIN_EMAILS puede conservarse para compatibilidad de configuración, pero no asigna permisos. No concedas creator automáticamente por una cadena de correo sin verificar.

## Variables de entorno

En Vercel Settings, Environment Variables, Production:

| Variable | Contenido |
|---|---|
| SUPABASE_URL | URL del proyecto sin barra final |
| SUPABASE_PUBLISHABLE_KEY | Clave pública sb_publishable_ |
| SUPABASE_SECRET_KEY | Clave privada sb_secret_ |
| APP_URL | https://jalo-sigma.vercel.app |
| COOKIE_SECRET | Secreto aleatorio largo |
| CRON_SECRET | Otro secreto aleatorio distinto |

También se admiten SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY antiguos. No copies las claves privadas al navegador ni a GitHub. Localmente copia .env.example a .env.local y completa allí las variables. Genera cada secreto ejecutando por separado:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Redeploy después de añadir variables; reinicia el servidor local después de cambiarlas. GET /api/index?action=config indica presencia de variables, no comprueba integralmente el servicio.

## Perfil cliente

- Invitado: solo ve tarjetas exteriores de negocios y soporte. Detalles, citas, ofertas, fidelidad, comprobantes, perfil y notificaciones requieren iniciar sesión. La API también bloquea reserva y disponibilidad anónimas.
- Cliente: catálogo completo, galería, servicios, búsqueda de negocios/servicios, filtros de categoría, dirección, precio y apertura, cercanía hasta 5 km y orden por nombre, precio o distancia.
- Fidelidad: solo negocios con programa activo en los que el cliente tenga una cita no cancelada. Los sellos se añaden al completar visitas, y el canje lo confirma el negocio.
- Cuenta: nombre, apellidos, teléfono, género y colonia opcionales, consentimiento de invitaciones, foto privada almacenada con URL temporal. Foto JPG/PNG/WebP hasta 1 MB. Correo y contraseña se editan reautenticando con la contraseña actual.
- Ofertas: las publica el negocio desde Imagen, Crear oferta; puede activarlas/desactivarlas. El cliente ve ofertas activas dentro de su vigencia y de negocios publicados. La etiqueta de descuento describe la promoción; el cobro de una reserva sigue el precio del servicio configurado. Ajusta las condiciones y el precio del servicio cuando corresponda.
- Denuncias: negocio falso, actividad ilícita, contenido inapropiado u otro. Son privadas; el creador puede revisarlas y cambiar su estado. No suspenden automáticamente el negocio.
- Soporte: tel:6421507130 y mailto:osneltech@gmail.com, para abrir el marcador/correo del dispositivo.

## Comprobantes PNG e IVA

Se generan sobre citas que el negocio marque como completadas y pagadas en efectivo. No se crean comprobantes pagados para citas únicamente confirmadas. Hay búsqueda, fechas, total y páginas de 12 tarjetas. La imagen incluye folio, cliente, negocio, servicio, fecha, subtotal, IVA, total y contacto.

En Editar negocio el responsable configura IVA incluido: 16 %, 0 %, exento o pendiente. Se conserva en la reserva; cambiar el negocio después no altera el IVA de una reserva anterior. Ejemplo: total $232, IVA incluido 16 % = subtotal $200 + IVA $32. Si no se configuró, el desglose queda pendiente; no se inventa un impuesto. Los recibos anteriores a esta versión no tienen información fiscal histórica verificada.

Son comprobantes comerciales, NO CFDI timbrados. El tratamiento de IVA aplicable lo determina el responsable del negocio; no se infiere por categoría.

## Notificaciones y recordatorios

La migración programa confirmación y recordatorios a 72 horas, 24 horas y a las 07:00 del día de la cita, zona America/Hermosillo. Los avisos ya pasados al reservar no se envían retrospectivamente. Se cancelan recordatorios pendientes al cancelar/completar la cita. La migración retira el antiguo aviso de 2 horas y añade el de 07:00 a citas futuras existentes.

Para procesarlos con la PWA cerrada, configura Supabase Vault con jalo_app_url y jalo_cron_secret (mismo CRON_SECRET de Vercel), y ejecuta database/02_cron.sql. La cola procesa recordatorios en servidor. El canal push genera también una notificación interna cuando llega su turno. Puede haber demora por la cola/proveedor; no se garantiza entrega al segundo.

Push: npm run vapid. Guarda VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT en Vercel; redeploy. El cliente debe activar notificaciones desde Mi cuenta. Los permisos dependen del navegador/dispositivo; en iPhone la PWA necesita instalación en inicio para Web Push compatible.

WhatsApp: configura WHATSAPP_API_VERSION, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN y las tres plantillas de .env.example. Cada plantilla utiliza tres parámetros de texto en este orden: nombre, mensaje completo y URL de JALO. Configura el webhook /api/webhook y sus eventos de entrega con la aplicación Meta. Se necesita número habilitado, token válido y plantillas aprobadas. El cliente da consentimiento en la reserva; capturar el teléfono sin verificar no asegura que sea un destino correcto.

Cercanía: el cliente activa consentimiento y ubicación en Mi cuenta. Con permiso ya concedido JALO reanuda la vigilancia al estar abierta. El servidor valida una reserva previa y distancia de 300 m, y limita la invitación a una por negocio/día. Consulta los negocios publicados con coordenadas. No hay geofencing garantizado con la PWA cerrada. El permiso del teléfono siempre lo decide el usuario.

## Negocios, cobranza y calendarios

El negocio registra su espacio y el creador lo aprueba. Edita banner, logo, fotos, servicios, personal, horario, ubicación, fidelidad e IVA. Ofertas se gestionan desde Imagen. Reservas y completado de visitas están separados por permisos.

Mensualidad configurable por negocio + 1 % de las citas agendadas según la política original, incluyendo cancelaciones. Cortes por fecha de apertura; +10 días aviso; +12 suspensión y penalización. Reportar transferencia o pedir recogida no liquida la deuda: el creador debe confirmar el pago. Los valores iniciales $499 y $50 deben ajustarse antes de ofrecer el servicio. El comprobante de mensualidad tampoco es CFDI.

Google Calendar: GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET, callback https://jalo-sigma.vercel.app/api/index?action=google-callback. Cada cuenta autoriza su calendario. iPhone dispone de exportación .ics; no hay sincronización bidireccional con iCloud. La entrega de avisos del calendario depende de su configuración.

## Archivos y validación

| Archivo | Función |
|---|---|
| public/client.js | Recorridos de cliente, registro, vistas provisionales y PNG |
| public/client.css | Diseño compacto móvil verde, dorado, negro y blanco |
| public/preview.html | Revisión de cliente, invitado, negocio y creador |
| server/client.js | Ofertas, denuncias, avatar privado y comprobantes |
| api/index.js | Permisos, API y bootstrap filtrado |
| database/03_cliente_v2.sql | Actualización de tablas y recordatorios |
| server/jobs.js | Envío programado y notificaciones internas |

npm test comprueba permisos, restricciones de invitado, cálculo monetario/IVA, separación de roles, configuración y renderizado mediante DOM simulado. npm run build comprueba sintaxis y empaqueta. npm run smoke comprueba archivos HTTP y configuración sin claves. No se ha ejecutado esta migración en tu Supabase ni comprobado visualmente en un navegador real de tu despliegue. Antes de admitir clientes, prueba registro, edición de cuenta, foto, dos reservas simultáneas, cancelación, pago/completado, fidelidad, ofertas, denuncias y recepción real de avisos con tus proveedores.
