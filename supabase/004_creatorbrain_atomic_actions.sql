-- CreatorBrain · migración 004
-- Operaciones atómicas que no deben depender de contadores enviados por el cliente.

create or replace function public.increment_public_hook_view(p_hook_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_views integer;
begin
  if auth.uid() is null then raise exception 'Autenticación requerida.'; end if;
  update public.hooks
    set views = views + 1
    where id = p_hook_id and visibility = 'public' and is_hidden = false
      and author_id <> auth.uid()
    returning views into updated_views;
  if updated_views is null then raise exception 'Hook no disponible.'; end if;
  return updated_views;
end;
$$;
revoke all on function public.increment_public_hook_view(uuid) from public;
grant execute on function public.increment_public_hook_view(uuid) to authenticated;

create or replace function public.report_public_hook(
  p_hook_id uuid,
  p_reason text,
  p_comment text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  report_total integer;
  hidden_now boolean;
begin
  if current_user_id is null then raise exception 'Autenticación requerida.'; end if;
  if p_reason not in ('inapropiado','spam','ofensivo','otro') then raise exception 'Motivo de reporte no válido.'; end if;
  if length(coalesce(p_comment,'')) > 500 then raise exception 'El comentario es demasiado largo.'; end if;
  perform 1 from public.hooks h
    where h.id = p_hook_id and h.visibility = 'public'
      and h.is_hidden = false and h.author_id <> current_user_id
    for update;
  if not found then raise exception 'Este hook no se puede reportar.'; end if;
  insert into public.hook_reports (hook_id, reporter_id, reason, comment)
  values (p_hook_id, current_user_id, p_reason, coalesce(p_comment,''));
  select count(*) into report_total from public.hook_reports where hook_id = p_hook_id and status = 'pending';
  if report_total >= 3 then
    update public.hooks set is_hidden = true where id = p_hook_id;
  end if;
  select is_hidden into hidden_now from public.hooks where id = p_hook_id;
  return jsonb_build_object('reports', report_total, 'hidden', coalesce(hidden_now,false));
exception
  when unique_violation then raise exception 'Ya reportaste este hook.';
end;
$$;
revoke all on function public.report_public_hook(uuid,text,text) from public;
grant execute on function public.report_public_hook(uuid,text,text) to authenticated;

create or replace function public.consume_chat_daily_quota(p_limit integer default 5)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  new_count integer;
begin
  if current_user_id is null then raise exception 'Autenticación requerida.'; end if;
  if p_limit < 1 or p_limit > 100 then raise exception 'Límite no válido.'; end if;
  insert into public.chat_daily_usage (user_id, usage_date, request_count)
  values (current_user_id, current_date, 1)
  on conflict (user_id, usage_date) do update
    set request_count = public.chat_daily_usage.request_count + 1
    where public.chat_daily_usage.request_count < p_limit
  returning request_count into new_count;
  return new_count is not null;
end;
$$;
revoke all on function public.consume_chat_daily_quota(integer) from public;
grant execute on function public.consume_chat_daily_quota(integer) to authenticated;
