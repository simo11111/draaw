# MIMO DRAW - TODO

## Needs your action (connect later)

- [ ] Apply `supabase/migrations/0009_realtime_social.sql` in the Supabase SQL editor (after 0008). It adds `guest_accounts`, `presence`, `friend_invites` and `profile_blocks`, lets guest profiles live in `profiles` without an auth user, and adds the social tables to the Realtime publication. Until it runs, `/social/register`, presence and invitations answer `migration_pending` (503) and the UI explains it with a Retry button.
- [ ] Make sure the production Worker has the `SUPABASE_SERVICE_ROLE_KEY` secret (the GitHub Actions workflow sets it from the repository secret). `/social/*` returns `social_unavailable` (503) without it.
- [ ] After deploy + 0009: open two browsers, finish onboarding as a guest in each, search each other on Friends, send/accept the request, then invite one guest to the other's room and accept from the invite banner.

- [x] Create `app/.env` with the Supabase URL + publishable key (done 2026-12-22; the Worker URLs are still empty).
- [x] Applied the match-results, social-hardening and non-recursive match-RLS updates to the live Supabase project (2026-12-22).
- [ ] In Supabase Authentication -> URL configuration, set the site URL and redirect allow list.
- [ ] Create an account in the app, confirm the email, set `SUPABASE_TEST_EMAIL`/`SUPABASE_TEST_PASSWORD` in your shell, then re-run `npm run check:supabase` to verify profile creation, avatar upload, friends and settings against a real session. Add `SUPABASE_SERVICE_ROLE_KEY` for one command to verify the Worker's match function.
- [ ] Deploy the Worker/Durable Objects: `npm run worker:deploy`.
- [ ] Set Worker secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optional `SUPABASE_ANON_KEY`, `ADMIN_TOKEN`).
- [x] Created Cloudflare Pages project `mimo-draw` connected to `simo11111/draaw` (build triggered by this commit).
- [ ] Apply `supabase/migrations/0005_room_invites.sql` in the Supabase SQL editor (needed for friend room invitations; the live check reports it as the only failing table).
- [ ] Apply `supabase/migrations/0006_editable_username.sql` in the Supabase SQL editor (needed to change usernames on cloud accounts; the UI explains this until it runs).
- [ ] Promote your first admin account from the Supabase SQL editor.
- [ ] Two-device test over the internet: register both players, join by link, draw, guess, reconnect, verify the saved match.
- [ ] Invite between two real accounts after 0005 is applied (friend request, accept, invite from a room, join by invite).

## Next engineering steps

- [ ] Wire the admin achievements and game-config tabs to the existing Worker endpoints (words and room monitoring are wired).
- [ ] Practice bots that can draw (pre-authored doodles) for a fuller solo loop.
- [ ] Server-side block list in addition to the local report flow.
- [ ] Voice chat (optional, needs an audio service decision).
- [ ] Complete French and Arabic translations for every secondary screen.
- [ ] Load test 20 and 50 players per Durable Object; tune hibernation/alarm cadence.
- [ ] Add Playwright end-to-end tests for the main pages and the two-client browser flow.
- [ ] Add a privacy-respecting analytics choice (none is included today).
- [ ] Season rollover: reset or archive weekly/monthly ranking rows on a schedule.

## Done in the fixes round (2026-12-22)

- [x] Order-based guess scoring (10, 9, 8 ... 1, then 1) with updated engine tests.
- [x] Eraser only erases along its own path (`destination-out`); fills treat erased areas as paper.
- [x] Toolbar resets to the default pen/colour/brush on every new turn.
- [x] Explicit pen / bucket / eraser buttons with a clear active state; colour choice keeps the selected tool.
- [x] Word-choice timeout skips the drawer to the next player.
- [x] Drawer Skip button (engine, both room servers, socket client, practice) with a `skipped` round result.
- [x] Country picker: full ISO list, uppercase code validation, friendly errors, empty clears to NULL.
- [x] Friend search shows Invite/Remove for existing friends.
- [x] Global invite side notification with Accept / Reject, plus a clear message when the invites table is missing.
- [x] Player action sheet on click (Add friend, Invite/Remove friend, Report, Kick for host).
- [x] Google and Facebook OAuth buttons on the login screen.
- [x] Synthesized game sounds with a mute toggle tied to the sound setting.
- [x] Live lobby WebSocket so closed rooms disappear immediately (Durable Object hibernation API + local server).

