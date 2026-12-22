# Handoff

State: MIMO DRAW in app/ is connected to the dedicated Supabase project (https://iffjfkopavklhjianjkd.supabase.co) with its publishable key in the gitignored app/.env. No service-role/secret key exists in the workspace. Only 0001_init.sql is applied; 0002_match_results.sql, 0003_social_hardening.sql and 0004_fix_match_rls.sql are NOT applied.

This pass: extended scripts/supabase-check.mjs to verify every column used by the frontend, admin API, Worker and apply_match_result; added JWKS reachability; added optional signed-in checks (SUPABASE_TEST_EMAIL/PASSWORD) and a safe all-null service-role probe for apply_match_result (SUPABASE_SERVICE_ROLE_KEY from the shell only). Filled the real project URL + publishable key into .env.example and documented everything in docs/SUPABASE_CONNECTION.md, TODO and PROJECT_PROGRESS.

Verified now: npm run build passes; npm test passes 34 tests in 6 files; live check = 36 passed / 4 failed / 7 skipped. The 4 failures are all migration gaps: matches and match_players RLS recursion (0004) and missing matches.external_id (0002). JWKS publishes ES256, which server/auth.ts supports. Storage bucket exists with public read and anonymous write refused. Seeds present (8 categories, 9 achievements, 1 active season). rebuild_check still passes at 95%.

Next: the owner applies 0002, 0003, 0004 in the SQL editor; sets Auth site URL/redirects; creates and confirms a test account; then runs the check with SUPABASE_TEST_EMAIL/PASSWORD (and optionally SUPABASE_SERVICE_ROLE_KEY) to verify profile creation, avatar upload, friends, settings, statistics, rankings and match persistence. Worker deployment is still needed for online rooms.

Traps: the / route intentionally reproduces the Cloudflare block page from the capture - do not change it (rebuild_check compares against it); the MIMO app is at #/home. Keep PKCE auth (implicit collides with hash routing). Use npm.cmd or cmd /c on this Windows machine. No dev servers in this harness.
