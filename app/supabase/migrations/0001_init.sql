-- ============================================================================
-- MIMO DRAW - initial database schema
-- Run in the Supabase SQL editor, or: supabase db push
--
-- Security model:
--   * Every table has row level security enabled.
--   * Clients can read public game data and edit only their own safe profile
--     fields.
--   * XP, levels, points, ranks, match results, achievements and moderation
--     data are written by the authoritative Cloudflare Worker using the
--     service-role key (which never reaches the browser).
-- ============================================================================

-- ---------------------------------------------------------------- extensions
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
do $$ begin
  create type public.user_role as enum ('player', 'moderator', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('active', 'suspended', 'banned');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.request_status as enum ('pending', 'accepted', 'rejected', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.match_status as enum ('waiting', 'playing', 'finished', 'abandoned');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.moderation_kind as enum ('warn', 'mute', 'kick', 'suspend', 'ban', 'unban');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.game_language as enum ('en', 'fr', 'ar', 'ary');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.profile_visibility as enum ('public', 'friends', 'private');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Security-definer helpers avoid recursive RLS checks.
create or replace function public.has_role(uid uuid, required public.user_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = required and p.status = 'active'
  );
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.friendships f
    where (f.user_a = least(a, b) and f.user_b = greatest(a, b))
  );
$$;

grant execute on function public.has_role(uuid, public.user_role) to authenticated, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated, anon;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username = lower(username) and username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 28),
  avatar_url text,
  avatar_seed text not null default 'fox' check (char_length(avatar_seed) <= 20),
  avatar_frame text not null default 'none' check (avatar_frame in ('none', 'bronze', 'silver', 'gold', 'crimson')),
  country char(2) check (country is null or country ~ '^[A-Z]{2}$'),
  bio text check (bio is null or char_length(bio) <= 180),
  privacy public.profile_visibility not null default 'public',
  role public.user_role not null default 'player',
  status public.account_status not null default 'active',
  xp integer not null default 0 check (xp >= 0),
  level integer not null default 1 check (level >= 1),
  points integer not null default 0 check (points >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_username_key on public.profiles (username);
create index if not exists profiles_points_idx on public.profiles (points desc);
create index if not exists profiles_level_idx on public.profiles (level desc);
create index if not exists profiles_country_idx on public.profiles (country);

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

-- A signed-up user gets a profile, settings row and statistics row.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uname text;
begin
  uname := lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'username', ''), '[^a-zA-Z0-9_]', '', 'g'));
  if length(uname) < 3 then
    uname := 'player_' || substr(new.id::text, 1, 8);
  end if;
  if exists (select 1 from public.profiles where username = uname) then
    uname := uname || '_' || substr(new.id::text, 1, 4);
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, uname, left(coalesce(new.raw_user_meta_data ->> 'display_name', uname), 28))
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.player_statistics (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Browsers may never edit privileged profile columns, even via the API.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.has_role(auth.uid(), 'admin') then
    if new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.xp is distinct from old.xp
       or new.level is distinct from old.level
       or new.points is distinct from old.points then
      raise exception 'These profile fields can only be changed by the game server.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields before update on public.profiles
for each row execute function public.protect_profile_fields();

-- ---------------------------------------------------------------- settings
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  language text not null default 'en' check (language in ('en', 'fr', 'ar')),
  sound boolean not null default true,
  music boolean not null default true,
  notifications boolean not null default true,
  reduced_motion boolean not null default false,
  high_contrast boolean not null default false,
  theme text not null default 'crimson' check (theme in ('crimson', 'ember', 'rose')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists user_settings_updated_at on public.user_settings;
create trigger user_settings_updated_at before update on public.user_settings
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- social
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint friendship_order check (user_a < user_b),
  constraint friendship_unique unique (user_a, user_b)
);

create index if not exists friendships_a_idx on public.friendships (user_a);
create index if not exists friendships_b_idx on public.friendships (user_b);

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  status public.request_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint request_not_self check (sender_id <> receiver_id)
);

create unique index if not exists friend_requests_pending_unique
  on public.friend_requests (sender_id, receiver_id) where status = 'pending';
create index if not exists friend_requests_receiver_idx on public.friend_requests (receiver_id, status);

