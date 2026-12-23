# JALO — Accesos de ubicación y WhatsApp

Parche visual para la versión JALO 18 (domicilio y reservas recuperables).

## Instalar
1. Extrae el ZIP directamente en la carpeta raíz de JALO; reemplaza los tres archivos de public/ que coincidan. El archivo adicional de tests/ comprueba el componente.
2. En Visual Studio Code ejecuta `npm test` y `npm run build`.
3. Publica tus cambios normalmente en GitHub/Vercel. No hay cambios de Supabase, WhatsApp worker, datos, variables de entorno ni cuentas.

## Resultado esperado
- En el perfil público bajo la descripción, una tarjeta «Cómo llegar» con icono multicolor, Google Maps y dirección. Abre indicaciones hacia las coordenadas guardadas o la dirección y ciudad del negocio.
- Uno o dos botones «Enviar WhatsApp» con icono verde, propósito configurado y destino independiente.
- Acceso secundario para llamar al negocio, cuando hay teléfono válido.
- En teléfonos las tarjetas se apilan si no hay suficiente espacio; en pantallas anchas los dos WhatsApp pueden verse en columnas. El texto largo se ajusta sin cortarse.
- Los números no configurados o inválidos no generan botones, y no se repite un número. Si el negocio no tiene dirección ni coordenadas, no se inventa una ubicación.
- El componente también aparece en la vista previa «Mi imagen» del negocio.

## Verificación
58 pruebas Node aprobadas y compilación completada. No se modifica ningún servicio ni lógica de reservas. Verifica tras desplegar un negocio con un WhatsApp y otro con dos, desde teléfono e incógnito; abre Maps y cada WhatsApp. No se comprobó el flujo en el sitio en producción desde este entorno.
