# Grindlog: season recap map

Charted 2026-12-12 (`/wayfinder`, BACKLOG "Next up" step 6). Research: `docs/research/2026-12-12-stats-recaps.md`.

**Frozen 2026-12-14.** Every ticket is resolved and Decisions so far is the design. Edits stop here; later changes
go in the build work packages' own plans (BACKLOG, "Season recap WP1–WP5").

## Destination

A design, ready to build, for a **Season recap**: shown for each finished season once it passes a floor, as
cards you click through plus a one-page view you can reopen later. It tells the story only Grindlog knows,
after one opening card of Rocket Rundown-style totals. S24 (tracked from 19 Oct) is the first.

## Notes

- **Stats honesty**: every card, gate and comparison takes the `stat-honesty` skill (n shown, "Too few to tell",
  the noise bar at z ≥ 2.5, tiered wording; `CONTRIBUTING.md` "Adding or changing a shown stat"). Counts, firsts,
  milestones and streaks need no noise bar; rates and comparisons do. A new gate is a stat rule.
- **UI tickets** take `prototype`, `ui-implementation-guidelines` and, for any chart, `dataviz`.
- **Privacy**: S24 measurements in this map are aggregates only. No friend names, ids or match guids in the repo.
- **Precedent**: Psyonix's Rocket Rundown already gives every player a per-season recap (totals, win rate, a
  playstyle label, community comparison, a card) about a week into the next season. Don't compete on its totals
  past the one opening card.
- **S24 data (2026-12-12, dev data dir, read-only)**: season 23 Sep to 8 Dec; tracking started 19 Oct, last match
  4 Dec (local days). 471 matches over 34 days: 230 ranked 2v2, 106 casual 2v2, 83 ranked 3v3, 3 casual 3v3, 35 private, about
  14 in other playlists. No S23 data; no S25 matches yet. Match records in `tracker.db` are kept forever (only
  raw events thin after 90 days), so a past season's recap can always be rebuilt.
- **S25 start moved (2026-12-14, user)**: S25 started 14 Dec, not 9 Dec, so S24 runs 23 Sep to 13 Dec. The S24
  figures above and in Decisions were measured against the 8 Dec end (coverage "7 of 11 weeks"); the build
  recomputes them, coverage included, and any matches from 9 to 13 Dec now count in S24.

## Decisions so far

- **Destination and focus** (grill-me, 2026-12-12): the story of what only Grindlog knows (teammates, close games
  and overtime, goal timing, best night, streaks, firsts, milestones, tilt). One opening **Season in numbers**
  card holds the Rundown-style totals: matches, record, goals, assists, saves, hours, most-played playlist, and a
  By playlist line.
- **Format** (grill-me, 2026-12-12): cards you click through, with no auto-advance (WCAG 2.2.2), plus a one-page
  view of every card, which is also the reopenable archive.
- **Surfacing** (grill-me, 2026-12-12): a one-time banner you can dismiss, at the first app open after a season
  ends and passes the floor. A "Season recap" link on the Trends season view reopens it. No header tab.
- **Matches counted** (grill-me, 2026-12-12): the shared counted set (Classic + Duel + Extra) on every card,
  totals included. Private, offline and hidden matches are out everywhere. A match's local start time decides its
  season; seasons follow the seasons table, Settings edits included.
- **Comparisons** (grill-me, 2026-12-12): none against other players. Against your own previous season only past
  the noise bar, so S24 shows none.
