-- TATTVA user bookmarks
-- Run this script in Supabase Dashboard > SQL Editor.
create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id text not null,
  article_title text not null,
  article_category text not null,
  article_excerpt text not null,
  article_image text not null,
  created_at timestamptz not null default now(),
  constraint bookmarks_user_story_unique unique (user_id, story_id)
);

alter table public.bookmarks enable row level security;

drop policy if exists "Users can read their own bookmarks" on public.bookmarks;
create policy "Users can read their own bookmarks"
  on public.bookmarks for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can add their own bookmarks" on public.bookmarks;
create policy "Users can add their own bookmarks"
  on public.bookmarks for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own bookmarks" on public.bookmarks;
create policy "Users can remove their own bookmarks"
  on public.bookmarks for delete
  to authenticated
  using (auth.uid() = user_id);

create index if not exists bookmarks_user_created_idx
  on public.bookmarks (user_id, created_at desc);


-- TATTVA article likes
create table if not exists public.article_likes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id text not null,
  article_title text not null,
  article_category text not null,
  article_excerpt text not null,
  article_image text not null,
  created_at timestamptz not null default now(),
  constraint article_likes_user_story_unique unique (user_id, story_id)
);

alter table public.article_likes enable row level security;

drop policy if exists "Users can read their own article likes" on public.article_likes;
create policy "Users can read their own article likes"
  on public.article_likes for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can add their own article likes" on public.article_likes;
create policy "Users can add their own article likes"
  on public.article_likes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own article likes" on public.article_likes;
create policy "Users can remove their own article likes"
  on public.article_likes for delete
  to authenticated
  using (auth.uid() = user_id);

create index if not exists article_likes_user_created_idx
  on public.article_likes (user_id, created_at desc);


-- Compatibility migration for existing article_likes tables.
alter table public.article_likes
  add column if not exists article_title text not null default '',
  add column if not exists article_category text not null default '',
  add column if not exists article_excerpt text not null default '',
  add column if not exists article_image text not null default '';

alter table public.article_likes enable row level security;

grant select, insert, delete on public.article_likes to authenticated;
