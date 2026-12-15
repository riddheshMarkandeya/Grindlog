# Season recap WP2 review summary

Date: 2026-12-14. Design: `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md` (the full Review log is there). This
file exists because the task is Substantial by design tier.

- Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`.
  - Security: no findings.
  - Fixed:
    - A record could be under its own card's minimum (a 2-win run as a new record while Streaks is gated); a record
      is now set only for a card that shows, and the rule says so.
    - The best-session and leads-held lines dropped out unlogged; they are gated entries through the same `gate`.
    - Earlier goals were read even when New records was gated at its floor; they are read lazily past it.
    - `earlierThan` repeated the counted filter (`pages.playedBetween` + one `countedOf`); the log's records carry
      what they beat; the aggregate keys test pins the streak keys.
    - `/simplify`: one `longest()`, `gate` for sub-lines, `newRecordsOf`, `noClutch`, `sum()`, one `RecapLog` value.
  - Verified, no fix needed: a passed gate whose build returns undefined (the invariant holds).
- Round 2 (full, the fixes touched `pages.ts`): `/code-review high`, arch-reviewer (sonnet), security-reviewer.
  - Fixed: no earlier-goal read when every card is gated; the busiest day's clamped durations logged; a named
    `ClutchSkipped`; `readyRecap` takes the season state.
  - Verified, no fix needed: the heavier `readMyMatches` for earlier matches (clutch needs full rows); the default
    locale in the name tie-break (repo convention); the shared not-ready log value; the ternary's style.
- Round 3 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer. No findings beyond one nit,
  verified.
- Unrelated: `record.test.ts` early-end timed out once under the full suite (Watch list); the known `tray.test.ts`
  flake failed once.
