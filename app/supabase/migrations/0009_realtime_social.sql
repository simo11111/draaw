-- ============================================================================
-- 0009 - Real-time friends system
--
-- Adds the tables behind live presence, friend invitations and blocking, and
-- lets guest players (who have no Supabase auth account) own a real profile.
--
-- Security model:
--   * Every guest / social write goes through the Cloudflare Worker using the
--     service-role key. Browsers only get SELECT on the rows they may see:
--       - authenticated clients may read presence (for live dots), their own
--         blocks and friend invitations they sent or received (also Realtime);
--       - signed-in friends/requests were already readable through 0001 RLS.
--   * Guest credentials are random 256-bit tokens; only their SHA-256 hash is
--     stored in guest_accounts, which has no client access at all.
--
-- Safe to run more than once. Apply after 0008.
-- ============================================================================

-- ---------------------------------------------------------------- guest profiles
-- profiles.id used to reference auth.users only. Guest players are real rows
-- in profiles without an auth account, so the FK is replaced by:
--   * a default id for new rows,
--   * a delete trigger on auth.users that still removes the linked profile.
do $$
declare
  fk record;
begin
  for fk in
    select c.conname
    from pg_constraint c
    join pg_class src on src.oid = c.conrelid
    join pg_namespace src_ns on src_ns.oid = src.relnamespace
    join pg_class ref on ref.oid = c.confrelid
    join pg_namespace ref_ns on ref_ns.oid = ref.relnamespace
    where c.contype = 'f'
      and src_ns.nspname = 'public'
      and src.relname = 'profiles'
      and ref_ns.nspname = 'auth'
      and ref.relname = 'users'
  loop
    execute format('alter table public.profiles drop constraint %I', fk.conname);
  end loop;
end $$;

alter table public.profiles alter column id set default gen_random_uuid();

create or replace function public.handle_deleted_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.profiles where id = old.id;
  return old;
end;
$$;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
after delete on auth.users
for each row execute function public.handle_deleted_user();

-- Random guest token hash -> real profile row. Service role only.
create table if not exists public.guest_accounts (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  profile_id uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table public.guest_accounts enable row level security;
revoke all on public.guest_accounts from anon, authenticated;

-- ---------------------------------------------------------------- presence
-- One row per player. `last_seen_at` is refreshed every 20 seconds; readers
-- treat a row older than ~55 seconds as offline, so a closed tab cannot stay
-- "online" forever. Writes: service role only (Worker heartbeat endpoint).
create table if not exists public.presence (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'online' check (status in ('online', 'in_room', 'offline')),
  room_code text check (room_code is null or room_code ~ '^[A-Z0-9]{4,12}$'),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.presence enable row level security;

drop policy if exists "presence read signed in" on public.presence;
create policy "presence read signed in" on public.presence for select
  to authenticated
  using (true);

revoke all on public.presence from anon, authenticated;
grant select on public.presence to authenticated;

-- ---------------------------------------------------------------- friend invites
-- Short-lived room invitations between friends (the Worker validates the
-- friendship and blocking rules). The old room_invites table is left intact
-- for history; the app now reads friend_invites.
create table if not exists public.friend_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  room_code text not null check (room_code ~ '^[A-Z0-9]{4,12}$'),
  room_name text not null default 'MIMO room' check (char_length(room_name) <= 40),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  dismissed_at timestamptz,
  accepted_at timestamptz,
  constraint friend_invite_not_self check (sender_id <> receiver_id)
);

create index if not exists friend_invites_receiver_idx
  on public.friend_invites (receiver_id, created_at desc);
create index if not exists friend_invites_sender_idx
  on public.friend_invites (sender_id, created_at desc);
-- One live invitation per sender, receiver and room.
create unique index if not exists friend_invites_pending_unique
  on public.friend_invites (sender_id, receiver_id, room_code)
  where dismissed_at is null and accepted_at is null;

alter table public.friend_invites enable row level security;

drop policy if exists "friend invites read involved" on public.friend_invites;
create policy "friend invites read involved" on public.friend_invites for select
  to authenticated
  using (auth.uid() in (sender_id, receiver_id));

revoke all on public.friend_invites from anon, authenticated;
grant select on public.friend_invites to authenticated;

-- ---------------------------------------------------------------- blocks
-- A block is one-directional but hides both players from each other in search,
-- friend requests and invitations; the Worker removes the friendship and
-- pending requests when a block is created.
create table if not exists public.profile_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint profile_block_not_self check (blocker_id <> blocked_id)
);

create index if not exists profile_blocks_blocked_idx
  on public.profile_blocks (blocked_id);

alter table public.profile_blocks enable row level security;

drop policy if exists "blocks read own" on public.profile_blocks;
create policy "blocks read own" on public.profile_blocks for select
  to authenticated
  using (auth.uid() = blocker_id);

revoke all on public.profile_blocks from anon, authenticated;
grant select on public.profile_blocks to authenticated;

-- ---------------------------------------------------------------- realtime
-- Keep the social tables out of Realtime unless the publication exists
-- (local setups), matching 0005.
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'friendships',
      'friend_requests',
      'room_invites',
      'presence',
      'friend_invites',
      'profile_blocks'
    ]
    loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', tbl);
      exception when duplicate_object then null;
      end;
    end loop;
  end if;
end $$;