-- ---------------------------------------------------------------- matches
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_code text not null check (room_code ~ '^[A-Z0-9]{4,12}$'),
  host_id uuid references public.profiles (id) on delete set null,
  language public.game_language not null default 'en',
  settings jsonb not null default '{}'::jsonb,
  status public.match_status not null default 'waiting',
  total_rounds integer not null default 3 check (total_rounds between 1 and 10),
  winner_id uuid references public.profiles (id) on delete set null,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists matches_room_idx on public.matches (room_code);
create index if not exists matches_finished_idx on public.matches (finished_at desc);

create table if not exists public.match_players (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  score integer not null default 0 check (score >= 0),
  place integer not null default 1 check (place >= 1),
  correct_guesses integer not null default 0 check (correct_guesses >= 0),
  drawer_points integer not null default 0 check (drawer_points >= 0),
  is_bot boolean not null default false,
  primary key (match_id, user_id)
);

create index if not exists match_players_user_idx on public.match_players (user_id);

-- ---------------------------------------------------------------- statistics
create table if not exists public.player_statistics (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  matches integer not null default 0 check (matches >= 0),
  wins integer not null default 0 check (wins >= 0),
  total_points bigint not null default 0 check (total_points >= 0),
  best_score integer not null default 0 check (best_score >= 0),
  current_streak integer not null default 0 check (current_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  correct_guesses integer not null default 0 check (correct_guesses >= 0),
  drawings integer not null default 0 check (drawings >= 0),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- seasons & rankings
create table if not exists public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists seasons_one_active on public.seasons ((is_active)) where is_active;

create table if not exists public.rankings (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons (id) on delete set null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  period text not null check (period in ('global', 'weekly', 'monthly', 'friends', 'country', 'season')),
  points integer not null default 0 check (points >= 0),
  wins integer not null default 0 check (wins >= 0),
  rank integer,
  previous_rank integer,
  country char(2),
  updated_at timestamptz not null default now(),
  constraint rankings_unique unique (season_id, period, user_id)
);

create index if not exists rankings_board_idx on public.rankings (period, points desc);

-- ---------------------------------------------------------------- achievements
create table if not exists public.achievements (
  id text primary key check (id ~ '^[a-z0-9-]{3,40}$'),
  title text not null,
  description text not null,
  icon text not null default 'medal',
  rarity text not null default 'common' check (rarity in ('common', 'rare', 'epic', 'legendary')),
  xp integer not null default 50 check (xp >= 0),
  color text not null default '#E54858',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.player_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  match_id uuid references public.matches (id) on delete set null,
  primary key (user_id, achievement_id)
);

create index if not exists player_achievements_user_idx on public.player_achievements (user_id);

-- ---------------------------------------------------------------- words
create table if not exists public.word_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_en text not null,
  name_fr text,
  name_ar text,
  active boolean not null default true
);

create table if not exists public.words (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.word_categories (id) on delete set null,
  language public.game_language not null,
  word text not null check (char_length(word) between 1 and 40),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint words_unique unique (language, word)
);

create index if not exists words_language_idx on public.words (language) where active;

-- ---------------------------------------------------------------- moderation
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete set null,
  room_code text check (room_code is null or room_code ~ '^[A-Z0-9]{4,12}$'),
  reason text not null check (char_length(reason) between 3 and 200),
  details text check (details is null or char_length(details) <= 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);

create index if not exists reports_status_idx on public.reports (status, created_at desc);

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references public.profiles (id) on delete cascade,
  moderator_id uuid references public.profiles (id) on delete set null,
  action public.moderation_kind not null,
  reason text not null check (char_length(reason) between 3 and 500),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists moderation_target_idx on public.moderation_actions (target_user_id, created_at desc);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_actor_idx on public.admin_audit_logs (actor_id, created_at desc);

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.friendships enable row level security;
alter table public.friend_requests enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.player_statistics enable row level security;
alter table public.seasons enable row level security;
alter table public.rankings enable row level security;
alter table public.achievements enable row level security;
alter table public.player_achievements enable row level security;
alter table public.word_categories enable row level security;
alter table public.words enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.admin_audit_logs enable row level security;

-- profiles
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select
using (
  privacy = 'public'
  or auth.uid() = id
  or (privacy = 'friends' and public.are_friends(auth.uid(), id))
  or public.has_role(auth.uid(), 'admin')
);

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update
using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles admin all" on public.profiles;
create policy "profiles admin all" on public.profiles for all
using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));

