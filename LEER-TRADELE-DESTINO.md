# JALO · Cambiar la agenda de Tradele sin reinstalar el sistema

El ZIP no incluye claves ni datos de pacientes. Copiar los archivos NO cambia el destino de JALO. No vuelvas a ejecutar 19, 20, 20B, 20C ni el cron. Este procedimiento es para la integración 20C ya funcionando. La copia de prueba queda intacta.

## 1. Revisar el archivo real
- El enlace proporcionado apunta al ID 1Gmb9J3ikEVa4sIGVB_wgvPTmpVGs9Hru. Verifica con el equipo que sea la agenda de uso diario, no un duplicado. Haz un respaldo privado.
- Si aparece XLSX, NO uses ese ID. El conector usa Google Sheets, no un Excel almacenado en Drive. Si el equipo acuerda usar una hoja nativa, Archivo → Guardar como Hojas de cálculo de Google crea otro archivo y otro enlace. Todos deberán usar ese nuevo enlace; el XLSX no se actualizará. Si deben mantener el mismo XLSX, no avances: hace falta otra integración.
- En el archivo nativo, Compartir → añade como Editor únicamente el correo de la cuenta de servicio que ya utiliza JALO (client_email en el JSON). No des acceso público. Comprueba que los rangos de citas no estén protegidos contra ese editor.
- Asegúrate de que las pestañas ENERO 2027 a MAYO 2027 se correspondan con la agenda de prueba, y que cada día tenga verde para Edgar, rosa para Dulce y rojo para Manuel. Hay que coordinar con el equipo antes del cambio.
- Deja la credencial JSON fuera de la carpeta del repositorio. No la pegues en el chat ni en GitHub. La ruta de ejemplo se cambia por la ruta real.

## 2. Prueba local de lectura con Node 20+
Extrae las carpetas scripts y database en la raíz de JALO, junto a package.json. En la terminal de VS Code:
    node scripts/tradele-destino.mjs "$HOME/clave-tradele.json"
Si el archivo nativo tiene otro ID, añade el ID real como segundo argumento (entre /d/ y /edit, sin la URL). Usa ese mismo argumento después al aplicar:
    node scripts/tradele-destino.mjs "$HOME/clave-tradele.json" "ID_NATIVO"
El comando verifica el ID, las cinco pestañas, los días, las columnas, los colores, las celdas combinadas y la plantilla local de mayo. El conteo de ocupación incluye cualquier contenido en los espacios de citas. No se imprime información personal. Nunca escribe en Google. No comprueba permisos de escritura ni valida todos los datos externos a los horarios.
Continúa solo con LECTURA OK. Si aparece DETENIDO revisa el mensaje. No cambies la configuración ni compartas el JSON.

## 3. En una ventana sin reservas ni ediciones de Tradele
Coordina con el negocio una pausa breve en ambas agendas y comprueba que nadie esté realizando reservas en JALO. No cambies otros negocios. En Supabase → SQL Editor ejecuta database/01_revisar_cambio_tradele.sql. Es solo lectura y no modifica datos. La única fila válida para el cambio directo es true,0,0,0 en ese orden: tradele_activo, sin_resolver, referencias_copia, citas_vigentes.
Si hay otros valores, NO borres ni canceles citas ni limpies la cola. No se trasladan citas automáticamente entre archivos. La integración anterior guarda referencias a pestañas de la copia y hay que conciliarlas antes.
Revisa el resultado inmediatamente antes de publicar. El script local no tiene acceso a Supabase; no puede verificar por sí solo este requisito.

## 4. Cambiar solo el ID y publicar
Con LECTURA OK, permisos de Editor y la fila true,0,0,0, repite el mismo comando, agregando --aplicar al final:
    node scripts/tradele-destino.mjs "$HOME/clave-tradele.json" --aplicar
O, si seleccionaste otro archivo nativo:
    node scripts/tradele-destino.mjs "$HOME/clave-tradele.json" "ID_NATIVO" --aplicar
Se repite la comprobación de lectura. Solo cambia la línea export const SHEET_ID de server/tradele/layout.js. No hace ningún despliegue.
    git diff -- server/tradele/layout.js
    npm test
    npm run build
Comprueba que el diff de layout.js sea únicamente el ID. Si ya había cambios en ese archivo o en el área de preparación de Git, guárdalos aparte antes de publicar. Publica solo layout.js, como haces habitualmente:
    git add -- server/tradele/layout.js
    git commit -m "TRADELE: conectar agenda de producción" -- server/tradele/layout.js
    git push
No uses git add . ni añadas la clave. No cambies TRADELE_BUSINESS_ID, TRADELE_GOOGLE_JSON, CRON_SECRET ni Vault. Espera a que Vercel muestre el despliegue nuevo como Production y Ready.

## 5. Verificar antes de reabrir
- Ejecuta el 01_comprobar.sql anterior. Consulta la respuesta (sustituye 123 por el número que devuelve el SQL):
    select status_code,content,error_msg from net._http_response where id=123;
- Espera 200, connected:true y enabled:true. Es una prueba de lectura de mayo, no garantiza el permiso de escritura.
- Comprueba que una hora ya ocupada en la agenda oficial no se pueda seleccionar para ese profesional. No cambies esa celda.
- Revisa la primera reserva real autorizada y confirma que aparece en la agenda de producción y no en la copia. No uses una cita de un paciente para probar un borrado. Si necesitas una prueba previa, acuerda con el negocio un hueco libre y usa solo una cita tuya, luego cancélala y comprueba el resultado.
- Si hay un error, detén nuevas reservas durante la revisión. No vuelvas a la copia cuando ya existan citas nuevas vinculadas al destino. Si no hay citas ni tareas nuevas y el cambio falla, puedes volver al despliegue anterior de Vercel tras verificar de nuevo el resultado SQL.
