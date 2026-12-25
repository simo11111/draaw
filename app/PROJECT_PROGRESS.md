# MIMO DRAW - Project progress

Last updated: 2026-12-23

**Overall status:** playable MVP complete and production integrations implemented in code. Frontend, authoritative game engine, room server (Cloudflare Durable Object + local dev server), Supabase schema and Worker APIs are in place. The frontend is connected to the MIMO DRAW Supabase project with its publishable key (gitignored `app/.env`). Migrations `0001`-`0004` are applied; `0005` (friend room invitations) is prepared. The live schema check reports 40 passed, 1 failed (only the not-yet-applied `room_invites` table) and 7 skipped for lack of a confirmed test account or service-role key. The Cloudflare Worker is not deployed from this workspace (no Cloudflare login session here).

## Phase 1 - Foundation: complete

- Vite + React + TypeScript + Tailwind v4 project in `app/`.
- Design system with the MIMO crimson palette as theme tokens, bundled Sora / Inter / Noto Sans Arabic fonts.
- Original local artwork: logo, app icon, avatar mascots, rank shields, achievement medallions, room doodles, hero illustration.
- Responsive shell: header, mobile bottom navigation, footer.
- Landing page, lobby, room creation, navigation, English/French/Arabic UI with RTL.

## Phase 2 - Gameplay: complete

- HTML canvas with mouse, touch and stylus support, colours, brush sizes, eraser, undo and clear.
- Batched stroke synchronisation and full-stroke recovery on rejoin.
- Authoritative `RoomEngine`: drawer selection, private word choices, hint masking, guess validation, scoring, turn rotation, points-target match end, result screens and final podium.
- Practice rooms with clearly labelled MIMO bots.
- Real WebSocket rooms: Cloudflare Worker + Durable Object (hibernation API, attachments, alarms, persistence, rate limits, message dedupe, reconnect tokens) and a local Node room server.
- Reconnecting browser client with queueing, heartbeats and duplicate-safe message ids.

## Phase 3 - Accounts and profiles: interface + schema complete, waiting for Supabase

- Profile page: identity, avatar/frame, level, rank, XP, matches, wins, win rate, points, best score, streaks, categories, achievements, match history, friends, privacy.
- Local persistence of profile, settings, friends, requests and history.
- Supabase client integration, optional email auth forms, SQL migration with RLS, storage bucket for avatars.
- A real cloud session cannot be tested until the user connects a Supabase project.

## Phase 4 - Competitive system: complete locally

- XP curve and levels, seven rank tiers, rank emblems.
- Global / weekly / monthly / friends / country / season leaderboards with podium.
- Achievement catalogue with unlock rules, progress and medallions.
- Match history saved after each practice match, streak tracking and best score.

## Phase 5 - Security and admin: complete in the app

- Room password handling, reconnect tokens, capacity checks, message size and rate limits, stroke limits, drawer-only drawing, server-side scoring.
- Role-protected admin studio: overview/analytics, users, rooms, reports, word packs, achievements, game configuration, audit log.
- RLS policies, column grants and a trigger preventing clients from changing XP, level, points, role or status.
- The admin view currently runs on local demo data; server-side admin endpoints await credentials.

## Phase 6 - Production readiness: build and tests pass

- `npm run build` passes (TypeScript + Vite).
- `npm test` passes: engine tests, WebSocket integration tests, JWT verification tests and lobby directory tests.
- Deployment guide, environment templates, Wrangler configuration with staging/production, Supabase migrations, README, TODO.

## Phase 7 - Supabase & Cloudflare production completion (this pass)

- WebSocket authentication: Supabase JWT verification in the Worker (JWKS for RS256/ES256, legacy HS256, issuer/audience/expiry checks). Signed-in player ids are derived from the verified user id; guests cannot claim them.
- Server-authoritative match persistence: the Durable Object writes finished matches through the service-role-only `apply_match_result` SQL function (migration 0002), which updates match history, statistics, XP/levels, seasonal rankings and achievements idempotently.
- Per-match player statistics: correct guesses and drawer points are tracked by the engine and stored per participant.
- Public room directory: `LobbyDO` + `/lobby/rooms`, registered by live rooms and consumed by the lobby browser (falls back to demo previews when no API is configured).
- Admin API: `/admin/*` endpoints for overview, users, moderation, reports, word packs, achievements, matches and audit logs. Authorisation is a verified Supabase admin role checked in the database, or a configured bootstrap token. The admin studio now loads and writes live data when the API is available.
- Frontend Supabase integration: persistent auth sessions, password reset and update, cloud profile sync, avatar upload with type/size validation, real friends and requests, Realtime updates and online presence. Guest mode remains and is clearly labelled.
- Server TypeScript project added to `npm run typecheck`; `server/` is now type-checked in the build.
- Documentation updated: deployment, testing, environment templates, README, TODO.
- Not executed here: migrations against a live Supabase database, Cloudflare deployment, real cross-device session. These need the owner's credentials.

