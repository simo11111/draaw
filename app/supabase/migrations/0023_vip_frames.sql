-- 0023_vip_frames.sql
-- Additive: VIP avatar frame choice on profiles + the frame style list.

alter table public.profiles add column if not exists vip_frame text not null default 'ring';

insert into public.system_settings (key, value) values
  ('vip_frame_styles', '["ring","orbit","glow","sparkles","rainbow"]'::jsonb)
on conflict (key) do nothing;
