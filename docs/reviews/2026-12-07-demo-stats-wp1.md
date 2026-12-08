# Demo stats WP1 review summary

Date: 2026-12-07. Design: `docs/plans/2026-12-07-demo-stats.md` (WP1; full Review log there). Substantial by design
tier, so this file exists; two findings were also deferred.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - Demo rows could fall short of the Demolish statfeed unflagged (play and the summary resolve players
      separately). New check `demos_match_statfeed`; it flags none of the 471 dev-install matches.
    - The Watch trigger couldn't be read from the merged `statfeed_resolved` detail: victims are now their own
      fact, `unresolvedDemoVictims`, named apart.
    - `recompute.test.ts` didn't snapshot `match_demos`; rule evidence didn't say which install its figures came
      from; `statfeed_counts` v2 lacked the plan ref; the plan's Logging section named a fact that doesn't exist;
      no test showed `statfeed_resolved` firing for a victim.
    - Simplify: `demosWithoutClock` fact dropped (counted from the stored demos for the log line); shared `pastEnd`
      cut-off for moments and demos.
  - No fix needed: a dropped goal merges its stretch into the next (the match is flagged `goals_placed`; WP3 skips
    such matches); bumping `statfeed_counts` with adding `demo_events` (the bump is the flag widening the new rule
    depends on, and it moved no flag).
  - Deferred → BACKLOG: a joined match starts in phase "play", so a demo during a replay before its first kickoff
    stores `in_play = 1` (pre-existing phase start).
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer.
  - Deferred → BACKLOG Watch: a Demolish statfeed after the first Win would flag `demos_match_statfeed` falsely
    (unseen; `moments_match_statfeed` has the same exposure by the same design).
  - Nits fixed: a stale doc comment and a stale plan step.
