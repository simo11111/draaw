-- 0010_avatar_builder_and_photo.sql
-- Additive: avatar builder config + profile photo support. Safe to run after 0009.

alter table public.profiles
  add column if not exists avatar_config jsonb;

-- Avatar image URL is already used by the app; ensure the column exists for older projects.
alter table public.profiles
  add column if not exists avatar_url text;

-- Constrain avatar_config shape loosely (object or null) without breaking existing rows.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_avatar_config_object'
  ) then
    alter table public.profiles
      add constraint profiles_avatar_config_object
      check (avatar_config is null or jsonb_typeof(avatar_config) = 'object');
  end if;
end $$;

-- Storage bucket for profile photos (idempotent). Public read so avatars render everywhere.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Storage policies (idempotent). Owners manage files under <uid>/...
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Avatar images are public'
  ) then
    create policy "Avatar images are public"
      on storage.objects for select
      using (bucket_id = 'avatars');
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Users upload own avatar'
  ) then
    create policy "Users upload own avatar"
      on storage.objects for insert
      with check (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Users update own avatar'
  ) then
    create policy "Users update own avatar"
      on storage.objects for update
      using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Users delete own avatar'
  ) then
    create policy "Users delete own avatar"
      on storage.objects for delete
      using (bucket_id = 'avatars' and auth.uid()::text = (storage.foldername(name))[1]);
  end if;
end $$;
