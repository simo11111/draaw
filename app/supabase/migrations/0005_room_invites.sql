-- ============================================================================
-- 0005 - Friend room invitations
--
-- A signed-in player can invite a friend to a room by code. The receiver sees
-- the invitation in the Friends page (and live through Realtime), then joins
-- the room or dismisses it. Invitations are short-lived social messages, not
-- game state: the room server stays the authority for who is in a room.
-- ============================================================================

create table if not exists public.room_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  room_code text not null check (room_code ~ '^[A-Z0-9]{4,12}$'),
  room_name text not null default 'MIMO room' check (char_length(room_name) <= 40),
  created_at timestamptz not null default now(),
  dismissed_at timestamptz,
  constraint invite_not_self check (sender_id <> receiver_id)
);

create index if not exists room_invites_receiver_idx
  on public.room_invites (receiver_id, created_at desc);
create index if not exists room_invites_sender_idx
  on public.room_invites (sender_id, created_at desc);
-- One pending invitation per friend and room; a dismissed one can be sent again.
create unique index if not exists room_invites_pending_unique
  on public.room_invites (sender_id, receiver_id, room_code) where dismissed_at is null;

alter table public.room_invites enable row level security;

drop policy if exists "invites read involved" on public.room_invites;
create policy "invites read involved" on public.room_invites for select
  using (auth.uid() in (sender_id, receiver_id));

-- Only a player's own sent invitation is accepted, and only to a real friend.
drop policy if exists "invites send to friends" on public.room_invites;
create policy "invites send to friends" on public.room_invites for insert
with check (
  auth.uid() = sender_id
  and exists (
    select 1
    from public.friendships f
    where f.user_a = least(sender_id, receiver_id)
      and f.user_b = greatest(sender_id, receiver_id)
  )
);

drop policy if exists "invites receiver dismisses" on public.room_invites;
create policy "invites receiver dismisses" on public.room_invites for update
  using (auth.uid() = receiver_id)
  with check (auth.uid() = receiver_id);

drop policy if exists "invites delete involved" on public.room_invites;
create policy "invites delete involved" on public.room_invites for delete
  using (auth.uid() in (sender_id, receiver_id));

grant select, insert, update, delete on public.room_invites to authenticated;

-- Keep the table out of Realtime unless the publication exists (local setups).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.room_invites;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
