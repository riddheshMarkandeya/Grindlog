# Demo stats WP3 review summary

Date: 2026-12-08. Design: `docs/plans/2026-12-07-demo-stats.md` (WP3; full Review log there). This file exists
because the task is Substantial by design tier. Nothing was deferred or disputed.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - Revenge paired each of your demos with the latest unpaid demo on you, which could undercount. It now pays
      the oldest still in the window, which gives the most paybacks. The dev count is unchanged at 5.
    - An overtime clock reading before a regulation one (a goal or a later demo) went through `secondsBetween`'s
      both-in-overtime branch. That order is now never near and never a revenge. No real demo has it.
    - The goals were read twice per period. They're now read once for Clutch and Demos.
    - Wording and tidy fixes:
      - The intro named only team switches as left out.
      - A revenge line hard-coded the 30 s window.
      - An indent slip in the copy.
      - The log had no skip counts.
      - The plan's pairing sentence.
      - Simplify: `paid.size`, a shared `revengeCount`, one tile helper, a renamed period helper.
  - Simplify skips:
    - `youSwitched` on `MyMatch` would change a shared wire type for one reader.
    - The `pages.demos` pass-through follows `seasons`.
    - The share formatter and schema alias follow Clutch.
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer.
  - No bug.
  - One nit, no fix needed: the log's single guid sample mixes skip reasons, but the per-reason counts sit beside it.
