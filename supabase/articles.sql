-- TATTVA editorial content system
-- Run in Supabase SQL Editor after the existing bookmarks schema.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'reader' check (role in ('reader','admin')),
  created_at timestamptz not null default now()
);

insert into public.profiles (id, role)
select id, 'reader' from auth.users
on conflict (id) do nothing;

create or replace function public.handle_new_tattva_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role) values (new.id, 'reader')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_tattva on auth.users;
create trigger on_auth_user_created_tattva
  after insert on auth.users
  for each row execute procedure public.handle_new_tattva_user();

create or replace function public.is_tattva_admin()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke all on function public.is_tattva_admin() from public;
grant execute on function public.is_tattva_admin() to authenticated;

alter table public.profiles enable row level security;
drop policy if exists "Users can read their own TATTVA profile" on public.profiles;
create policy "Users can read their own TATTVA profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_tattva_admin());

grant select on public.profiles to authenticated;

create table if not exists public.articles (
  slug text primary key check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null,
  category text not null,
  excerpt text not null,
  hero_image text not null default '',
  content text not null default '',
  sources jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','review','published')),
  author_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

-- Keep the base schema compatible with the editorial UI and existing databases.
alter table public.articles
  add column if not exists author_name text not null default 'TATTVA Editorial';

create index if not exists articles_status_published_idx
  on public.articles (status, published_at desc);
create index if not exists articles_category_idx on public.articles (category);

alter table public.articles enable row level security;
drop policy if exists "Published TATTVA articles are public" on public.articles;
drop policy if exists "Public can read published TATTVA articles" on public.articles;
drop policy if exists "TATTVA admins can read all articles" on public.articles;

-- Anonymous visitors can read published articles without needing admin permissions.
create policy "Public can read published TATTVA articles"
  on public.articles for select to anon, authenticated
  using (status = 'published');

-- Signed-in admins can additionally read drafts and articles awaiting review.
create policy "TATTVA admins can read all articles"
  on public.articles for select to authenticated
  using (public.is_tattva_admin());

drop policy if exists "TATTVA admins can insert articles" on public.articles;
create policy "TATTVA admins can insert articles"
  on public.articles for insert to authenticated
  with check (public.is_tattva_admin() and (author_id is null or author_id = (select auth.uid())));

drop policy if exists "TATTVA admins can update articles" on public.articles;
create policy "TATTVA admins can update articles"
  on public.articles for update to authenticated
  using (public.is_tattva_admin())
  with check (public.is_tattva_admin());

drop policy if exists "TATTVA admins can delete articles" on public.articles;
create policy "TATTVA admins can delete articles"
  on public.articles for delete to authenticated
  using (public.is_tattva_admin());

grant select on public.articles to anon, authenticated;
grant insert, update, delete on public.articles to authenticated;

-- Promote your own account after signing up. Replace the email before running:
-- update public.profiles
-- set role = 'admin'
-- where id = (select id from auth.users where email = 'YOUR_LOGIN_EMAIL');