## Phase 8 - Functional completion pass (this pass)

- Live browser data wiring: the rankings page now reads the server-maintained `rankings` table for global / weekly / monthly / season / friends / country boards, with an honest empty or error state instead of demo names when Supabase is configured.
- Friend search queries real public profiles; the demo ladder is used only when Supabase is not configured.
- Other players' profiles load from the database (identity, level, XP, points, wins, streaks, achievements, privacy) instead of the demo ladder, and "Add friend" sends a real request.
- Match history and player settings now load from the database on sign-in, and settings changes are saved back to `user_settings`.
- Signed-in online matches no longer award XP twice in the browser: the server persists the result and the client re-reads the profile afterwards.
- Players can report another player from the game room (reason + details); the report is stored with the room code and handled in the admin queue.
- A wrong room password now shows a password prompt with a retry instead of a silent reconnect loop.
- Quick Play auto-starts an online room when the host sees a second player.
- Reconnect now reuses the server-assigned player id, so a reloaded signed-in player reclaims their seat and score.
- Migration `0003_social_hardening.sql`: a friendship requires an accepted request, and only the receiver can accept/reject while the sender can cancel.
- Admin word-pack management and room monitoring now use the live Worker API and lobby directory when they are configured.
- Tests added: a complete two-client WebSocket match (turn rotation to the final ranking) and cloud profile/settings mapping tests. Total 31 tests.

## Phase 9 - Supabase connection and live verification (this pass)