-- user settings
drop policy if exists "settings own" on public.user_settings;
create policy "settings own" on public.user_settings for all
using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "settings admin read" on public.user_settings;
create policy "settings admin read" on public.user_settings for select
using (public.has_role(auth.uid(), 'admin'));

-- friendships
drop policy if exists "friendships read own" on public.friendships;
create policy "friendships read own" on public.friendships for select
using (auth.uid() in (user_a, user_b) or public.has_role(auth.uid(), 'admin'));

drop policy if exists "friendships insert own" on public.friendships;
create policy "friendships insert own" on public.friendships for insert
with check (auth.uid() in (user_a, user_b));

drop policy if exists "friendships delete own" on public.friendships;
create policy "friendships delete own" on public.friendships for delete
using (auth.uid() in (user_a, user_b));

-- friend requests
drop policy if exists "requests read involved" on public.friend_requests;
create policy "requests read involved" on public.friend_requests for select
using (auth.uid() in (sender_id, receiver_id) or public.has_role(auth.uid(), 'admin'));

drop policy if exists "requests insert own" on public.friend_requests;
create policy "requests insert own" on public.friend_requests for insert
with check (sender_id = auth.uid() and status = 'pending');

drop policy if exists "requests respond" on public.friend_requests;
create policy "requests respond" on public.friend_requests for update
using (auth.uid() in (sender_id, receiver_id))
with check (auth.uid() in (sender_id, receiver_id));

drop policy if exists "requests delete involved" on public.friend_requests;
create policy "requests delete involved" on public.friend_requests for delete
using (auth.uid() in (sender_id, receiver_id));

-- matches: read only for participants and the public finished archive
drop policy if exists "matches read" on public.matches;
create policy "matches read" on public.matches for select
using (
  status = 'finished'
  or host_id = auth.uid()
  or exists (select 1 from public.match_players mp where mp.match_id = id and mp.user_id = auth.uid())
  or public.has_role(auth.uid(), 'admin')
);

drop policy if exists "match players read" on public.match_players;
create policy "match players read" on public.match_players for select
using (
  user_id = auth.uid()
  or exists (select 1 from public.matches m where m.id = match_id and m.status = 'finished')
  or public.has_role(auth.uid(), 'admin')
);

-- statistics: readable, never writable by clients
drop policy if exists "statistics read" on public.player_statistics;
create policy "statistics read" on public.player_statistics for select
using (true);

-- seasons & rankings
drop policy if exists "seasons read" on public.seasons;
create policy "seasons read" on public.seasons for select using (true);

drop policy if exists "rankings read" on public.rankings;
create policy "rankings read" on public.rankings for select using (true);

drop policy if exists "rankings admin write" on public.rankings;
create policy "rankings admin write" on public.rankings for all
using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));

-- achievements
drop policy if exists "achievements read" on public.achievements;
create policy "achievements read" on public.achievements for select using (active);

drop policy if exists "achievements admin" on public.achievements;
create policy "achievements admin" on public.achievements for all
using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "player achievements read" on public.player_achievements;
create policy "player achievements read" on public.player_achievements for select using (true);

-- words
drop policy if exists "categories read" on public.word_categories;
create policy "categories read" on public.word_categories for select using (active);

drop policy if exists "words read" on public.words;
create policy "words read" on public.words for select using (active);

drop policy if exists "words admin" on public.words;
create policy "words admin" on public.words for all
using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));

-- reports
drop policy if exists "reports insert own" on public.reports;
create policy "reports insert own" on public.reports for insert
with check (reporter_id = auth.uid());

drop policy if exists "reports read own or admin" on public.reports;
create policy "reports read own or admin" on public.reports for select
using (reporter_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "reports admin update" on public.reports;
create policy "reports admin update" on public.reports for update
using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));

