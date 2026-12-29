-- READ-ONLY pre-migration checks. Run before 0033-0037; review every result.

-- 1. Migration ledger (if using Supabase CLI migrations). Expect 0001..0032
--    (0013 absent). If 0013 or anything >= 0033 appears, STOP and reconcile.
select version from supabase_migrations.schema_migrations order by version;

-- 2. Current RLS state for the tables this package touches.
select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('profile_likes','profile_drawings','words','friendships',
                  'friend_requests','room_invites','reports','rankings',
                  'player_statistics','player_achievements','match_players',
                  'system_settings','profiles')
order by relname;

-- 3. Client grants that 0033/0034/0037 will revoke (expect rows pre-apply).
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon','authenticated')
  and table_name in ('profile_likes','profile_drawings','words','friendships',
                     'friend_requests','room_invites','reports','system_settings')
order by table_name, grantee, privilege_type;

-- 4. Legacy avatar URLs that would block VALIDATE CONSTRAINT (0034).
--    Expect 0 ideally; NOT VALID still lets the migration apply.
select count(*) as invalid_avatar_urls
from public.profiles
where avatar_url is not null
  and not (char_length(avatar_url) <= 500 and avatar_url ~ '^https://');

select count(*) as oversized_avatar_configs
from public.profiles
where avatar_config is not null and pg_column_size(avatar_config) > 4096;

-- 5. Existing SVG avatar objects (manual cleanup; not deleted by package).
select name, created_at from storage.objects
where bucket_id = 'avatars' and lower(name) like '%.svg'
order by created_at;

-- 6. Rankings shape before period_key (0036): periods + null seasons.
select period, count(*) as rows, count(*) filter (where season_id is null) as null_season
from public.rankings group by period order by period;

-- 7. Duplicate usernames / malformed profiles that would break MD-05 trigger
--    assumptions (expect 0).
select username, count(*) from public.profiles group by username having count(*) > 1;
select count(*) as bad_usernames from public.profiles
where username !~ '^[a-z0-9_]{3,20}$' or char_length(display_name) not between 1 and 28;

-- 8. registrations_open current value (0034 enforces it for all signups).
select key, value from public.system_settings where key = 'registrations_open';
