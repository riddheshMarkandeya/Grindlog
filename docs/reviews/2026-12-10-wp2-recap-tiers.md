# Stats honesty WP2 review summary

Date: 2026-12-10. Design: `docs/plans/2026-12-10-wp2-recap-tiers.md` (the full Review log is there). This file exists
because the task is Substantial by design tier and one finding was deferred.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - Shooting % with more goals than shots (goals not counted as shots) gave a NaN z, which showed ▼ LOWER. Each side's
      goals are now capped at its shots for the z, and the shown value is kept.
    - A rate past the bar on a gap that rounds to 0 shown points would say HIGHER. It now reads usual, through one
      `settled()` helper shared with the per-match means.
    - `stoodOut` re-derived the tier. It now reads the card's own tier, so the share card and the pill can't disagree.
    - The "(N needed)" floor is carried on `Judged` (`need`), not re-derived. `pillTone` goes through `toneOf`. `pct`
      is defined once.
    - The no-spread sentence uses the house wording ("Too few to tell · your 30-day avg doesn't vary enough").
    - The log gains `baseDecided`, the count the fresh gate uses.
    - A new 320px e2e checks that each edge pill stays clear of every word in its card.
    - Doc and comment fixes: the plan's Noise section, step 4 and Files list; the mood_band evidence; the
      `recap_rates` text; the PickInput.refit doc; a Tile CSS comment; a path in the tiers.ts header.
  - Verified, no fix needed:
    - The full sentence is mouse-only, and screen readers hear the average and n twice. The interaction contract
      chose both.
    - Old sessions' band_changed re-picks crowd the recent-lines window once each.
    - Four rules ship in one diff. Each was edited one at a time, with rules-diff showing no change.
    - TierNote's inline variant draws the pill.
  - Deferred → BACKLOG: in StatCard's button branch, the pill sentence joins the button's accessible name. To fix
    before WP3 passes a pill there.
  - `/simplify` skips are listed in the plan's Review log. Most fixes would touch files outside the diff, or were
    already decided.
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer. No findings beyond one plan
  wording nit, now fixed.
- Tests: `bun run check` 0 (2470 passed, 1 skipped); `bun run e2e` 0 (180 passed before simplify; recap 33 after).
