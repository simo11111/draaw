-- 0032_presence_privacy.sql
-- Tighten presence reads: previously any signed-in user could read every
-- presence row (including room codes) via the REST API. Now only yourself,
-- your friends, or an admin can read a presence row. The Worker reads via
-- the service role and is unaffected; guest polling also uses the Worker.

drop policy if exists "presence read signed in" on public.presence;

create policy "presence read own and friends"
  on public.presence for select to authenticated
  using (
    auth.uid() = profile_id
    or public.has_role(auth.uid(), 'admin')
    or exists (
      select 1 from public.friendships f
      where f.user_a = least(auth.uid(), profile_id)
        and f.user_b = greatest(auth.uid(), profile_id)
    )
  );
