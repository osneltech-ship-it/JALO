# JALO · Actualización 18 — domicilios, WhatsApp y reservas recuperables

Base exacta: JALO(20261223-201540).zip. Este archivo ZIP **es un parche**, no un proyecto nuevo. Contiene solamente archivos nuevos/modificados; no incluye .git, credenciales, node_modules ni dist (Vercel genera dist). No modifica el alta de usuarios ni el worker de sesión Baileys, claves, versión del paquete o diseño general.

## 1. Preparar respaldo
- Conserva el ZIP completo que enviaste. En VS Code revisa `git status --short` y guarda/commitea tus cambios actuales antes de reemplazar archivos.
- Respalda Supabase antes de aplicar una nueva migración de facturación. No borres usuarios, negocios ni citas. Esta migración no recalcula facturas ya emitidas.
- Si es posible, prueba primero contra un proyecto de prueba con el mismo esquema. No mezcles dos versiones activas del worker.

## 2. Supabase — primero
En tu proyecto de JALO, entra en **SQL Editor → New query**. Abre el archivo `database/18_domicilio_reservas.sql` incluido, copia TODO, pega y pulsa **Run** una vez. Debe finalizar sin errores. El script usa una transacción y revisa la existencia de las migraciones previas. Si aparece un error, **no desplegar todavía**; envía el mensaje completo sin claves privadas. No ejecutes scripts anteriores de nuevo para intentar resolverlo.

La migración conserva datos y validaciones de solapamiento. Añade una clave idempotente, una cola privada de domicilio y actualiza rutinas de reservas, visibilidad, cobranza y avisos. No hace envíos directos ni crea usuarios.

## 3. Actualizar proyecto en Chromebook
1. Descarga el parche.
2. Extrae su contenido sobre la raíz de tu proyecto JALO (la carpeta que contiene package.json, api, database, public y whatsapp-worker). Acepta reemplazar los archivos coincidentes.
   Alternativa en terminal (ajusta la ubicación real del ZIP):
   ```bash
   cd ~/JALO
   unzip -o ~/Downloads/JALO-18-domicilio-reservas.zip -d .
   npm test
   npm run build
   git status --short
   ```
3. Comprueba que solo aparecen los archivos del parche, pruebas y los archivos generados por build. No subas .env.local, llaves privadas ni otros archivos confidenciales. Selecciona los archivos del parche y haz commit/push desde VS Code; si no hay otros cambios, también puedes usar:
   ```bash
   git add .env.example api/index.js database/18_domicilio_reservas.sql public server tests whatsapp-worker/index.js whatsapp-worker/message.js INSTALAR_JALO_18.md
   git diff --cached --stat
   git commit -m "JALO: domicilio, reservas recuperables y WhatsApp"
   git push origin main
   ```
