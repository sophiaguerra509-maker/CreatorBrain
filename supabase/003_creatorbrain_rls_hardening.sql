-- CreatorBrain · migración correctiva 003
-- Endurece relaciones entre calendario/hooks y reportes comunitarios.
-- Idempotente: reemplaza únicamente políticas y función nombradas aquí.

-- Un evento del calendario solo puede enlazar un hook propiedad de la misma cuenta.
drop policy if exists "calendar own all" on public.calendar_events;
create policy "calendar own all" on public.calendar_events
for all to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and (
    hook_id is null
    or exists (
      select 1 from public.hooks h
      where h.id = hook_id
        and (
          h.author_id = (select auth.uid())
          or (h.visibility = 'public' and h.is_hidden = false)
        )
    )
  )
);

-- Solo se pueden reportar hooks públicos de otra persona.
drop policy if exists "reports insert own" on public.hook_reports;
create policy "reports insert own" on public.hook_reports
for insert to authenticated
with check (
  reporter_id = (select auth.uid())
  and exists (
    select 1 from public.hooks h
    where h.id = hook_id
      and h.visibility = 'public'
      and h.is_hidden = false
      and h.author_id <> (select auth.uid())
  )
);

-- RPC mínima para mostrar nombres de autores que sí tienen hooks públicos.
-- No revela correos, biografías, avatares ni preferencias privadas.
create or replace function public.public_creator_names(user_ids uuid[])
returns table(id uuid, display_name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name
  from public.profiles p
  where p.id = any(user_ids)
    and exists (
      select 1 from public.hooks h
      where h.author_id = p.id
        and h.visibility = 'public'
        and h.is_hidden = false
    );
$$;
revoke all on function public.public_creator_names(uuid[]) from public;
grant execute on function public.public_creator_names(uuid[]) to authenticated;
