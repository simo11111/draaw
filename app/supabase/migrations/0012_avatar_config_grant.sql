-- 0012_avatar_config_grant.sql
-- Additive: authenticated players may update avatar_config (migration 0010
-- added the column but no column grant, so profile saves that include it
-- failed with "permission denied for table profiles"). Re-granting the
-- cosmetic columns is idempotent.

grant update (
  display_name,
  avatar_url,
  avatar_seed,
  avatar_color,
  avatar_config,
  avatar_frame,
  country,
  bio,
  privacy
) on public.profiles to authenticated;
