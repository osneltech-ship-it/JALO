# Actualizar a JALO 2.0

Sigue README.md, apartados Actualizar sin perder tus datos, Registro sin verificación y Administrador por UUID. Sustituyen las instrucciones de versiones anteriores.

1. Copia el proyecto conservando .git y .env.local.
2. Ejecuta database/03_cliente_v2.sql en Supabase. NO repitas 01_schema.sql si ya lo ejecutaste.
3. Desactiva Confirm email en Supabase para el flujo de registro solicitado.
4. Asigna tu cuenta creadora por UUID, si todavía no tiene ese rol.
5. Ejecuta npm install, npm test y npm run build.
6. Revisa http://localhost:5173/preview.html tras npm run dev.
7. Sube los cambios con git add ., git commit y git push.

Esta entrega no contiene claves privadas ni cambia automáticamente tu despliegue.
