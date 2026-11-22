# CreatorBrain · migración multiusuario a Supabase

## Estado del proyecto

La aplicación conserva dos modos deliberadamente separados:

- **Modo local** (`CREATORBRAIN_DATA_BACKEND` no es `supabase`): conserva el prototipo JSON de una sola cuenta `u1`. La barra superior lo identifica como “Modo local · 1 cuenta”. No permite registrar/iniciar sesión, para evitar que una cuenta autenticada termine leyendo el JSON compartido.
- **Modo Supabase** (`CREATORBRAIN_DATA_BACKEND=supabase`): usa Supabase Auth, cookies HttpOnly y PostgREST con el token de la persona autenticada. Todas las rutas de datos privadas derivan el UUID del token verificado y RLS aplica en cada petición. No se usa `service_role` en las peticiones normales.

El modo Supabase está implementado y fue probado con un proveedor simulado. La instalación de desarrollo de CreatorBrain ya completó las migraciones 001–007 y la cuenta principal ya inició sesión. Antes de producción se debe validar RLS con dos cuentas reales.

## Módulos conectados

- Perfil e ID card, con fotos en el bucket privado `profile-photos` y URLs firmadas.
- Objetivos SMART y Punch Cards circulares; máximo cinco objetivos y pasos controlados también por PostgreSQL.
- Candy Jar y banco de hooks, hooks privados/públicos, likes, favoritos, vistas y reportes comunitarios.
- Calendario editorial, hooks vinculados y estadísticas.
- Lluvia de ideas, notas y red thread.
- Notificaciones y actividad.
- Newsletter/RSS internacional compartido con Tendencias de Inicio. No se presentan titulares antiguos de muestra como noticias actuales; RSS se consulta en vivo y aún no se persiste en `newsletter_articles`.

## Orden de SQL

El esquema inicial `001_creatorbrain_schema.sql` y las migraciones correctivas `002`–`007` ya están aplicados en la instancia de desarrollo descrita por este proyecto. No los vuelvas a ejecutar en esa base.

Antes de activar el modo Supabase, ejecuta en Supabase > SQL Editor, en orden:

1. `002_creatorbrain_security_and_constraints.sql`
2. `003_creatorbrain_rls_hardening.sql`
3. `004_creatorbrain_atomic_actions.sql`
4. `005_creatorbrain_application_fields.sql`
5. `006_creatorbrain_business_rules.sql`
6. `007_creatorbrain_authenticated_table_grants.sql`

La guía completa está en `supabase/README_MIGRATIONS.md`. Las migraciones 002–007 son correctivas e idempotentes y no eliminan tablas ni filas.

## Importación de datos legacy

`scripts/migrate-json-to-supabase.js` importa por defecto solo el perfil `u1` y sus datos relacionados: objetivos/perforaciones, hooks propios, calendario/estadísticas, notas/hilos, notificaciones y actividad. Usa UUID deterministas y `upsert`; `data/db.json` permanece intacto.

No importa los perfiles/hooks de otras cuentas demo ni las noticias antiguas. Los tres favoritos y dos likes que apuntan a hooks de esas cuentas demo se omiten porque no representan cuentas Auth reales. El detalle y los comandos PowerShell están en `docs/IMPORTAR_DATOS_SUPABASE.md`.

## Seguridad

- No se usa `SUPABASE_SERVICE_ROLE_KEY` en el navegador ni en las peticiones habituales.
- La clave Publishable/anon se usa junto con RLS; no sustituye las políticas.
- El propietario siempre se deriva de la sesión validada; nunca se acepta un `user_id` del navegador.
- Access/refresh tokens se guardan en cookies HttpOnly, SameSite=Lax y Secure en producción; no se guardan en `localStorage`.
- `data/db.json` se conserva como respaldo hasta verificar la importación y todos los módulos.

## Pruebas automatizadas

`npm test` ejecuta las pruebas automatizadas actuales con proveedor simulado. Cubren autenticación, cookies, modo local, modo Supabase, perfil, objetivos, hooks, comunidad, calendario, ideas, resumen, cliente PostgREST y reglas de Punch Cards. Estas pruebas no sustituyen la validación final contra el proyecto Supabase real ni la prueba con dos cuentas.

## Criterio para activar el modo multiusuario

1. Ejecutar SQL 002–007 en orden.
2. Añadir `http://localhost:3000/auth-callback.html` en Authentication > URL Configuration > Redirect URLs (y la URL real de producción cuando exista).
3. Confirmar que `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SITE_URL` estén en `.env`.
4. Añadir `CREATORBRAIN_DATA_BACKEND=supabase` a `.env` y reiniciar el servidor. Esto habilita la pantalla de registro/login y protege las rutas de datos con sesión/RLS.
5. Crear la cuenta real desde la pantalla de acceso y confirmar el correo.
6. Obtener el UUID de esa cuenta en Authentication > Users y ejecutar primero la vista previa del importador.
7. Si los conteos son correctos, importar los datos de `u1` con `--apply` y refrescar la aplicación.
8. Crear una segunda cuenta de prueba y comprobar que no puede leer ni modificar los datos privados de la primera.

No se debe activar el modo multiusuario antes de completar los pasos de SQL y configurar las URLs de retorno. La importación se hace después de crear la cuenta real.