- Connected the frontend to the dedicated Supabase project through the gitignored `app/.env` (URL + publishable key only; no service-role key in the workspace). `.env.example` documents the new `sb_publishable_...` key format.
- Added `npm run check:supabase` (`scripts/supabase-check.mjs`): it builds the real browser client and runs the app's read queries against the live project without writing rows.
- Live result: **22 passed, 4 failed, 4 skipped**. Every frontend and admin table, column and embed compiles against the live schema except the `matches`/`match_players` pair; seeds, the avatars bucket (public read, anonymous write refused) and the auth service respond correctly.
- Found a real defect in the applied `0001` schema: the select policies of `matches` and `match_players` reference each other, so PostgreSQL returns `42P17 infinite recursion`. Added `0004_fix_match_rls.sql`, which moves the cross-table lookups into `SECURITY DEFINER` helpers and keeps the same visibility rules.
- Found that `0002_match_results.sql` was not applied: `matches.external_id` is missing, so `apply_match_result`, the Realtime publication for friends and the avatar MIME restriction are also absent. `0003_social_hardening.sql` is not applied either.
- Fixed a syntax error in `0002_match_results.sql`: the Realtime `do $$` block sat on the same line as a comment, so the file could not have run. It now starts on its own line.
- Auth: email provider and signups are enabled, but email confirmation is ON. Profile creation, signed-in avatar upload and social writes could not be exercised without a confirmed account and were reported as skipped, not as verified.
- Switched auth to the PKCE flow (compatible with the app's hash routing) and made a password-recovery session land on the settings page.
- Added a guard that refuses to initialise the browser client with an `sb_secret_` or service-role key, with unit tests.

## Phase 10 - Supabase schema verification pass (this pass)

- Re-ran the full build, test suite and live Supabase check against `iffjfkopavklhjianjkd.supabase.co` with the configured publishable key.
- Extended `npm run check:supabase` so it also verifies every column the Cloudflare Worker, admin API and `apply_match_result` rely on, not only the frontend queries.
- Added optional signed-in checks: with `SUPABASE_TEST_EMAIL`/`SUPABASE_TEST_PASSWORD` it verifies the profile, settings and statistics rows, uploads/reads/deletes one avatar probe, accepts no-op profile/settings writes and reads friends and rankings. With a service-role key in the shell only, it probes the Worker's match function and the idempotency column.
- Live result: **36 passed, 4 failed, 7 skipped**. The four failures are unchanged and all caused by pending migrations: recursive `matches`/`match_players` RLS (needs 0004) and the missing `matches.external_id` (needs 0002).
- Updated `.env.example` with the connected project URL and publishable key, and documented the optional verification variables.
- Nothing was written to the database, no credentials were added to the workspace and nothing was deployed.

## Phase 11 - Drawing completion and live Supabase re-verification (this pass)

- Root route: `/` now renders the MIMO DRAW landing page (the unreachable Cloudflare-block reproduction was retired); `/#/home` keeps working.
- Real fill-bucket tool:
  - Scanline flood fill on a fixed 1024x768 logical raster, independent of screen size and device pixel ratio, with colour tolerance for anti-aliased stroke edges and a bounded visited set so it cannot hang the browser.
  - Fill masks are cached per prefix of the drawing, so appending brush points or a new stroke does not recompute earlier fills.
  - The room engine accepts a fill only from the current drawer, rejects malformed ids and colours, clamps the seed to normalized coordinates, stores it as a single-point `fill` stroke and refuses to append brush points to it.
  - Because it is an ordinary stroke in the authoritative list, it broadcasts to every player, is removed by undo, is wiped by clear and is restored on reconnect with the rest of the drawing.
- The desktop/mobile canvas keeps its 4:3 / 16:10 responsive frame; the fill raster is always the same logical grid.
- Live Supabase check re-run against `iffjfkopavklhjianjkd.supabase.co`: **40 passed, 0 failed, 7 skipped**. The previously failing `matches`/`match_players` RLS recursion and the missing `matches.external_id` are resolved (migrations 0002-0004 applied by the owner).
- Cloudflare Worker bundle and Wrangler configuration validated locally (`worker:bundle` + `deploy --dry-run` for the default and production environments). No deployment or production inspection was possible: this machine has no Cloudflare login session.

## Phase 12 - Next release: login, points-only, room lifecycle, friends (this pass)

- **Login first**: a branded auth screen is now the first thing a visitor sees when Supabase is configured. It supports sign in, sign up, password reset, the existing email-confirmation page, and a clearly labelled guest seat. Signing out returns to it. The saved session is checked before the app renders, so there is no flash of the wrong identity.
- **Points-only matches**: removed the round limit from the game rules, room settings, create-room form, lobby summaries, in-game header, admin room list and match summary. A match runs on points with a configurable target (default 300, editable in create room, room settings and the admin config screen). The server ends the match when the leading score reaches the target. Turn rotation, per-turn points, the scoreboard and the final podium stay. `roundEnd` remains an internal phase name only.
- **Room lifecycle**: the public directory entry is removed the moment the last socket closes. A room with no players is deleted immediately (all Durable Object storage). A room whose players only disconnected keeps their seats for a 20-second reconnect grace, then its storage is deleted. The local development server does the same. A lifecycle test checks that leaving the last seat deletes the room.
- **Friends and invitations**: real `room_invites` data (migration `0005`), Realtime updates, incoming-invite cards with Join/Dismiss, a global invite banner, invite buttons in the Friends page, lobby and room lobby, and a "join by code" flow. Search results now offer Accept when the other player already sent you a request.
- **Mobile review**: the room page was checked at 390x844 and 360x740. The colour palette wraps instead of overflowing, the toolbar stays inside its card, and the page has no horizontal scroll. Drawing, fill bucket, undo, clear and chat were exercised at those sizes.
- **Two independent browser clients** (isolated contexts) joined the same live room through the local WebSocket server: drawing synchronised to the watcher, a correct guess scored, the turn rotated, and the drawer reclaimed the same seat after a reload.
- **Not verified**: applying `0005` to the live project and inviting between two real accounts needs the owner's Supabase credentials/two confirmed accounts. No Cloudflare deployment was possible here.

## Phase 13 - Fixes and features round (this pass)

- **Scoring**: a correct guess now scores by order - 10, 9, 8 ... 1 - and every guesser after the tenth gets 1 point (`max(1, 11 - order)`). The drawer bonus is unchanged. Engine tests cover the full 12-guesser sequence.
- **Eraser**: eraser strokes are composited with `destination-out`, so they remove only the pixels under their own path. They never clear the canvas and never delete another player's stroke from the authoritative list; fills see the erased area as paper.
- **Drawer toolbar**: a new turn (new drawer or new turn counter) resets the tool to the pen, the default colour and the default brush. Pen, bucket and eraser are explicit buttons with a strong active state, and picking a colour no longer silently switches away from the bucket.
- **Word choice timeout**: if the drawer does not pick a word within the 12-second window, the turn is skipped to the next player with a system message instead of auto-picking a word.
- **Skip**: the drawer can skip during the drawing phase (toolbar button). The turn ends cleanly for everyone with a system message, a `skipped` round result and no drawer bonus. Wired through the engine, both room servers, the socket client and the practice room.
- **Country**: the profile picker now lists every ISO-3166 alpha-2 country and saves only valid uppercase codes. Invalid values are refused with a friendly message, an empty pick clears the field to `NULL`, and a database `profiles_country_check` error is translated instead of shown raw.
- **Friends**: search results for an existing friend now offer Invite and Remove instead of a disabled "Add".
- **Invites**: incoming invitations appear as a side notification everywhere in the app with Accept and Reject, on top of the Friends page card. A missing `room_invites` table now produces a clear "database update pending" message rather than a raw PostgREST error.
- **Player actions**: clicking any other player opens their actions - Add friend / Invite / Remove friend once known, Report, and Kick for the room host.
- **Login**: "Continue with Google" and "Continue with Facebook" buttons start a Supabase OAuth sign-in next to email/password (the providers must be enabled in the Supabase dashboard).
- **Audio**: synthesized Web Audio effects for join, correct guess, wrong guess, round end, game end and the countdown warning, with a mute button in the room bar that uses the existing sound setting.
- **Live room browser**: the lobby directory now has a WebSocket (`/lobby/ws`) in both the `LobbyDO` (hibernation API) and the local room server. It pushes the whole list on every register, update or unregister, so a closed room disappears from every client immediately; polling remains only as a fallback.

## Phase 14 - Supabase connection and live fixes (2026-12-23)

- **Session expiry**: the saved session is checked before the app renders; an expired token is refreshed once, and a failed refresh signs the player out (local scope) and shows "Your session expired, please sign in again" on the login screen. A 30-second watchdog covers tokens that expire while the tab is open. Verified in the browser by seeding an expired token: the app returned to the login screen with the message and no half-logged-in UI.
- **Invites / duplicate friends**: room invitations still need migration `0005_room_invites.sql` on the live project (the table is still missing - re-verified today with `npm run check:supabase`). The duplicate friend card came from the optimistic "Just added" entry racing the cloud list; friend lists are now deduplicated by user id and username at the store and page level, the optimistic entry carries the real user id, and the one-second refresh reconciles it.
- **One-second refresh**: friends, requests and invitations refresh every second (and on Realtime events and tab focus). Room lists poll every second only while the live lobby WebSocket is down. Results are compared first and state is replaced only when something changed, so there is no flicker, no lost input focus, no chat jump and no canvas clearing. The chat keeps its scroll position unless the player is already at the bottom.
- **Editable username**: username can now be changed from Settings and the profile editor, with format validation, availability check, friendly "already taken" errors, and propagation to the profile, friend lists and auth metadata. A database migration `0006_editable_username.sql` grants the column update; until it is applied the UI explains that the database update is pending.
- **Drawer chat**: the drawer's input is explicitly a chat field ("drawer chat", "Chat with players..."), never a guess field. The engine masks the secret word (including accents, spacing and multi-word answers) when the drawer types it, in practice and on the authoritative server. Verified in the browser (the drawer's word appeared as bullets) and with a two-client WebSocket test.
- **More sounds**: distinct synthesized effects for correct, wrong and close guesses, round start, turn change, last-10-second ticks, round end, match win/lose, player join/leave, invite received, chat, fill, undo and clear. Three volume groups (game feedback, social, drawing tools) with sliders in Settings, a mute toggle that silences everything, and an audio unlock on the first tap.
- **Live feel**: connection badge (Live / Reconnecting / Offline / Practice) in the room bar, lobby and Friends page; online dots on friends and room players; pulsing "drawing now" marker; live player counts; animated chat messages, invites, player cards and score changes.
- **Blocked on the owner's access**: no Supabase management credential exists in this session (only the publishable key), so migrations `0005` and `0006` could not be applied and the two-account tests could not be run. Nothing was deployed.

