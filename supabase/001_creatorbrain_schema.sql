-- CreatorBrain · PostgreSQL / Supabase
-- Primera migración: estructura multiusuario y políticas de acceso.
-- Ejecutar en Supabase > SQL Editor, después de crear un proyecto.
create extension if not exists pgcrypto;

-- Perfil público básico asociado a la cuenta de autenticación.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  bio text not null default '',
  niche text not null default '',
  social_networks text[] not null default '{}',
  posting_frequency text not null default '',
  avatar_path text,
  preferred_language text not null default 'es'
    check (preferred_language in ('es','en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Se crea un perfil vacío al registrar una cuenta.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  metric text not null default '',
  target_value text not null default '',
  deadline date,
  punch_shape text not null default 'circle'
    check (punch_shape = 'circle'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists goals_user_id_idx on public.goals(user_id);

-- Límite de negocio: máximo cinco objetivos activos por cuenta.
create or replace function public.enforce_max_five_goals()
returns trigger language plpgsql as $$
declare
  current_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  select count(*) into current_count
  from public.goals
  where user_id = new.user_id
    and (tg_op = 'INSERT' or id <> new.id);
  if current_count >= 5 then
    raise exception 'Cada cuenta puede tener como máximo cinco objetivos.';
  end if;
  return new;
end;
$$;

drop trigger if exists goals_max_five on public.goals;
create trigger goals_max_five
before insert or update of user_id on public.goals
for each row execute function public.enforce_max_five_goals();

create table if not exists public.goal_steps (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  position integer not null check (position > 0),
  description text not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(goal_id, position)
);
create index if not exists goal_steps_goal_id_idx on public.goal_steps(goal_id);

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  event_date date not null,
  format text not null default '',
  platform text not null default '',
  tags text[] not null default '{}',
  status text not null default 'planned'
    check (status in ('planned','published','draft')),
  hook_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists calendar_events_user_date_idx
  on public.calendar_events(user_id, event_date);

create table if not exists public.brainstorm_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  x numeric not null default 50,
  y numeric not null default 50,
  color text not null default 'yellow',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists brainstorm_notes_user_idx on public.brainstorm_notes(user_id);

create table if not exists public.brainstorm_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  note_a uuid not null references public.brainstorm_notes(id) on delete cascade,
  note_b uuid not null references public.brainstorm_notes(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (note_a <> note_b),
  unique(note_a, note_b)
);

-- Hooks: solo los públicos son visibles para toda la comunidad.
create table if not exists public.hooks (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  category text not null,
  visibility text not null default 'private'
    check (visibility in ('private','public')),
  source text not null default 'community'
    check (source in ('community','personal')),
  is_hidden boolean not null default false,
  views integer not null default 0 check (views >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hooks_public_created_idx
  on public.hooks(created_at desc) where visibility = 'public' and is_hidden = false;
create index if not exists hooks_author_idx on public.hooks(author_id);

alter table public.calendar_events
  drop constraint if exists calendar_events_hook_id_fkey;
alter table public.calendar_events
  add constraint calendar_events_hook_id_fkey
  foreign key (hook_id) references public.hooks(id) on delete set null;

create table if not exists public.hook_likes (
  user_id uuid not null references auth.users(id) on delete cascade,
  hook_id uuid not null references public.hooks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, hook_id)
);

create table if not exists public.hook_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  hook_id uuid not null references public.hooks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, hook_id)
);

create table if not exists public.hook_reports (
  id uuid primary key default gen_random_uuid(),
  hook_id uuid not null references public.hooks(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  comment text not null default '',
  status text not null default 'pending'
    check (status in ('pending','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  unique(hook_id, reporter_id)
);

-- Newsletter/tendencias son contenido global, no datos privados del perfil.
create table if not exists public.newsletter_articles (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  title text not null,
  summary text not null default '',
  category text not null,
  source_name text not null default '',
  source_url text not null,
  language text not null default 'en' check (language in ('es','en')),
  published_at timestamptz,
  status text not null default 'published'
    check (status in ('draft','published','archived')),
  created_at timestamptz not null default now()
);
create index if not exists newsletter_category_week_idx
  on public.newsletter_articles(category, week_start desc)
  where status = 'published';

create table if not exists public.publication_stats (
  event_id uuid primary key references public.calendar_events(id) on delete cascade,
  reach integer not null default 0 check (reach >= 0),
  interactions integer not null default 0 check (interactions >= 0),
  followers_gained integer not null default 0 check (followers_gained >= 0)
);

create table if not exists public.chat_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question text not null,
  answer text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists chat_history_user_date_idx
  on public.chat_history(user_id, created_at desc);

create table if not exists public.chat_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  request_count integer not null default 0 check (request_count >= 0),
  primary key(user_id, usage_date)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null,
  kind text not null default 'general',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.user_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  section text not null,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- RLS: privacidad por propietario. Hooks públicos son la única excepción comunitaria.
alter table public.profiles enable row level security;
alter table public.goals enable row level security;
alter table public.goal_steps enable row level security;
alter table public.calendar_events enable row level security;
alter table public.brainstorm_notes enable row level security;
alter table public.brainstorm_threads enable row level security;
alter table public.hooks enable row level security;
alter table public.hook_likes enable row level security;
alter table public.hook_favorites enable row level security;
alter table public.hook_reports enable row level security;
alter table public.newsletter_articles enable row level security;
alter table public.publication_stats enable row level security;
alter table public.chat_history enable row level security;
alter table public.chat_daily_usage enable row level security;
alter table public.notifications enable row level security;
alter table public.user_activity enable row level security;

create policy "profiles read own" on public.profiles
for select to authenticated using (id = (select auth.uid()));
create policy "profiles insert own" on public.profiles
for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles update own" on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- Vista limitada para mostrar el nombre del autor en hooks comunitarios
-- sin exponer correo, biografía, foto ni preferencias privadas.
create or replace view public.public_creator_profiles as
select id, display_name from public.profiles;
grant select on public.public_creator_profiles to authenticated;

create policy "goals own all" on public.goals
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "goal steps through owned goal" on public.goal_steps
for all to authenticated
using (exists (select 1 from public.goals g where g.id = goal_id and g.user_id = (select auth.uid())))
with check (exists (select 1 from public.goals g where g.id = goal_id and g.user_id = (select auth.uid())));

create policy "calendar own all" on public.calendar_events
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "brainstorm notes own all" on public.brainstorm_notes
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "brainstorm threads own all" on public.brainstorm_threads
for all to authenticated using (
  user_id = (select auth.uid())
  and exists (select 1 from public.brainstorm_notes n where n.id = note_a and n.user_id = (select auth.uid()))
  and exists (select 1 from public.brainstorm_notes n where n.id = note_b and n.user_id = (select auth.uid()))
)
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.brainstorm_notes n where n.id = note_a and n.user_id = (select auth.uid()))
  and exists (select 1 from public.brainstorm_notes n where n.id = note_b and n.user_id = (select auth.uid()))
);

create policy "hooks public or own read" on public.hooks
for select to authenticated
using ((visibility = 'public' and is_hidden = false) or author_id = (select auth.uid()));
create policy "hooks insert own" on public.hooks
for insert to authenticated with check (author_id = (select auth.uid()));
create policy "hooks update own" on public.hooks
for update to authenticated using (author_id = (select auth.uid()))
with check (author_id = (select auth.uid()));
create policy "hooks delete own" on public.hooks
for delete to authenticated using (author_id = (select auth.uid()));

create policy "likes visible hooks" on public.hook_likes
for select to authenticated using (
  exists (select 1 from public.hooks h where h.id = hook_id
    and ((h.visibility = 'public' and h.is_hidden = false) or h.author_id = (select auth.uid())))
);
create policy "likes own insert" on public.hook_likes
for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (
    select 1 from public.hooks h where h.id = hook_id
    and h.visibility = 'public' and h.is_hidden = false
  )
);
create policy "likes own delete" on public.hook_likes
for delete to authenticated using (user_id = (select auth.uid()));

create policy "favorites own all" on public.hook_favorites
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "reports own insert/read" on public.hook_reports
for select to authenticated using (reporter_id = (select auth.uid()));
create policy "reports insert own" on public.hook_reports
for insert to authenticated with check (reporter_id = (select auth.uid()));

create policy "newsletter published read" on public.newsletter_articles
for select to authenticated using (status = 'published');

create policy "stats own read" on public.publication_stats
for select to authenticated using (
  exists (select 1 from public.calendar_events e where e.id = event_id and e.user_id = (select auth.uid()))
);
create policy "stats own write" on public.publication_stats
for all to authenticated using (
  exists (select 1 from public.calendar_events e where e.id = event_id and e.user_id = (select auth.uid()))
)
with check (
  exists (select 1 from public.calendar_events e where e.id = event_id and e.user_id = (select auth.uid()))
);

create policy "chat history own all" on public.chat_history
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "chat usage own all" on public.chat_daily_usage
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "notifications own all" on public.notifications
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "activity own all" on public.user_activity
for all to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Storage bucket para fotos de perfil: los objetos se guardan bajo la carpeta
-- cuyo primer segmento es el UUID del usuario autenticado.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "profile photo read own folder" on storage.objects
for select to authenticated using (
  bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy "profile photo upload own folder" on storage.objects
for insert to authenticated with check (
  bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy "profile photo update own folder" on storage.objects
for update to authenticated using (
  bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
) with check (
  bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
);
create policy "profile photo delete own folder" on storage.objects
for delete to authenticated using (
  bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
);
