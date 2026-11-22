-- CreatorBrain · migración 006
-- Refuerza reglas de negocio que no deben depender solo de la interfaz.

create or replace function public.enforce_goal_step_limit()
returns trigger language plpgsql as $$
declare
  max_steps integer;
  existing_steps integer;
begin
  select total_steps into max_steps
  from public.goals where id = new.goal_id
  for update;
  if max_steps is null then raise exception 'El objetivo no existe.'; end if;
  if new.position > max_steps then raise exception 'El objetivo ya alcanzó su número máximo de perforaciones.'; end if;
  select count(*) into existing_steps from public.goal_steps
    where goal_id = new.goal_id and id <> new.id;
  if new.position > existing_steps + 1 then raise exception 'Las perforaciones deben completarse en orden.'; end if;
  return new;
end;
$$;
drop trigger if exists goal_steps_within_total on public.goal_steps;
create trigger goal_steps_within_total
before insert or update of goal_id, position on public.goal_steps
for each row execute function public.enforce_goal_step_limit();

create or replace function public.prevent_goal_total_below_completed()
returns trigger language plpgsql as $$
declare
  completed_count integer;
begin
  if new.total_steps < old.total_steps then
    select count(*) into completed_count from public.goal_steps where goal_id = old.id;
    if new.total_steps < completed_count then
      raise exception 'El total no puede ser menor que las perforaciones ya completadas.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists goals_total_not_below_completed on public.goals;
create trigger goals_total_not_below_completed
before update of total_steps on public.goals
for each row execute function public.prevent_goal_total_below_completed();

-- Evita hilos duplicados si se intenta conectar el mismo par de notas en orden inverso.
create unique index if not exists brainstorm_threads_unordered_unique_idx
  on public.brainstorm_threads(user_id, least(note_a, note_b), greatest(note_a, note_b));

-- Los reportes solo se crean mediante la RPC que aplica el umbral de moderación.
drop policy if exists "reports insert own" on public.hook_reports;

-- Los contadores y la moderación solo se cambian desde RPC seguras, no desde PATCH directo.
create or replace function public.protect_hook_moderation_fields()
returns trigger language plpgsql as $$
begin
  if auth.uid() = old.author_id and (new.views <> old.views or new.is_hidden <> old.is_hidden) then
    raise exception 'Los contadores y el estado de moderación no se pueden editar directamente.';
  end if;
  return new;
end;
$$;
drop trigger if exists hooks_protect_moderation_fields on public.hooks;
create trigger hooks_protect_moderation_fields
before update on public.hooks
for each row execute function public.protect_hook_moderation_fields();

-- El usuario puede consultar su consumo, pero no reiniciar el contador mediante REST.
drop policy if exists "chat usage own all" on public.chat_daily_usage;
drop policy if exists "chat usage own read" on public.chat_daily_usage;
create policy "chat usage own read" on public.chat_daily_usage
for select to authenticated using (user_id = (select auth.uid()));
