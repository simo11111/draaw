# Supabase connection - MIMO DRAW

The MIMO DRAW frontend is connected to the dedicated Supabase project:

- Project URL: `https://iffjfkopavklhjianjkd.supabase.co`
- Publishable key: stored only in `app/.env` (gitignored). It is safe in the browser because Row Level Security protects the data.
- No service-role key is stored in this workspace. The Cloudflare Worker receives it later as a server secret.

`app/.env` is read by Vite at build time and by `npm run check:supabase`. Never commit it and never replace the publishable key with `sb_secret_...` or a service-role JWT - `src/config.ts` refuses such a key.

## Current verification (2026-12-22, latest)

Command: `npm run check:supabase` - it creates the real browser client and runs the app's queries against the live project. It writes no rows by default (the only write attempt is an anonymous avatar upload, which must be refused).

**40 passed, 1 failed, 7 skipped.**

The one failure is `room_invites`: the table does not exist yet because `0005_room_invites.sql` has not been applied. Everything else from `0001`-`0004` is in place: `matches` and `match_players` are readable without the RLS recursion error, and `matches.external_id` exists. The owner applied 0002, 0003 and 0004 in the Supabase SQL editor on 2026-12-22.

Passed:

- Every frontend table/column/embed compiles against the live schema: profiles (+ statistics and achievements embed), rankings (+ profile embed), user_settings, friendships, friend_requests, matches, match_players (+ match embed), reports, admin_audit_logs, player_statistics, player_achievements, words, word_categories.
- Every column used by the Worker, the admin API and `apply_match_result` exists: matches insert columns and `external_id`, match_players engine columns, statistics/rankings update columns, competitive profile columns, word `created_by`, report resolution columns, moderation columns, and the audit ordering column.
- Seed data is present: 8 word categories, 9 achievements, one active season ("Season 4 - Crimson Tide").
- The `avatars` storage bucket exists, is publicly readable, and refuses anonymous uploads.
- The auth service answers: email provider enabled, signups enabled, email confirmation ON; an invalid login is rejected.
- The JWKS endpoint publishes an ES256 signing key, so the Worker can verify Supabase access tokens for WebSocket and admin requests.

Skipped (cannot be tested without credentials the owner must provide):

- Test account sign-in, profile/settings/statistics rows, signed-in avatar upload, no-op profile/settings writes and friends/rankings reads - email confirmation is enabled and no confirmed test account is available. The rows are created by the `handle_new_user` trigger in `0001_init.sql`.
- `apply_match_result` and the service-role view of `matches.external_id` - both need the service-role key, which is not in this workspace. The Worker holds it as a server secret.

This means RLS is verified only from the outside (anonymous reads of public data, refused anonymous storage writes). User-to-user isolation, friendship consent, room invitations and match-result integrity can only be confirmed with a signed-in account; the policies that implement them are in migrations 0001-0005 and the client writes only through them.

### Deeper check once you have an account

The check script accepts optional values from your shell environment (never store them in a `VITE_` variable):

```powershell
$env:SUPABASE_TEST_EMAIL='you@example.com'
$env:SUPABASE_TEST_PASSWORD='your-password'
npm run check:supabase
```

With a confirmed account it verifies the profile, settings and statistics rows, uploads and deletes one avatar probe, accepts no-op profile/settings updates, and reads friends and rankings as that player. Adding the service-role key for a single command (`$env:SUPABASE_SERVICE_ROLE_KEY='...'; npm run check:supabase`) also confirms that `apply_match_result` exists and that the service role can execute it. The key is used in memory only.

## What you need to do

1. In **Authentication -> URL configuration**, set the site URL to your deployed site (and `http://localhost:5173` for local work), and add both to the redirect allow list. Password reset uses PKCE and returns to the site root, then opens the settings page.
2. Create an account in the app, confirm the email, and sign in. For a deeper test, set `SUPABASE_TEST_EMAIL`/`SUPABASE_TEST_PASSWORD` in your shell and run `npm run check:supabase` again (see above), or simply use the app.
3. Promote your first administrator from the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where username = 'your_username';
   ```
4. Worker-only secrets (never in `.env`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optional `SUPABASE_ANON_KEY`, `ADMIN_TOKEN`. Set them with Wrangler when you deploy the Worker.

SQL migrations `0001`-`0004` are applied to the live project - do not re-run them. Two migrations still need to be applied once in the SQL editor (both are idempotent and safe to run on their own):

- `supabase/migrations/0005_room_invites.sql` - creates the `room_invites` table, its policies and its Realtime publication. The live check still reports it missing (re-verified 2026-12-23).
- `supabase/migrations/0006_editable_username.sql` - grants `update (username)` on `profiles` so a player can change their own handle. Until it runs, the username editor explains that the database update is pending.

Neither could be applied from this workspace: it has only the publishable key, and no service-role key, database password or Supabase CLI login exists here. The publishable key cannot run DDL.

## Live fixes (2026-12-23)

- An expired or unrefreshable session now signs out and shows "Your session expired, please sign in again" on the login screen instead of leaving a half-logged-in UI.
- Friends, requests and room invitations refresh every second (plus Realtime and tab focus), with change detection so the page never flickers or loses input focus.
- Friend cards are deduplicated by user id and username.
- The drawer gets a chat-only field, and the server masks the secret word if the drawer types it.
- Sixteen sounds in three volume groups, all silenced by the mute toggle.
- Connection badges, online dots, drawing-now markers, live counts and animated arrivals.
- The username can be edited from Settings and the profile editor once `0006` is applied.

After running `0005`, verify the policies and the Realtime publication in the SQL editor:

```sql
select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'room_invites';
select * from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'room_invites';
```

The first query should list four policies (select, insert, update, delete) and the second one row. `npm run check:supabase` then reports `room_invites` as passing instead of the only failure.

## Notes

- `0002` also adds `friend_requests` and `friendships` to the Realtime publication, so friend updates only arrive live after it is applied. `0005` adds `room_invites` for live invitations.
- `0002` restricts avatar uploads to PNG/JPEG/WebP. Until it runs, the bucket still accepts SVG, which can carry scripts - apply it before opening sign-ups to the public.
- The Worker URL variables (`VITE_API_BASE_URL`, `VITE_WEBSOCKET_URL`) are still empty: online multiplayer needs the Cloudflare Worker, which is not deployed yet. The app stays in practice/demo mode for rooms and says so.
- Nothing was deployed and no data was changed in this pass.
