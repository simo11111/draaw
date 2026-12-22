# MIMO DRAW - Project progress

Last updated: 2026-12-21

**Overall status:** playable MVP complete. Frontend, authoritative game engine, room server (Cloudflare Durable Object + local dev server) and Supabase schema are in place. External services are prepared but not connected (no credentials were provided, and nothing was deployed).

## Phase 1 - Foundation: complete

- Vite + React + TypeScript + Tailwind v4 project in `app/`.
- Design system with the MIMO crimson palette as theme tokens, bundled Sora / Inter / Noto Sans Arabic fonts.
- Original local artwork: logo, app icon, avatar mascots, rank shields, achievement medallions, room doodles, hero illustration.
- Responsive shell: header, mobile bottom navigation, footer.
- Landing page, lobby, room creation, navigation, English/French/Arabic UI with RTL.

## Phase 2 - Gameplay: complete

- HTML canvas with mouse, touch and stylus support, colours, brush sizes, eraser, undo and clear.
- Batched stroke synchronisation and full-stroke recovery on rejoin.
- Authoritative `RoomEngine`: drawer selection, private word choices, hint masking, guess validation, scoring, turn rotation, rounds, result screens and final podium.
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
- `npm test` passes: 13 engine tests + 2 real multi-client WebSocket integration tests.
- Deployment guide, environment templates, Wrangler configuration with staging/production, Supabase migration, README, TODO.

## Verification summary

| Check | Result |
| --- | --- |
| TypeScript | Pass |
| Production build | Pass |
| Engine unit tests | 13/13 |
| WebSocket integration tests | 2/2 |
| Browser end-to-end: two isolated sessions played a live round (join, choose, draw, guess, score, round result) | Pass - no console errors |
| Browser end-to-end: full match to the final podium, profile stats updated | Pass |
| Admin studio tabs | All 8 tabs open with no console errors |
| Responsive checks at 1440 / 768 / 390 | No sideways scroll; layouts verified in screenshots |
| Arabic RTL layout | Verified at 1440 and 390, no overflow |
| Cloudflare deploy | Not run - needs the user's account |
| Supabase migration | Not run - needs the user's project |
| Cross-device manual play | Not run in this session |
| Visual comparison with gartic.io | Not possible - the capture only contains a Cloudflare block page |

## Known limits

- Practice bots only draw-guess (the human is always the drawer); they never take a drawing turn.
- Public room browsing shows themed preview rooms; a global live registry is not implemented.
- WebSocket joins are guest-identified until Supabase JWT verification is wired.
- Finished matches are saved locally; persisting them to Supabase from the Worker is prepared but not enabled without credentials.
- UI translations cover the main navigation, landing and game labels; deeper admin/demo copy stays in English.
