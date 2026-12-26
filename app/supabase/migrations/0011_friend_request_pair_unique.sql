-- 0011_friend_request_pair_unique.sql
-- Additive: at most ONE pending friend request per unordered pair, either
-- direction. Same-direction duplicates were already blocked by the partial
-- unique index in 0001; this closes the reverse-direction duplicate case.

-- Remove existing duplicate pending rows, keeping the earliest per pair.
delete from public.friend_requests fr
using (
  select id,
         row_number() over (
           partition by least(sender_id, receiver_id), greatest(sender_id, receiver_id)
           order by created_at asc, id asc
         ) as rn
  from public.friend_requests
  where status = 'pending'
) ranked
where fr.id = ranked.id and ranked.rn > 1;

create unique index if not exists friend_requests_pending_pair_unique
  on public.friend_requests (
    least(sender_id, receiver_id),
    greatest(sender_id, receiver_id)
  )
  where status = 'pending';
