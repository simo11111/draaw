# Deploying MIMO DRAW

This guide connects **your own** Supabase project and Cloudflare account. No credentials are included in the repository and nothing is deployed automatically.

You can play locally (practice rooms with labelled bots) without any of this. Follow the guide when you want real accounts, saved statistics and multiplayer across devices.

---

## 1. What you will connect

| Value | Where it comes from | Used for |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project settings → API | Browser talks to your database |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → API keys → publishable / anon | Safe public key, protected by RLS |
| `VITE_API_BASE_URL` | Your Cloudflare Worker URL | REST calls (room directory, admin API) |
| `VITE_WEBSOCKET_URL` | The same Worker, `wss://` | Live multiplayer rooms |
| `SUPABASE_URL` | Supabase | Worker: JWT issuer + JWKS + REST |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API keys → secret | Worker writes validated results and admin data. **Never in the browser.** |
| `SUPABASE_ANON_KEY` | Supabase | Optional server-side legacy check |
| `SUPABASE_JWT_SECRET` | Supabase → JWT settings | Optional: legacy HS256 projects only. New projects verify with the public JWKS. |
| `SUPABASE_JWT_AUDIENCE` | Optional, default `authenticated` | Extra token check |
| `ADMIN_TOKEN` | You invent a long random value | Bootstrap access to the admin API. An admin Supabase account is preferred. |

Rule of thumb: only `VITE_*` values are visible to visitors. Everything else belongs in Worker secrets.

---

## 2. Supabase

> **Current state (2026-12-22):** the frontend is connected to the dedicated MIMO DRAW project and migrations `0001`-`0004` are applied - the owner ran the pending ones in the SQL editor. `0005_room_invites.sql` is prepared but not applied yet, so the live check reports that one table as missing (40 passed, 1 failed, 7 skipped; the skips need a confirmed test account or the service-role key). Details: [SUPABASE_CONNECTION.md](SUPABASE_CONNECTION.md).