-- moderation
drop policy if exists "moderation read" on public.moderation_actions;
create policy "moderation read" on public.moderation_actions for select
using (target_user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "moderation admin write" on public.moderation_actions;
create policy "moderation admin write" on public.moderation_actions for insert
with check (public.has_role(auth.uid(), 'admin'));

-- audit
drop policy if exists "audit admin read" on public.admin_audit_logs;
create policy "audit admin read" on public.admin_audit_logs for select
using (public.has_role(auth.uid(), 'admin'));

-- ---------------------------------------------------------------- column grants
-- Defence in depth: even if a policy were too broad, the browser has no write
-- access to competitive or moderation columns.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (display_name, avatar_url, avatar_seed, avatar_frame, country, bio, privacy) on public.profiles to authenticated;

revoke all on public.player_statistics from anon, authenticated;
grant select on public.player_statistics to anon, authenticated;

revoke all on public.rankings from anon, authenticated;
grant select on public.rankings to anon, authenticated;

revoke all on public.matches from anon, authenticated;
grant select on public.matches to anon, authenticated;

revoke all on public.match_players from anon, authenticated;
grant select on public.match_players to anon, authenticated;

revoke all on public.player_achievements from anon, authenticated;
grant select on public.player_achievements to anon, authenticated;

revoke all on public.achievements from anon, authenticated;
grant select on public.achievements to anon, authenticated;

revoke all on public.word_categories from anon, authenticated;
grant select on public.word_categories to anon, authenticated;

revoke all on public.words from anon, authenticated;
grant select on public.words to anon, authenticated;

grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.friend_requests to authenticated;
grant select, insert on public.reports to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

drop policy if exists "avatar public read" on storage.objects;
create policy "avatar public read" on storage.objects for select
using (bucket_id = 'avatars');

drop policy if exists "avatar owner write" on storage.objects;
create policy "avatar owner write" on storage.objects for insert
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar owner update" on storage.objects;
create policy "avatar owner update" on storage.objects for update
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar owner delete" on storage.objects;
create policy "avatar owner delete" on storage.objects for delete
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------- seed
insert into public.seasons (name, starts_at, ends_at, is_active)
values ('Season 4 - Crimson Tide', now() - interval '30 days', now() + interval '12 days', true)
on conflict do nothing;

insert into public.word_categories (slug, name_en, name_fr, name_ar) values
  ('animals', 'Animals', 'Animaux', 'حيوانات'),
  ('food', 'Food', 'Nourriture', 'طعام'),
  ('objects', 'Objects', 'Objets', 'أشياء'),
  ('places', 'Places', 'Lieux', 'أماكن'),
  ('nature', 'Nature', 'Nature', 'طبيعة'),
  ('actions', 'Actions', 'Actions', 'أفعال'),
  ('culture', 'Characters', 'Personnages', 'شخصيات'),
  ('sports', 'Sports', 'Sports', 'رياضة')
on conflict (slug) do nothing;

insert into public.achievements (id, title, description, icon, rarity, xp, color) values
  ('first-game', 'First Game', 'Play your very first match.', 'play', 'common', 50, '#4FD1A1'),
  ('first-win', 'First Victory', 'Finish a match in first place.', 'trophy', 'common', 100, '#F5C66B'),
  ('perfect-round', 'Perfect Round', 'Guess every word in a round without a miss.', 'star', 'rare', 150, '#8FC9FF'),
  ('fast-guesser', 'Fast Guesser', 'Guess a word in under five seconds.', 'lightbulb', 'rare', 120, '#F0A6FF'),
  ('master-artist', 'Master Artist', 'Earn 150 drawer points in a single round.', 'palette', 'epic', 200, '#E54858'),
  ('winning-streak', 'Winning Streak', 'Win three matches in a row.', 'crown', 'epic', 250, '#F5C66B'),
  ('social-player', 'Social Player', 'Add five friends to your circle.', 'users', 'common', 80, '#7FE3D2'),
  ('daily-player', 'Daily Player', 'Play on three different days.', 'clock', 'common', 60, '#C7C9D1'),
  ('tournament-champion', 'Tournament Champion', 'Reach 25 total victories.', 'medal', 'legendary', 500, '#E54858')
on conflict (id) do nothing;

-- The first administrator is promoted manually and only from the SQL editor:
--   update public.profiles set role = 'admin' where username = 'your_username';
