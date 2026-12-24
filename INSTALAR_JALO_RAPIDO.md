# JALO — Inicio directo, rapidez y permisos

Parche incremental para el proyecto actualizado (JALO 18, contacto compacto y cierre de reservas). Contiene solamente archivos nuevos o modificados; no incluye dist, node_modules, comprobantes ni datos privados.

## Instalar
1. Respalda tu proyecto actual.
2. Extrae este ZIP dentro de la carpeta que contiene package.json. Acepta reemplazar archivos.
3. En Visual Studio Code ejecuta `npm test` y `npm run build`.
4. Sube los cambios a GitHub y publica en Vercel como de costumbre.
5. Después de publicar, recarga JALO; en una PWA instalada, cierra y abre la aplicación. La caché previa se sustituye al activar la nueva versión del service worker. No borres almacenamiento de usuario ni comprobantes.
6. No hay una nueva migración SQL ni cambios del worker de Northflank. Conserva las actualizaciones SQL anteriores, incluida la corrección de state.

## Cambios
- Se retiró el selector de vistas provisionales y sus datos ficticios. Un marcador antiguo de preview.html regresa a JALO real.
- Tanto el enlace corto /usuario como el enlace antiguo /#/negocio/id consultan la ficha desde el comienzo del arranque. No se pinta el catálogo previo, no se abre bienvenida sobre el enlace y no se requieren solicitudes de ubicación para reservar.
- Los visitantes abren la ficha sin descargar el catálogo. Las cuentas de cliente existentes conservan su autenticación y preferencias y cargan únicamente sus negocios relacionados con sus citas, más la ficha pública solicitada. Negocios y creador mantienen su acceso normal.
- Se eliminó la espera artificial de dos segundos y el arranque superpuesto al volver del segundo plano. Las consultas independientes se procesan en paralelo; la agenda, imagen, comentarios, publicidad y soporte ya no esperan el informe de estadísticas para cambiar de sección.
- La compilación genera nombres de archivos estáticos con huella de contenido. La caché de esos recursos identificados por versión reduce descargas repetidas, mientras que las páginas y API conservan sus lecturas actualizadas.
- El panel de preferencias de dispositivo es compacto, no modal, indica 0/2 o 1/2 activados, se retira al completar ambos permisos y ofrece «Ahora no». No se considera activado un aviso hasta que el navegador lo autoriza y JALO registra la suscripción. Un invitado debe iniciar sesión para vincular sus avisos. Los permisos bloqueados se gestionan desde los ajustes del dispositivo. En iPhone, puede ser necesario instalar JALO en la pantalla de inicio y abrirlo desde su icono.
- La ubicación se solicita solo al pulsar Activar y no se guarda una coordenada en el panel de permisos.

## Comprobar tras el despliegue
- Abre un enlace individual actual y uno antiguo desde una ventana nueva, como invitado y con cuenta de cliente. El primer contenido debe ser el negocio solicitado, sin catálogo ni bienvenida intermedia. Prueba una reserva y una con anticipo.
- Abre JALO desde la raíz. Revisa el panel de permisos, activa uno y luego el otro; comprueba que se retire. Prueba también «Ahora no» y un permiso denegado.
- Desde una cuenta de negocio, cambia rápidamente entre agenda, imagen, clientes, pagos y resumen. Prueba una cita y su notificación. Revisa que el acceso de creador continúe normal y que el enlace de revisión provisional ya no exista.
- En el perfil público comprueba Maps, los dos WhatsApp y la descripción editable (se conservan).
- 78 pruebas automatizadas superadas y compilación correcta, con 68 recursos estáticos versionados verificados. No se ha medido la velocidad en producción ni se ha probado el permiso físico de Android/iPhone en este entorno. La velocidad real depende de la red, el dispositivo y Supabase/Vercel; no se almacena disponibilidad de citas como caché de confianza.

