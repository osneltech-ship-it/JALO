# JALO · corrección de profesionales y diagnóstico de origen

Este parche se aplica sobre JALO con el módulo 20 instalado. No sustituye api/index.js, no cambia las claves ni desactiva las protecciones. Sólo cambia el mapeo de nombres de TRADELE. No es una corrección universal de errores de origen.

## Diagnóstico inmediato, sin desplegar

Desde la raíz del proyecto en VS Code, con Node 20 o superior:

    node scripts/revisar-origen-jalo.mjs

Si utilizas otro dominio de tu proyecto JALO, sustituye la dirección por la exacta que aparece en Vercel → Settings → Domains:

    node scripts/revisar-origen-jalo.mjs https://www.jalocitas.com

El script consulta una ficha pública y los horarios. No crea citas, no usa sesión ni imprime nombres de clientes o claves. Sin argumento comprueba https://jalocitas.com. No uses el script con dominios ajenos. No continúa tras un redireccionamiento.

- Perfil: HTTP 403 · Origen no autorizado. Confirma que la dirección pertenezca al proyecto de JALO. No permitas dominios arbitrarios. Si necesitas un alias propio adicional, en Vercel → Settings → Environment Variables → Production añade el origen HTTPS exacto en APP_ALLOWED_ORIGINS. Conserva otros valores válidos separados por comas. No incluyas rutas, comodines o null. Vuelve a desplegar. El dominio principal y www ya están admitidos en el ZIP entregado.
- Perfil: HTTP 200. El servidor aceptó ese origen para esta llamada. Si la app aún falla, revisa la dirección que muestra la app instalada o el navegador y la cabecera Origin de la solicitud fallida. No borres los datos de la app. Nunca compartas cookies, tokens ni la clave de Sheets.
- Google Sheets: no detectado. Revisa la activación y el valor exacto de TRADELE_BUSINESS_ID en Production. La prueba no demuestra acceso de escritura.

## Corregir los nombres de TRADELE

1. Copia los archivos en la raíz de JALO, donde está package.json.
2. En Supabase → SQL Editor, ejecuta sólo database/20b_tradele_profesionales.sql completo. Sustituye la función que reconoce a los profesionales, no modifica citas ni activa nada. El resultado esperado es Edgar Gámez (0), Dulce Millan (1), Manuel López (2). Si sale -1, no actives hasta revisar el nombre.
3. Comprueba npm test y npm run build. Publica los cambios con tu flujo de GitHub/Vercel, sin claves. No vuelvas a ejecutar database/20_tradele.sql, porque reemplazaría el mapeo corregido por el antiguo.
4. Verifica TRADELE_BUSINESS_ID en Production: negocio-38de0e4f-34a3-4a07-8e12-960953f668ea. Debe coincidir con public.businesses.id del negocio, no el usuario. Mantén TRADELE_GOOGLE_JSON y CRON_SECRET sin cambios.
5. Repite la verificación de lectura del paso 8 de INSTALAR_TRADELE.md. Si la lectura funciona y la conexión sigue desactivada, tras comprobar que TRADELE usa la misma copia, activa una sola vez:

    select public.jalo_tradele_enable('negocio-38de0e4f-34a3-4a07-8e12-960953f668ea');

6. Comprueba que los horarios disponibles se ofrezcan sólo en punto y que la prueba de diagnóstico indique Google Sheets activo. Si sale 08:15 o 08:30 no des por hecha la conexión. No hay que editar la hoja para comprobar esto.
