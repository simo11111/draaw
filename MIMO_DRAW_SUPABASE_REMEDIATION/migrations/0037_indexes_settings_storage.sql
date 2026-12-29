-- 0037 - MD-35 indexes, MD-39/40 system-settings allowlist + avatar storage.
-- Apply after 0036. Non-destructive. NOTE: migration numbering has a
-- historical gap (0013 never existed in the repo); do NOT renumber or
-- backfill it - the ledger note lives in the remediation package README.

-- ---------------------------------------------------------------- indexes
create extension if not exists pg_trgm;

create index if not exists rankings_season_period_points_idx
  on public.rankings (season_id, period, period_key, points desc);
create index if not exists matches_host_idx on public.matches (host_id, finished_at desc);
create index if not exists matches_winner_idx on public.matches (winner_id, finished_at desc);
create index if not exists friend_requests_sender_status_idx
  on public.friend_requests (sender_id, status, created_at desc);
create index if not exists dm_receiver_unread_idx
  on public.dm_messages (receiver_id, read_at, created_at desc);
create index if not exists profile_likes_liker_idx on public.profile_likes (liker_id);
create index if not exists profile_drawings_profile_saved_idx
  on public.profile_drawings (profile_id, saved_at desc);
create index if not exists guest_accounts_last_seen_idx on public.guest_accounts (last_seen_at);
create index if not exists room_invites_receiver_pending_idx
  on public.room_invites (receiver_id, created_at desc) where dismissed_at is null;
create index if not exists friend_invites_expiry_idx
  on public.friend_invites (expires_at) where dismissed_at is null and accepted_at is null;
-- Prefix lookup (0035) + trigram fallback for display-name search.
create index if not exists profiles_username_prefix_idx
  on public.profiles (username text_pattern_ops);
create index if not exists profiles_display_name_trgm_idx
  on public.profiles using gin (lower(display_name) gin_trgm_ops);

-- ------------------------------------------------------- system settings
-- Was: anon+authenticated could select every key incl. updated_by, so any
-- future sensitive key would be public by default. Now: authenticated may
-- read only the known public keys (exactly SYSTEM_KEY_MAP in
-- server/systemSettings.ts, already served to clients by the Worker) and
-- only key/value columns. Anon gets nothing; Worker uses service role.
-- Adding a setting: add its key here in a new migration if clients need it.
revoke all on public.system_settings from anon, authenticated;
grant select (key, value) on public.system_settings to authenticated;

drop policy if exists "system settings readable" on public.system_settings;
create policy "system settings public keys" on public.system_settings for select
  to authenticated
  using (key in (
    'default_round_seconds', 'default_points_goal', 'default_max_players',
    'guess_points', 'drawer_per_guess', 'drawer_all_bonus', 'choosing_seconds',
    'round_end_seconds', 'host_grace_seconds', 'chat_enabled', 'dm_enabled',
    'reports_enabled', 'registrations_open', 'maintenance_mode',
    'maintenance_text', 'announcement_enabled', 'announcement_text',
    'xp_base', 'xp_exponent', 'join_rate_per_min', 'chat_rate_per_10s',
    'stroke_rate_per_10s', 'empty_room_grace_seconds', 'presence_stale_seconds',
    'invite_ttl_minutes', 'report_cooldown_seconds', 'vip_enabled',
    'vip_monthly_price', 'vip_yearly_price', 'vip_lifetime_price',
    'vip_frame_enabled', 'vip_badge_enabled', 'vip_name_enabled',
    'vip_join_sound_enabled', 'vip_banner_enabled', 'vip_invite_special_enabled',
    'vip_banners_allowed', 'vip_room_theme_enabled', 'vip_room_themes_allowed',
    'vip_frame', 'vip_frame_styles', 'friend_request_notifications',
    'profile_likes_enabled', 'saved_drawings_max', 'vip_saved_drawings_max',
    'achievements_enabled', 'room_invites_enabled', 'guest_play_enabled',
    'support_contact', 'admin_contact_username', 'max_chat_length',
    'welcome_text', 'vip_entry_sounds_allowed', 'vip_entry_fx_enabled'
  ));

-- ---------------------------------------------------------------- storage
-- Avatars are raster-only (SVG can carry scripts). 0010/0002 already set
-- this; re-assert in case the bucket was edited in the dashboard.
-- Existing SVG objects are NOT deleted here: list them with the package
-- pre-check query and remove/replace them manually.
update storage.buckets
set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'],
    file_size_limit = 2097152
where id = 'avatars';
