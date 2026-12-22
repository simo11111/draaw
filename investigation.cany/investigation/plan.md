# Plan

1. [done] Extend the live Supabase check to cover every table and column the app and Worker use — 36 live checks pass; only the two known migration gaps fail
2. [done] Add optional signed-in checks (profile, settings, statistics, avatar upload) and a service-role probe for the match function — implemented; they run as soon as test credentials are provided
3. [done] Update the environment template and connection documentation with the real project values — .env.example, SUPABASE_CONNECTION.md, TODO and PROJECT_PROGRESS now carry the verified state
4. [done] Run the build, the test suite and the live check, then record the remaining integration errors — build passes, 34/34 tests pass, live check 36 passed / 4 failed / 7 skipped
