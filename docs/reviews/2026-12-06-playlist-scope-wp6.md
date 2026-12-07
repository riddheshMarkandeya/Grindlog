# Playlist scope WP6 review summary

Date: 2026-12-06. Design: `docs/plans/2026-11-27-playlist-scope-map.md` (decisions *Hidden rows in sessions*,
*Layman review* 4 and 5). Standard tier, so the plan and its full Review log stayed outside the repo; this file
exists for the two disputed findings.

- Round 1: `/code-review medium`, arch-reviewer (opus), security-reviewer.
  - Security: no findings.
  - Fixed:
    - `friendsPresent` had dropped hidden rows under every filter. Under a scope pick they're already out, so the
      term only changed legacy `everything` and a one-hidden-playlist pick, where those matches are listed: a
      friend in a listed match wasn't offered, and `with=` reset. Back to the playlist filter alone; the planned
      remarks `soloqueue` knock-on went with it.
    - The plain "No matches under these filters" empty state got an empty body (stray margin) from an always-present
      child.
    - Comment nits: an unwrapped header comment in two files, a double blank line.
  - No fix needed: the hidden-only line ignores the With filter and drops `with=` (by design: such a session offers
    no friend); with a With filter, a newer pickable session without that friend suppresses the line (the newest
    session that can be picked is `newer`'s to cover); `session_uncounted` at info level, as `latest`'s line is.
  - Disputed:
    - The "not counted in stats" tag in a table row sits above the row's stretched link, so clicking the tag itself
      doesn't open the match. The raised tag is what lets its "what counts" tooltip show; the rest of the row opens
      the match.
    - Rocket Labs (16, Extra group, hidden scope) gets "Limited-time mode". It's an experimental, rotating mode, so
      the label reads right, and branching on `group` would add a reader that WP9 removes.
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer. No new findings; comment wording
  fixed where it still said every scope pick drops hidden matches (a one-hidden-playlist pick lists them).
