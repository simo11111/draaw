-- 0034 - MD-05 registration hardening, MD-06 direct-write lockdown,
-- MD-26 reports/profile validation. Non-destructive, idempotent where
-- possible. Apply after 0033. See MIMO_DRAW_SUPABASE_REMEDIATION/README.md.

-- ---------------------------------------------------------------- MD-05
-- handle_new_user: normalize + truncate username to the 3..20 check,
-- coalesce empty display_name, retry on username collision (race-safe),
-- and honour registrations_open=false for every auth signup path
-- (email + OAuth). Note: this also blocks dashboard-created users while
-- registrations are closed; reopen the setting to create accounts manually.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  suffix text;
  display text;
  attempt integer := 0;
  registrations_open boolean := true;
begin
  if to_regclass('public.system_settings') is not null then
    select coalesce((select (value #>> '{}')::boolean
                     from public.system_settings
                     where key = 'registrations_open'), true)
      into registrations_open;
  end if;
  if not registrations_open then
    raise exception 'registrations_closed: new accounts are temporarily closed'
      using errcode = 'P0001';
  end if;

  base := lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'username', ''), '[^a-zA-Z0-9_]', '', 'g'));
  if length(base) < 3 then
    base := 'player_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  base := left(base, 20);

  display := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  display := left(coalesce(display, base), 28);
  if length(display) < 1 then
    display := left(base, 28);
  end if;

  -- Idempotent re-fire / pre-created profile: nothing to do.
  if exists (select 1 from public.profiles where id = new.id) then
    insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
    insert into public.player_statistics (user_id) values (new.id) on conflict do nothing;
    return new;
  end if;

  loop
    attempt := attempt + 1;
    if attempt = 1 then
      candidate := base;
    else
      suffix := '_' || substr(replace(new.id::text, '-', ''), 1, 4)
                || case when attempt > 2 then attempt::text else '' end;
      candidate := left(base, 20 - length(suffix)) || suffix;
    end if;
    begin
      insert into public.profiles (id, username, display_name)
      values (new.id, candidate, display);
      exit;
    exception when unique_violation then
      -- Username (or id) raced us. If it was our own id, we are done;
      -- otherwise try the next suffixed candidate.
      if exists (select 1 from public.profiles where id = new.id) then
        exit;
      end if;
      if attempt >= 10 then
        raise;
      end if;
    end;
  end loop;

  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.player_statistics (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- MD-06
-- Social writes are Worker-only (service role). Direct PostgREST writes let
-- clients bypass block/consent/rate rules (e.g. re-inserting a friendship
-- from a historical accepted request, forging room invites). Keep SELECT
-- for involved parties + Realtime; remove every client write policy/grant.
-- The legacy direct-write helpers in src/lib/supabase.ts (sendCloud*,
-- removeCloudFriendship, *CloudRoomInvite) are unused by the app and will
-- stop working by design; the Worker /social API is the supported path.
drop policy if exists "friendships insert own" on public.friendships;
drop policy if exists "friendships insert accepted" on public.friendships;
drop policy if exists "friendships delete own" on public.friendships;
revoke insert, update, delete on public.friendships from anon, authenticated;
grant select on public.friendships to authenticated;

drop policy if exists "requests insert own" on public.friend_requests;
drop policy if exists "requests respond" on public.friend_requests;
drop policy if exists "requests delete involved" on public.friend_requests;
revoke insert, update, delete on public.friend_requests from anon, authenticated;
grant select on public.friend_requests to authenticated;

drop policy if exists "invites send to friends" on public.room_invites;
drop policy if exists "invites receiver dismisses" on public.room_invites;
drop policy if exists "invites delete involved" on public.room_invites;
revoke insert, update, delete on public.room_invites from anon, authenticated;
grant select on public.room_invites to authenticated;

-- Defence in depth if a write grant is ever re-added: only pending requests
-- may transition, participants are immutable.
create or replace function public.guard_friend_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new; -- service role / Worker
  end if;
  if new.sender_id is distinct from old.sender_id
     or new.receiver_id is distinct from old.receiver_id then
    raise exception 'A friend request cannot change its participants.';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'Only a pending friend request can change status.';
    end if;
    if auth.uid() = old.receiver_id then
      if new.status not in ('accepted', 'rejected') then
        raise exception 'The receiver can only accept or reject a request.';
      end if;
    elsif auth.uid() = old.sender_id then
      if new.status <> 'cancelled' then
        raise exception 'The sender can only cancel a request.';
      end if;
    else
      raise exception 'You are not part of this request.';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- MD-26
-- Reports: clients may insert only the report content columns, never
-- status/resolved_*. Column grants make that structural.
revoke insert, update, delete on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant insert (reporter_id, reported_user_id, room_code, reason, details)
  on public.reports to authenticated;

drop policy if exists "reports insert own" on public.reports;
create policy "reports insert own" on public.reports for insert
  to authenticated
  with check (
    reporter_id = auth.uid()
    and (reported_user_id is null or reported_user_id <> auth.uid())
  );

-- Profile media validation. NOT VALID: enforces all new/updated rows
-- without failing the migration on legacy rows; run the pre-check query in
-- the remediation package, clean legacy rows, then VALIDATE CONSTRAINT.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_url_https') then
    alter table public.profiles
      add constraint profiles_avatar_url_https
      check (avatar_url is null or (char_length(avatar_url) <= 500 and avatar_url ~ '^https://'))
      not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_config_size') then
    alter table public.profiles
      add constraint profiles_avatar_config_size
      check (avatar_config is null or pg_column_size(avatar_config) <= 4096)
      not valid;
  end if;
end $$;

-- VIP/privileged columns: protected by trigger as well as by absent grants.
-- Worker (service role, auth.uid() null) and admins are unaffected; a VIP
-- user choosing cosmetics goes through the Worker, which checks entitlement.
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
       or new.points is distinct from old.points
       or new.is_vip is distinct from old.is_vip
       or new.vip_until is distinct from old.vip_until
       or new.vip_banner is distinct from old.vip_banner
       or new.vip_frame is distinct from old.vip_frame
       or new.vip_room_theme is distinct from old.vip_room_theme
       or new.vip_entry_sound is distinct from old.vip_entry_sound then
      raise exception 'These profile fields can only be changed by the game server.';
    end if;
  end if;
  return new;
end;
$$;