- **Partial seasons** (grill-me, 2026-12-12): shown anyway, with the coverage on the first card ("Covers 7 of 11
  weeks, from 19 Oct").
- **Tone** (grill-me, 2026-12-12): no quips or remarks; the cards carry the tone. No persona.
- **Share card** (grill-me, 2026-12-12): in scope. One summary card at 9:16 (1080×1920), nothing on it that fails
  the noise bar. Revised 2026-12-13 (user): friends' names on by default, a "Hide friends' names" box removes them.
- **S24 card numbers** (task, 2026-12-12): 433 counted matches (205–224, 47.8%), 50 h, 30 days, 41 sessions, 7 of
  11 weeks. Every count card has material: totals, By playlist, a best night of 46 matches, streaks of 8 and 11,
  14 comebacks, milestones (400 matches, 200 wins, 500 goals), rare moments (milestones and rare moments no
  longer have a card: Moments was dropped; figures measured to 8 Dec, see the S25 note). The only comparison past the bar is
  overtime at 23–45 (|z| 2.51, fragile). Teammates (with a friend, z 1.83), close games, goal timing, Tilt and
  2v2 vs 3v3 show nothing; firsts are empty in the first tracked season. `docs/research/2026-12-12-s24-card-numbers.md`.
- **Card list** (grill-me, 2026-12-12): fact cards (counts) show when they have the material, on the whole counted
  set. Claims are never cards, only lines on a related card past z ≥ 2.5, and a fail drops the line (no filler).
  Fixed order and gates: Season in numbers (always) → Teammates (top friend first, then the others and the solo share;
  top friend ≥ 10 matches) → Best night (busiest day ≥ 5; best session ≥ 5) → Streaks (a line only if ≥ 3) →
  Comebacks (≥ 1; leads held needs ≥ 10 leads) → Close games (≥ 5 one-goal or overtime matches) → New records
  (replaces Firsts: beats all earlier tracked data, firsts as a line under it, worded "new record", never "you got
  better"; needs an earlier tracked season plus one record or first) → a summary card that matches
  the share card, with Share on it. (Moments, once between New records and the summary, was dropped 2026-12-14;
  see the revision at the end of this entry.) Claim lines are per playlist: only playlists with ≥ 60 decided matches, against
  the rest of that playlist's season, playlist named and n shown, at most 3 per recap, strongest |z| first. That
  covers Teammates' with-vs-without, Close games' overtime, Goal timing (→ Close games), Tilt (→ Streaks), Ranked
  Doubles vs Ranked Standard (each ≥ 60, → Season in numbers), and the previous-season comparison once one exists
  (shares the cap). Dropped: Scored first (true of everyone), Clutch (its tiles have a home), Demos as a card,
  frequency-based "rare" (would need its own measurement). The rare list and every gate constant are set at build
  time as registry stat rules. S24 likely shows no claim lines. Revised 2026-12-13/14 (Look and flow review): claim
  lines are positive only, so a negative one (S24's overtime 23–45) never shows; Moments is dropped (milestones and
  rare-play counts read as totals; tried as ordinals, then dropped by the user).
- **Recap floor** (grill-me, 2026-12-12): a finished season gets a recap at ≥ 30 counted matches (one registry stat
  rule; at about 30, Best night, Streaks, Comebacks and Close games can all have material). Same counted set and
  season rules as the cards; checked only after the season ends, and again when a Settings season edit changes the
  count. No coverage minimum (Partial seasons stands). Below it: no banner and no cut-down recap; the Trends season
  view shows a quiet line ("Season recap needs 30 matches; this season has 12"). S24 (433) passes.
- **Look and flow** (prototype, 2026-12-12 to 14; branch `prototype/season-recap-look`, `/prototype/season-recap`
  and `-2`; `docs/research/2026-12-13-recap-visuals-and-motion.md`): the **Stage**, a full-screen overlay, one card at a
  time: Back/Next, ←/→/Space, a click (left third back), progress segments, no auto-advance; "All cards" is a grid
  of thumbnails (the one-page view). The **Kinetic type** look: near-black, the card's name as giant outlined words
  drifting behind, the kicker word by word, the number slamming in and counting up, cards sliding sideways; a
  recap-only hue per card (the recap's own palette, inside the recap only); green/red only on results, in dark chips.
  An opening "S24" title card, then the cards, then the summary. Reduced motion: final states with a ~150 ms fade,
  no slides, slams, count-ups or moving words. Banner: "See your season" plus a labelled **Dismiss** button, the only
  thing that removes it for good, and a newer season's recap replaces an undismissed one (one banner at a time,
  always the latest); the Trends season head has a "Season recap" link, and below the floor its quiet
  line. Card fixes: Streaks shows the win run only (losing run as a small note); Comebacks says "trailed by 2 or
  more goals" and highlights the biggest comeback with its score; By playlist's tail is "N other playlists", set
  apart. Poster stripes, Badges and Broadcast stay on the branch as ideas.
- **Share card layout** (prototype, 2026-12-13/14): **Type wall**, the season as stacked display lines, filled and
  outlined in turn (433 / MATCHES / 205 WINS / 46 IN ONE NIGHT / 8 STRAIGHT WINS / 14 COMEBACKS / 254 WITH {friend}),
  in the Kinetic look, your name and the season on top. It is also the summary card, with Share and the hide-names
  box. Poster, Big lines, Record tilt and Ticker bands stay on the branch.
- **Partial baseline** (grill-me, 2026-12-14): a partly tracked previous season is a fair baseline (the z-test runs
  on real n, so partial only makes the bar harder); no coverage minimum. "Previous" is only the season directly
  before; both need ≥ 60 decided matches in the playlist, else no line and no substitute. Win rate per playlist
  only, a positive-only line on Season in numbers (never a card), sharing the 3-line cap. Wording names the
  baseline and its n, coverage only when partial: "Ranked Doubles: won 60% of 200, up from 47% of 230 in S24
  (tracked 8 of 12 weeks)" (z 2.70; the example first recorded here, 56% of 180, reaches only z 1.8 and would
  never show; fixed 2026-12-14).
- **Unseen card states** (prototype round 3, 2026-12-14; `/prototype/season-recap-3` on the branch): **New records**
  is a **Board**: "N new records" as the hero, then one equal row per record (the number, what it was, "was 46,
  Sat 15 Nov (S24)"), then "Firsts since tracking began" as dated lines. Records are single-occasion bests only (a
  day, a win run, a comeback's deficit), never season totals, which grow with matches played (proposed in round 3,
  not objected to). **Claim lines on Season in numbers** sit **under their own playlist's bar** ("Won 60% of 200,
  up from 47% of 230 in S24"), the coverage note once; the Ranked Doubles vs Ranked Standard line goes under the
  better one. A **thin recap** needs no special layout: gated cards drop out and the share card's type wall leaves
  out the lines it lacks, the build sizing the rest to fill the card. **Trends head**: the "Season recap" link
  sits at the end of the grey title line; below the floor the quiet line takes its place; a running season shows
  neither.
- **Build rules** (plan-reviewer pass and user, 2026-12-14; the fog-clears review):
  - *Data*: computed on read from stored matches (user: the simple option), nothing snapshotted; a rule version
    bump can move an old recap, the same as Trends. One endpoint, `GET /api/recap/:season`.
  - *Season and matches*: "finished" means the season's `periodRange` is not running and its end has passed (a
    season ends only when the next season's row exists, so with the season feed off and no manual edit there is no
    recap; that's accepted). Matches come through `periodMatches`/`periodRange` plus `isCounted`, so the recap's
    totals equal Trends' season totals, days split at `DAY_CUTOFF_HOUR`; Trends' playlist and teammate filters
    never apply. Deleting the next season makes the season running again, which hides banner and link.
  - *Banner state*: the dismissed season id lives server-side in the `meta` table (every tab and browser agrees),
    keyed by season id so it survives date edits. The banner shows on the Recap page only, for the latest
    finished season past the floor, never expires on its own.
  - *Entry points*: banner and the Trends link both open the Stage at card 1. The Stage is a `<dialog>` (Esc
    closes, focus returns to the opener); no route of its own.
  - *Reuse*: Comebacks and Close games on `clutchStats` (`src/shared/clutch.ts`: `SWING_MIN_GOALS`, its close-game
    definition); Streaks on `bestWinStreak`'s definition; By playlist rows on `PlaylistRecords` and `logic/tiers`
    (a win % under `MIN_N` reads "Too few to tell"); claims on `src/shared/noise.ts`; share export on
    `src/web/pages/recap/ShareCard.tsx` (html-to-image at 3× from a 360×640 node gives 1080×1920, copy and
    Download PNG, its `FAILED` strings and `share/export` log), capturing a static final-state render off screen,
    never the animated card. Hidden names read "WITH A FRIEND"; the file name extends `shareFilename`; claim lines
    never go on the type wall. Revised 2026-12-23 (WP5): the export draws the Stage's own wall, with its scale undone,
    not a second off-screen render: only the wall's wrapper animates, so that node is always in its final state.
  - *Wall name* (user 2026-12-23): the confirmed, named account with the most matches that season; if none of those
    played it, the first confirmed one with a name.
  - *Definitions left to the build plans* (each a registry stat rule, decided in its work package's plan with the
    `stat-honesty` checklist): the record list (start: busiest day, longest win run, biggest comeback deficit) and
    what counts as a first ("earlier" = counted matches before the season's `range.from`); best session's measure
    (by matches played, not win %, so the top of 41 sessions never reads as form); the solo share; hours (from match
    durations) and days (local days with a counted match); the coverage formula (weeks rounded to whole, tracking
    start = first counted match ever, partial when tracking started after the season did). Each claim gets its
    (group A, group B, test, positive direction) written down, and since the per-playlist claims scan about 20
    tests per recap, the claims plan runs the skill's seeded permutation null on S24 and records noise lines per
    recap before shipping.
  - *Logging*: server `recap` event (season id, counted n, floor pass or fail, cards kept and gated, each claim
    tested with n, z and kept or dropped, `rules_version`); `unknown_season` when the season was deleted after the
    banner showed (the web shows Trends' "isn't in the season table" EmptyState); web events for banner shown and
    dismissed, the seasons query failing, and export, copy and save failures on the existing share log.

## Open tickets

- None left.

## Not yet specified

- None left.

## Out of scope

- A year recap: BACKLOG item, for January 2028 (2027 is the first full tracked year). The season card set should
  be reusable for it, but nothing is built for years now.
- Our own playstyle classifier: BACKLOG idea; Rundown's labels don't feel accurate, and the recap stands without one.
- Quips and remarks in the recap: the user chose none.
- Rank and MMR: the Stats API doesn't send them.
- Comparisons with other players ("top X%"): no population in a local app, and the most criticised card type.
