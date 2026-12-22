# Plan

1. [done] Connect the app to the Supabase project — The person supplied the project URL and publishable key.
2. [done] Verify the live database schema against every app query — Found the matches RLS recursion and the missing 0002 migration.
3. [done] Add a migration that fixes the matches RLS recursion — The live policy breaks match history reads; 0004 is written and awaits the owner applying it.
4. [done] Add an automated live integration check — npm run check:supabase re-tests the connection any time.
5. [done] Run the build, type check, unit tests and live check — Build passes, 34 tests pass, live check reports 22 pass / 4 fail / 4 skip.
6. [done] Document the connection status and remaining gaps — docs/SUPABASE_CONNECTION.md plus progress and TODO updates.
