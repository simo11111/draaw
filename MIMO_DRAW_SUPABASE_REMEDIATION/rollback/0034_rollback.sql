-- EMERGENCY ONLY: re-opens MD-06/MD-26 direct-write bypasses.
-- handle_new_user/protect_profile_fields are NOT reverted here (0034 versions
-- are strictly safer); revert from git history of 0001 if truly required.
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.friend_requests to authenticated;
grant select, insert, update, delete on public.room_invites to authenticated;
create policy "friendships insert accepted" on public.friendships for insert
  with check (auth.uid() in (user_a, user_b) and exists (
    select 1 from public.friend_requests fr where fr.status='accepted'
      and least(fr.sender_id, fr.receiver_id)=user_a
      and greatest(fr.sender_id, fr.receiver_id)=user_b));
create policy "friendships delete own" on public.friendships for delete
  using (auth.uid() in (user_a, user_b));
create policy "requests insert own" on public.friend_requests for insert
  with check (sender_id = auth.uid() and status='pending');
create policy "requests respond" on public.friend_requests for update
  using (auth.uid() in (sender_id, receiver_id))
  with check (auth.uid() in (sender_id, receiver_id));
create policy "requests delete involved" on public.friend_requests for delete
  using (auth.uid() in (sender_id, receiver_id));
create policy "invites send to friends" on public.room_invites for insert
  with check (auth.uid()=sender_id and exists (
    select 1 from public.friendships f
    where f.user_a=least(sender_id,receiver_id) and f.user_b=greatest(sender_id,receiver_id)));
create policy "invites receiver dismisses" on public.room_invites for update
  using (auth.uid()=receiver_id) with check (auth.uid()=receiver_id);
create policy "invites delete involved" on public.room_invites for delete
  using (auth.uid() in (sender_id, receiver_id));
revoke insert (reporter_id, reported_user_id, room_code, reason, details) on public.reports from authenticated;
grant select, insert on public.reports to authenticated;
alter table public.profiles drop constraint if exists profiles_avatar_url_https;
alter table public.profiles drop constraint if exists profiles_avatar_config_size;
