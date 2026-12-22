# Supabase connection - MIMO DRAW

The MIMO DRAW frontend is connected to the dedicated Supabase project:

- Project URL: `https://iffjfkopavklhjianjkd.supabase.co`
- Publishable key: stored only in `app/.env` (gitignored). It is safe in the browser because Row Level Security protects the data.
- No service-role key is stored in this workspace. The Cloudflare Worker receives it later as a server secret.

`app/.env` is read by Vite at build time and by `npm run check:supabase`. Never commit it and never replace the publishable key with `sb_secret_...` or a service-role JWT - `src/config.ts` refuses such a key.

## Current verification (2026-12-22)

Command: `npm run check:supabase` - it creates the real browser client and runs the app's queries against the live project. It writes no rows (the only write attempt is an anonymous avatar upload, which must be refused).

**22 passed, 4 failed, 4 skipped.**

Passed:

- Every frontend table/column/embed compiles against the live schema: profiles (+ statistics and achievements embed), rankings (+ profile embed), user_settings, friendships, friend_requests, reports, admin_audit_logs, player_statistics, player_achievements, words, word_categories.
- Seed data is present: 8 word categories, 9 achievements, one active season.
- The `avatars` storage bucket exists, is publicly readable, and refuses anonymous uploads.
- The auth service answers: email provider enabled, signups enabled, email confirmation ON; an invalid login is rejected.

Failed - these need migrations that are not applied yet:

| Check | Cause | Fix |
| --- | --- | --- |
| `matches` select | `infinite recursion detected in policy for relation "matches"` (RLS cycle between `matches` and `match_players` in 0001) | Run `supabase/migrations/0004_fix_match_rls.sql` |
| `match_players` + `matches` embed | same recursion | same |
| admin `matches` list with players | same recursion (raised by `match_players`) | same |
| `matches.external_id` | column missing: `0002_match_results.sql` was not applied | Run `0002_match_results.sql` |

Skipped (cannot be tested from this workspace):

- Profile creation on sign-up and authenticated RLS reads/writes - email confirmation is enabled and no confirmed test account was provided. The profile is created by the `handle_new_user` trigger in `0001_init.sql`.
- Signed-in avatar upload - needs a confirmed account.
- Friends, reports and settings writes - need a confirmed account.
- `apply_match_result` (the Worker's match persistence) - it is service-role only and the service-role key is not available here.

## What you need to do

1. Open your Supabase project -> **SQL Editor** and run, in order:
   - `supabase/migrations/0002_match_results.sql` (match results function, Realtime for friends, tighter avatar types)
   - `supabase/migrations/0003_social_hardening.sql` (friend consent and request guards)
   - `supabase/migrations/0004_fix_match_rls.sql` (fixes the recursion found above)

   `0001_init.sql` is already applied - do not run it again.
2. In **Authentication -> URL configuration**, set the site URL to your deployed site (and `http://localhost:5173` for local work), and add both to the redirect allow list. Password reset uses PKCE and returns to the site root, then opens the settings page.
3. Create an account in the app, confirm the email, and sign in. For a deeper test, run `npm run check:supabase` again with `TEST_EMAIL`/`TEST_PASSWORD` support added later, or simply use the app.
4. Promote your first administrator from the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where username = 'your_username';
   ```
5. Worker-only secrets (never in `.env`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optional `SUPABASE_ANON_KEY`, `ADMIN_TOKEN`. Set them with Wrangler when you deploy the Worker.

## Notes

- `0002` also adds `friend_requests` and `friendships` to the Realtime publication, so friend updates only arrive live after it is applied.
- `0002` restricts avatar uploads to PNG/JPEG/WebP. Until it runs, the bucket still accepts SVG, which can carry scripts - apply it before opening sign-ups to the public.
- The Worker URL variables (`VITE_API_BASE_URL`, `VITE_WEBSOCKET_URL`) are still empty: online multiplayer needs the Cloudflare Worker, which is not deployed yet. The app stays in practice/demo mode for rooms and says so.
- Nothing was deployed and no data was changed in this pass.
