# MIMO DRAW - TODO

## Needs your credentials (connect later)

- [ ] Create `app/.env` with your Supabase URL + publishable key and your Worker URLs.
- [ ] Run `supabase/migrations/0001_init.sql` in your Supabase project.
- [ ] Deploy the Worker/Durable Object: `npm run worker:deploy`.
- [ ] Set Worker secrets (`SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_TOKEN`, ...).
- [ ] Deploy the frontend to Cloudflare Pages.
- [ ] Promote your first admin account from the Supabase SQL editor.
- [ ] Two-device test over the internet: join, draw, guess, reconnect.

## Next engineering steps

- [ ] Worker: persist finished matches, player statistics, rankings and achievements into Supabase after validating results.
- [ ] Worker: verify Supabase access tokens on WebSocket join and map them to profile ids.
- [ ] Admin REST endpoints guarded by `ADMIN_TOKEN` / admin role (users, bans, reports, word packs, config, audit).
- [ ] Global public-room registry (a Lobby Durable Object or KV index) for the room browser.
- [ ] Real-time friends (Supabase Realtime subscription) instead of local demo data.
- [ ] Server-side match history and leaderboard refresh.
- [ ] Practice bots that can draw (pre-authored doodles) for a fuller solo loop.
- [ ] Voice chat (optional, needs an audio service decision).
- [ ] Complete French and Arabic translations for every secondary screen.
- [ ] Load test 20 and 50 players per Durable Object; tune hibernation/alarm cadence.
- [ ] Add Playwright end-to-end tests for the main pages.
- [ ] Add a privacy-respecting analytics choice (none is included today).

## Known limits

- The reference capture of gartic.io was a Cloudflare block page, so no pixel comparison was possible. MIMO DRAW follows the written specification and is an original design.
- Practice mode is single player against labelled bots, not fake multiplayer.
- The admin dashboard edits demo data in the browser.
- WebSocket joins are guest-identified until Supabase auth is wired.