## Done in the Supabase connection and live fixes pass (2026-12-23)

- [x] Session expiry: expired/unrefreshable sessions sign out and return to the login screen with a clear message (verified by expiring the token in the browser).
- [x] One-second refresh for friends, requests and invites (and room-list fallback) with change detection, so nothing flickers or loses focus; chat no longer jumps when the reader scrolled up.
- [x] Duplicate friend cards deduplicated by user id and username, including the optimistic "Just added" entry.
- [x] Editable username from Settings and the profile editor, with validation, availability check and friendly errors (cloud save needs migration 0006).
- [x] Drawer chat: the drawer gets a chat-only field and the server masks the secret word if the drawer types it.
- [x] Sixteen distinct synthesized sounds, three volume groups with sliders, mute silence and first-tap audio unlock.
- [x] Live indicators: connection badges, online dots, drawing-now pulse, live counts, animated chat/invites/scores.
- [x] TypeScript, 71 tests and the production build pass; the expired-session and drawer-chat flows were checked in a real browser.

## Done in the three requested fixes (2026-12-25)

- [x] Local looping `/audio/theme.mp3` music via a native `<audio>` element; YouTube/iframe path removed; gesture-gated playback, mute/volume respect, retry toast only on real load failure.
- [x] First-visit welcome + validated guest setup (username 3-16 with live availability and inline errors, 20 mascots, 10 colours, live preview), persisted guest profile and token; returning visitors skip; "Edit profile" in the profile menu.
- [x] Self excluded everywhere (friends, requests, invites, blocks, search, room player actions) and blocked from being added or blocked.
- [x] Migration `0009_realtime_social.sql` prepared; Worker `/social/*` API and client; Realtime subscriptions; 20 s presence heartbeat with online / in a room / offline dots; live search, requests, remove, block/unblock; room invitations with accept-to-join; disabled messaging with a trilingual tooltip; loading/empty/error states; English, French and Arabic strings.
- [x] TypeScript clean, 120 tests passing in 15 files, production build and Worker bundle passing; local browser smoke test of onboarding, persistence, Edit profile and Friends states.

## Done in the room polish round (2026-12-23)

- [x] Kicked players stay out of the room (persisted kicked list, close reason 4003, clear message, host "Allow back" in the lobby).
- [x] The drawer gets two word choices instead of three.
- [x] No word reveal in the recap or chat when nobody guessed.
- [x] One source of truth for room settings (engine snapshot) with maximum players and password set/clear in the lobby form.
- [x] Quiet chat: no "is drawing" / "did not choose a word" lines; the canvas shows the status and the server auto-picks after a full cycle.
- [x] Ambient looping pad in rooms and the lobby, with a dedicated volume group, mute/music respect, stop on leave and first-tap unlock.
- [x] Grapheme-safe text truncation, bidi/control stripping and `<bdi>` chat rendering for mixed Arabic/Latin/emoji lines.
- [x] TypeScript, 84 tests and the production build pass; two isolated browser contexts verified kick/rejoin, settings, two choices, quiet chat, no reveal and the 390 px room.

## Still blocked on credentials

- [ ] Apply `0005_room_invites.sql` and `0006_editable_username.sql` to the live Supabase project. No management credential (service-role key, database password or CLI login) is available in this session; the publishable key cannot run DDL.

- [ ] Apply `0005_room_invites.sql` to the live Supabase project. It could not be applied from this workspace: there is no database password, service-role key or Supabase CLI session here, and the publishable key cannot run DDL. Run it once in the Supabase SQL editor (it is idempotent).
- [ ] Enable Google and Facebook providers in the Supabase dashboard before the OAuth buttons can complete a sign-in.

## Done in this pass (2026-12-22)