4. Espera al despliegue de Vercel y verifica jalocitas.com. Mantén las variables existentes. Si usas un dominio adicional exacto, añade APP_ALLOWED_ORIGINS (ej. https://tu-dominio.com) en Vercel y redeploy. Los dominios exactos que informa Vercel y jalocitas.com/www ya se aceptan; no se acepta un dominio cualquiera ni se desactiva la protección.
5. Si ves una versión antigua, actualiza la página/app. El service worker cambió de caché. No borres datos del navegador si tienes una reserva pendiente.

## 4. Worker WhatsApp (Northflank)
Una vez desplegados SQL y aplicación, revisa el servicio jalo-whatsapp. Despliega el último commit de main (Redeploy/Build & Deploy según tu servicio). El ZIP contiene index.js y message.js actualizados dentro de whatsapp-worker.
- Conserva SUPABASE_URL, la clave de servicio, WA_SESSION_KEY, WA_PAIR_PHONE y el resto de variables existentes.
- Mantén WA_SEND_ENABLED=true y WA_DEPOSITS_ENABLED=true si ya los tenías operativos.
- Conserva el modo actual (WA_ALLOW_ALL y WA_GENERAL_SINCE) y WA_TEST_PHONE. No cambies la fecha de inicio para enviar mensajes antiguos. Un solo worker activo.
- No es necesario generar otra clave ni desvincular WhatsApp. Comprueba "WhatsApp conectado" en logs. Si ves "Cola de domicilio no disponible" o "Cola de anticipos no disponible", revisa primero que la migración SQL 18 haya terminado y que el worker esté usando la misma base.
- Los estados inciertos no se reenvían automáticamente: revisa la agenda y usa el respaldo semiautomático para evitar duplicados. Los BAJA ya existentes se respetan.

## 5. Configurar un negocio
**Mi imagen → Editar servicios:** en cada opción de precio elige En el local, Solo a domicilio o Local y domicilio. Las categorías y los dos precios siguen disponibles. Los servicios antiguos se interpretan como En el local.
**Mi imagen → Ubicación y contacto:** introduce primer WhatsApp, nombre del contacto, segundo WhatsApp opcional y su propósito, elige destinatario de anticipos/domicilio y guarda. No repitas números. Se normalizan números de México a +52.
**Mi negocio → Configurar anticipos:** mantiene la función de porcentaje, banco, titular y cuenta o CLABE. Si no hay anticipo se omite el paso de pago. Si lo hay, el monto se redondea hacia arriba a decenas, limitado por el importe total de la cita. Con domicilio y anticipo, aprobar el comprobante significa también aceptar el domicilio.
**Mi agenda:** revisa dirección en los detalles de la solicitud. Domicilio sin anticipo: Confirmar domicilio/Rechazar solicitud. Con anticipo: Revisar y confirmar anticipo. Los estados pendientes bloquean el intervalo reservado del profesional; los rechazados liberan el bloque.

## 6. Pruebas de aceptación (hazlas con un negocio y cliente de prueba)
- Local sin anticipo: confirma y recibe el mensaje normal.
- Domicilio sin anticipo: exige dirección, queda pendiente, aparece en agenda y llega aviso a WhatsApp del negocio; cliente no recibe confirmación hasta que negocio confirme.
- Domicilio con anticipo: comprueba que importe se redondea (63 → 70 cuando total lo permite), prueba subir JPG/PNG y salir/recargar durante el pago. Debe recuperar el paso y, si el navegador admite IndexedDB, el archivo elegido. El negocio ve comprobante y dirección privada. Confirma y comprueba mensaje al cliente.
- Prueba rechazar una solicitud y reservar el mismo horario después; prueba dos reservas al mismo profesional con intervalos solapados y una cita que cruza su descanso.
- En el enlace corto del negocio, prueba incógnito y cliente registrado, recarga, Mis citas y vuelta al perfil: no debe mostrarse el catálogo general. El dominio principal sigue teniendo el catálogo.
- En un negocio con comisión desactivada, durante la gracia sigue apareciendo; pasada la gracia queda fuera del catálogo pero sigue accesible por enlace directo. Reactivarla no reinicia la fecha de gracia ni altera cargos emitidos.
- En el estado de cuenta, confirma que las citas pendientes/canceladas no cuentan como comisión nueva. Prueba activación/desactivación con un negocio de prueba, no cambies la fecha de apertura real para simular.
- Verifica el botón de WhatsApp de cada propósito, y que el aviso automático llega al elegido.
- Verifica BAJA en un número de prueba; no se deben generar nuevos avisos automáticos para ese número.

## Criterios de cobro y recuperación
- Se mantiene la anualidad y los cargos fijos/ads vigentes. Gracia: tres meses naturales a partir de activación (negocios antiguos sin trial_started_at usan opened). La comisión opcional se registra según configuración y fecha al crear la cita; únicamente las citas completadas que resulten elegibles se facturan en el ciclo de finalización. No se facturan retroactivamente citas antiguas con elegibilidad desconocida; no se modifican facturas previas.
- Desactivar durante gracia no oculta inmediatamente; desactivar a partir del cuarto mes oculta del catálogo. No cancela cuenta, agenda ni enlace y no borra deuda emitida ni altera la elegibilidad ya registrada.
- Los borradores locales duran hasta 24 h; el comprobante temporal hasta que se envíe, se cierre sesión o venza la reserva. No se sincronizan entre dispositivos ni entre navegadores; necesitan que el navegador permita almacenamiento. Cerrar sesión elimina los borradores de esa cuenta y sus archivos temporales. No borres cookies o datos del navegador durante una transferencia.
- El nuevo plazo de retención de horario con anticipo es de hasta 30 minutos (o el comienzo de la cita, si es anterior); las reservas antiguas conservan su plazo. No repitas una transferencia si el horario vence y ya pagaste: contacta al negocio.
- La dirección se guarda en la cita, no en el mensaje de WhatsApp. Los datos se consultan con cuenta autorizada.
- Por seguridad, las reservas manuales que el negocio crea desde su panel siguen siendo presenciales; los servicios exclusivamente a domicilio usan el flujo público de solicitud y dirección.

## Validación realizada
- 52 pruebas Node de aplicación verde; 2 de mensajes WhatsApp verdes.
- npm run build correcto (comprobación de sintaxis y generación dist).
- No se ejecutó SQL contra la base real ni se enviaron WhatsApps de prueba. El navegador local no tenía un ejecutable Chromium funcional, por lo que el recorrido visual móvil requiere la prueba de aceptación anterior.
- El parche no cambia la reparación previa del alta directa; si persiste el error de creación de cuenta se diagnostica por separado con los logs actuales.
