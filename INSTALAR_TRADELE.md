


# JALO · TRADELE Fisioterapia

Parche para **JALO(20261224-060142).zip**. Copia el contenido del ZIP en la raíz de tu proyecto JALO, donde está package.json. No borres otros archivos. No sustituye el módulo de WhatsApp, las tarifas ni los horarios de otros negocios. **Instalar no activa la conexión.**

## 1. Identifica la agenda

La conexión apunta únicamente a [la copia de prueba en Google Sheets](https://docs.google.com/spreadsheets/d/1aQMKVOIrgvJdOY9rSGgWAIUBi7n6J63puL2ys9RsYHk/edit). No escribe en el Excel original ni en un archivo .xlsx descargado. Usa esa copia como agenda compartida o detente si el equipo sigue trabajando en otro archivo. Haz una copia de seguridad y revisa que solo tengan acceso las personas autorizadas. La copia de trabajo no debe estar abierta al público.

Antes de activar: coteja las citas futuras que existan en JALO. Las anteriores a la activación **no se importan ni se borran**. Las siguientes sí se sincronizan. No se adoptan celdas por coincidencia de nombre. Si se mueve una reserva antigua a un hueco libre, la nueva posición se escribirá, pero el equipo deberá revisar la posición antigua. Los servicios de TRADELE deben durar 60 minutos; el horario debe incluir las horas que quieras ofrecer.

## 2. Conecta Google solo a esa copia

1. Abre [Google Cloud](https://console.cloud.google.com/), elige un proyecto o crea uno y [habilita Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com).
2. En **IAM y administración → Cuentas de servicio**, crea una cuenta para JALO sin roles de propietario ni permisos de proyecto adicionales. En **Claves → Agregar clave → Crear clave nueva → JSON** descarga la credencial. Si tu organización impide crear claves, no desactives su política: consulta al administrador.
3. En la copia de Sheets, pulsa **Compartir**. Agrega como **Editor** únicamente el correo de la cuenta de servicio (campo client_email del JSON). No compartas la carpeta entera. No publiques el enlace ni la clave.
4. Guarda el JSON fuera de JALO. **No lo subas a GitHub, no lo pegues en Supabase ni en un chat.** En la terminal de VS Code, desde la raíz de JALO, prueba solo lectura con Node 20 o superior (ajusta el nombre y ruta):

```bash
node scripts/tradele-check.mjs "$HOME/clave-tradele.json"
```

Debe indicar que reconoce la plantilla MAYO 2027 y los tres profesionales. La prueba no modifica celdas. Si falla, revisa la clave, permisos y API antes de continuar.

## 3. Instala en Supabase y publica el código

1. En **Supabase → SQL Editor**, ejecuta completo **database/20_tradele.sql**. Está diseñado para la base de JALO con las migraciones previas, incluida 19. No vuelvas a instalar ni a borrar el esquema existente.
2. Ejecuta **database/20_tradele_revision.sql**. Copia el valor **id** del negocio TRADELE, no owner_id ni el ID del usuario. Si hay varias coincidencias, confirma cuál es la correcta. La fila de profesionales debe tener exactamente Edga (o Edgar), Dulce y Manuel. Comprueba el número de citas anteriores y los horarios.
3. En **Vercel → proyecto JALO → Settings → Environment Variables**, añade en **Production**:
   - **TRADELE_BUSINESS_ID**: el ID exacto del paso anterior.
   - **TRADELE_GOOGLE_JSON**: pega como valor privado todo el contenido del JSON, incluidas las llaves. No lo encierres en comillas adicionales. No uses prefijos públicos.
   - **CRON_SECRET**: conserva el valor existente. Si no existe, genera uno con `openssl rand -hex 32` en una terminal privada. No lo compartas. No modifiques las claves de Supabase ni WhatsApp.
4. En VS Code, verifica con `npm test` y `npm run build`. Publica los archivos de este parche mediante tu flujo habitual de GitHub y Vercel. No subas dist, node_modules, claves ni archivos .env. Si agregaste variables después del despliegue, vuelve a desplegar en Production.

## 4. Programa los reintentos y comprueba la conexión antes de activar

En **Supabase → Vault**, comprueba que existan los siguientes secretos, sin duplicarlos:
- **jalo_app_url** = https://jalocitas.com (sin barra final).
- **jalo_cron_secret** = el mismo CRON_SECRET de Vercel.

En SQL Editor, ejecuta **database/20_tradele_cron.sql**. Crea un proceso independiente cada minuto, sin modificar el de notificaciones. Comprueba que aparezca como activo:

```sql
select jobname,active,schedule from cron.job where jobname='jalo-tradele-sync';
```

Opcional: prueba desde Supabase que Vercel accede a la copia sin escribir nada. No devuelvas ni publiques los secretos. Ejecuta esta consulta, copia únicamente el número devuelto y espera unos segundos:

```sql
select net.http_post(
  url:=(select decrypted_secret from vault.decrypted_secrets where name='jalo_app_url')||'/api/index?action=tradele-check',
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||
    (select decrypted_secret from vault.decrypted_secrets where name='jalo_cron_secret')),
  body:='{}'::jsonb,timeout_milliseconds:=30000
) as solicitud;
```

En otra consulta sustituye 123 por el número obtenido:
```sql
select status_code,content from net._http_response where id=123;
```

Debe responder 200 con connected:true, enabled:false y template:MAYO 2027. Si devuelve 401 revisa CRON_SECRET; si hay error de acceso, revisa los permisos y las variables. No actives con un error. Esta prueba valida lectura, no permisos de escritura.

## 5. Activación única

Solo cuando el equipo use esa copia y haya revisado los meses incorrectos, sustituye el texto entre comillas por el ID exacto que pusiste en Vercel:
```sql
select public.jalo_tradele_enable('ID_REAL_DE_TRADELE');
```
La función comprueba el negocio, los profesionales y que existan las funciones de reserva. El ID queda registrado una sola vez. Repite la consulta de diagnóstico del paso 4: ahora debe decir enabled:true. **No actives si ese ID no coincide con el de Vercel.**

## 6. Pruebas de aceptación sin tocar citas ajenas

- Confirma que el horario del negocio admita la fecha y la hora elegidas. En la copia revisada, el 7 de enero de 2027 a las 09:00, Edga (C27) está ocupado; C28 y C29 estaban libres. Verifica los datos actuales antes de probar. El 3 de mayo de 2027, C11, C12, C13 son las tres filas a las 09:00.
- Pon un texto temporal en una celda **libre** de Dulce. Consulta esa hora en JALO. Solo Dulce debe quedar bloqueada. Si el formulario ya estaba abierto, vuelve a consultarlo y comprueba que al enviar también se rechaza. Borra exclusivamente tu texto y vuelve a consultar.
- Con una cuenta de prueba y consentimiento del negocio, crea una cita en una celda libre. JALO puede enviar las notificaciones normales. Comprueba que solo se escribe el nombre de la reserva. Cambia de hora/profesional y revisa ambas celdas. Cancela desde JALO y verifica que se limpie únicamente la celda correspondiente. Comprueba un segundo negocio sin conexión.
- Para comprobar meses nuevos, elige una fecha laboral de junio de 2027 solo si está dentro del periodo de reserva de JALO. Consultar no agrega pestañas. La primera cita válida crea JUNIO 2027 copiando el formato de MAYO 2027 y limpiando los nombres de las jornadas. No se rellenan meses intermedios sin citas. Revisa que el mes no contenga pacientes de mayo. Si cancelas, la pestaña se conserva.

## Límites y mantenimiento

- Las columnas B–M corresponden a 08:00–19:00 (última cita termina a las 20:00). Las filas son Edga/Edgar, Dulce, Manuel. Zona local: America/Hermosillo. No se ofrecen domingos, fechas ambiguas, celdas con datos, fórmulas, notas, celdas fusionadas ni colores que no correspondan al profesional. Se mantiene el horario y los cierres de JALO. No se exportan teléfonos, dirección, servicio, pagos ni notas clínicas.
- Diciembre 2026 tiene fechas con año 2025 al final. Enero 2027 tiene una fecha mal escrita y tres con año 2025. Febrero, marzo y abril 2027 no tenían fechas válidas al revisar la copia. No se corrigen automáticamente; verifica esos meses con TRADELE antes de ofrecerlos. No cambies la estructura de MAYO 2027 ni borres esa pestaña.
- Un cambio manual en la hoja es un **bloqueo**, no una modificación automática de la ficha, el pago ni las notificaciones. Al quitar el texto se libera el horario solamente si JALO no tiene una cita activa. Para trasladar o cancelar una cita de JALO, hazlo desde JALO. Las citas pendientes de revisión o anticipo reservan el espacio; los rechazos y vencimientos lo liberan. Las completadas se conservan.
- Si falla la lectura, no se aceptan nuevas reservas sin verificar la agenda. Si falla la escritura después de guardar, JALO conserva la cita y reintenta. Google y Supabase son sistemas independientes: una edición manual exactamente simultánea entre la lectura y la escritura puede causar un conflicto. No edites manualmente la misma celda mientras se está reservando. No se garantiza sincronización instantánea ni una transacción conjunta.
- Ejecuta **database/20_tradele_revision.sql** para revisar la cola. **ok**: procesada. **pending/working**: en curso o reintento. **conflict**: revisar el origen y el destino con TRADELE. No borres una celda solo porque coincide el nombre. Tras revisar y resolver la causa puedes reintentar **solo** una cita en conflicto cambiando el UUID:
```sql
update public.jalo_tradele_queue set state='pending',next_run=now(),last_error=null
where state='conflict' and appointment_id='UUID_DE_LA_CITA' and business_id=(select business_id from public.jalo_tradele_config where enabled);
```
- Si necesitas desconectar, primero detén las reservas de TRADELE y revisa que no haya pendientes. Después ejecuta:
```sql
update public.jalo_tradele_config set enabled=false where business_id='ID_REAL_DE_TRADELE';
select cron.unschedule('jalo-tradele-sync');
```
Desactivar devuelve a TRADELE a los horarios normales de JALO sin leer la hoja. Los otros negocios y el archivo quedan intactos. Antes de reactivar, coteja los cambios realizados mientras estuvo desconectado y vuelve a programar el cron. Para retirar el acceso de forma definitiva, quita la cuenta de servicio de la copia y revoca su clave.

Referencias: [Google Sheets API](https://developers.google.com/workspace/sheets/api/limits) · [Claves de servicio](https://cloud.google.com/iam/docs/keys-create-delete) · [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart).
