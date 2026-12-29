-- PARTIAL: period_key column/data stay (dropping would lose period history).
-- To revert behaviour, re-apply apply_match_result from
-- 0027_more_achievements.sql (PART2) - note it will fail on rankings
-- inserts unless rankings_unique is restored and period_key rows merged;
-- do this only with a backup and manual data review.
select 'manual rollback required - see header' as warning;
