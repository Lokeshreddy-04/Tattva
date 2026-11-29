-- TATTVA article cover image storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'article-images',
  'article-images',
  true,
  5242880,
  array['image/jpeg','image/png','image/webp','image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view TATTVA article images" on storage.objects;
create policy "Public can view TATTVA article images"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'article-images');

drop policy if exists "TATTVA admins can upload article images" on storage.objects;
create policy "TATTVA admins can upload article images"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'article-images'
  and exists (
    select 1 from public.profiles
    where profiles.id = auth.uid()
      and profiles.role = 'admin'
  )
);

drop policy if exists "TATTVA admins can delete article images" on storage.objects;
create policy "TATTVA admins can delete article images"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'article-images'
  and exists (
    select 1 from public.profiles
    where profiles.id = auth.uid()
      and profiles.role = 'admin'
  )
);
