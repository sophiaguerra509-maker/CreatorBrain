# Despliegue de CreatorBrain en Render

Esta guía publica CreatorBrain como un Web Service de Node.js. La persistencia multiusuario sigue en Supabase; Render ejecuta el servidor y no debe utilizar `data/db.json` como almacenamiento compartido.

## Archivos de despliegue incluidos

- `render.yaml`: Blueprint de Render con `npm ci`, `npm start`, plan Free para pruebas y health check `/healthz`.
- `.node-version`: fija Node.js 22.
- `.env.example`: plantilla local sin secretos.
- `server.js`: en producción exige Supabase y expone `/healthz`; bloquea registros públicos cuando `ALLOW_PUBLIC_SIGNUPS=false`.
- La beta privada oculta el botón de registro y permite aceptar invitaciones de Supabase creando una contraseña desde el enlace de invitación.

## Antes de desplegar

1. Crea un repositorio **privado** en GitHub para CreatorBrain.
2. Sube el contenido de esta carpeta raíz (la que contiene `server.js`, `package.json`, `render.yaml`, `lib/` y `public/`).
3. Verifica que `.env` no se encuentre en el repositorio. El `.gitignore` lo excluye. Nunca subas la clave `service_role`; utiliza solo la Publishable key en `SUPABASE_ANON_KEY`.
4. En Render, conecta el repositorio y crea el servicio desde el Blueprint `render.yaml`.
5. Render pedirá `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SITE_URL`. Introduce la URL raíz del proyecto Supabase, la Publishable key y la URL pública HTTPS que Render asigne al servicio.
6. Espera a que Render asigne el subdominio público y comprueba `https://TU-SERVICIO.onrender.com/healthz`. Debe responder `status: ok`.

## Configuración de Supabase Auth

En Supabase → Authentication → URL Configuration:

- Cambia **Site URL** a `https://TU-SERVICIO.onrender.com`.
- Añade como Redirect URL exacta `https://TU-SERVICIO.onrender.com/auth-callback.html`.
- Conserva `http://localhost:3000/auth-callback.html` para desarrollo local si todavía lo necesitas.

Reemplaza `TU-SERVICIO` por el subdominio real que Render asigne. No adivines ni uses una URL de ejemplo. Actualiza también la variable `SITE_URL` en Render con esa misma dirección y redepliega si la cambiaste después de crear el servicio.

## Acceso solo por invitación

Para que la beta no admita registros abiertos: en Supabase → Authentication → Sign In / Providers (o la configuración de Auth del proyecto), desactiva **Allow new users to sign up**. Render ya define `ALLOW_PUBLIC_SIGNUPS=false`, por lo que CreatorBrain oculta «Crear cuenta» y rechaza registros enviados directamente a su API.

Para invitar a una persona: Supabase → Authentication → Users → **Add user** → **Send invitation**. Introduce su correo y envía la invitación. El enlace llevará a `auth-callback.html`, donde la persona podrá crear su contraseña. Añade la URL de callback de producción a la lista de Redirect URLs antes de enviar invitaciones.

## Prueba privada inicial

1. Abre el enlace público en una ventana normal e inicia sesión con la cuenta existente.
2. Invita una segunda cuenta de prueba desde Supabase Dashboard y acepta la invitación en otro navegador o ventana privada.
3. Comprueba que cada cuenta solo ve sus propios objetivos, pasos, hooks privados, calendario, notas, perfil y fotografía.
4. Comprueba que un hook solo aparece en el banco comunitario si se publica expresamente.
5. Comprueba que una foto del ID Card persiste tras cerrar sesión y volver a entrar.
6. Revisa los registros del servicio en Render y las métricas de Supabase.

No invites a más personas hasta terminar esta prueba de aislamiento.

## Limitaciones del plan Free

El plan Free es adecuado para la prueba privada inicial, pero Render suspende servicios web gratuitos después de 15 minutos sin tráfico y el primer acceso posterior puede tardar alrededor de un minuto. El sistema de archivos del servicio es efímero: por eso los datos y las fotografías deben permanecer en Supabase, no en el disco local del servidor. Para una experiencia siempre activa, evalúa un plan de pago antes de abrir la aplicación a un público más amplio.