## Phase 15 - Room polish round (2026-12-23)

- **Kicked players stay out**: the authoritative `RoomEngine` keeps a kicked list (persisted with the room; the Durable Object and the local dev server both enforce it). A removed player's socket is closed with reason `4003`, a rejoin is refused with "You were removed from this room" instead of a silent reconnect, and the host can undo it from the room lobby ("Allow back").
- **Two word choices**: the drawer receives exactly two words (engine, snapshot, practice fallback, UI and tests).
- **No word reveal**: when nobody guessed, the round recap and the chat never show the word. The chat says "Nobody guessed the word this time" and the recap says "Nobody guessed it".
- **Settings apply everywhere**: `setSettings` is the single validator (points goal, turn time, max players never below the people present, language, categories, password set/clear). The lobby form follows the room snapshot, adds maximum players and password fields, and only reports "Room settings updated" once the authoritative snapshot changed. Header, footer and the lobby directory card all read that snapshot.
- **Quiet chat**: "X is drawing" and "X did not choose a word in time" are gone from chat; the status stays on the canvas. After one full cycle of missed choices the server auto-picks a word, so the room never loops on "choosing" forever.
- **Ambient sound**: a synthesized looping pad (no audio files) in rooms and the lobby, following the master mute, the music toggle and a new Ambient volume group; it stops on leaving and starts after the first tap.
- **Garbled chat lines**: player text is cleaned and truncated at grapheme boundaries (never through an emoji or surrogate pair), bidi overrides and control characters are stripped, and chat names/text are bidi-isolated (`<bdi>`), so Arabic, Latin and emoji in one line keep their order.

