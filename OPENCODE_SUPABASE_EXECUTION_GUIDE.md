# OpenCode — MIMO DRAW Supabase Execution Guide

You are applying a prepared, reviewed SQL package. Do not improvise SQL,
do not skip steps, and do not claim success without the verification output.

## Package
`MIMO_DRAW_SUPABASE_REMEDIATION/` — read its `README.md` first.
Migrations, in strict order: `0033` → `0034` → `0035` → `0036` → `0037`
(copies in `MIMO_DRAW_SUPABASE_REMEDIATION/migrations/`, canonical files in
`app/supabase/migrations/` — verify they are byte-identical before applying).

## 1. Inspect before touching anything
- Confirm which Supabase project you are connected to (name/ref) and that it
  is the intended one. Never paste service-role keys into chat/logs/files.
- Run `MIMO_DRAW_SUPABASE_REMEDIATION/00_pre_checks.sql` (read-only).
- Check the migration ledger: expect `0001`–`0032` with **0013 absent**
  (it never existed in the repo). If 0013 or ≥0033 is already applied, or
  schema objects differ from the pre-check expectations, **stop and report**
  instead of forcing the package.
- Verify actual columns/policies/grants for: `profiles` (incl. `is_vip`,
  `vip_*`, `avatar_config`), `rankings`, `reports`, `system_settings`,
  `profile_likes`, `profile_drawings`, `words`. Report any drift.

## 2. Safety
- Take/confirm a backup or PITR checkpoint before the first migration.
- Apply one migration at a time, in order, each in its own transaction
  where possible. If one fails, stop; do not continue with later files.
- No destructive operations: this package contains no `DROP TABLE`,
  no data deletes. If you think one is needed, stop and ask the owner.
- `0036` client dependency: leaderboard must filter `rankings.period_key`
  (`all` / `YYYY-Www` / `YYYY-MM`). Confirm the deployed client does this
  before applying 0036, or weekly/monthly boards will duplicate rows.
- `0034` enforces `registrations_open=false` for all signups including
  dashboard-created users. Check its current value first (pre-check #8).

## 3. Apply
For each file 0033→0037: record start/end, success/failure, and any notices.
Use the project's normal path (`supabase db push` with files in
`app/supabase/migrations/`, or SQL editor) — do not apply both ways.

## 4. Verify
- Run `99_post_checks.sql`; compare every result with its expected comment.
- Specifically confirm: RLS on likes/drawings/words; no anon/authenticated
  write grants on locked tables; reports column grants = 5 columns;
  `apply_match_result` ACL excludes anon/authenticated; period_key backfill
  (`legacy` for old weekly/monthly); 0037 indexes exist; avatars bucket
  raster-only.
- Smoke-test with a disposable test account (never a real user): signup +
  email confirm, login, friend request/invite/report through the app,
  leaderboard each period, private profile not in search/stats.
- Auth dashboard (cannot be verified from repo): confirm email template
  uses `token_hash` flow (reference in
  `MIMO_DRAW_SUPABASE_REMEDIATION/supabase-config/`), redirect allowlist
  includes the production origin, OAuth providers + password policy +
  CAPTCHA match owner intent. Report what you found; change only with
  owner approval.

## 5. Report back exactly
- Project ref (not keys), backup checkpoint taken.
- Each migration: applied / failed / skipped + timestamp + error if any.
- Pre/post check outputs (summarized, anomalies verbatim).
- Smoke-test results.
- Anything unresolved: legacy avatar URLs/SVG objects, constraint
  VALIDATE status, dashboard settings needing owner decisions.
- Never report a finding "fixed in production" for a migration you did
  not actually apply and verify.
