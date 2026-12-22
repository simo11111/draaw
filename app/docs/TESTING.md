# Testing report

Date: 2026-12-22

## What was run

| Check | Command | Result |
| --- | --- | --- |
| TypeScript project check (frontend + server) | `npm run typecheck` (part of build) | Pass - no errors |
| Production build | `npm run build` | Pass - `dist/` generated |
| Unit tests - game engine | `npm test` | 14 / 14 pass |
| Integration tests - two independent WebSocket clients | `npm test` | 3 / 3 pass |
| Security tests - Supabase JWT verification | `npm test` | 7 / 7 pass |
| Unit tests - public room directory | `npm test` | 3 / 3 pass |
| Unit tests - cloud profile and settings mapping | `npm test` | 4 / 4 pass |

The final test run: **31 tests passed, 0 failed** (`5` test files).

## Engine tests

1. Normalisation of English, French, Arabic and Darija-style input (case, accents, punctuation, Arabic alef/hamza variants, diacritics).
2. Word masking keeps spaces and reveals only chosen letters.
3. Edit distance powers the "very close" hint.
4. First player becomes host; host transfers when the host leaves.
5. Bots are excluded from the drawing rotation.
6. Reconnecting keeps the player's score.
7. Wrong guesses earn nothing; the drawer cannot guess their own word; a correct guess scores 60+.
8. All guessers correct → the turn ends, the drawer is rewarded, and the next turn starts after the result screen.
9. Hints reveal over time and the turn ends when the clock runs out.
10. Round counter advances after everybody has drawn.
11. Only the current drawer can add, extend, or undo strokes.
12. The secret word appears only in the drawer's snapshot, never the guessers'.
13. Serialising and restoring the room preserves the game (used by Durable Object hibernation).
14. A whole match plays to `gameEnd` and produces a final ranking with positive scores.

## Cloud mapping tests

- A database profile replaces identity, level, XP, points, wins, streaks, privacy, role and achievements.
- Local cosmetic choices (background, favourite categories) survive the merge.
- An unknown avatar frame falls back safely.
- Saved settings restore every preference, including Arabic RTL.

## Authentication tests

- A valid HS256 token is accepted and yields the user id and role.
- An expired token is rejected with `expired_token`.
- A token signed with another secret is rejected.
- Wrong audience or issuer is rejected.
- A token that cannot be verified (no key configured) is rejected with `auth_unavailable` - never accepted by default.
- RS256 tokens are verified against the project JWKS, and the JWKS is cached (only one fetch for two verifications).
- Garbage input is rejected.

## Room directory tests

- A valid summary is sanitised and clamped; a password field would never be kept.
- Malformed codes and non-objects are rejected.
- Stale rooms are filtered out and live rooms are sorted busiest first.

## Multiplayer integration tests

The tests start a real WebSocket room server on a random port and connect two independent clients:

- Client A creates a room, client B joins, both see 2 players.
- A starts the game; the server picks the drawer.
- The drawer chooses a word; the other client receives the drawing phase with a hint (never the answer).
- The drawer sends a stroke start and stroke points; the other client receives them.
- The guesser submits the correct word; the server validates it, awards points and broadcasts the result.
- The turn ends with a round result containing the word, one guess and the drawer bonus.
- A complete two-client match rotates the draw between both players and reaches the final ranking.
- A password room rejects a wrong password but accepts the right one.

## Browser end-to-end checks (Playwright, production build, earlier pass)

These were run in an earlier building pass; they were not repeated in this session.

- Two isolated browser contexts joined the same room over a real WebSocket, played a round (word choice, drawing, correct guess +225) and both saw the round result. No console errors.
- A complete match was played to the final podium; the profile's match count, history and XP were updated afterwards.
- All eight admin studio tabs were opened without runtime errors.
- Landing, lobby, create room, profile, rankings, achievements, friends, settings, admin and game room were screenshotted at 1440, and the key ones at 768 and 390. No horizontal scrolling; Arabic (RTL) was checked at both 1440 and 390.

## What could not be verified in this environment

- **Deployment to Cloudflare** (Pages / Workers / Durable Objects): requires your account and credentials. Configuration and instructions are prepared in `docs/DEPLOYMENT.md`.
- **The Supabase migrations against a live database**: requires your project. The SQL is complete but has not been executed here.
- **Supabase-backed features against a live project**: registration, login, password reset, cloud profile/settings, live rankings, friend search and requests, match history and player reports are implemented but need your project URL and publishable key to exercise.
- **Admin API against a live Supabase**: code and server-side authorisation are implemented; no live project was available to exercise them.
- **WebSocket join with a real Supabase session**: the verifier is unit-tested, but the end-to-end token handshake needs your project.
- **Cross-device play**: verified at the protocol level with two WebSocket clients; not with two physical phones.
- **20-50 player load**: capacity is configurable and validated server-side, but no load test has been run.
- **Visual likeness to gartic.io**: the reference capture contains only a Cloudflare "you have been blocked" page, so there was no reference interface to compare against. MIMO DRAW is an original design built from the written specification.
- **Lighthouse / browser UI automation**: not run in this session.
- **ESLint**: the project has no ESLint configuration; TypeScript in strict mode is the available static check.

Never assume zero errors beyond what is listed: the build and the tests above were actually executed and passed.
