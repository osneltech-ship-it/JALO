# Actualizar JALO

## Qué incluye esta versión

- Catálogo renovado en esmeralda y grafito, buscador directo y anuncios debajo del catálogo, con reproducción voluntaria.
- Navegación de ficha por servicios, fotos y opiniones. Formulario de reserva con los servicios, horario, contacto y total visibles.
- Un cálculo de horarios compartido por el checkout de cliente, la reserva rápida y el alta desde negocio. Los conflictos de agenda permiten revisar otro horario conservando el resto del formulario.
- Acceso a Hoy y Nueva cita desde la agenda. Accesos a revisiones desde el inicio de administración.
- Importes con hasta dos decimales, mensajes sobre las condiciones de ofertas y consulta de agenda separada de las interrupciones del calendario externo.
- Fondos y anuncios servidos en WebP. Se conservan los recursos originales y los iconos instalables.
- Validación SQL de horario semanal y diagnóstico de funciones de Supabase.

## Actualización de una instalación existente

1. Conserva tu repositorio y tus variables de entorno. Haz un respaldo de Supabase y trabaja primero sobre una copia de prueba.
2. Integra la carpeta JALO. Ejecuta `npm ci`, `npm test`, `npm run build` y `npm run smoke`.
3. Ejecuta `database/DIAGNOSTICO_FUNCIONES.sql` en la copia de Supabase. Cada fila devuelta es una función que la aplicación solicita y que debe recuperarse del esquema de tu instalación. El diagnóstico identifica nombres. Comprueba también firmas, tablas, políticas y almacenamiento.
4. En la copia de prueba, aplica `database/04_horario_semanal.sql` y verifica citas fuera de horario, altas simultáneas y cancelación. El cambio añade un trigger a la tabla existente. Respeta el horario semanal para escrituras nuevas o cambios de fecha y hora. Los negocios con el formato de horario anterior siguen usando sus reglas existentes.
5. Prueba en un despliegue previo los enlaces cortos, el alta rápida, la reserva del cliente, la creación desde negocio, la cancelación, la revisión de transferencias y los avisos de cada canal. Prueba también iPhone y Android, tanto en navegador como instalado.
6. Despliega tras comprobar esos recorridos. Conserva la versión anterior para revertir. Para retirar el cambio SQL de horario puedes quitar el trigger `jalo_validate_appointment_weekly_hours` de `public.appointments` con una migración de reversión revisada.

## Una instalación nueva

Los SQL históricos construyen el esquema base. El ZIP original carece de las definiciones de varias funciones utilizadas por el checkout, los enlaces cortos, los pagos y otros módulos. Completa primero el esquema con las migraciones o con el respaldo **solo de estructura** del proyecto existente, sin credenciales ni datos de clientes. El diagnóstico incluido ayuda a localizar las funciones faltantes. Ejecuta la migración 04 y las pruebas de integración después de restaurar ese esquema.

## Decisiones de esta entrega

Los precios del contrato, el cálculo de comisión y la política de promociones conservan la configuración de origen. El precio de la reserva se muestra antes de confirmar. Para aplicar descuentos automáticamente hace falta definir servicios elegibles, vigencia, acumulación e importe que se guardará en la cita.

El reagendado, lista de espera, nuevo estado de inasistencia, horarios con descansos y feriados, seguimiento integral de avisos y expansión a más ciudades requieren cambios coordinados en el esquema y sus funciones. Quedan pendientes de implementar. Las pruebas del paquete verifican el código local. El envío de avisos, el checkout con tu base y la revisión de transferencias deben validarse en una copia conectada.
