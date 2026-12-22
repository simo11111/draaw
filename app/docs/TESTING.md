# Testing report

Date: 2026-12-21

## What was run

| Check | Command | Result |
| --- | --- | --- |
| TypeScript project check | `npm run typecheck` (part of build) | Pass - no errors |
| Production build | `npm run build` | Pass - `dist/` generated |
| Unit tests - game engine | `npm test` | 13 / 13 pass |
| Integration tests - two independent WebSocket clients | `npm test` | 2 / 2 pass |

The final test run: **15 tests passed, 0 failed** (`2` test files).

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

## Multiplayer integration tests

The tests start a real WebSocket room server on a random port and connect two independent clients:

- Client A creates a room, client B joins, both see 2 players.
- A starts the game; the server picks the drawer.
- The drawer chooses a word; the other client receives the drawing phase with a hint (never the answer).
- The drawer sends a stroke start and stroke points; the other client receives them.
- The guesser submits the correct word; the server validates it, awards points and broadcasts the result.
- The turn ends with a round result containing the word, one guess and the drawer bonus.
- A password room rejects a wrong password but accepts the right one.

## Browser end-to-end checks (Playwright, production build)

- Two isolated browser contexts joined the same room over a real WebSocket, played a round (word choice, drawing, correct guess +225) and both saw the round result. No console errors.
- A complete match was played to the final podium; the profile's match count, history and XP were updated afterwards.
- All eight admin studio tabs were opened without runtime errors.
- Landing, lobby, create room, profile, rankings, achievements, friends, settings, admin and game room were screenshotted at 1440, and the key ones at 768 and 390. No horizontal scrolling; Arabic (RTL) was checked at both 1440 and 390.

## What could not be verified in this environment

- **Deployment to Cloudflare** (Pages / Workers / Durable Objects): requires your account and credentials. Configuration and instructions are prepared in `docs/DEPLOYMENT.md`.
- **The Supabase migration against a live database**: requires your project. The SQL is complete but has not been executed here.
- **Cross-device play**: verified at the protocol level with two WebSocket clients; not with two physical phones.
- **20-50 player load**: capacity is configurable and validated server-side, but no load test has been run.
- **Visual likeness to gartic.io**: the reference capture contains only a Cloudflare "you have been blocked" page, so there was no reference interface to compare against. MIMO DRAW is an original design built from the written specification.
- **Lighthouse / browser UI automation**: not run in this session.

Never assume zero errors beyond what is listed: the build and the tests above were actually executed and passed.
