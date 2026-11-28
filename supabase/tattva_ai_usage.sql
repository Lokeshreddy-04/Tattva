-- TATTVA AI usage quotas. Apply once in the Supabase SQL Editor.
create table if not exists public.tattva_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (timezone('utc', now()))::date,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, usage_date)
);

alter table public.tattva_ai_usage enable row level security;
revoke all on public.tattva_ai_usage from anon, authenticated;

create or replace function public.consume_tattva_ai_quota(p_daily_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  new_count integer;
  safe_limit integer := greatest(1, least(coalesce(p_daily_limit, 1), 100));
begin
  if current_user_id is null then
    return false;
  end if;

  insert into public.tattva_ai_usage (user_id, usage_date, request_count)
  values (current_user_id, (timezone('utc', now()))::date, 1)
  on conflict (user_id, usage_date)
  do update set request_count = public.tattva_ai_usage.request_count + 1
  where public.tattva_ai_usage.request_count < safe_limit
  returning request_count into new_count;

  return found;
end;
$$;

revoke all on function public.consume_tattva_ai_quota(integer) from public;
grant execute on function public.consume_tattva_ai_quota(integer) to authenticated;
