-- 0020_vip_room_themes.sql
-- Additive: VIP room theme choice on profiles + theme feature switches.

alter table public.profiles add column if not exists vip_room_theme text not null default 'royal';

insert into public.system_settings (key, value) values
  ('vip_room_theme_enabled', 'true'::jsonb),
  ('vip_room_themes_allowed', '["royal","neon","fire","ocean","galaxy","candy"]'::jsonb)
on conflict (key) do nothing;
