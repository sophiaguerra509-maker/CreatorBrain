# Importación inicial de CreatorBrain a Supabase

El archivo `data/db.json` se conserva como respaldo y nunca se borra. El importador traslada los datos de la cuenta legacy `u1` a una cuenta Auth real.

## Qué importa

Importa el perfil `u1`, objetivos y perforaciones, hooks propios, calendario y estadísticas, notas e hilos de lluvia de ideas, notificaciones y actividad.

No importa perfiles/hooks de otras cuentas de demostración ni titulares antiguos del newsletter. Los tres favoritos y dos likes que apuntaban a hooks de otros usuarios demo se omiten; permanecen en `data/db.json` como respaldo, pero no aparecerán en el Candy Jar de la cuenta migrada. Así no atribuimos contenido de usuarios ficticios a cuentas reales.

## Antes de importar

1. Ejecutar SQL 002–007 siguiendo `supabase/README_MIGRATIONS.md`.
2. Añadir `http://localhost:3000/auth-callback.html` en Supabase > Authentication > URL Configuration > Redirect URLs.
3. Configurar `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SITE_URL` en `.env`.
4. Añadir `CREATORBRAIN_DATA_BACKEND=supabase` a `.env` y reiniciar el servidor.
5. Crear la cuenta real desde la pantalla de acceso y confirmar el correo.
6. En Supabase > Authentication > Users, copiar el UUID de esa cuenta.

## Ejecutar importación desde PowerShell

En la carpeta del proyecto, abre una ventana de PowerShell y define estas variables solo para esa sesión:

```powershell
$env:SUPABASE_URL="https://TU-PROYECTO.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="TU_SECRET_KEY"
$env:CREATORBRAIN_MIGRATION_USER_ID="UUID-DE-LA-CUENTA"
$env:CREATORBRAIN_LEGACY_USER_ID="u1"
```

La clave `service_role` es administrativa: nunca la pegues en el chat, nunca la pongas en el navegador y nunca la guardes en el repositorio.

Ejecuta primero la vista previa (no escribe nada):

```powershell
node scripts/migrate-json-to-supabase.js
```

Revisa los conteos y los favoritos demo que se omitirán. Si todo coincide, ejecuta:

```powershell
node scripts/migrate-json-to-supabase.js --apply
```

Cierra esa ventana de PowerShell al terminar para eliminar las variables temporales de la sesión. Refresca CreatorBrain y comprueba perfil, objetivos, Punch Cards, calendario, hooks, ideas y notificaciones.

## Seguridad y re-ejecución

- El modo predeterminado es vista previa.
- `--apply` exige URL, clave administrativa y UUID de una cuenta Auth existente.
- Se usan UUID deterministas y `upsert`; repetir la importación no duplica las mismas filas.
- Las políticas RLS siguen activas; la clave administrativa solo se usa desde Node.js local.
- Mantén `data/db.json` como respaldo hasta terminar las pruebas con dos cuentas reales.
