# MIMO DRAW — Complete Remediation Report (MD-01…MD-40)

Base `dc28988` → remediation branch merged to `main` locally. **No production deploy, no production Supabase changes.** DB fixes are in migrations 0033–0037 + `MIMO_DRAW_SUPABASE_REMEDIATION/` and are **inert until applied** (see `OPENCODE_SUPABASE_EXECUTION_GUIDE.md`). Worker deploy workflow is manual-only; pushing `main` does not deploy.

Verification: **180/180 tests pass (24 files)**, typecheck pass, frontend build pass (initial JS 659 KB raw / 191 KB gzip, was 1,112/314), Worker bundle pass (249 KB), all package SQL parses with a PostgreSQL parser (pglast), `git diff --check` clean, secret/env scan clean.

| ID | Status | Implementation |
|---|---|---|
| MD-01 | Fixed | Private rooms gated out of lobby directory, toggle unregisters |
| MD-02 | Fixed in code, migration pending | 0033 RLS + revoke client access likes/drawings |
| MD-03 | Fixed | Guest-token-verified identity; claimed UUID rejected; seat takeover rules |
| MD-04 | Fixed, migration pending for DB part | Guessed-chat masking, customWords stripped, 0033 words revoke |
| MD-05 | Fixed, migration pending for trigger | ConfirmEmail token_hash+PKCE+session+resend; 0034 trigger hardening; config.toml+template |
| MD-06 | Migration pending | 0034 revoke direct social writes, pending-only guard |
| MD-07 | Fixed | Host-grace alarm in all phases incl. lobby |
| MD-08 | Fixed | DO message/close/alarm serialized, load memoized |
| MD-09 | Fixed, manual check | CORS allowlist, optional CF rate-limit binding (verify namespace 1001 free), ping bucket |
| MD-10 | Fixed | Canonical 4/3 stage incl. focus letterbox |
| MD-11 | Fixed | Optimistic stroke + echo dedupe; queue expiry/protection |
| MD-12 | Fixed | Welcome-reset backoff+jitter, generation guard, retry reconnects |
| MD-13 | Fixed | Memo canvas, single panel mount, focus unmounts main canvas |
| MD-14 | Fixed, manual check | CI gate, secret-before-deploy, manual-only deploy; branch protection is a GitHub setting |
| MD-15 | Fixed | Lazy routes, music 6.95→2.61 MB + preload metadata |
| MD-16 | Fixed | Realtime status-callback fallback + DM subscription |
| MD-17 | Fixed | Stroke/point budgets, O(1) dup check, persist coalescing |
| MD-18 | Fixed | Lobby queue serialization + ≤45s heartbeat re-register |
| MD-19 | Partially fixed | Seat takeover/token rules hardened; seat TTL + token rotation/expiry not implemented (Phase-2 follow-up) |
| MD-20 | Fixed | Fail-safe/last-known settings; ban lookup failure refuses join |
| MD-21 | Fixed | Body caps, drawings privacy, VIP entitlement, bounded report limiter, guest cap |
| MD-22 | Fixed, migration pending | Scoring caps in engine; 0036 validating RPC + period_key rankings; client filters period_key |
| MD-23 | Migration pending | 0035 privacy-respecting policies + lookup restrictions |
| MD-24 | Fixed | Session generation guard, deleted blocked, missing-profile hold |
| MD-25 | Fixed, migration pending | Password min 8; 0034 registrations_open enforced in trigger |
| MD-26 | Migration pending | 0034 reports column grant, avatar checks, VIP protect trigger |
| MD-27 | Partially fixed | Simplification/chunking/timer flush/cache done; eraser/paper/export tint consistency needs paper-colour decision |
| MD-28 | Fixed | Stroke cancel on context change, primary/pen priority, no context menu |
| MD-29 | Fixed | Audio retry listener, same-source revive, iOS interrupted |
| MD-30 | Fixed | 16px inputs, ≥40px targets, 100dvh + safe-area |
| MD-31 | Fixed | ErrorBoundary + WS shape guards |
| MD-32 | Partially fixed, manual action | Staging no longer points at prod Supabase; separate staging project must be created manually |
| MD-33 | Partially fixed | +45 tests incl. room/ws/social/migrations; no coverage provider or Playwright suite (docs corrected) |
| MD-34 | Fixed | Immutable asset cache, HSTS, narrowed CSP (staging Worker host must be added if used) |
| MD-35 | Migration pending | 0037 indexes/trgm, 0013 ledger note, config.toml |
| MD-36 | Partially fixed | Live regions/aria-pressed/timer label; main toolbar labels still English |
| MD-37 | Fixed | PNG/maskable icons, manifest, OG meta, font unicode-range |
| MD-38 | Partially fixed | Root .gitignore, Dependabot, engines, env-example scrub, docs de-staled; tracked junk archives retained (owner decision) |
| MD-39 | Fixed, migration pending for DB part | JWT aud/role/kid-refresh, timing-safe admin token; 0037 system_settings allowlist |
| MD-40 | Partially fixed | https avatar URLs, DM latest-100, guest poll 10s; room password still plaintext in DO storage, presence reload filtering partial |

Remaining risks: migrations unapplied; old clients claiming guest UUID without token rejected (ship frontend+Worker together, manually); rate-limit namespace collision check; CSP host narrowing vs staging; fail-safe settings block joins if unreadable at cold start (intentional).
