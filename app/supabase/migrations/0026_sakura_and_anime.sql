-- 0026_sakura_and_anime.sql
-- Additive: Sakura room theme + frame style, and the two anime-style VIP
-- entry sounds, added to the admin-editable allowed lists.

insert into public.system_settings (key, value) values
  ('vip_room_themes_allowed', '["royal","neon","fire","ocean","galaxy","candy","forest","ice","aurora","midnight","sakura"]'::jsonb),
  ('vip_frame_styles', '["ring","orbit","glow","sparkles","rainbow","aurora","inferno","prism","sakura"]'::jsonb),
  ('vip_entry_sounds_allowed', '["chime","fanfare","sparkle","drums","magic","anime","hero"]'::jsonb)
on conflict (key) do update set value = excluded.value;
