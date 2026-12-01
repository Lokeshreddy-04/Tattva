-- TATTVA Scroll: community facts with editorial approval, plus reactions and comments.
create table if not exists public.scroll_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  body text not null check (char_length(body) between 10 and 1200),
  image_url text,
  author_name text not null default 'TATTVA reader',
  status text not null default 'pending' check (status in ('pending','published','rejected')),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.scroll_posts enable row level security;
drop policy if exists "Scroll posts are visible to readers and moderators" on public.scroll_posts;
create policy "Scroll posts are visible to readers and moderators" on public.scroll_posts for select to anon, authenticated using (status='published' or auth.uid()=user_id or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
drop policy if exists "Readers can submit pending Scroll posts" on public.scroll_posts;
create policy "Readers can submit pending Scroll posts" on public.scroll_posts for insert to authenticated with check (auth.uid()=user_id and status='pending');
drop policy if exists "Admins can moderate Scroll posts" on public.scroll_posts;
create policy "Admins can moderate Scroll posts" on public.scroll_posts for update to authenticated using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')) with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
grant select on public.scroll_posts to anon, authenticated;
grant insert on public.scroll_posts to authenticated;
grant update on public.scroll_posts to authenticated;
create index if not exists scroll_posts_status_created_idx on public.scroll_posts(status,created_at desc);

create table if not exists public.scroll_likes (
  id uuid primary key default gen_random_uuid(),
  story_key text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint scroll_likes_story_user_unique unique(story_key,user_id)
);
alter table public.scroll_likes enable row level security;
drop policy if exists "Scroll likes are readable" on public.scroll_likes;
create policy "Scroll likes are readable" on public.scroll_likes for select to anon, authenticated using (true);
drop policy if exists "Readers can like Scroll stories" on public.scroll_likes;
create policy "Readers can like Scroll stories" on public.scroll_likes for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "Readers can remove own Scroll likes" on public.scroll_likes;
create policy "Readers can remove own Scroll likes" on public.scroll_likes for delete to authenticated using (auth.uid()=user_id);
grant select on public.scroll_likes to anon, authenticated;
grant insert,delete on public.scroll_likes to authenticated;

create table if not exists public.scroll_comments (
  id uuid primary key default gen_random_uuid(),
  story_key text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default 'TATTVA reader',
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
alter table public.scroll_comments enable row level security;
drop policy if exists "Scroll comments are readable" on public.scroll_comments;
create policy "Scroll comments are readable" on public.scroll_comments for select to anon, authenticated using (true);
drop policy if exists "Readers can comment on Scroll stories" on public.scroll_comments;
create policy "Readers can comment on Scroll stories" on public.scroll_comments for insert to authenticated with check (auth.uid()=user_id);
grant select on public.scroll_comments to anon, authenticated;
grant insert on public.scroll_comments to authenticated;
create index if not exists scroll_comments_story_created_idx on public.scroll_comments(story_key,created_at);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('scroll-images','scroll-images',true,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'];
drop policy if exists "Public can view Scroll images" on storage.objects;
create policy "Public can view Scroll images" on storage.objects for select to anon,authenticated using (bucket_id='scroll-images');
drop policy if exists "Users can upload their own Scroll images" on storage.objects;
create policy "Users can upload their own Scroll images" on storage.objects for insert to authenticated with check (bucket_id='scroll-images' and (storage.foldername(name))[1]=auth.uid()::text);
