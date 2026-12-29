-- Drops 0037 indexes and restores public system_settings reads (MD-39/40).
drop index if exists public.rankings_season_period_points_idx;
drop index if exists public.matches_host_idx;
drop index if exists public.matches_winner_idx;
drop index if exists public.friend_requests_sender_status_idx;
drop index if exists public.dm_receiver_unread_idx;
drop index if exists public.profile_likes_liker_idx;
drop index if exists public.profile_drawings_profile_saved_idx;
drop index if exists public.guest_accounts_last_seen_idx;
drop index if exists public.room_invites_receiver_pending_idx;
drop index if exists public.friend_invites_expiry_idx;
drop index if exists public.profiles_username_prefix_idx;
drop index if exists public.profiles_display_name_trgm_idx;
drop policy if exists "system settings public keys" on public.system_settings;
create policy "system settings readable" on public.system_settings for select
  to anon, authenticated using (true);
revoke select (key, value) on public.system_settings from authenticated;
grant select on public.system_settings to anon, authenticated;
