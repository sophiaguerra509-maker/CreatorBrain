# Orden seguro de migraciones Supabase

El proyecto ya tiene el esquema inicial `001_creatorbrain_schema.sql`. **No vuelvas a ejecutar 001** sobre la base de datos que ya contiene las tablas.

Antes de habilitar el modo multiusuario, ejecuta en Supabase > SQL Editor, en este orden:

1. `002_creatorbrain_security_and_constraints.sql` — asegura punch cards circulares y favoritos que solo apunten a hooks visibles.
2. `003_creatorbrain_rls_hardening.sql` — valida enlaces de calendario, restringe reportes y añade lectura mínima de nombres de autores públicos.
3. `004_creatorbrain_atomic_actions.sql` — añade RPC seguras para vistas y reportes comunitarios.
4. `005_creatorbrain_application_fields.sql` — añade `total_steps`, deduplicación de notificaciones y campos de aplicación heredados.
5. `006_creatorbrain_business_rules.sql` — aplica límites de perforaciones y protege las reglas de moderación.
6. `007_creatorbrain_authenticated_table_grants.sql` — concede privilegios SQL al rol `authenticated` sin desactivar RLS.

Las migraciones correctivas 002–007 son idempotentes. Puedes volver a ejecutarlas si Supabase informa que una operación nombrada ya existe; no borran tablas ni filas. Ejecuta una por una y espera `Success` antes de pasar a la siguiente.


Después:

- Comprueba que las tablas `profiles`, `goals`, `goal_steps`, `hooks`, `calendar_events`, `brainstorm_notes`, `brainstorm_threads` y `notifications` existan.
- Comprueba que el bucket privado `profile-photos` exista.
- Añade `http://localhost:3000/auth-callback.html` en Authentication > URL Configuration > Redirect URLs para pruebas locales (y la URL real de producción cuando exista).
- Configura `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SITE_URL` en `.env`, añade `CREATORBRAIN_DATA_BACKEND=supabase` y reinicia el servidor. Esto habilita la pantalla de registro/login; las rutas de datos ya estarán protegidas por sesión y RLS.
- Crea la cuenta real desde la pantalla de acceso y confirma el correo.
- Ejecuta la vista previa y luego la importación real siguiendo `docs/IMPORTAR_DATOS_SUPABASE.md`. Al terminar, refresca la aplicación.

No compartas la clave `service_role`. Solo se usa temporalmente desde PowerShell para importar los datos legacy.

## Migración correctiva 007 — privilegios SQL

Ejecutar `007_creatorbrain_authenticated_table_grants.sql` una sola vez en SQL Editor, después de las migraciones 001–006. Esta migración corrige el caso en que RLS tiene políticas pero el rol `authenticated` no recibió privilegios SQL de tabla. No elimina registros ni desactiva RLS. Las políticas por propietario y visibilidad siguen controlando qué filas puede consultar o modificar cada cuenta.
