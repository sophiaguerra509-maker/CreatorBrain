# CreatorBrain · configuración de Supabase

## Preparación inicial

1. Crea un proyecto en Supabase y conserva la contraseña de la base de datos en un gestor seguro.
2. En SQL Editor ejecuta `001_creatorbrain_schema.sql` una sola vez. Si ya se ejecutó y las tablas existen, no lo vuelvas a ejecutar.
3. Ejecuta las migraciones correctivas `002` a `007` en orden, siguiendo `supabase/README_MIGRATIONS.md`.
4. En Authentication > Providers, habilita Email y decide si exigirás confirmación de correo.
5. En Authentication > URL Configuration, añade `http://localhost:3000/auth-callback.html` a Redirect URLs. Añade la URL de producción cuando exista.
6. En Project Settings > API, copia Project URL y Publishable key para `.env`. No uses `service_role` en el navegador.
7. Configura `.env` a partir de `.env.example` con `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SITE_URL`, `PORT` y, opcionalmente, `OPENAI_API_KEY`/`OPENAI_MODEL`.
8. Añade `CREATORBRAIN_DATA_BACKEND=supabase` a `.env` y reinicia el servidor.
9. Crea la cuenta de la creadora desde la pantalla de acceso y confirma el correo.
10. Importa los datos legacy de `u1` siguiendo `docs/IMPORTAR_DATOS_SUPABASE.md`.

## Arquitectura actual

- Supabase Auth administra cuentas y sesiones.
- Node verifica el access token; los tokens viajan en cookies HttpOnly.
- PostgREST recibe el token de cada cuenta, por lo que RLS decide qué filas puede consultar/modificar.
- Fotos de perfil se guardan en el bucket privado `profile-photos`; `profiles` guarda solo la ruta.
- El modo local sigue disponible cuando `CREATORBRAIN_DATA_BACKEND` no está en `supabase`; se identifica como “Modo local · 1 cuenta”.

## Privacidad

- Perfil, objetivos, Punch Cards, calendario, ideas, notificaciones y actividad son privados por cuenta.
- Solo los hooks que el autor publica se ven en la comunidad.
- Likes, favoritos y reportes pertenecen a la cuenta autenticada.
- Newsletter/RSS es contenido editorial global.
- Nunca compartas ni subas `.env` o `SUPABASE_SERVICE_ROLE_KEY`.

## Validación final

Después de importar, crea una segunda cuenta de prueba y comprueba que no puede leer ni editar el perfil, objetivos, calendario, ideas ni notificaciones de la primera. Ambas cuentas sí deben poder leer hooks públicos.


## Asistente conversacional

El asistente conversacional de IA fue retirado de la aplicación y de sus rutas HTTP. Las tablas históricas `chat_history` y `chat_daily_usage` pueden permanecer en el esquema existente por compatibilidad, pero la interfaz y el servidor actuales no las utilizan.
