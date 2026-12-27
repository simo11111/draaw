-- 0024_vip_entry_sound.sql
-- Additive: VIP room-entry sound choice on profiles + the switch rows for
-- the newer admin-editable feature flags. The app falls back gracefully
-- (chime sound, defaults) until this is applied.

alter table public.profiles
  add column if not exists vip_entry_sound text not null default 'chime';

insert into public.system_settings (key, value) values
  ('vip_entry_sounds_allowed', '["chime","fanfare","sparkle"]'::jsonb),
  ('friend_request_notifications', 'true'::jsonb),
  ('profile_likes_enabled', 'true'::jsonb),
  ('saved_drawings_max', '3'::jsonb),
  ('vip_saved_drawings_max', '10'::jsonb),
  ('achievements_enabled', 'true'::jsonb),
  ('room_invites_enabled', 'true'::jsonb),
  ('guest_play_enabled', 'true'::jsonb),
  ('support_contact', '""'::jsonb)
on conflict (key) do nothing;
