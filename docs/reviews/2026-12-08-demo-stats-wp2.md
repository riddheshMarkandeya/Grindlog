# Demo stats WP2 review summary

Date: 2026-12-08. Design: `docs/plans/2026-12-07-demo-stats.md` (WP2; full Review log there). This file exists
because the task is Substantial by design tier. Nothing was deferred.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - The share card's stood-out line could headline Demos taken when it rose. The card now skips
      lower-is-better stats.
    - Trends' under-3 rule and hollow dots counted every match, though taken is over its own subset. Fixed with
      `TrendStats.demosTakenMatches` and `metricMatches()`.
    - Doc and tidy fixes:
      - The plan didn't record the own-subset choice.
      - The net text was built twice; it's now one `netText`.
      - `lowerIsBetter` had two shapes.
      - The CSS steps' coupling to StatCard wasn't named.
      - Simplify: `Delta.dir` now uses `Dir`.
  - No fix needed:
    - Net vs the per-game cards over different subsets, and no "over X of N" on the taken card: the subsets
      match after WP1's recompute.
    - `demoed_a_lot` is still inert: WP3 handles it.
    - Recap's 7 cards can sit 6 + 1: seven can't split evenly at any width.
    - Simplify skips (cosmetic, or YAGNI with one subset stat):
      - always-set `tone`
      - a shared per-stat descriptor
      - small render tidies
- Round 2: the full table again, since the fixes reached `share-card.ts` and `trend-chart.ts`. `/code-review
  high`, arch-reviewer (sonnet), security-reviewer, plus correctness-reviewer on the last nit.
  - The user chose to keep this one: a match joined in progress gives taken from after the join but given from the
    full scoreboard. WP1 had accepted this bias (1 in 471 matches).
  - Nit fixed: a taken chart bucket with matches but no taken said "no matches". It now says "not measured in its
    N matches".
  - No fix needed: rolling points don't go hollow on a thin taken subset. This only happens on data that hasn't
    been recomputed.
