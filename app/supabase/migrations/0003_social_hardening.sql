-- ============================================================================
-- 0003 - Social consent hardening
--
-- Applied after 0002. It closes two gaps in the client-facing policies:
--   * a friendship can only be inserted after a request was accepted;
--   * only the receiver can accept or reject a request, and the sender can
--     only cancel it. Participants can never be swapped by an update.
-- The service role (the Cloudflare Worker and the SQL editor) is unaffected.
-- ============================================================================

create or replace function public.guard_friend_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- No end-user JWT (service role, migrations, triggers): leave it alone.
  if auth.uid() is null then
    return new;
  end if;

  if new.sender_id is distinct from old.sender_id
     or new.receiver_id is distinct from old.receiver_id then
    raise exception 'A friend request cannot change its participants.';
  end if;

  if new.status is distinct from old.status then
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

drop trigger if exists friend_requests_guard on public.friend_requests;
create trigger friend_requests_guard
before update on public.friend_requests
for each row execute function public.guard_friend_request_update();

-- Replace the permissive insert policy: the other player must have accepted.
drop policy if exists "friendships insert own" on public.friendships;
drop policy if exists "friendships insert accepted" on public.friendships;
create policy "friendships insert accepted" on public.friendships for insert
with check (
  auth.uid() in (user_a, user_b)
  and exists (
    select 1
    from public.friend_requests fr
    where fr.status = 'accepted'
      and least(fr.sender_id, fr.receiver_id) = user_a
      and greatest(fr.sender_id, fr.receiver_id) = user_b
  )
);
