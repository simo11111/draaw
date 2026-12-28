-- 0030_more_frames.sql
-- Additive: Dragon, Flame Core and Storm join the VIP frame style list.

insert into public.system_settings (key, value) values
  ('vip_frame_styles', '["ring","orbit","glow","sparkles","rainbow","aurora","inferno","prism","sakura","nebula","phoenix","crystal","dragon","flamecore","storm"]'::jsonb)
on conflict (key) do update set value = excluded.value;
