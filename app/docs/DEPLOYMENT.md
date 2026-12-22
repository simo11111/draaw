# Deploying MIMO DRAW

This guide connects your own Supabase project and Cloudflare account. No credentials are included in the repository, and nothing is deployed automatically.

You can play locally (practice rooms) without any of this. Follow the guide when you want real accounts, saved stats and multiplayer across devices.

---

## 1. What you will connect

| Value | Where it comes from | Used for |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project settings → API | Browser talks to your database |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → API keys → publishable / anon | Safe public key, protected by RLS |
| `VITE_API_BASE_URL` | Your Cloudflare Worker URL | REST calls |
| `VITE_WEBSOCKET_URL` | The same Worker, `wss://` | Live multiplayer rooms |
| `SUPABASE_URL` | Supabase | Server-side secret |
| `SUPABASE_ANON_KEY` | Supabase | Optional server auth checks |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → API keys → secret | Worker writes validated results. **Never in the browser.** |
| `ADMIN_TOKEN` | You invent a long random value | Protects future admin API routes |

Rule of thumb: only `VITE_*` values are visible to visitors. Everything else belongs in Worker secrets.

---

## 2. Supabase

1. Create a project at [supabase.com](https://supabase.com) (free tier is enough to start). Note the project URL and the publishable/anon key.
2. Open **SQL Editor** and run the whole of [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql). It creates every table, index, foreign key, RLS policy, the avatar storage bucket and seed achievements.
   - Or, with the Supabase CLI: `supabase link` then `supabase db push`.
3. In **Authentication → URL configuration**, set your site URL (for example `https://mimo-draw.pages.dev`) and add it to the redirect allow list. For local work add `http://localhost:5173`.
4. Email/password auth is enabled by default. Magic links and OAuth providers are optional extras; configure them in **Authentication → Providers** if you want them.
5. Create your first account through the app, then promote yourself to administrator **from the SQL editor**:
   ```sql
   update public.profiles set role = 'admin' where username = 'your_username';
   ```
6. Check that Row Level Security is on for every table in **Database → Tables** (the migration enables it). The `avatars` storage bucket is public-read and owner-write.

> The Worker is the only thing that should ever write scores, XP, rankings or match results. It uses the service-role key, which bypasses RLS by design. Keep that key on the server.

## 3. Cloudflare Worker (the room server)

1. Create a free Cloudflare account and install dependencies in `app/` (`npm install` already includes Wrangler as an optional dependency).
2. Log in:
   ```bash
   cd app
   npx wrangler login
   ```
   This opens your browser and stores a session locally. No account id is hard-coded in the project.
3. Add the server secrets (you will be prompted for each value):
   ```bash
   npx wrangler secret put SUPABASE_URL --config server/wrangler.jsonc
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --config server/wrangler.jsonc
   npx wrangler secret put SUPABASE_ANON_KEY --config server/wrangler.jsonc
   npx wrangler secret put ADMIN_TOKEN --config server/wrangler.jsonc
   ```
4. Deploy:
   ```bash
   npm run worker:deploy
   ```
   The first deployment creates the `RoomDO` Durable Object using the `v1` migration in `server/wrangler.jsonc`. Wrangler prints your Worker URL, for example `https://mimo-draw-api.<your-subdomain>.workers.dev`.
5. Test it:
   - `GET https://<worker-url>/health` → `{"ok":true,...}`
   - `GET https://<worker-url>/room/ABC123` → `{"code":"ABC123","exists":false,...}` until a room is created.
   - The WebSocket endpoint is `wss://<worker-url>/room/<CODE>`.

### Separate staging and production

`server/wrangler.jsonc` defines `staging` and `production` environments. Deploy with:

```bash
npx wrangler deploy --env staging --config server/wrangler.jsonc
npx wrangler deploy --env production --config server/wrangler.jsonc
```

Each environment has its own URL and secrets (`npx wrangler secret put NAME --env production ...`). Durable Objects are created per environment automatically.

### Local Worker development

```bash
cd app
npx wrangler dev --config server/wrangler.jsonc
```
This serves the real Worker and Durable Object on `http://localhost:8787` (WebSocket `ws://localhost:8787/room/CODE`). Put local secrets in `server/.dev.vars` (copy `server/.dev.vars.example`).

If you only want a quick local room server without Cloudflare, `npm run server` runs the Node stand-in with the same protocol.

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
4. Add your custom domain in **Pages → Custom domains** if you have one. Update Supabase's site URL to match.

`public/_headers` ships security headers (CSP, frame protection, no MIME sniffing). If you connect Supabase and your project uses a different domain, update `connect-src` / `img-src` there.

## 5. Local development

```bash
cd app
cp .env.example .env        # fill in what you have
npm run server             # local room server (optional)
npm run dev                # Vite dev server
```

Without a `VITE_WEBSOCKET_URL`, rooms open in practice mode with labelled bots. With it, the app connects to the live room server.

## 6. Final checklist

- [ ] Migration ran without errors in Supabase
- [ ] RLS enabled on all tables
- [ ] Worker deployed and `/health` responds
- [ ] Worker secrets set (service-role key never in the frontend)
- [ ] `VITE_*` values set in Pages
- [ ] Frontend rebuilt after changing `.env`
- [ ] Two devices can join the same room code and see each other's strokes
- [ ] A room password rejects a wrong password
- [ ] Supabase site URL includes your deployed domain
- [ ] Admin account promoted from SQL

## 7. Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Rooms show "Connecting" forever | `VITE_WEBSOCKET_URL` missing, wrong scheme, or the Worker is not deployed |
| "Room full" | The room hit `maxPlayers`; host can raise it up to 50 |
| "Wrong room password" | Password rooms require the exact password; the host creates it in Create Room |
| Supabase calls fail | Wrong URL/key, or RLS is doing its job - check you are signed in as the row owner |
| Scores do not appear in Supabase | Expected for now: the Worker persistence endpoint is a prepared integration (see TODO.md) |
| Pages loads but assets are missing | Build with `npm run build` and upload the whole `dist` folder; `base` is `./` |

## 8. Intentionally still a placeholder

- Live public-room browsing from a global registry (the lobby currently shows themed preview rooms).
- Server-side Supabase JWT verification for WebSocket joins.
- Writing finished matches from the Worker into Supabase.
- Admin REST endpoints (the admin dashboard currently works on local demo data).
- Real-time friend requests (they work locally today; the Supabase tables are ready).

These need your credentials or are listed in `TODO.md`; everything else is implemented.
