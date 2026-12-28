-- 0031_sounds_and_free_themes.sql
-- Additive: three new VIP entry sounds in the allowed list, and the two
-- newest free game themes (ocean, forest) in the theme check constraint.

insert into public.system_settings (key, value) values
  ('vip_entry_sounds_allowed', '["chime","fanfare","sparkle","drums","magic","anime","hero","taiko","orchestra","phoenix"]'::jsonb)
on conflict (key) do update set value = excluded.value;

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.user_settings'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%crimson%'
  loop
    execute format('alter table public.user_settings drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.user_settings
  add constraint user_settings_theme_check
  check (theme in ('crimson', 'ember', 'rose', 'ocean', 'forest', 'inferno', 'frost', 'aurora', 'sakura'));
