-- CreatorBrain · migración correctiva 002
-- Refuerza dos decisiones del producto: punch cards circulares y favoritos
-- que solo puedan apuntar a hooks que la persona puede ver.

alter table public.goals
  drop constraint if exists goals_punch_shape_check;
alter table public.goals
  add constraint goals_punch_shape_check check (punch_shape = 'circle');

-- La vista solo expone nombre e ID y respeta las políticas RLS de profiles.
create or replace view public.public_creator_profiles
with (security_invoker = true) as
select id, display_name from public.profiles;
grant select on public.public_creator_profiles to authenticated;

-- Reemplazar la política anterior por una que valide tanto la propiedad del
-- favorito como la visibilidad del hook asociado.
drop policy if exists "favorites own all" on public.hook_favorites;
drop policy if exists "favorites visible hooks read" on public.hook_favorites;
drop policy if exists "favorites visible hooks insert" on public.hook_favorites;
drop policy if exists "favorites own delete" on public.hook_favorites;

create policy "favorites visible hooks read" on public.hook_favorites
for select to authenticated using (
  user_id = (select auth.uid()) and exists (
    select 1 from public.hooks h where h.id = hook_id
      and ((h.visibility = 'public' and h.is_hidden = false)
        or h.author_id = (select auth.uid()))
  )
);
create policy "favorites visible hooks insert" on public.hook_favorites
for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (
    select 1 from public.hooks h where h.id = hook_id
      and ((h.visibility = 'public' and h.is_hidden = false)
        or h.author_id = (select auth.uid()))
  )
);
create policy "favorites own delete" on public.hook_favorites
for delete to authenticated using (user_id = (select auth.uid()));
