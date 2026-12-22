-- ============================================================================
-- 0006 - Editable usernames
--
-- Applied after 0005. A signed-in player may change their own public handle.
-- The existing table check (lowercase, 3-20 chars a-z 0-9 _) and the unique
-- index profiles_username_key still protect the value, and the profile update
-- RLS policy still restricts the row to its owner.
-- ============================================================================

grant update (username) on public.profiles to authenticated;

-- The auth metadata is kept in step by the app (auth.updateUser) after a
-- successful change, so no SQL-side trigger is needed.
