# JALO · Disponibilidad y permisos de dispositivo

Parche incremental para el proyecto JALO(20261224-035557).zip. Contiene únicamente los archivos modificados o añadidos. No sustituye el proyecto completo.

## Instalación (en este orden)

1. Guarda una copia de tu proyecto y respalda tu base de datos. Descomprime el ZIP en otra carpeta. No subas el ZIP a GitHub.
2. En el proyecto Supabase que usa JALO, abre **SQL Editor → New query**. Copia el contenido completo de `database/19_disponibilidad.sql` y pulsa **Run**. No repitas los scripts 01–18. Si aparece un error, detente y no publiques el código nuevo. La migración es transaccional; comprueba los límites de los turnos con datos ficticios antes de confirmar. Al repetirla no se reinicia la configuración guardada.
3. Copia las carpetas `api`, `database`, `public`, `server` y `tests` en la raíz de tu proyecto. Combina las carpetas y reemplaza los archivos coincidentes, sin eliminar los demás. No sustituyas tu configuración privada.
4. Desde la terminal de VS Code, en la carpeta del proyecto, ejecuta `npm test` y `npm run build`. Si falta alguna dependencia, usa `npm ci` primero. La compilación genera los recursos versionados, no hay que copiar dist/ manualmente.
5. Haz commit de los cambios y súbelos a GitHub para que Vercel publique el proyecto. No se necesitan nuevas variables de entorno, ni cambiar Northflank, Baileys o WhatsApp. Conserva tu configuración push existente.
6. Cuando termine el despliegue, cierra y vuelve a abrir la app para cargar la versión nueva. Si una pestaña ya estaba abierta, recárgala. Confirma que la agenda muestra el botón **Configurar** y que las reservas muestran horarios disponibles.

## Uso en el panel de negocio

- **Agenda → Disponibilidad → Configurar**: la fecha inicial es la seleccionada en la agenda, o hoy si la fecha ya pasó. También puedes entrar desde **Mi negocio → Disponibilidad y profesionales**.
- **Bloqueos**: elige la fecha, deja marcado **Día completo** o desmárcalo para elegir desde y hasta. Pulsa **Agregar bloqueo**. Puedes repetirlo en otras fechas o en varios tramos de una misma fecha. Pulsa **Guardar disponibilidad**. Para reabrir, pulsa **Quitar** y vuelve a guardar.
- **Profesionales**: elige un nombre. **Todo el horario del negocio** está activo por defecto. Desmárcalo para definir su semana, días y hasta cuatro turnos por día. Al cambiar de profesional se conservan los cambios del formulario hasta guardar. Los turnos solo restringen la jornada, no amplían el horario general ni anulan pausas o bloqueos. Para volver al horario general, vuelve a marcar esa casilla y guarda.
- Para el creador, en **Editar negocio → Disponibilidad y profesionales**, el botón de disponibilidad guarda por separado. Si cambias la lista de profesionales o el horario general primero guarda el perfil, y después edita la disponibilidad.
- Los horarios se asocian al nombre exacto del profesional, tal como se usa en la agenda actual. Si cambias un nombre, revisa la disponibilidad del nuevo nombre. Los ajustes de los profesionales nuevos parten del horario general.
- Los días bloqueados se aplican una sola vez. Los turnos de cada profesional se repiten semanalmente. El reloj es el de Sonora. Los límites son inclusivos al iniciar y exclusivos al finalizar.
- No se cancelan ni se mueven citas. Si un cambio deja fuera una cita activa, hay que resolverla antes de guardar. Si otro dispositivo cambió el horario, recarga la agenda para recuperar la versión más reciente.
- Cada reserva consulta la disponibilidad de la fecha elegida. La validación de Supabase también cubre reservas desde enlaces, solicitudes a domicilio, anticipos, citas creadas por el negocio y reprogramaciones.

## Notificaciones y ubicación

- El aviso se presenta únicamente al inicio, no tapa una reserva ni se muestra en los enlaces directos. Se oculta al completar ambos permisos, al cerrarlo con la X o al pasar 18 segundos sin interacción. Al descartarlo, el próximo recordatorio se aplaza siete días en ese navegador y cuenta. La app no solicita los permisos automáticamente.
- **Cliente → Mi cuenta → Notificaciones y ubicación** o **Negocio → Mi negocio → Notificaciones y ubicación**: activa y prueba avisos, desactívalos o comprueba la ubicación. Para retirar el permiso de ubicación usa los ajustes del navegador. La app no almacena coordenadas desde este aviso.
- Para vincular avisos se necesita iniciar sesión, tener el servicio push configurado y permitir notificaciones. En iPhone, abre JALO desde el icono de la pantalla de inicio. Los permisos dependen del navegador y del dispositivo.

## Prueba sugerida

Usa un negocio de prueba y una fecha futura sin citas. Bloquea de 13:00 a 15:00. Un servicio de 60 minutos puede empezar a las 12:00 o a las 15:00, pero no a las 12:30. Marca otro día completo y confirma que no hay horas para ningún profesional. Limita a una persona a 09:00–12:00 y deja a otra con todo el horario. Comprueba ambos perfiles y deshaz los bloqueos de prueba. Revisa también la edición de una cita futura y la X del aviso en ambos perfiles.