- [x] Login-first gate with real Supabase email/password auth, sign-up, reset, confirmation page and a labelled guest seat; signing out returns to it.
- [x] Points-only match rules: no round limit in the engine, settings or UI; default 300-point target (editable in create room, room settings and admin config); the server ends the match at the target.
- [x] Room lifecycle: directory entry removed on the last disconnect, empty rooms deleted immediately, 20s reconnect grace for seats, local dev server matches.
- [x] Friend room invitations end-to-end in the UI with Realtime updates and a global invite banner (database migration 0005 still needs applying).
- [x] Mobile room review at 390x844 and 360x740: palette wraps, no horizontal overflow, drawing/fill/undo/clear/chat work.
- [x] Two isolated browser clients verified over the local WebSocket server: join, draw sync, guess, score, turn rotation, reload reconnect.
- [x] Root route `/` opens the real MIMO DRAW landing page; `/#/home` still works.
- [x] Real fill-bucket tool: scanline flood fill with edge tolerance on a fixed 1024x768 logical raster (screen size and DPR independent), server-validated (drawer only, normalized seed, hex colour), synced to every player, removed by undo, cleared by clear, restored on reconnect.
- [x] Unit tests for fill validation/persistence and for canvas-clearing rules; two-client WebSocket test covers fill sync, undo reset and clear reset.

## Done in this pass (2026-12-25 - live round)

- [x] Background music loop: `setMusic()` loops a file from `VITE_MUSIC_URL` (owner's Starboy track) or the synthesized placeholder pad; continuous across lobby + game, respects mute/music toggle + ambient volume, first-tap unlock. `VITE_MUSIC_URL` added to `config.ts`.
- [x] Chat avatars: each chat message shows the sender's avatar next to their color-coded name; default seeds + custom uploads (Settings → Avatar image) supported everywhere (profile, room list, lobby, chat).
- [x] Live site tested in Chrome: profile, lobby, create-room and settings pages load with no console errors and MIMO DRAW branding. Guest multiplayer on the live site is limited (Supabase auth requires a signed-in session to create rooms; live site needs a fresh Pages build for the latest env vars). Local two-client multiplayer verified via dev-server test.
- [x] `npm run build`, `npm test` (86/86) and TypeScript all pass.

## Still to do (connect later)

- [ ] Owner provides the Starboy audio file; set `VITE_MUSIC_URL` and rebuild the Pages bundle so the live site plays it.
- [ ] Owner inserts the real word lists (English, Arabic, Darija) into `src/game/words.ts` (no placeholder words in production).
- [ ] Apply `supabase/migrations/0005_room_invites.sql` and `0006_editable_username.sql` in the Supabase SQL editor.
- [ ] In Supabase Authentication -> URL configuration, set the site URL and redirect allow list.
- [ ] Create an account, confirm email, set `SUPABASE_TEST_EMAIL`/`SUPABASE_TEST_PASSWORD`, re-run `npm run check:supabase`.
- [ ] Deploy the Worker/Durable Objects: `npm run worker:deploy`; set Worker secrets.
- [ ] Promote first admin account from the Supabase SQL editor.
- [ ] Two-device test over the internet; invite between two real accounts after 0005 is applied.

## Known limits

- Friend room invitations need migration 0005 applied; until then the live check reports that table as missing and the UI shows the database error instead of pretending an invite was sent.
- The reference capture of gartic.io was a Cloudflare block page, so no pixel comparison with the real site was possible. MIMO DRAW follows the written specification and is an original design.
- Practice mode is single player against labelled bots; the human is always the drawer.
- The Supabase frontend connection is live and all migrations are applied (live check: 40 passed, 0 failed, 7 skipped). Authenticated flows are still untested until a confirmed account exists; the skips need a test account or the service-role key.
- The Cloudflare Worker/Durable Objects are not deployed from this workspace: no Cloudflare login session exists here. The Worker config and bundle are validated locally.
- The admin achievements and game-config tabs still use local demo state until their Worker endpoints are wired in the UI.


## Realtime Worker deployment
- Cloudflare Worker `mimo-draw-api-production` deployed with `RoomDO` and `LobbyDO` Durable Object classes.
- Supabase service-role key is installed as a Worker-only secret.
- Cloudflare Pages preview and production build variables now include `VITE_API_BASE_URL` and `VITE_WEBSOCKET_URL`; a new Pages build is required to bake them into the browser bundle.
- Verify `/health` and test two authenticated clients in the same room before declaring live multiplayer production-ready.
