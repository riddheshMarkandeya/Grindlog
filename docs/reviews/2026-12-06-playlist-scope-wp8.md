# Playlist scope WP8 review summary

Date: 2026-12-06. Design: `docs/plans/2026-11-27-playlist-scope-map.md` (decisions *Friends and hidden matches*,
*Links and labels without everything*, *Layman review* 6 and 7). Standard tier, so the plan and its full Review log
stayed outside the repo; this file exists for the disputed finding.

- Round 1: `/code-review medium`, arch-reviewer (opus), security-reviewer.
  - Security: no findings.
  - Fixed:
    - Recap's friend line read "more with Anyone" while the friends list loaded or failed; it now waits for it
      (`friendsPresent` can't stand in: it holds only friends inside the pick).
    - The hidden-only Friends card also showed "Last played –"; the hidden line now replaces both.
    - "matches together in modes that don't count" said "together" though the count holds matches with the friend
      on either team; now side-neutral ("5 matches in modes that don't count"), a word off the map's Layman 6.
    - `session_uncounted` fired with `uncounted: 0`; `withElsewhere` has its own `session_with_elsewhere` event.
    - Nits: `counted` names that meant Friends' set, stacked JSDoc blocks (one contradicting the null filter), the
      row link helper's placement and name.
  - No fix needed: "in other modes" under a one-playlist pick or legacy `everything` (another playlist is another
    mode in the app's wording; `everything` goes in WP9).
  - Disputed: the Recap index fetches `/api/friends` for the friend's name. It's fetched only when the line shows,
    cached and shared with Friends and Trends, so a names-only query isn't worth adding.
- Round 2 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer. No new findings; a double
  blank line removed.
