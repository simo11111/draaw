-- 0029_frames_and_admin_settings.sql
-- Additive: three new VIP frame styles in the allowed list, and the two
-- newest admin-editable settings (max chat length, home welcome text).

insert into public.system_settings (key, value) values
  ('vip_frame_styles', '["ring","orbit","glow","sparkles","rainbow","aurora","inferno","prism","sakura","nebula","phoenix","crystal"]'::jsonb),
  ('max_chat_length', '140'::jsonb),
  ('welcome_text', '""'::jsonb)
on conflict (key) do update set value = excluded.value;