1. Create a project at [supabase.com](https://supabase.com) (the free tier is enough to start). Note the project URL and the publishable/anon key.
2. Open **SQL Editor** and run the migrations **in order**:
   - [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql) - tables, indexes, foreign keys, RLS policies, avatar bucket, seed data. *(already applied)*
   - [`supabase/migrations/0002_match_results.sql`](../supabase/migrations/0002_match_results.sql) - server-authoritative match results (`apply_match_result`), Realtime for friends, avatar MIME restriction.
   - [`supabase/migrations/0003_social_hardening.sql`](../supabase/migrations/0003_social_hardening.sql) - friendship consent and friend-request transition guards.
   - [`supabase/migrations/0004_fix_match_rls.sql`](../supabase/migrations/0004_fix_match_rls.sql) - breaks the recursive RLS cycle between `matches` and `match_players` that makes match history unreadable.
   - [`supabase/migrations/0005_room_invites.sql`](../supabase/migrations/0005_room_invites.sql) - the `room_invites` table, friend-only insert policy, receiver dismiss policy and Realtime publication. *(not applied yet)*
   With the Supabase CLI you can instead run `supabase link` and `supabase db push`.
3. In **Authentication → URL configuration**, set your site URL (for example `https://mimo-draw.pages.dev`) and add it to the redirect allow list. For local work add `http://localhost:5173`.
4. Email/password auth is enabled by default. The app supports sign-up, sign-in, sign-out, password reset and a guest mode that can be upgraded later.
5. Create your first account through the app, then promote yourself **from the SQL editor**:
   ```sql
   update public.profiles set role = 'admin' where username = 'your_username';
   ```
6. Check that Row Level Security is on for every table in **Database → Tables** (the migration enables it). The `avatars` storage bucket is public-read and owner-write.
7. Realtime is used for friend requests, friendships, room invitations and online presence. Migrations 0002 and 0005 add those tables to the `supabase_realtime` publication when it exists.

> The Worker is the only thing that writes scores, XP, rankings or match results. It uses the service-role key, which bypasses RLS by design. Keep that key on the server.

---

## 3. Cloudflare Worker (the room server)

1. Create a free Cloudflare account and install dependencies in `app/` (`npm install` includes Wrangler as an optional dependency).
2. Log in:
   ```bash
   cd app
   npx wrangler login
   ```
   No account id is hard-coded in the project.
3. Add the server secrets (you are prompted for each value):
   ```bash
   npx wrangler secret put SUPABASE_URL --config server/wrangler.jsonc
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config server/wrangler.jsonc
   npx wrangler secret put SUPABASE_ANON_KEY --config server/wrangler.jsonc
   npx wrangler secret put ADMIN_TOKEN --config server/wrangler.jsonc
   # Only for legacy HS256 projects:
   npx wrangler secret put SUPABASE_JWT_SECRET --config server/wrangler.jsonc
   ```
4. Deploy:
   ```bash
   npm run worker:deploy
   ```
   The first deployment creates `RoomDO` (migration `v1`) and `LobbyDO` (migration `v2`) from `server/wrangler.jsonc`. Wrangler prints your Worker URL, for example `https://mimo-draw-api.<your-subdomain>.workers.dev`.
5. Test it:
   - `GET https://<worker-url>/health` → `{"ok":true,...}`
   - `GET https://<worker-url>/lobby/rooms` → `{"rooms":[]}` until a room exists.
   - `GET https://<worker-url>/room/ABC123` → `{"code":"ABC123","exists":false,...}`.
   - `GET https://<worker-url>/admin/overview` → `401` without an admin token (this is correct).
   - The WebSocket endpoints are `wss://<worker-url>/room/<CODE>` and `wss://<worker-url>/lobby/ws` (live room browser).

### How WebSocket authentication works

The browser sends its short-lived Supabase access token with the `join` message. The Durable Object verifies the signature (JWKS for RS256/ES256, or the legacy shared secret), then checks issuer, audience, expiry and the user id. Signed-in players get a server-assigned player id derived from their Supabase user id - clients cannot choose someone else's identity. Guests are allowed but can never claim a `u_` identity. Invalid or expired tokens are rejected with a clear message.

### Separate staging and production

`server/wrangler.jsonc` defines `staging` and `production` environments:

```bash
npx wrangler deploy --env staging --config server/wrangler.jsonc
npx wrangler deploy --env production --config server/wrangler.jsonc
```

Each environment has its own URL and secrets (`npx wrangler secret put NAME --env production ...`). Durable Objects are created per environment automatically.

> **MD-32 — staging must never share the production database.** The `staging`
> environment in `server/wrangler.jsonc` intentionally ships with a blank
> `SUPABASE_URL`. Before deploying staging, create a **separate Supabase
> project** for staging, apply the migrations there, and set its URL plus
> staging-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, etc. with
> `--env staging`). Pointing staging at the production project would let
> staging tests write real user data.

### Local Worker development

```bash
cd app
npx wrangler dev --config server/wrangler.jsonc
```

This serves the real Worker and Durable Objects on `http://localhost:8787` (WebSocket `ws://localhost:8787/room/CODE`). Put local secrets in `server/.dev.vars` (copy `server/.dev.vars.example`). For a quick room server without Cloudflare, `npm run server` runs the Node stand-in with the same protocol.

---

## 4. Frontend on Cloudflare Pages

1. Create `app/.env` (or `.env.production`) from `.env.example`:
   ```env
   VITE_SUPABASE_URL=https://<project>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
   VITE_API_BASE_URL=https://<worker-url>
   VITE_WEBSOCKET_URL=wss://<worker-url>
   ```
2. Build and check:
   ```bash
   cd app
   npm run build
   ```
   The output is `app/dist`.
3. Deploy with Wrangler:
   ```bash
   npx wrangler pages deploy dist --project-name mimo-draw
   ```
   Or connect a Git repository in the Cloudflare dashboard with:
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `app` (if your repo keeps the app there)
   - Environment variables: the four `VITE_*` values above.
4. Add a custom domain in **Pages → Custom domains** if you have one, and update Supabase's site URL to match.

