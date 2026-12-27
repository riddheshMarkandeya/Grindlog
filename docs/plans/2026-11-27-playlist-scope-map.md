# Grindlog: playlist scope map

**Superseded in part (2026-12-26):** Filter groups, Stored filters and links, Dropdown edge cases, the "newer session"
pick and the chip following the Recap default are replaced by `2026-12-26-playlist-multiselect.md`.

**Frozen 2026-11-28; reopened once the same day for the Layman review (last decision), then frozen again.**
"Decisions so far" is the design, and the build notes and order are in Notes. Where a decision is marked
*(revised: Layman review)*, the Layman review entry wins. Edits stop
here: later changes go in each build WP's own plan.

## Destination
A settled design and ordered build work packages for which playlists count toward stats: one shared read-side
rule, used everywhere "everything" is today (Trends with Clutch, Tilt and the goal clock, the baseline, "What
stood out", remarks, Friends, the share card, the header's session chip), and how the playlist filter shows
the groups.

## Notes
- Charted with the user in a grill-me on 2026-11-26/27. Replaces "drop unknown and limited-time playlists" from
  analytics step A. BACKLOG item: "Playlist scope".
- One decision ticket per session (research tickets exempt). The rule's UI is prototyped before it's built
  (the user's rule from the analytics map).
- Code today: `src/shared/playlists.ts` (ids → group; groups ranked/casual/extra/ltm/private/tournament/offline,
  where "ranked" includes the ranked extra modes and Ranked Heatseeker), `src/shared/playlist-filter.ts`
  ("everything" = all but private and offline, so extra, LTM and unmapped ids are in), `clutchCounts` in
  `src/shared/clutch.ts` (casual, ranked and tournament groups), `recapFilter` in `src/shared/schemas/settings.ts`
  (a stored group value), `TIMELINE_PLAYLISTS` in `playlists.ts`.
- Real data, 2026-11-26 (installed `tracker.db`, 548 matches): Ranked Doubles 203, Doubles 97, Ranked Standard
  69; 2 each of Ranked Heatseeker (63), Honor Duel (53), Private Match (6) and Standard (3); 1 each of Ranked
  Duel, Duel, Casual Quads, Ranked Hoops, Rumble, Dropshot and Snow Day, Haunted Heatseeker (65), and unmapped
  ids 81 and 90. No tournament matches.
- **Plan review, 2026-11-28** (plan-reviewer, before freezing). The map was not ready to freeze: three gaps
  blocked it (hidden rows, the header chip and button, the Clutch set), and a few more decisions were missing.
  Those are the open tickets below. Build notes taken straight from the review, which every build WP follows:
  - *Rules registry* (`CONTRIBUTING.md`: one rule at a time, version bump, regen `definitions`). Entries that
    change: `playlist_map`, `playlist_filters` (it still describes "Everything"), `clutch_playlists`,
    `baseline_30_day` and `tilt_*`. Each WP lists the ones it bumps.
  - *Thin baseline constant*: its own `BASELINE_MIN_N = 10` under `baseline_30_day`, shared by `recap.ts` and
    `moodOf`. It equals Tilt's `MIN_N` but isn't that constant, because `MIN_N` is pinned under `tilt_verdict`.
  - *Hidden ids rejected in one place*: `filterParam` (`src/shared/schemas/params.ts`, shared by server and web)
    rejects hidden ids. That gives the API a 400 `bad_filter` and the web the page-default fallback, and both
    get a test. `playlistsPresent` drops hidden ids on the server.
  - *Tilt's pool predicate* ("all but private and offline") gets a name in `playlist-filter.ts` once
    `everything` goes. Tilt's "ended on a loss" changes on purpose, from "a pooled match in range" to "a match
    in the group". It needs a test at `tiltCounts`/`period`.
  - *Tournaments*: the §2 rule calls for a check that flags the match as well as the Watch item. Add a
    `tournament_playlist` check so a 22/34 match is kept whole for fitting. Today a mapped id logs nothing.
  - *Test seams*: `inFilter`/`filterParam`/`parseFilter`, `filterOptions`, `pages.test` (tilt, sessionDetail),
    `moodOf`, the `recap.ts` gate helper, `friendView`. About 170 `everything` hits across 32 test and spec
    files, so switching the value alone is a WP of its own.
- **Plan review 2, 2026-11-28** (plan-reviewer, final pass; map frozen after it). The decisions held up. The draft
  build order did not: removing `everything` early breaks the dropdown, the header chip, links and Friends all at
  once. Below are the folded fixes and the final order. The user's four answers are recorded in the decisions they
  touch (Current and latest session scope, Tilt pooling, Friends and hidden matches, Trends gate).
  - *`everything` goes last*: the new values and predicates come first, each consumer moves in its own feature WP,
    and one final, mostly mechanical WP removes `everything`, the old values (`ranked`, `casual`, …) and `group`.
    Until then the old values keep today's meaning: `casual` is still ids 1–4, Honor Duel still `extra`.
  - *`scope` beside `group`*: WP2 adds `scope` and leaves `group` in place. `group` is dropped in the last WP, once
    every reader has moved. Its readers are `friend-stats.ts:69`, `lobby.ts:69`,
    `records/save.ts:77`, `filter-options.ts:121-145` and `playlist-filter.ts:10`.
  - *Baseline gate call sites*: `BASELINE_MIN_N` goes in `src/shared/constants.ts` beside `BASELINE_DAYS`, because
    `moodOf` is server-side (`server/remarks/triggers.ts:41`). `moodOf` takes the baseline's match count. Every
    read of `detail.baseline` goes through the gate helper: `Overview.tsx` (5 sites) and the share card's
    `stoodLine` (`share-card.ts:118`). `share-card.test` gets a seam.
  - *Registry*: Friends' set has no entry today. It goes into `playlist_filters`, which names every shared
    predicate (counted, Friends' set, Tilt's pool). A WP that adds or changes a predicate bumps that entry. The
    `tournament_playlist` check is named in `playlist_map.checks` (`registry.test.ts:43`). A WP that changes two
    rules makes two commits.
  - *Build order* (final; each WP is planned in its own session, leaves tests green, and names its rule bumps):
    1. **Thin baseline gate**: `baseline_30_day`.
    2. **Scope model**: per-id `scope` beside `group`; the counted, Friends'-set and Tilt-pool predicates in
       `playlist-filter.ts`; the new values (`duel` included) beside `everything`; `filterParam` rejects hidden
       ids; `playlistsPresent` drops hidden. Rules: `playlist_map`, `playlist_filters`.
    3. **Current and latest session**: `/api/sessions/current` drops `filter` and returns whether a session is
       running plus its W–L under the Recap default from Settings; the header chip and the Start new session
       button; Recap's "newer session" line. Tests: `pages.test.ts:86-98,504`, `api.test.ts:177,600`. Lands
       before WP4, so Classic never becomes the default without the line.
    4. **Dropdown, Settings rows and defaults**: the new dropdown (with Duel (1v1)) and its edge cases, Settings'
       two rows (with Duel (1v1)), Recap and Trends defaulting to Classic, the dropdown no longer offering
       Everything, the Extra modes "mixed modes" note and Contribution's "Quads only" label. Rule:
       `playlist_filters`.
    5. **Clutch and Tilt**: two commits, `clutch_playlists` v2 and then Tilt (`tilt_session_order`), with the
       `tiltCounts`/`period` test for "ended on a loss", and Tilt's "every match you played" line.
    6. **Hidden rows in sessions**: `sessionDetail.uncounted`, the table, the rail, the overview line, the
       match-page tag with its reason, the hidden-only session line on Recap, and the teammate dropdown leaving
       out friends seen only in hidden matches.
    7. **Links and labels**: the shared match-link helper, `MatchView`'s not-in-view link, and the share card's
       label and slug.
    8. **Friends**: Friends' set in `friend-stats.ts` and in `friendSuggestions`, the "matches together in modes
       that don't count" line, Recap's "more with {friend} in other modes" line, links through WP7's helper, the
       table dropping hidden matches, and playlist rows and best/worst dropping hidden. Rule: `playlist_filters`.
    9. **Remove `everything`**: removes `everything`, the old values and `group`, with the one-time conversion of
       stored filter settings; the API's left-out default becomes `classic`; about 170 test and spec hits. Rule:
       `playlist_filters`.
    10. **Tournament check**: `tournament_playlist` (named in `playlist_map.checks`), the BACKLOG Watch item, and
       the `TIMELINE_PLAYLISTS` comment. The WP plan says whether the flag shows on the match page the way the
       other data-quality checks do.

## Decisions so far
- **Destination and reach** (grill-me, 2026-11-26): the destination above. The rule is fixed in code, not a
  setting, until a real need shows (the user leans to many settings, so revisit then). Season recap's own
  design is out of scope; it consumes this rule.
- **Groups** (grill-me, 2026-11-27): **Classic** = 2v2 and 3v3 soccar, ranked and casual (Doubles, Standard,
  Ranked Doubles, Ranked Standard, Ranked Solo Standard if research confirms it's plain 3v3); the default
  everywhere. **Duel** = 1v1 (Duel, Ranked Duel, Honor Duel), its own entry so duels never pool with team
  modes; Clutch and the goal clock still work under it. **Extra** = every other mode that stays in the game,
  ranked or not (Hoops, Rumble, Dropshot, Snow Day, Heatseeker, Casual Quads). One group with 1v1 inside and a
  default leaving it out was rejected: "Classic" would mean two things.
- **Hidden** (grill-me, 2026-11-27): casual limited-time modes, unmapped ids and tournaments (for now) count
  toward no stats and appear in no filter, but stay in session match lists, marked "not in stats", and still
  count for where a session starts and ends. A mapping fix in `playlists.ts` brings an id in on read; nothing
  is deleted.
- **Tournaments** (grill-me, 2026-11-27): out until research shows what the Stats API sends. With
  tournament-specific data (round, bracket, a tournament win), tournament stats become their own later item;
  without it, standard 2v2/3v3 tournament matches join Classic as a label, and other tournament modes go to
  Extra if they can be told apart.
- **Playlist ids** (research, 2026-11-27; `docs/research/2026-11-27-playlist-ids.md`): the Stats API documents
  no tournament data (no round, bracket, win, mode or team-size field), so tournament stats aren't possible
  from it. No source or local match says whether 22/34 keep one id across modes; only `Arena` and players per
  team could tell modes apart. So tournaments stay hidden until the first real 22/34 match is captured (a
  Watch list item at build time), then fit the rule to it. Ranked Solo Standard (12) is retired; mapping it
  to Classic only affects old data. Ids 81 (2v2, Labs_Holyfield_P, goals 4–1) and 90 (2v2, Park_Night_P,
  points 32–148, not soccar) were played 2026-11-02 ~05:55/06:01 UTC; no source names them, so they stay
  unmapped and hidden (user, 2026-11-27). Competitive Quads' id is unknown.
- **Tilt pooling** *(revised: Layman review)* (grill-me, 2026-11-27): game number and losing run run over every played session match
  but private and offline (Duel, Extra and hidden included: it measures you). Only the filter's group lands
  in buckets (Classic by default; Duel and Extra never pool in, their win rates would read as tilt); hidden
  never does, and the shared rule replaces Tilt's `clutchCounts` gate. Shows under Extra too (the few-matches
  gate holds thin data). "Ended on a loss": sessions with a match in the period that's in the group and passes
  the teammate filter (user, plan review 2), judged by their last decided match in any mode; the current one
  still isn't ended. No ranked-only default: ranked is a filter pick.
- **Filter groups** *(revised: Layman review)* (prototype, 2026-11-27/28; branch `prototype/filter-groups`): one dropdown, the same on
  Recap and Trends, only playlists played, in this order: **Classic (2v2, 3v3)**, **Extra modes**, then sections
  *Classic* (All ranked, All casual, then Ranked Doubles, Ranked Standard, Doubles, Standard), *Duel* (only if
  1v1 was played: Ranked Duel, Duel, Honor Duel, singles only), *Extra* (ranked modes, then casual), and last
  **Private matches** (6 and 26) (offline: superseded by Dropdown edge cases). No Everything entry: it would pool
  1v1 with team modes. No "Duel (1v1)" group entry and no ranked/casual split outside Classic ("All ranked duel"
  is Ranked Duel; "All ranked extra" mixes unlike modes). Defaults: Classic for Recap and Trends (today
  "everything" and "ranked"; the Settings rows stay, so anyone can change them). Duel stays its own group for
  stats (Groups), shown only as a section of singles. A hidden match stays in the session's match list under any pick,
  dimmed with a "not counted in stats" tag after the playlist name. Rejected: Classic (1v1, 2v2, 3v3) with a 1v1
  toggle on Clutch and Tilt (the user's alternative): pooled duels skew every per-match average (headline,
  baseline, What stood out, share card, Friends), which a two-section toggle doesn't reach; mode pills plus a
  scope dropdown (two clicks to a playlist); Everything on top. Ranked Solo Standard (12) stays mapped to
  Classic but never shows unless played (retired 2020). One-playlist sections: superseded by Dropdown edge
  cases. Labels "All
  ranked"/"All casual" revised to "Classic ranked"/"Classic casual" by Stored filters and links.
- **Stored filters and links** *(revised: Layman review)* (grill-me, 2026-11-28): filter values match their labels, in code and URL alike:
  `classic`, `classic-ranked`, `classic-casual`, `extra`, `private`, or a playlist id; no aliases or mapping, and
  `everything` goes (the API's left-out default becomes `classic`). Old values are just bad values: a stored one
  falls back to Classic and logs `bad_stored`, a link to the page default with the bad-filter warning (both
  existing paths; the user's own `tracker.db` has no stored filter row). "All ranked"/"All casual" are relabelled
  "Classic ranked"/"Classic casual" everywhere: the closed dropdown and Settings show a label without its section
  heading, and "All ranked" read as including Ranked Duel. Settings' two rows offer Classic, Extra modes, Classic
  ranked, Classic casual, Private matches (no single playlists), both defaulting to Classic. A link to a hidden
  playlist (`?filter=65`, `81`) falls back like a bad value; Duel playlist links work as before.

- **Thin baseline** (grill-me, 2026-11-28): every comparison with the 30-day average (headline win %, tiles,
  per-game cards, What stood out, so the share card's stood-out line too) needs 10 baseline matches (its own
  `BASELINE_MIN_N`, equal to Tilt's `MIN_N` but not that constant), under every filter; the window stays 30 days, and the session itself isn't gated. At 1–9 the
  recap shows today's no-baseline view plus one quiet line ("3 matches in the 30 days before: too few to
  compare (10 needed)"); 0 is unchanged. Gated on the web side in `recap.ts` (the wire keeps the real
  baseline and count); remarks' `moodOf` treats under 10 as empty (its 50% stand-in), one shared constant.
  Rejected: widening the window (changes what "30-day avg" means); a Classic-only gate.
- **Goal timeline playlists** (grill-me, 2026-11-28): `TIMELINE_PLAYLISTS` stays its own set, unchanged (1, 2,
  3, 4, 10, 11, 12, 13, 34, 53): a drawing rule (soccar with a standard clock), not a stats rule. Quads keeps its
  timeline though it's Extra; a hidden match (e.g. 34) still draws one on its match page. Custom Tournament (22)
  stays out; both tournament ids are rechecked for the timeline under the same Watch item as the stats rule, at
  the first real 22/34 capture. No code change; at build, its comment gains a line that it's independent of the
  stats groups. Rejected: following the groups (drops a working Quads chart for nothing); adding 22 or dropping
  34 before any tournament match is seen.

- **Contribution modes** *(revised: Layman review)* (grill-me, 2026-11-28): the team-size split (`MODE_ORDER`/`modeOf` in `lobby.ts`) stands
  unchanged. Ranked and casual pool within 2v2 and 3v3 (Classic ranked/casual on Recap splits them; Friends'
  thin data shouldn't halve). Quads stays its own mode (Recap: under Extra modes or Casual Quads; Friends: its own
  tab). Other Extra modes get none (unlike stats, 1–2 matches each), so under Extra Contribution is Quads only.
  Private 2v2/3v3 unchanged. One build change: Friends' playlist rows and best/worst drop hidden playlists.

- **Per-id scope table** (grill-me, 2026-11-28): Extra means a playlist that stays in the game, judged per id,
  not per mode name. Classic 2, 3, 11, 12, 13; Duel 1, 10, 53; Extra 4, 15, 17, 18, 23, 27–30, 63; hidden: every
  id in today's `ltm` group (casual Heatseeker 38/43 and Haunted Heatseeker included), Rocket Labs 16 and 35
  (retired), unmapped ids; private 6, 26; offline unchanged. "Heatseeker" under Groups means Ranked Heatseeker
  (63). `group` is replaced by one scope field: classic/duel/extra/hidden/tournament/private/offline, where
  `tournament` (22, 34) reads as hidden until the first real capture, and `ranked` gives the ranked/casual split;
  Clutch playlist set is restated in scope plus `ranked`. A new limited-time id is mapped hidden by name once a
  source names it, else left unmapped (as 81, 90). Extra keeps no ranked/casual split in the filter.

- **Hidden rows in sessions** *(revised: Layman review)* (grill-me, 2026-11-28): `sessionDetail` gains `uncounted`, the session's hidden
  matches under the teammate filter (under any playlist pick); `matches` stays counted-only, so aggregate, goals,
  contribution, remarks, cards and goal map are unchanged. The Matches table and the match rail merge both by time;
  a hidden row is dimmed, tagged "not counted in stats", and numbered "–" (counted rows keep 1…n). Overview cards
  leave it out, with one quiet line under them ("1 more match not counted in stats", linking to the table). It opens
  its normal match page with the tag (scoreboard, timeline if `TIMELINE_PLAYLISTS` has it); session-wide pieces such
  as the goal map leave it out. "Every match · n" counts counted matches, plus "· 1 not counted". A hidden-only
  session isn't listed (like a Duel-only one under Classic). Friends seen only in hidden matches aren't offered in
  the teammate dropdown. Rejected: a per-match flag inside `matches` (every consumer would filter it).

- **Current and latest session scope** *(revised: Layman review)* (grill-me, 2026-11-28): Start new session is enabled whenever a session is
  running, whatever its matches (hidden and private included): the current-session response says a session is
  running apart from its filtered W–L (at build, `/api/sessions/current` drops `filter`: running, plus W–L over
  the counted set). The header chip's "This session: W–L" counts Classic, Duel and Extra (hidden,
  private, offline out), ignoring the page's filters; a hidden-only session shows no chip but the button works.
  `/recap` lands on the newest session under the page's filter, as today; when a newer one is under another pick
  (Duel, Extra modes, Private matches), one quiet line points to it ("A newer session (today, 3 matches) is under
  Duel", linking under that pick), and the same line replaces the empty state when nothing is under the filter. A
  mixed session links to the pick with the most of its matches (user, plan review 2): each Duel playlist id counts
  as its own pick (there is no Duel value), Extra as `extra`, private as `private`, offline never; a tie goes to the
  newest match's pick. The line keeps the page's teammate filter; a
  hidden-only session never gets one. Rejected: landing on the newest session overall and switching the filter
  (overrides the chosen default); a Classic-only chip (gone in a Duel session).

- **Clutch playlist set** (grill-me, 2026-11-28): Clutch counts exactly the shared counted set (Classic, Duel,
  Extra) for any match with a team of yours and a win or loss (forfeits and matches you left included, as today).
  So Honor Duel (53) joins under Duel, and all of Extra counts, casual Hoops, Rumble, Dropshot and Snow Day
  included (all most-goals-win team modes; no ranked/casual split inside Extra). Hidden counts nowhere, tournaments
  in match cards and remarks included. `clutchCounts` gives way to the shared counted predicate (Tilt's too);
  `clutch_playlists` reworded, v2. Under Extra modes Clutch pools the modes, like Tilt; private stays out; remarks
  and match cards follow through `matchClutch`. Rejected: keeping today's set (a ranked split inside Extra).

- **Friends and hidden matches** *(revised: Layman review)* (grill-me, 2026-11-28): Friends counts the shared counted set (Classic, Duel,
  Extra) plus private; hidden and offline are out. One predicate replaces `friend-stats.ts`'s `counted`. It covers
  records, tiles, streaks, biggest win, time, overtime, the landing card (`friendCard`) and pair suggestions
  (`together`); a friend met only in hidden matches reads 0–0. Friend suggestions (`friendSuggestions`, today
  over every match) use the same set, so nobody is suggested from LTMs alone (user, plan review 2). The match-by-match table drops hidden matches (the
  session list is where they show). "Matches with {friend} →" links with no filter (Recap's default, so Duel, Extra
  and private matches need a pick there). Each row links under its playlist id, private rows (6, 26) under
  `private`; the null-id `everything` branch goes. The "Private matches count here" note stays. Rejected: dimmed hidden
  rows in the table (beside records that leave them out); linking under Classic or the most-played pick.

- **Links and labels without everything** (grill-me, 2026-11-28): a match link goes under its playlist id, private
  (6, 26) under `private`: one helper shared with Friends' match rows. `MatchView`'s not-in-view link changes only what
  leaves the match out: it keeps a filter that holds the match and drops only the teammate pick, or keeps the teammate
  and switches the filter ("Show it under Ranked Doubles", "Show it with no teammate filter", "Show it with no filters"
  when both change). A hidden match fits no pick, so its link drops only the teammate (its session list shows it
  under any pick). The share card always shows the filter label (every card is a slice now). The filename slug is
  the filter value (`classic`, `classic-ranked`, `extra`, `private`; playlist names slugged as today); "all" goes.
  Remarks picks stored under `everything`/`ranked` are orphaned on purpose: an old session re-picks once (final, as
  it has ended); no migration, no deletion (picks were made over other matches; no aliases).

- **Dropdown edge cases** (grill-me, 2026-11-28): the Classic top entry always shows, played or not (it's the
  default). Any other selected but unplayed pick shows in its own place (its section appears to hold it, in the usual
  order); the page shows its usual empty state; "Other" goes. "Extra modes" shows only when Extra is played or selected.
  An entry is dropped when it picks the same matches as the one above it: one Classic playlist means no *Classic*
  section, one side only means no Classic ranked/casual entries, one Extra playlist means no *Extra* section. A side
  with one playlist keeps both its entry and the single (Settings and links can select either). **Offline** comes last,
  after Private matches: an "Offline" section of played offline playlists by name, with no group entry or value.

- **Trends gate** (user, plan review 2, 2026-11-28): Trends' "Not enough data yet" gate (`ENOUGH_MATCHES`, 20,
  over `playedDays.totalMatches`) keeps counting every played match. It asks whether the tracker has run long
  enough, not whether a slice is thick; a thin filter gets Trends' usual empty and thin views. No change.

- **Layman review** (user, 2026-11-28; the user took every recommendation): a pass over every decision as a player
  who just opens the app. Code complexity is fine if the app reads simply. These revise the decisions marked above:
  1. **Duel (1v1) entry**: a pickable group pooling Ranked Duel, Duel and Honor Duel, value `duel`. In the dropdown
     it comes after Classic (2v2, 3v3), shown when 1v1 is played or selected, with the *Duel* singles section kept.
     Settings' two rows offer it too. This replaces Filter groups' "no Duel (1v1) group entry". The "newer session"
     line links to the group (or Private matches) holding most of the session's matches, so plan review 2's
     per-Duel-playlist rule goes; the tie rule and "offline never" stay.
  2. **Header chip follows the Recap default**: "This session: W–L" counts the Recap default from Settings
     (Classic unless changed), so it matches what Recap shows. It still ignores the page's own picks. When the
     running session has no match under that default, there's no chip, but the button still works.
  3. **Tilt explains its pool**: a line on Tilt reads "Losing runs and game numbers count every match you played,
     LTMs included." The rule itself is unchanged.
  4. **The tag says why**: "not counted in stats" becomes "Limited-time mode", "Tournament (not counted yet)" or
     "Unknown playlist", each with "not counted in stats". Settings (or a help line) lists what counts.
  5. **Hidden-only sessions leave a trace**: Recap's quiet line covers them ("Tonight's 4 matches were all in
     modes that don't count toward stats") and links to that session's match list. That replaces "a hidden-only
     session never gets one".
  6. **Friends met only in hidden modes**: such a friend shows "5 matches together in modes that don't count"
     instead of a bare 0–0.
  7. **Friend link to Recap**: when Recap opens from "Matches with {friend} →" and some of that friend's counted
     or private matches are outside the current pick, one line says so ("Showing Classic: 12 more with {friend} in
     other modes"), pointing at the dropdown.
  8. **Stored settings convert once**: old stored filter values are rewritten on first read after the update:
     `everything`/`ltm` → `classic`, `ranked` → `classic-ranked`, `casual` → `classic-casual`, `extra` → `extra`,
     a hidden playlist id → `classic`, and other ids and `private` stay. Each conversion is logged. Code and URLs
     keep no aliases; an old link still falls back with the bad-filter warning.
  9. **Labels for odd views**: under Extra modes, Contribution reads "Quads only (other modes have no team
     breakdown)", and the headline carries a small "mixed modes" note.
  Kept as is: remarks re-picking once on old sessions, Trends' 20-match gate, Classic always shown, and Friends'
  "Private matches count here" note.

## Open tickets
None. The second plan review (2026-11-28) is folded in, and the map is frozen.

## Not yet specified
None.

## Out of scope
- Season recap's own design: its own map; it uses this rule.
- Tournament stats as a feature (bracket, rounds, tournament wins): a later item if the Stats API supports it.
