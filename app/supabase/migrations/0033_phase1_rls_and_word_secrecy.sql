-- Phase 1 critical remediation (MD-02, MD-04). Apply manually / via the
-- normal migration path; this file was prepared and reviewed locally and
-- must NOT be run against production without the usual backup + review.
--
-- MD-02: profile_likes and profile_drawings were created (0021/0022) with no
-- RLS, no policies and no revokes, so their exposure depended entirely on
-- project default privileges. All access is through the Worker social API
-- with the service role (server/social.ts), which enforces ownership, VIP
-- limits and privacy. Browsers therefore need no direct table access at all:
-- enable RLS and revoke every client grant. The service role bypasses RLS,
-- so existing Worker behaviour is unchanged.
alter table public.profile_likes enable row level security;
alter table public.profile_drawings enable row level security;

revoke all on public.profile_likes from anon, authenticated;
revoke all on public.profile_drawings from anon, authenticated;

-- Defence in depth: drop any permissive policies that may have been added
-- by hand in the dashboard. With RLS on, no policies and no grants, anon and
-- authenticated can neither read nor write these tables via PostgREST.
drop policy if exists "profile likes read" on public.profile_likes;
drop policy if exists "profile likes write" on public.profile_likes;
drop policy if exists "profile drawings read" on public.profile_drawings;
drop policy if exists "profile drawings write" on public.profile_drawings;

-- MD-04: the guessing dictionary must not be downloadable. words was
-- anon/authenticated-readable (0001 "words read" + grant select), letting
-- anyone fetch every active secret word. The game serves words from the
-- room server / bundled pool and admin word management runs through the
-- Worker with the service role, so clients need no access. Category names
-- (word_categories) stay readable: they are labels, not secrets.
drop policy if exists "words read" on public.words;
revoke all on public.words from anon, authenticated;
