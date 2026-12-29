-- READ-ONLY post-migration verification. Run after 0033-0037.

-- 1. RLS enabled everywhere expected (all true).
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('profile_likes','profile_drawings','words','friendships',
                  'friend_requests','room_invites','reports','rankings',
                  'player_statistics','player_achievements','match_players',
                  'system_settings','profiles')
order by relname;

-- 2. No client write grants on locked tables (expect 0 rows).
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon','authenticated')
  and privilege_type in ('INSERT','UPDATE','DELETE')
  and table_name in ('profile_likes','profile_drawings','words','friendships',
                     'friend_requests','room_invites');
-- reports: only column-level INSERT should remain (check 3); system_settings: none for anon.
select grantee, privilege_type from information_schema.role_table_grants
where table_schema='public' and table_name='system_settings' and grantee='anon';

-- 3. Reports column grants (expect exactly the 5 content columns).
select grantee, column_name, privilege_type
from information_schema.column_privileges
where table_schema='public' and table_name='reports' and grantee='authenticated'
order by column_name;

-- 4. Policies present (spot-check names).
select tablename, policyname, cmd
from pg_policies
where schemaname='public'
  and tablename in ('player_statistics','player_achievements','rankings',
                    'match_players','reports','system_settings','friendships',
                    'friend_requests','room_invites')
order by tablename, policyname;

-- 5. Rankings period_key backfill + unique index.
select period, period_key, count(*) from public.rankings
group by period, period_key order by period, period_key;
select indexname from pg_indexes
where schemaname='public' and tablename='rankings' order by indexname;

-- 6. Functions exist with expected signatures; apply_match_result is
--    service-role only (check ACL does not list anon/authenticated).
select proname, pg_get_function_identity_arguments(oid) as args, proacl
from pg_proc
where pronamespace='public'::regnamespace
  and proname in ('handle_new_user','can_view_profile','lookup_players',
                  'public_profiles','apply_match_result','protect_profile_fields')
order by proname;

-- 7. Indexes from 0037 exist.
select indexname from pg_indexes
where schemaname='public'
  and indexname in ('rankings_season_period_points_idx','matches_host_idx',
    'matches_winner_idx','friend_requests_sender_status_idx',
    'dm_receiver_unread_idx','profile_likes_liker_idx',
    'profile_drawings_profile_saved_idx','guest_accounts_last_seen_idx',
    'profiles_username_prefix_idx','profiles_display_name_trgm_idx')
order by indexname;

-- 8. Avatar bucket is raster-only.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id='avatars';
