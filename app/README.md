# MIMO DRAW

A multilingual multiplayer drawing and guessing game - draw a secret word, watch the guesses fly, and climb the crimson ranks.

Built as an original product with a premium dark-crimson identity. It is inspired by the *genre* of online drawing games, not copied from any site's code, branding or artwork.

---

## What works right now

- **Playable practice room** with a real round engine, canvas, timer, hints, word choices, scoring, turn rotation and results - runs entirely in the browser with clearly labelled computer bots.
- **Real multiplayer client and server** over WebSockets: Cloudflare Worker + one authoritative Durable Object per room, plus a local Node room server for development and integration tests.
- **Drawing canvas** with mouse, touch and stylus input, colours, brush sizes, eraser, undo, clear and batched stroke sync.
- **Server-authoritative game logic**: the server picks the drawer and word, validates guesses, reveals hints, calculates scores and rotates turns. Clients never send scores or answers.
- **Room system**: create a room with a code and invite link, public/private rooms, password rooms, configurable rounds, time, player cap, points goal, language and word categories.
- **Language support**: English, French, Arabic and Moroccan Darija word packs; the interface is available in English, French and Arabic (with automatic RTL layout).
- **Profiles, XP, levels, rank tiers, leaderboards** (global / weekly / monthly / friends / country / season), **achievements**, **friends and requests**, **settings**, and a role-protected **admin studio**.
- **Prepared integrations** for Supabase (schema, RLS, storage) and Cloudflare (Worker, Durable Objects, deployment guide).

## Quick start

Requires Node 20+.

```bash
cd app
npm install
npm run build
npx serve dist        # or any static file server
```

`npm run dev` is also available for local development, but production output lives in `dist/`.

> Opening `index.html` directly from disk may not work because browsers block module scripts on `file://`. Serve the `dist` folder.

## Playing with other people

The static site alone can only host practice rooms with bots. Real multiplayer needs the room server.

**Local multiplayer (two browser windows):**

```bash
# terminal 1 - the room server
cd app
npm run server            # ws://localhost:8787

# terminal 2 - the frontend
cd app
echo "VITE_WEBSOCKET_URL=ws://localhost:8787" > .env.local
npm run dev
```

Open the app in two different browsers (or a normal and a private window), create a room in one, and join with its code in the other.

**Production multiplayer:** deploy the Worker and Durable Object, then set `VITE_WEBSOCKET_URL` to your Worker's `wss://` address before building the frontend. The complete walkthrough is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Connect your own services

Copy `.env.example` to `.env` and fill in only what you own:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_API_BASE_URL=
VITE_WEBSOCKET_URL=
```

Nothing is faked: when a value is missing, the app says so and stays in local demo mode. `src/config.ts` reports exactly which values are needed and what each one unlocks. Server-side secrets (service-role key, admin token) go in `server/.dev.vars` locally or Cloudflare Worker secrets in production - never in a `VITE_` variable.

The database setup is in [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql) and explained in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run build` | Type-checks with TypeScript and creates the production build in `dist/` |
| `npm run typecheck` | TypeScript project check only |
| `npm test` | Unit tests for the game engine + WebSocket integration tests with two independent clients |
| `npm run server` | Local authoritative room server on port 8787 |
| `npm run worker:dev` | Runs the real Cloudflare Worker/DO locally with Wrangler |
| `npm run worker:deploy` | Deploys the Worker (only when you are ready - never run automatically) |

`wrangler` is an optional dependency: install it with `npm install` (it is pulled in by default) or `npm install -D wrangler`.

## Project layout

```
app/
  src/
    components/      UI kit, layout, original SVG artwork, drawing canvas
    data/            demo leaderboard, rooms, achievements, admin samples
    game/            shared types, word packs, authoritative engine, practice driver, room session
    lib/             Supabase integration, formatting helpers
    net/             reconnecting WebSocket client
    pages/           landing, lobby, create room, game room, profile, rankings,
                     achievements, friends, settings, admin, info pages
    config.ts        validated environment configuration
    store.tsx        profile, settings, friends and local persistence
  server/
    worker.ts        Cloudflare Worker entry
    room.ts          Durable Object room coordinator (hibernation API)
    dev-server.ts    Local Node WebSocket room server for development
    wrangler.jsonc   Worker + Durable Object bindings and migrations
  supabase/
    migrations/      SQL schema, RLS policies, storage bucket and seeds
  docs/              deployment and testing guides
  public/            logo, icon, manifest, robots and security headers
```

## Design system

The whole interface uses tokens from the MIMO palette (`#10090C`, `#190D12`, `#7A1020`, `#A3162D`, `#E54858`, `#C93B50`, `#F8F2F3`, `#B8A6AB`, `#211219`, `#40202B`) defined once in `src/styles.css` via Tailwind v4 `@theme`.

Artwork is original and local: the MIMO logo and app icon (SVG), avatar mascots, rank shields, achievement medallions, room doodles and the hero illustration. No external image URLs, no paid image services. Fonts are bundled locally (Sora, Inter and Noto Sans Arabic, all open-licensed).

## Security notes

- The room engine is authoritative; it ignores client scores, words and stroke data from non-drawers.
- Messages are size-limited, validated, rate-limited and de-duplicated.
- Room passwords and reconnect tokens are handled by the room server.
- Supabase RLS protects every table; competitive fields are protected from browser writes by policies, column grants and a trigger.
- The service-role key is only used server-side.
- Known limit: the optional Supabase JWT check for WebSocket joins is scaffolded in the docs but not enforced until you connect your Supabase project. See [TODO.md](TODO.md).

## License / content

Original MIMO DRAW artwork and code in this project. Fonts belong to their respective authors under the SIL Open Font License. No third-party game assets are included.