## Phase 16 - Music loop, chat avatars and live testing round (this pass)

- **Background music loop**: `setMusic()` in `src/lib/audio.ts` now plays a continuous background music loop in the lobby and throughout the game. When `VITE_MUSIC_URL` is configured (the owner's Starboy track) it loops that audio file; otherwise it keeps the synthesized placeholder pad. It respects the master mute, the music toggle and the ambient volume group, and only starts after the first tap (browsers block audio until a user gesture). Wired into `App.tsx` so music is continuous across all pages including the game room; the redundant per-page `setAmbient` call was removed from `Lobby.tsx`. `config.ts` reads `VITE_MUSIC_URL`.
- **Chat avatars**: each chat message now shows the sender's avatar next to their name (already color-coded via `hashToColor`), so the room player list, lobby, profile and chat all render avatars consistently. Default avatar seeds plus custom uploaded avatars (via Settings → Avatar image) are supported.
- **Words dictionary**: the word pool (`src/game/words.ts`) already supports English, French, Arabic and Moroccan Darija with categories and easy/medium/hard difficulty. Real word lists from the owner are to be inserted here; no additional placeholder words were added.
- **Live testing**: opened https://mimo-draw.pages.dev/#/profile in a real browser (Chrome). Profile, lobby, create-room and settings pages all load without console errors and show MIMO DRAW branding. Real guest multiplayer on the live site is limited because Supabase auth is configured and room creation requires a signed-in session; the live site also needs a fresh Pages build to bake in the latest `VITE_API_BASE_URL`/`VITE_WEBSOCKET_URL`. Two-client multiplayer is verified locally via the dev-server integration test.

## Verification summary

| Check | Result |
| --- | --- |
| TypeScript (frontend + server) | Pass |
| Production build | Pass |
| Test suite total (`npm test`) | 86/86 in 12 files |
| Engine unit tests (including fill validation, persistence, order scoring, word-choice timeout and skip) | 21/21 |
| WebSocket integration tests (fill sync, undo, clear, reconnect, full two-client match, skip, drawer chat guard, live lobby directory, empty-room cleanup) | 8/8 |
| Room state / canvas clearing rules | 6/6 |
| JWT verification tests | 7/7 |
| Lobby directory tests | 3/3 |
| Cloud profile / settings mapping tests | 4/4 |
| Browser end-to-end: two isolated sessions played a live round (join, choose, draw, guess, score, round result) | Pass - no console errors |
| Browser end-to-end: full match to the final podium, profile stats updated | Pass |
| Admin studio tabs | All 8 tabs open with no console errors |
| Responsive checks at 1440 / 768 / 390 | No sideways scroll; layouts verified in screenshots |
| Arabic RTL layout | Verified at 1440 and 390, no overflow |
| Cloudflare deploy | Not run - needs the user's account |
| Supabase frontend connection | Connected - live queries answered |
| Supabase live schema check | 40 passed, 1 failed (`room_invites` missing until 0005 is applied), 7 skipped (need a confirmed account / service key) |
| Supabase migrations | 0001-0004 applied; 0005 prepared for room invitations |
| Worker bundle + Wrangler config | Validated locally (dry run, staging and production bindings) |
| Two-client browser play (isolated contexts, local room server) | Pass - join, draw sync, guess, scoring, turn rotation, reload reconnect |
| Browser check: expired session | Pass - signed out with "Your session expired, please sign in again" |
| Browser check: drawer chat | Pass - chat-only field, secret word masked as bullets |
| Browser check: mobile room at 390 px | Pass - no sideways scroll with drawing toolbar |
| Browser check: sound groups and username edit | Pass - sliders update the stored setting; username change updates the profile |
| Browser check: kick / stay out / allow back / password rejoin (two isolated contexts) | Pass - removed screen, reload still out, host undo, password prompt, rejoin |
| Browser check: settings change (points, turn time, max players, language, password) | Pass - both clients and the room header/footer show the new values |
| Browser check: two word choices, quiet chat, auto-pick after a full cycle, no word reveal | Pass - no "is drawing"/"did not choose" chat lines; recap and chat hide the unguessed word |
| Browser check: emoji + Arabic + Latin chat round-trip | Pass - line intact on both clients |
| Browser check: room at 390 px | Pass - no sideways scroll (390 = 390) |
| Ambient audio | Code path only - a headless browser cannot be listened to |
| Cross-device play over the internet | Not run in this session |
| Live site page loads (profile / lobby / create / settings) | Pass - all load in Chrome with no console errors, MIMO DRAW branding |
| Live guest multiplayer | Limited - live site requires signed-in session for room creation; local two-client WebSocket test passes |

## Known limits

- Practice bots only draw-guess (the human is always the drawer); they never take a drawing turn.
- The admin achievements and game-config screens still use local state; user, report, audit, word-pack and room screens use the live API when configured.
- Migration `0005` (room invitations) is not applied to the live project yet: the invite UI exists, but online invites fail with a clear error until the owner runs it. Inviting between two real accounts is therefore untested.
- Authenticated flows (profile creation, avatar upload, friends, reports, settings writes) are unverified against the live project: email confirmation is on and no confirmed test account exists. Without a Cloudflare Worker the app stays in practice/demo mode for rooms.
- UI translations cover the main navigation, landing and game labels; deeper admin/demo copy stays in English.
- No load test at 20-50 players has been run.
- The reference capture of gartic.io contained only a Cloudflare block page, so no visual comparison with it was possible.

## Phase 17 - Three requested fixes (2026-12-25)

### Fix 1 - Background music without YouTube

- `src/config.ts`: `musicUrl` now defaults to the local `/audio/theme.mp3`; a YouTube/video link in `VITE_MUSIC_URL` is ignored; `resolvedMusicSource` is always `file`.
- `src/lib/audio.ts`: the iframe/YouTube player path was removed. Music is one looping `HTMLAudioElement` (`audio.loop = true`) created from the local file, started after the first user gesture, retuned in place by the ambient volume slider, silenced by mute/music toggles, retried on later gestures after an autoplay block, and only reports a real load/decode failure through `onMusicFailure`.
- `src/App.tsx`: shows the trilingual retry toast only when the track actually fails to load.
- `public/audio/theme.mp3`: local track served at `/audio/theme.mp3` (present in `dist/audio/theme.mp3`).

### Fix 2 - First-visit onboarding, guest profiles and self-friend fix

- `src/pages/Onboarding.tsx`: new two-step first-run flow. Welcome screen (language switch, "Play as Guest", "Sign in or create an account") then guest setup with a 3-16 character username (lowercase letters, numbers, underscore) with live debounced availability check and inline errors, optional display name (max 28), 20 mascot avatars, 10 background colour swatches and a live preview. Entering saves `onboarded`, the guest profile and the persistent guest token; returning visitors skip onboarding.
- `src/store.tsx`: persisted `onboarded` flag; guest registration through the Worker; profile edits and username changes routed to the Worker for guests and Supabase for cloud accounts; every social mutation goes through the Worker. Self is filtered out of friends, requests, invites, blocks and search results (`withoutSelf`, `stateToStore`, `loadSocial`) and adding/blocking yourself is rejected in the store and on the server.
- `src/components/Layout.tsx` + `src/pages/Profile.tsx`: the profile menu has "Edit profile" which opens the profile editor modal directly; username hints/validation aligned to 3-16 characters (also Settings, Auth and signup).
- `src/pages/GameRoom.tsx`: player action sheet resolves friends by profile id for both signed-in (`u_<id>`) and guest UUID player ids and never offers Add friend / Block on yourself.

### Fix 3 - Real-time friends system

- `supabase/migrations/0009_realtime_social.sql`: additive migration adding `guest_accounts` (only SHA-256 hashes of random 256-bit guest tokens, no client grants), `presence`, `friend_invites`, `profile_blocks`; drops the `profiles -> auth.users` FK in favour of a default id plus a delete trigger on `auth.users`; RLS select-only grants; adds the social tables to the `supabase_realtime` publication.
- `server/social.ts` + `server/worker.ts`: new Worker API under `/social/*` authenticating signed-in players by Supabase access token and guests by their guest token. Routes: availability, guest registration, profile update, state snapshot (friends + live presence, pending requests both ways, live room invites, blocked list), search (excludes self and either-direction blocks), request send/accept/decline/cancel, friend removal, block/unblock, room invite send/respond (10 minute expiry, joins return the room code), and 20-second presence heartbeat. All writes use the service role key; missing migration returns `migration_pending` (503) and missing `avatar_color` is tolerated.
- `src/lib/social.ts`: client for `/social/*` (guest token creation/read, calls, presence freshness helper, username availability with RPC fallback).
- `src/lib/supabase.ts`: `subscribeToSocial` subscribes to Realtime `postgres_changes` for `friendships`, `friend_requests`, `room_invites`, `friend_invites`, `presence` and `profile_blocks` with 250 ms debounce and a fallback resubscribe to the core tables if a new table is not yet in the publication.
- `src/store.tsx`: 3-second polling for guests and 15-second fallback polling plus Realtime pushes for signed-in accounts, immediate reload after each mutation, signature-based change detection so polling does not flicker, 20-second presence heartbeat marking `in_room` with the room code on `/room/:code`, local 55-second stale-heartbeat expiry every 10 s, invite accept navigates to the room.
- `src/pages/Friends.tsx`: rebuilt on live data: search with 300 ms debounce (2+ characters) and loading/empty/error states; Add friend / Accept / Decline / Pending+Cancel / Invite / Remove actions; Block and Blocked tab with Unblock; room invitation cards with Join and Dismiss; online-only filter; presence dots (green online, gold in a room, grey offline); disabled Message button with "coming soon" tooltip; loading skeletons, error banner with Retry and a migration-pending notice; trilingual English/French/Arabic strings.
- `src/App.tsx`: global invite banner joins the room or dismisses the invitation through the Worker.

### Verification (local)

- `npx tsc -b` clean, `npm test` 120/120 in 15 files (new `src/lib/social.test.ts` with 8 tests and `server/social.test.ts` with 14 tests covering availability, guest token hashing/registration, self-request refusal, request insert, presence upsert, effective presence, state snapshot with missing tables, expired invite 410 and error messages), `npm run build` and `npm run worker:bundle` pass.
- `dist/` contains `audio/theme.mp3` and no YouTube/iframe references; `dist-worker/worker.js` contains the `/social/*` routes.
- Browser smoke test (local Vite dev server, fresh localStorage): welcome screen -> Play as Guest -> setup; "ab" shows the inline 3-character error and disables Enter; after typing a valid username availability reads "Username is available"; mascot/colour pick live preview; Enter lands on Home as "Pixel Fox"; persisted `onboarded: true`, profile and a 64-hex guest token; reload skips onboarding; Profile menu -> Edit profile opens the modal at `#/profile?edit=1`; Friends renders its alert/empty state when the API URL is not configured in the local `.env`.
- Not verified here: migration 0009 against the live Supabase project and the two-browser realtime guest/friend/invite flow, because this session has no Supabase management credential or Cloudflare token. Both are listed in TODO.md.
