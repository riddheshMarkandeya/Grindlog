# Stats honesty WP4 review summary

Date: 2026-12-11. Design: `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md` (the full Review log is there). This file
exists because the task is Substantial by design tier; nothing was deferred or disputed.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - Best/worst playlist could say "no clear gap yet" when there was one: a thin 5–0 picked as best on raw win %
      overlapped the worst while a 45–5 row was clearly apart. Best is now the highest Wilson floor, worst the lowest
      ceiling; `friends_best_worst` reworded (v1, never shipped), `rules-diff` no change.
    - The two Clutch ladders could show different bar lengths when only one had a FEW rung.
    - The Diff cell's tier word is now always there for screen readers, not only past the bar.
    - The Tilt hint names the first *decided* match.
    - Tidies: `tierWord`, `winJudged` reused for the Diff, a generic lower-case, an exhaustive `PER_MATCH_STATS`.
    - `/simplify`: `WL` and `decided` reused, one parameter derived. Bigger pill-API reshapes skipped (WP2/WP3 API).
  - Verified, no fix needed: unread SDs on the wire (one uniform shape); "don't"/"doesn't" by the baseline's last
    letter (three fixed baselines).
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer. One plan-text nit fixed; no new
  finding.
- Round 3 (live, the e2e run after round 2): the always-on screen-reader word in the Diff cells widened the page at
  320px (absolute spans escaping an unpositioned scroll box). The table box is now positioned; overflow 0.
