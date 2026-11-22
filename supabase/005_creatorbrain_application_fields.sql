-- CreatorBrain · migración 005
-- Completa columnas que necesita la interfaz actual y el importador.

alter table public.goals
  add column if not exists total_steps integer not null default 10;
alter table public.goals
  drop constraint if exists goals_total_steps_check;
alter table public.goals
  add constraint goals_total_steps_check check (total_steps between 3 and 12);

alter table public.notifications
  add column if not exists dedupe_key text;
create unique index if not exists notifications_user_dedupe_key_idx
  on public.notifications(user_id, dedupe_key)
  where dedupe_key is not null;

alter table public.chat_history
  add column if not exists engine text,
  add column if not exists notice text;
