-- TATTVA community features: editor attribution, reactions and follows.
alter table public.articles add column if not exists author_name text not null default 'TATTVA Editorial';

create table if not exists public.article_reactions (
  id uuid primary key default gen_random_uuid(),
  article_slug text not null references public.articles(slug) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('Insightful','Curious','Inspiring','Surprising')),
  created_at timestamptz not null default now(),
  constraint article_reactions_article_user_unique unique(article_slug,user_id)
);
alter table public.article_reactions enable row level security;
drop policy if exists "Anyone can read article reaction counts" on public.article_reactions;
create policy "Anyone can read article reaction counts" on public.article_reactions for select to anon, authenticated using (true);
drop policy if exists "Users can add their own article reaction" on public.article_reactions;
create policy "Users can add their own article reaction" on public.article_reactions for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can update their own article reaction" on public.article_reactions;
create policy "Users can update their own article reaction" on public.article_reactions for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can remove their own article reaction" on public.article_reactions;
create policy "Users can remove their own article reaction" on public.article_reactions for delete to authenticated using (auth.uid() = user_id);

create table if not exists public.editor_follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references auth.users(id) on delete cascade,
  editor_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint editor_follows_unique unique(follower_id,editor_id),
  constraint editor_cannot_follow_self check (follower_id <> editor_id)
);
alter table public.editor_follows enable row level security;
drop policy if exists "Users can read their own editor follows" on public.editor_follows;
create policy "Users can read their own editor follows" on public.editor_follows for select to authenticated using (auth.uid() = follower_id);
drop policy if exists "Users can follow editors" on public.editor_follows;
create policy "Users can follow editors" on public.editor_follows for insert to authenticated with check (auth.uid() = follower_id);
drop policy if exists "Users can unfollow editors" on public.editor_follows;
create policy "Users can unfollow editors" on public.editor_follows for delete to authenticated using (auth.uid() = follower_id);

create index if not exists article_reactions_slug_idx on public.article_reactions(article_slug);
create index if not exists editor_follows_editor_idx on public.editor_follows(editor_id);

-- Ensure the client roles have the table privileges required before RLS policies are evaluated.
grant select on public.article_reactions to anon, authenticated;
grant insert, update, delete on public.article_reactions to authenticated;
grant select, insert, delete on public.editor_follows to authenticated;
