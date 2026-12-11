# Stats honesty WP3 review summary

Date: 2026-12-11. Design: `docs/plans/2026-12-10-wp3-trends-tiers.md` (the full Review log is there). This file exists
because the task is Substantial by design tier and three findings were deferred.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - Duel per-game lines never showed a chance range (duels weren't in the team-size table) and nothing said why.
    - The one-team-size rule lived only in the page; `/api/range` now returns null on a mix too, logged.
    - The range could land before its line after a live match (closed in round 2, below).
    - `RANGE_SEED` pinned in `chance_range`; one source for which metrics are rates; an unknown season logs; smaller
      doc and type tidies. `bun run rules-diff`: 471 recomputed, no change.
    - `/simplify`: the range reads only the results for its reach-back; one skip helper; one `live` range in the chart.
  - Verified, no fix needed: the dimmed `Auto (n)` while the next period loads; two parameter-list nits.
  - Deferred → BACKLOG Watch list: the range's cost on long histories (trigger: `ms` over 50); Shooting % past 100%
    in a window (unseen); the window picker going with By match under x=auto on a short history.
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer. Two whitespace nits fixed. The
  live-refetch race came up a second time, so it went to the user, who chose to keep the range out of every cache
  invalidation (it follows its line's answer instead).
- Round 3 (delta, the invalidation fix): correctness-reviewer, security-reviewer. No new finding.
