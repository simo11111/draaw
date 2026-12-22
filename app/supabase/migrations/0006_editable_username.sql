-- ============================================================================
-- 0006 - Editable usernames
--
-- Applied after 0005. A signed-in player may change their own public handle.
-- The existing table check (lowercase, 3-20 chars a-z 0-9 _) and the unique
-- index profiles_username_key still protect the value, and the profile update
-- RLS policy still restricts the row to its owner.
-- ============================================================================

grant update (username) on public.profiles to authenticated;

-- Keep the auth metadata in step for future sign-ups and support tooling.
-- (The app also calls auth.updateUser after a successful change.)

-- Helpful index for case-insensitive lookups in the friends search.
create index if not exists profiles_username_lower_idx on public.profiles (lower(username));
