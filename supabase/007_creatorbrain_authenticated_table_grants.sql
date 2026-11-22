-- CreatorBrain · migración correctiva 007
-- Concede privilegios SQL a usuarios autenticados.
-- IMPORTANTE: estos GRANT no sustituyen RLS; las políticas existentes
-- siguen limitando cada fila al propietario y los hooks públicos permitidos.
-- No elimina ni modifica registros.

-- PostgREST necesita USAGE del esquema además de privilegios por tabla.
grant usage on schema public to authenticated;

-- Perfil: cada cuenta solo puede leer/crear/actualizar su propio perfil (RLS).
grant select, insert, update on table public.profiles to authenticated;

-- Datos privados de cada cuenta (RLS de propietario ya definida en 001/003).
grant select, insert, update, delete on table public.goals to authenticated;
grant select, insert, update, delete on table public.goal_steps to authenticated;
grant select, insert, update, delete on table public.calendar_events to authenticated;
grant select, insert, update, delete on table public.brainstorm_notes to authenticated;
grant select, insert, update, delete on table public.brainstorm_threads to authenticated;
grant select, insert, update, delete on table public.chat_history to authenticated;
grant select on table public.chat_daily_usage to authenticated;
grant select, insert, update on table public.notifications to authenticated;
grant select, insert on table public.user_activity to authenticated;

-- Hooks: SELECT se limita por RLS a hooks propios o públicos visibles.
-- Las escrituras quedan limitadas al autor mediante las políticas existentes.
grant select, insert, update, delete on table public.hooks to authenticated;

-- Interacciones comunitarias. UPDATE en likes solo permite la fila del usuario,
-- requerido por el upsert idempotente que usa la aplicación.
grant select, insert, update, delete on table public.hook_likes to authenticated;
drop policy if exists "likes own update" on public.hook_likes;
create policy "likes own update" on public.hook_likes
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant select, insert, delete on table public.hook_favorites to authenticated;
-- Los reportes se leen por su autor; las inserciones pasan exclusivamente
-- por la RPC report_public_hook, que aplica las reglas de moderación.
grant select on table public.hook_reports to authenticated;

-- Contenido editorial publicado: lectura únicamente, como indica RLS.
grant select on table public.newsletter_articles to authenticated;

-- Estadísticas solo para eventos pertenecientes a la cuenta (RLS).
grant select, insert, update on table public.publication_stats to authenticated;

-- La vista pública expone únicamente id y display_name, con security_invoker.
grant select on table public.public_creator_profiles to authenticated;
