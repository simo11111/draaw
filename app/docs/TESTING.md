# Testing

Automated checks (run from `app/`, Node >= 22):

| Check | Command |
| --- | --- |
| TypeScript (frontend + server) | `npm run typecheck` |
| Unit + integration tests (Vitest, node environment) | `npm test` |
| Frontend production build | `npm run build` |
| Worker bundle | `npm run worker:bundle` |

CI (`.github/workflows/ci.yml`) runs all four on every pull request and on
pushes to `main`; the production Worker deploy depends on it. Test counts
change as suites grow — trust the `npm test` output, not a number in this
file. There is no Playwright/E2E suite in this repository; browser checks
are manual (two contexts in one room, mobile viewport, guest + signed-in
entry) and should be recorded with date and build when performed.

Coverage notes: game engine, identity/lobby gates, social Worker handlers,
JWT verification, lobby directory, canvas/fill helpers and multiplayer
WebSocket integration (local dev server) are covered. Component/canvas
rendering and the Durable Object runtime are not covered by automated tests.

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
10. Turn rotation advances after everybody has drawn.
11. Only the current drawer can add, extend, fill, or undo strokes.
12. The secret word appears only in the drawer's snapshot, never the guessers'.
13. Serialising and restoring the room preserves the game (used by Durable Object hibernation).
14. A whole match plays to `gameEnd` when a player reaches the points target and produces a final ranking with positive scores.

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
- A complete two-client match rotates the draw between both players and reaches the final ranking (points target).
- A password room rejects a wrong password but accepts the right one.
- Leaving the last seat deletes the room immediately instead of waiting for a cleanup timer.

Report only checks that were actually executed, with their real output.
