# MIMO DRAW — Supabase Remediation Package

Prepared locally against repo migrations `0001`–`0033`. **Nothing here has
been applied to production.** No secrets are included. Apply in order,
one file at a time, after a backup/snapshot and the pre-checks.

## Order & dependencies

| # | File | Findings | What it changes | App-code dependency |
|---|------|----------|-----------------|---------------------|
| 1 | `migrations/0033_phase1_rls_and_word_secrecy.sql` | MD-02, MD-04 | RLS + revoke client access on `profile_likes`/`profile_drawings`; revoke client `words` reads | None (Worker service-role unaffected) |
| 2 | `migrations/0034_auth_and_social_write_lockdown.sql` | MD-05, MD-06, MD-26 | `handle_new_user` hardening + `registrations_open` enforcement; revoke direct writes on `friendships`/`friend_requests`/`room_invites` (select kept); reports insert column-grant; avatar URL/config checks (NOT VALID); VIP columns in protect trigger | Social writes must go through Worker `/social` (already the app path). Legacy unused direct-write helpers in `src/lib/supabase.ts` will fail by design |
| 3 | `migrations/0035_privacy_and_lookup.sql` | MD-23 | `can_view_profile()`; stats/achievements/rankings/match-player policies respect `profiles.privacy`; `lookup_players` prefix-only + escaped + private hidden; `public_profiles` capped at 50 ids, private hidden from strangers | Player search becomes prefix search (was substring) |
| 4 | `migrations/0036_match_result_and_rankings.sql` | MD-22 | `rankings.period_key` (weekly `YYYY-Www`, monthly `YYYY-MM`, else `all`; existing weekly/monthly → `legacy`); validating `apply_match_result` (dedupe, clamp, recomputed places, winner/host/timestamp/settings validation, achievement rules unchanged from 0027) | **Leaderboard client must filter `period_key`** before/with this migration or weekly/monthly boards duplicate rows |
| 5 | `migrations/0037_indexes_settings_storage.sql` | MD-35, MD-39/40 | Indexes (+`pg_trgm`), `system_settings` anon revoked / authenticated allowlisted keys + `key,value` columns only, avatars bucket raster-only re-asserted | New settings keys need an allowlist migration if clients read them directly (Worker path unaffected) |

Migration history note: numbering jumps `0012 → 0014`; **0013 never existed**
in the repo. Do not renumber or invent it. If your migration ledger shows a
0013 applied in production, stop and reconcile before applying this package.

## How to apply safely

1. Take a Supabase backup / PITR checkpoint. Note the current migration state.
2. Run `00_pre_checks.sql` (read-only). Resolve anything it flags
   (legacy avatar URLs, SVG objects, unexpected grants/policies, 0013).
3. Apply `0033` → `0037` in order, one transaction per file where the
   runner allows (`supabase db push` or SQL editor). Do not edit applied files.
4. Run `99_post_checks.sql`. Every check should return the expected result
   noted in its comment.
5. Smoke-test with a **test** account: signup, login, friend request via app,
   room invite, report, leaderboard (all periods), private-profile search.
6. Only then consider `alter table public.profiles validate constraint
   profiles_avatar_url_https;` (and `..._avatar_config_size`) after cleaning
   legacy rows flagged by pre-checks.

## Rollback

`rollback/` contains per-migration reversal scripts where safely possible.
They restore previous policies/grants/functions but cannot un-apply data
changes (e.g. `period_key='legacy'` backfill, new period rows). Read each
file's header before running. Rollback re-opens the original findings —
treat as emergency-only.

## Auth email template / config (MD-05)

`supabase-config/` holds a reference `config.toml` excerpt and a
`confirmation.html` template using the `token_hash` flow the app's
`/confirm` page expects (`{{ .SiteURL }}/#/confirm?token_hash={{ .TokenHash }}&type=email`).
Compare with the live dashboard Auth settings before adopting; do not
overwrite production auth config blindly. Redirect allowlist must include
the production origin. These files are reference copies — the repo owner
decides whether to commit them under `app/supabase/`.

## Remaining known risks (not in this package)

- `has_role`/`are_friends` keep anon EXECUTE (anon RLS policies evaluate
  them); they answer only yes/no for a supplied UUID.
- Existing SVG avatar objects are listed, not deleted, by pre-checks.
- Dashboard-only settings (OAuth providers, password policy, CAPTCHA,
  redirect URLs) cannot be verified from the repo — see OpenCode guide.