`public/_headers` ships security headers (CSP, frame protection, no MIME sniffing). If you connect Supabase and your project uses a different domain, update `connect-src` / `img-src` there.

---

## 5. Local development

```bash
cd app
cp .env.example .env        # fill in what you have
npm run server             # local room server (optional)
npm run dev                # Vite dev server
```

Without `VITE_WEBSOCKET_URL`, rooms open in practice mode with labelled bots. With it, the app connects to the live room server. Without Supabase values the app stays in local demo mode and says so.

Useful checks:

```bash
npm run typecheck   # frontend + server TypeScript
npm test            # engine, WebSocket integration, JWT, lobby tests
npm run build       # production build in dist/
```

---

## 6. Verifying the full scenario

Run this after connecting your services:

1. Register User A on device A and User B on device B (or two private browser windows).
2. User A creates a room; copy the invitation link.
3. User B opens the link and joins.
4. User A draws; User B sees the strokes immediately.
5. User B guesses the word; the server awards points.
6. Finish the match.
7. In Supabase, check `matches`, `match_players`, `player_statistics`, `rankings` and `player_achievements` for the new rows.
8. Both profiles show updated XP and points.
9. Start another match from the result screen.
10. Disconnect one device mid-round and reconnect: the room restores its state.

The browser never sends scores or match results. Only the Durable Object's final state is persisted, through the service-role-only `apply_match_result` function.

---

## 7. Final checklist

- [ ] Migrations 0001, 0002, 0003, 0004 and 0005 ran without errors
- [ ] RLS enabled on all tables
- [ ] Worker deployed and `/health` responds
- [ ] Worker secrets set (service-role key never in the frontend)
- [ ] `VITE_*` values set in Pages and the frontend rebuilt
- [ ] Two devices can join the same room code and see each other's strokes
- [ ] Signed-in players join with verified tokens (no `bad_token` errors)
- [ ] A room password rejects a wrong password
- [ ] `/lobby/rooms` lists a public room while it is open, and `/lobby/ws` removes it as soon as it closes
- [ ] A finished match appears in Supabase
- [ ] Friend requests update in real time
- [ ] A friend invitation arrives in real time and its Join button opens the room (needs 0005)
- [ ] Supabase site URL includes your deployed domain
- [ ] Admin account promoted from SQL, and `/admin/overview` answers with its token

---

## 8. Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Rooms show "Connecting" forever | `VITE_WEBSOCKET_URL` missing, wrong scheme, or the Worker is not deployed |
| "Sign-in is not configured on this server" | `SUPABASE_URL` (and a signing key/JWKS) is missing from the Worker secrets |
| "That sign-in token is not valid" | The browser and Worker point at different Supabase projects |
| "Room full" | The room hit `maxPlayers`; the host can raise it up to 50 |
| "Wrong room password" | Password rooms require the exact password set in Create Room |
| Supabase calls fail | Wrong URL/key, or RLS is doing its job - check that you are signed in as the row owner |
| Scores do not appear in Supabase | Check `SUPABASE_SERVICE_ROLE_KEY`, migration 0002, and the Worker logs |
| Admin page shows demo data | `VITE_API_BASE_URL` is missing, or the signed-in account is not an admin |
| `/admin/*` returns 403 | The account is not an active administrator in `profiles` |
| Friend requests do not update live | Realtime publication or the project's Realtime setting is off |
| Pages loads but assets are missing | Build with `npm run build` and upload the whole `dist` folder; `base` is `./` |

---

## 9. What still needs your credentials or a device

- The Supabase frontend connection exists (`app/.env`) and all migrations are applied; email sign-up still needs a confirmed account before authenticated flows can be tested.
- Nothing was deployed. The Worker and Durable Objects need your Cloudflare account, and the Worker secrets (including the service-role key) are not in this workspace.
- The full two-device browser scenario in section 6 has not been run here; it needs your deployed URLs.
- Word-pack management in the admin screen still edits the local list; the Worker endpoints for words exist and are ready to be wired further.
- Practice bots only take guesses; the human is always the drawer.
- Secondary admin/demo copy is not fully translated into French and Arabic.
