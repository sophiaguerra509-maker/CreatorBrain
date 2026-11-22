# CreatorBrain · Etapa 4.5 — Pasos personalizados en Punch Cards

## Cambios
- El formulario de creación de objetivos SMART incluye una lista de pasos, uno por línea.
- La cantidad de líneas debe coincidir con el número de perforaciones elegido (3 a 12).
- Cada paso se guarda en `public.goal_steps.description`; el estado de avance se guarda en `completed_at`.
- Las perforaciones completan el siguiente paso sin borrar su descripción.
- Deshacer una perforación vuelve a dejar el paso pendiente, conservando su texto.
- Cada Punch Card muestra la lista de pasos y permite editarla para objetivos existentes.
- La tarjeta SMART de Inicio muestra también la ruta de pasos del primer objetivo.

## Base de datos
No requiere una migración SQL nueva. La tabla `goal_steps` ya contiene `description`, `position` y `completed_at`, y la migración 007 ya concede los permisos de tabla necesarios al rol `authenticated`, sujetos a las políticas RLS existentes.

## Validaciones
- Entre 3 y 12 pasos.
- Debe existir exactamente un paso por perforación.
- No se permiten líneas vacías.
- Cada descripción admite hasta 120 caracteres.

## Instalación
Usa la carpeta interior que contiene `server.js`, `lib`, `public` y `package.json`. Copia el `.env` propio a esa carpeta. No ejecutes migraciones SQL adicionales.

## Corrección 4.5.1 — Enrutamiento de edición
- Se registró `PUT /api/objetivos/:id/plan` en el enrutador HTTP principal. Antes la lógica existía en el adaptador Supabase, pero el enrutador principal devolvía 404 antes de llegar a ella.
- En modo JSON legado se responde con un mensaje explícito indicando que la edición de planes requiere el backend Supabase; no se simula un guardado.
