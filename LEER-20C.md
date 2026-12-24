# JALO · TRADELE 20C · 50 minutos en un bloque de una hora

Solo para la instalación con el módulo 20, la corrección de nombres 20B y el programador ya configurado. No vuelvas a ejecutar 20_tradele.sql ni el antiguo 02_activar_y_recuperar.sql.

1. Antes de activar, revisa que las demás citas existentes estén conciliadas. Se recupera **solo** la reserva de Edgar Gámez del 14/01/2027 a las 09:00, no las demás. La cuenta de servicio debe tener permiso de edición sobre la copia de trabajo. Verifica que [C51, ENERO 2027](https://docs.google.com/spreadsheets/d/1aQMKVOIrgvJdOY9rSGgWAIUBi7n6J63puL2ys9RsYHk/edit#gid=271609466&range=C51) siga vacía. No escribas en esa celda mientras se sincroniza.
2. Copia la carpeta public a la raíz de JALO (donde está package.json), sustituyendo solamente public/availability.js. Si hay cambios locales tuyos en ese archivo, intégralos antes de sustituirlo. El archivo de pruebas es opcional y requiere el proyecto completo. Puedes ejecutar npm test y npm run build. Para publicar solo el archivo de horarios, comprueba en VS Code que es el único archivo preparado para ese commit. Puedes usar:
   
   git add public/availability.js
   git commit -m "Tradele: reservar una hora para servicios de 50 minutos" -- public/availability.js
   git push

   Espera a que el despliegue de Production esté listo. Si tenías la app abierta, vuelve a cargarla. El cambio de selector se aplica solo a la agenda conectada a Sheets en esta versión de JALO.
3. Si la prueba 01_comprobar.sql ya devolvió HTTP 200 y connected:true, no repitas la configuración. Si todavía no lo comprobaste, ejecuta el 01 del ZIP de recuperación. Espera unos segundos y consulta el resultado sustituyendo 123 por la solicitud que devolvió:
   
   select status_code,content,error_msg from net._http_response where id=123;

   Si no hay 200 y connected:true, no actives todavía. El acceso de lectura no garantiza permiso de escritura.
4. En Supabase → SQL Editor → New query copia **completo y una sola vez** database/20c_tradele_50_y_recuperar.sql y pulsa Run. Solo tras las comprobaciones anteriores. Esta transacción mantiene la validación de profesional, fecha, hora, turno y ocupación. Admite 50 y 60 minutos, siempre a la hora en punto. No modifica la reserva original ni manda otro WhatsApp. Con error antes del commit se revierte la activación y no se añade la tarea. Con éxito verás tradele_activo=true y sincronizacion=pending, working u ok.
5. Uno o dos minutos después, ejecuta el 03_verificar.sql del ZIP de recuperación. Espera sincronizacion=ok, pestana=271609466, fila=51, columna=3. Verifica C51. Si sigue pendiente, repite únicamente la verificación, no el SQL de activación. Con conflict o error revisa la causa antes de tocar la celda. Si no hay permisos de escritura, revisa que la cuenta de servicio tenga acceso de Editor. No compartas credenciales ni datos de clientes.

El servicio de 50 minutos termina a las 09:50 y reserva el bloque de 09:00 a 10:00. Los 10 minutos restantes no se ofrecen como cita. Solo se admite una reserva de 50 o 60 minutos en el bloque, también al editar. Los servicios con otras duraciones no se ofrecen en la agenda vinculada. La sincronización no es instantánea. En una edición manual exactamente simultánea sobre la misma celda, Google y Supabase no comparten una transacción. No edites esa celda mientras se guarda.
