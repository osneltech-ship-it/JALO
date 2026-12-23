# JALO 18 — Perfil compacto y cierre de reserva

Este parche incremental parte de JALO 18 con el parche de contacto premium. Contiene exclusivamente los archivos modificados, una prueba de regresión y esta guía. No requiere migración ni cambio de configuración.

## Instalación
1. Haz una copia de tu proyecto actual y extrae el ZIP en la carpeta raíz de JALO (la que contiene package.json). Acepta reemplazar los archivos coincidentes.
2. En la terminal de Visual Studio Code ejecuta `npm test` y `npm run build`.
3. Publica los cambios mediante tu proceso habitual de GitHub y Vercel.
4. Una vez publicado, recarga la app o ciérrala y vuelve a abrirla para recibir la versión nueva.

## Cambios
- Contacto compacto: tarjetas de 48 px de altura mínima, iconos reducidos y dos WhatsApps en columnas si caben. Se mantienen los destinos, nombres personalizados, Google Maps, teléfono y la accesibilidad.
- Cuenta de negocio > Mi imagen > Editar descripción: abre solamente esa sección del editor existente. Incluye contador de 500 caracteres y conserva el procedimiento de Guardar cambios.
- Si el cliente cierra el formulario de reserva con X, Atrás o Escape, el borrador de ese formulario se descarta. Las respuestas tardías de disponibilidad ya no pueden reescribirlo.
- Si recarga mientras el formulario sigue abierto, se recuperan los datos correspondientes al intento activo. Los borradores antiguos sin una entrada de historial válida no se abren solos.
- El anticipo que ya se generó en el servidor conserva su recuperación y su comprobante. Cerrar un formulario no cancela una cita ya enviada al servidor.

## Comprobación tras publicar
- Abre el perfil desde un teléfono con uno y con dos WhatsApps. Verifica cada destino y Maps.
- Como negocio, entra en Mi imagen, edita la descripción, guarda y comprueba que aparece públicamente.
- Como cliente, abre una reserva, escribe datos, cierra con X o Atrás y actualiza. Debe permanecer en el perfil sin abrir el formulario. Repite recargando sin cerrar el formulario: deben recuperarse los datos. Comprueba también el paso de anticipo sin abandonar el pago.
- Se ejecutaron 65 pruebas automatizadas y compilación correcta; queda la verificación de estos flujos en la app publicada y en un teléfono real.

No se modifica Supabase, los pagos, el worker de WhatsApp, las notificaciones, las comisiones ni las reglas de agenda.
