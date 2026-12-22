# Handoff

State: MIMO DRAW in app/ is connected to the dedicated Supabase project (https://iffjfkopavklhjianjkd.supabase.co) with its publishable key in the gitignored app/.env. No service-role/secret key exists in the workspace. The live project has 0001_init.sql applied; 0002, 0003 and the new 0004 are NOT applied.

This pass: added npm run check:supabase (scripts/supabase-check.mjs) which builds the real browser client and runs the app/admin read queries live without writing rows; added a config guard refusing sb_secret_/service-role keys in the browser (with tests); switched auth to PKCE (the app uses hash routing) and made password-recovery sessions land on #/settings; wrote supabase/migrations/0004_fix_match_rls.sql; fixed a syntax error in 0002 (its Realtime do $$ block was commented out); documented everything in docs/SUPABASE_CONNECTION.md and updated README, DEPLOYMENT, TODO and PROJECT_PROGRESS.

Live findings: 22 pass / 4 fail / 4 skip. Every table, column, embed and FK alias used by the app and admin API validates except matches/match_players, which return 42P17 "infinite recursion detected in policy" from the 0001 RLS cycle; matches.external_id is missing (0002 not applied). Auth service reachable (email provider + signups enabled, email confirmation ON), invalid login rejected, avatars bucket exists with public read and anonymous write refused, seeds present (8 categories, 9 achievements, 1 active season). Authenticated flows could not be tested without a confirmed account and were reported as skipped, not verified.

Verified now: npm run build passes; npm test passes 34 tests in 6 files; rebuild_check passes at 95% (1440 99%, 768 98%, 390 89%).

Next: the owner must apply 0002, 0003 and 0004 in the Supabase SQL editor, set the Auth site URL + redirect allow list, create and confirm an account, then re-run the live check with a real session. The Worker + service-role secret are still needed to exercise apply_match_result.

Traps: the / route intentionally renders the reproduced Cloudflare block page (the only observable gartic.io interface) - do not change it without the person's approval, since rebuild_check compares against that capture. The MIMO app lives on #/home. Keep PKCE auth: implicit flow collides with hash routing. On this Windows machine npm must run via `cmd /c "npm ..."`. No dev servers may be started in this harness.
