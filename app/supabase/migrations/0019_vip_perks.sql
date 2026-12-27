-- 0019_vip_perks.sql
-- Additive: per-player VIP banner choice + per-perk feature switches and the
-- list of banner styles the administrator allows.

alter table public.profiles add column if not exists vip_banner text not null default 'royal';

insert into public.system_settings (key, value) values
  ('vip_frame_enabled', 'true'::jsonb),
  ('vip_badge_enabled', 'true'::jsonb),
  ('vip_name_enabled', 'true'::jsonb),
  ('vip_join_sound_enabled', 'true'::jsonb),
  ('vip_banner_enabled', 'true'::jsonb),
  ('vip_invite_special_enabled', 'true'::jsonb),
  ('vip_banners_allowed', '["royal","neon","fire","ocean","galaxy"]'::jsonb)
on conflict (key) do nothing;
