# Actualizar tu proyecto a JALO 1.1

Esta entrega sustituye la interfaz de demostración por el inicio oficial de JALO. No incluye negocios inventados, registros iniciales ni selector de roles. El logo original se conserva.

## Si ya tienes el proyecto en VS Code y GitHub

1. Haz una copia de tu carpeta actual.
2. Copia el contenido de la carpeta JALO del ZIP sobre tu proyecto. Conserva la carpeta `.git` que ya tienes; no está incluida en este paquete. Conserva también tus variables privadas si las añades posteriormente.
3. Desde la terminal de VS Code ejecuta:

```bash
npm install
npm test
npm run build
npm run dev
```

4. Comprueba la portada en http://localhost:5173. El catálogo estará vacío hasta que registres y apruebes negocios reales.
5. Guarda los cambios en tu repositorio:

```bash
git add .
git commit -m "JALO: interfaz oficial y acceso por permisos"
git push
```

Si tu repositorio ya está vinculado a Vercel, el despliegue utilizará el código actualizado. Usa el preset Other, comando `npm run build` y carpeta de salida `dist`. Mantén `api`, `server`, `database`, `scripts` y `public` dentro del repositorio.

## Configuración al final, por apartados

Puedes trabajar ahora en la interfaz sin crear `.env.local`. Cuando termines, sigue README.md en este orden:

1. Supabase: base de datos, almacenamiento, correo de registro y autenticación.
2. Administración: correo del propietario y secreto para cookies.
3. Cobranza: tarifas por negocio y tarea programada.
4. WhatsApp: número comercial, consentimiento y plantillas aprobadas.
5. Notificaciones push: claves VAPID.
6. Google Calendar: OAuth. iPhone permite importar el archivo .ics.

Hasta conectar estos servicios, las cuentas y reservas mostrarán un aviso de indisponibilidad. La aplicación no genera confirmaciones ficticias. Las vistas de negocio y administración requieren sesión y permisos reales; no se habilitan con un selector en el navegador.

## Antes de abrir al público

Las pruebas incluidas verifican permisos, reglas monetarias y carga de las vistas; no sustituyen una prueba integral con tus servicios. Conecta las cuentas y comprueba registro, aprobación del negocio, reserva simultánea del mismo horario, cancelación, sellos, cobro, suspensión, reactivación y entrega real de recordatorios. WhatsApp y calendario necesitan configuración externa. La invitación por cercanía funciona con la app abierta; una PWA no garantiza ubicación continua cuando está cerrada.
