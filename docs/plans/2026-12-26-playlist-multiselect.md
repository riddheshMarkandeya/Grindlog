# Playlist multiselect for Recap and Trends

Tier: Substantial

## Context
The playlist dropdown picks one filter, so "2v2 and 3v3 ranked" or "everything tonight" can't be asked for. The user
settled a multiselect in a prototype (commit 02929a2, `prototype/playlist-multiselect`; reference only, never merged).
Recap will open on Everything, which pools team sizes, and 2v2 and 3v3 play very differently (user's data: goals
z 14, shots z 13). So the comparison changes first: each match against your usual at its own team size.

Closes BACKLOG "Per-mode playlist categories vs a mode-matched baseline" except its chance-range sub-item, which stays
open as its own item. Replaces the filter decisions in `docs/plans/2026-11-27-playlist-scope-map.md` (Filter groups,
Stored filters and links, Dropdown edge cases, the "newer session" pick, chip follows the Recap default). That map is
frozen: add one line at its top pointing here.

## Decisions (user, 2026-12-26)
- From the prototype: one fixed list on both pages, multiselect like With; modes not played in the session or period
  dimmed; a mode never played is dimmed, tagged "Never played", not clickable. Recap opens on Everything (private
  included), its own entry: a pick replaces it, the last untick restores it. Picks match any of the modes; paging keeps
  them; no match here under the picks jumps to the newest session that has one. Trends has no Everything, keeps at
  least one mode, saves the last picks, opens on the most-played mode before any save, and notes only a real mix (table in step 2).
  Friends not in the session are dimmed in With and jump to the latest session with them; two friends means both. Both
  playlist settings go.
- A team size with fewer than 10 earlier matches is left out of the comparison, with a short line saying so.
- Extra modes and private matches are compared only with their own kind, at their own size.
- Recap only (with its share card and remarks). Trends tiles keep comparing as now, with the mixing note.
- Honor Duel is its own kind, never pooled with 1v1: its matches are now 3 minutes (the user's word), which moves
  per-match numbers. Casual and ranked 1v1 go together without a note.
- Ranked and casual of one size pool, with no note on either page. Checked: casual 2v2 (110) vs ranked 2v2 (259), no stat past z 1.7. Casual 3v3 has
  only 3 matches, so it can't be checked yet.

## Step 1: compare at each team size
Own commits and review; ships before step 2.

**Groups.** New `src/shared/compare-group.ts`: a match's group is its team size for casual and ranked 1v1, 2v2 and
3v3 ("2v2"), "Honor Duel" for playlist 53, size plus kind for Extra ("Extra 2v2"), and scoreboard sizes for private ("private 2v2"). Uneven private ones read your side
first, so 2v1 and 1v2 are separate groups; with no team of yours a match is never compared. Export the `TEAM_SIZE` lookup
from `playlists.ts`. Private sizes come from the existing `reader.readLobbies([], { guids })` (`sizes`), called for
private guids only, and skipped when there are none.

**Wire.** `sessionDetail` (`src/server/api/pages.ts`, `schemas/responses.ts`) replaces `baseline` with
`comparison: { group, session: Aggregate, baseline: Aggregate }[]`, one entry per group in the session, most matches
first; the filter, With and the 30-day window apply first, as now.

**Method.** In `src/shared/noise.ts`, beside the house functions:
- `stratifiedMeanZ`: difference = Σ wᵢ(session meanᵢ − baseline meanᵢ), wᵢ = the group's share of the session's compared
  n for that stat (matches, or matches with taken); variance = Σ wᵢ² · sdᵢ² · (1/nₛ + 1/n_b); Welch–Satterthwaite df into
  the existing `tToZ`.
- `stratifiedRateZ`: the same weights over decided matches or shots, pooled rate per group, normal scale.
- With one group they return `twoSampleZ` / `twoProportionZ` themselves, so a one-size pick gives today's numbers.
- Gates, in order:
  1. The group has 10 baseline matches (`BASELINE_MIN_N`): the user's rule, and what the line reports.
  2. 10 of the stat's own n in the baseline (matches with taken, decided matches, shots).
  3. At least 1 of that n in the session, or its weight divides by zero.
  4. For a mean, a baseline with spread.
  5. Then the session-side floors on what's left: 5 matches, 10 for a rate.
- Rates clamp k to n per group on both sides (goals can exceed shots). A group at 0% or 100% on both sides stays in: it
  adds no difference and no variance. No variance in any group gives null ("too few"), as now.

**Judging** (`src/web/logic/tiers.ts`, `recap.ts`): `Judged.value`, `avg` and `n` cover the compared matches only, so the
pill's gap is like for like; `n` reads "10 of 12 matches" when some are left out. The big number on a card stays the
whole session's, so in that case the hover sentence also gives the compared value ("2.4 over 10 of 12 matches"). The
sentence says "30-day avg at the same size"; the tile keeps "30-day avg". `comparedBaseline` and `thinBaselineNote` go;
`winJudged`, `shootingJudged` and `meanJudged` keep their present form for Trends and Friends. Per-game heading: "Per
game vs your 30-day average at the same team size".

**The line** (Overview, where the thin-baseline line is): "Not compared: 3 matches at 3v3 (4 in the 30 days before,
10 needed)", groups joined by ";". Nothing when no group has any earlier match, as today.

**Share card**: `stoodLine` uses the compared value. When any match was left out it falls back to the hardest shot,
since the image has no room for the caveat.

**Remarks** (`src/server/remarks/triggers.ts`, `store.ts`): `moodOf` and `demoZs` take `comparison`. Mood is "fresh" when
no group qualifies, fewer than `shortUnder` compared matches are decided, or compared matches are under 75% of the
session's decided ones (new constant `MOOD_MIN_SHARE`). Otherwise 4–0 at 2v2 with 0–6 at an uncompared 3v3 would read
"great", on the share card too. A finished session may re-pick its line once, as after any rule change.

**Logs** answer: which groups were compared, which were left out and with how many earlier matches, and which private
matches had no even size. One `query/comparison` line per session detail; the remark log carries the same groups in
place of `baseMatches` and `baseDecided`.

**Rules** (edit, bump, `bun run rules-diff`, `bun run definitions` after each): `noise_tier` v2, `baseline_30_day` v4,
`stood_out` v3, `recap_rates` v2, `mood_band` v2, `demo_remarks` v2. The method commit bumps `noise_tier` alone; the other
five move together in the wiring commit, since the wire change flips them all at once, and its body says so.

**Noise:** (stat-honesty checklist)
1. Unit and n: matches, decided matches or shots, shown beside each pill. 2. Floors unchanged, now per group too.
3. The house z's, stratified; bar 2.5. 4. Share card's top-3 list unchanged. 5. Wording unchanged, plus "of" in n.
6. You, not your team; forfeits, left and joined matches count as now; private is in under Everything. 7. This is the
mode-mix fix. 8. Not affected. 9. Totals and records stay facts over the whole session. 10. Rules above.

Measured, since it leaves the house method. Read-only on the installed data: 502 played matches, 43 finished sessions,
shuffled within each group, seed 20261226.

| Under Everything | noise flags per session (7 cards) | real flags | matches left out |
|---|---|---|---|
| pooled (today's method) | 0.093 | 0.42 | 13 of 499 |
| team size alone | 0.103 | 0.28 | 33 |
| **own kind apart, with the gates above (chosen)** | **0.074** | 0.16 | 58 |

The chosen row is 400 shuffles, the others 1,000 and without gates 1 and 4. Per test on noise: means 1.2–2.0%, win % 1.0%,
shooting 1.9% (bars: 0.11 a session, 1–2% a test). Under Classic alone: 0.077 a session; demos taken is 2.3%, a little
over the bar (today's method: 1.8%). Win % leaves the mood's "usual" (z 1) on 33% of shuffled sessions, about the 32% z 1
gives by design; that run had no `MOOD_MIN_SHARE`, which only removes bands. Six sessions are partly left out. Repeat with
the real functions once built (throwaway script, not committed) and put the final figures in the `noise_tier` evidence.

**Tests first:** one-group identity; a mixed session whose mix alone used to flag now doesn't; a real shift in one size
still flags; 9 vs 10 earlier matches (9 with 20 shots stays out); no-spread group; a group with no shots or no result in
the session; more goals than shots; demos taken with its own thin group; private 1v1, 2v2, 2v1, 1v2 and no team; Honor
Duel never compared with 1v1, casual and ranked 1v1 pooled; mood
fresh, short, and at 74% and 75% compared; the line's wordings; share card fallback.

## Step 2: the picker
Follow the prototype's layout and wording. Rebuild it properly; don't cherry-pick.

**Filter model** (`src/shared/playlist-filter.ts`, `schemas/params.ts`): `PlaylistFilter = "everything" | { picks }`. A pick
is a mode id, `extra` or `private`, from one `MODES` list (1, 53, 10, 2, 11, 3, 13, extra, private) shared by server and
web. The URL value is the picks in list order, comma-joined, no repeats; left out is `everything`.
- `pickOf(playlistId)` gives a playlist's pick: 12 (retired 3v3) goes with 13; hidden, tournament and offline have none.
- Old links keep working by parsing to picks: `classic`, `classic-ranked`, `classic-casual`, `duel`, and single ids
  (an Extra id opens Extra modes). A hidden or offline id is a bad value and falls back with the present warning.
- Offline matches (none stored) can no longer be picked. They stay in the database.
- `NAMED_FILTERS`, `filterOptions`, `linkPick` and `pageFilter` go. `matchFilter` returns the match's own pick.
- Remarks are stored per filter value, so an old session re-picks once under Everything.

**Picker** (`components/PlaylistFilter.tsx`, built like `TeammateFilter.tsx`, sharing `Select.module.css`): pure
`togglePick(value, pick, page)` in `logic/filter-options.ts` holds the rules. "Never played" comes from `latest`'s
`playlistsPresent`, which ignores filters. A ticked mode is never disabled. Dimmed modes stay clickable and say why to
a screen reader ("not in this session"), since colour alone wouldn't.

**Recap** (`RecapPage.tsx`):
- `sessionDetail` gains `played: { playlistId, friends }[]`, every match of yours in the session whatever the filters.
  A pure `holds(played, filter, teammate)` decides both dimming and stay-or-jump, so mode and friend are judged together
  (the prototype judged them apart). It replaces the detail's `playlistsPresent`.
- With offers every friend from `offeredFriends`. A friend is dimmed when ticking them would show nothing here. With one
  ticked, a friend never on your team alongside them stays greyed with the reason. `latest` gains `friendPairs`, every
  pair ever on your team together: Friends' own pairs need 3 matches over 2 sessions, which would block a valid jump.
- A jump goes to `/recap` with the new filters. If no session fits both, the control just used wins: after a mode pick
  the friend is dropped, after a friend pick the modes go to Everything (carried in navigation state; default: friend
  wins). Logged as `recap/with_reset` or `recap/filter_reset`. `recapReset` stays for a URL opened directly.
- `useSessionDetail` keeps the last detail on screen while either filter changes on the same session, so the list stays
  open for the next tick; Share stays hidden meanwhile.
- The "newer session" line links to Everything: "A newer session (today, 3 matches) has none of these modes". The
  hidden-only and "more with Sam in other modes" lines stay. The server finds newer and hidden-only sessions by whether
  a session has any match with a pick (`pickOf`), in place of `linkPick`.
- `mixedModesNote` and `contributionNote` fire when the only pick is `extra`.

**Header chip**: `/api/sessions/current` counts Everything, matching what Recap opens on.

**Trends** (`TrendsPage.tsx`, `PeriodControls.tsx`):
- New setting `trendsPicks` (picks or null, in `OUTSIDE_SETTINGS`), saved when a mode is ticked, not when a link opens.
  The patch takes the comma-joined value, as `windowParam` does for the window, and `patchQuery` joins it. `everything`
  is rejected there, and `?filter=everything` on Trends is a bad value. A failed save logs and keeps the page's picks.
- With no saved picks and no URL filter, use `mostPlayed` (new on `latest`: the pick with most matches, a tie to the
  newest), holding the period and played-days requests until it lands. If it's null (only limited-time modes played) or
  the request fails, use Ranked 2v2 and log it.
- The mixing note sits under the filters: "Mixing 2v2 and 3v3: per-game numbers move with how much of each you played,
  so trends are less accurate." Its parts are the compare groups of the playlists shown, with private matches as one part
  (their size isn't in the playlist id). One helper in `compare-group.ts`, `mixParts(playlistIds)`, gives them:

  | Shown together | Note |
  |---|---|
  | casual and ranked of one size (1v1, 2v2 or 3v3) | none |
  | two sizes | "Mixing 2v2 and 3v3" |
  | 1v1 and Honor Duel | "Mixing 1v1 and Honor Duel" |
  | 2v2 and Hoops | "Mixing 2v2 and Extra 2v2" |
  | 2v2 and private | "Mixing 2v2 and private matches" |

  The prototype went by size alone, so the third and fourth rows are new. The chart's `teamSizeNote` shrinks to why By
  match has no chance range.
- `rangeShown` uses the same helper: a per-game line gets its range only with one part, and that part isn't private.
  Rates always get theirs, as now. Rule `chance_range` v2.

**Settings**: both playlist rows go, and the help line under them. Stored `recapFilter` and `trendsFilter` rows are
deleted once and logged through the existing `RETIRED` path (its target becomes optional); the pre-v0.1.8 filter
conversion goes with them. `WHAT_COUNTS`, still the tag's tooltip, is reworded to include private matches.

**Rule**: `playlist_filters` v6 (picks, Everything, defaults; the counted set, Friends' set and Tilt's pool unchanged).

**Tests first:** `filterParam` (order, repeats, old values, hidden, offline), `togglePick` on both pages, `holds`,
`friendPairs`, `mostPlayed` (tie, null, failed request), `trendsPicks` through the query string, `mixParts` (every
row of the note table) and `rangeShown` on the same cases, settings retirement, `latest.newer`. About 40 test files mention the old filters or the baseline; change
values, not what they check. Rewrite `playlist-dropdown.spec.ts` and add e2e for: several ticks with the list open, last
untick back to Everything, a jump by mode and by friend, both reset cases, Trends keeping one mode and its saved picks
after a reload, keyboard use.

## Order
1. Copy this plan to `docs/plans/2026-12-26-playlist-multiselect.md`; add the pointer line to the scope map.
2. Step 1: groups and method → wire, judging, line → remarks and share card → re-measure → review → commit when asked.
3. Compact, then step 2: filter model and API → picker and Recap → Trends and settings → review → commit when asked.
   The filter type changes everywhere at once, so the typecheck is red until its consumers are moved.
4. BACKLOG: close the item, keep the chance range on mixed sizes as its own. `PROJECT_INDEX.md` and CHANGELOG lines.

UI work uses `ui-implementation-guidelines`; each step ends with `independent-review-pass`.

## Verification
- `bun run check` and `bun run e2e` after each step; `bun run rules-diff` should move no stored match (all read rules).
- On a copy of the installed data (made as the prototype script did, port 49101), in Chrome: a mixed 2v2/3v3 session
  shows the line and "n of m"; its 2v2-only pick gives the same numbers as today's; a session with private matches; every
  picker rule above; an old `?filter=classic` link; Trends first open, then after a reload.
- Fire once and read the log: a left-out group, a settings row retired, a failed picks save.

## Results: step 1 (2026-12-26)
- Built as planned. The gates and per-group aggregates are in `src/shared/comparison.ts`, beside `compare-group.ts`.
- Re-measured with the built functions (1,000 shuffles, the same seed and data): Everything 0.074 noise flags per session, 0.16
  real, 58 of 499 matches left out, 6 sessions partly. Per test on noise: means 1.2–2.1%, win % 1.2%, shooting 1.9%.
  Classic: 0.075. Mood outside usual on 33% (with `MOOD_MIN_SHARE`). Demos taken, at 2.05%, is a hair over the 1–2% bar.
- One-size picks (11, 2 and 13) give the old functions' tier, z, value and n on every session: 657 comparisons, 0 differences.
- `rules-diff` moves no stored match.
- A private match with no team of yours has no group and no place in the "Not compared" line; it's only logged (`noGroup`).

- Checked in Chrome on a copy of the installed data: a mixed session, one with 13 of 14 matches not compared, and two private
  ones. The `query/comparison` line shows the left-out group and its earlier count.
- Unit tests, typecheck and e2e pass. Lint passes apart from the built files in the git-ignored `.dev-data/prototype-playlist-wipeme`.

- After the build, the user kept the mood's 75% and gave the share card the same bar in place of "any match left out": the
  mood line is meant to be funny and the card flashy, so some error there is fine. One constant, `COMPARED_MIN_SHARE` in
  `comparison.ts`, replaces `MOOD_MIN_SHARE`.

## Results: step 2 (2026-12-26)
- Built as planned. Rules: `playlist_filters` v6, `chance_range` v2; `rules-diff` moves no stored match.
- Found while testing: a second tick made before the page's crossfade had swapped started from the old filters and
  dropped the first (1 in 16 fast keyboard runs; With had it before this step too). Both lists now show a tick at once
  (`components/useTicks.ts`), with an e2e test for each that stalls the crossfade.
- A pick that leaves another ticked mode with matches here stays on the session (picks match any), so ticking a dimmed
  mode jumps only when nothing else ticked is in it.
- Closed with it: the BACKLOG Watch item on a stale header chip after saving the Recap default, a setting that's gone.
- Checked in Chrome on a copy of the installed data: Recap on Everything, dimming, several ticks, an old
  `?filter=classic` link, a jump by friend, Trends on the most played mode, its note, and the saved picks after a reload.
  "Never played" doesn't occur in that data; e2e covers it. Logs read: `settings/retired` for a stored `recapFilter`
  there, `trends/picks_save_failed` in e2e.
- After the review's fixes: unit tests (2,747 passed, 1 skipped), e2e (227), typecheck and lint pass; `rules-diff` moves
  no stored match.

## Review log
**Step 1, round 1** (2026-12-26): code-review high, arch-reviewer (Opus), security-reviewer (no findings), simplify.
- [Deferred → BACKLOG] A private match with a substitute counts both players, so a 2v2 reads 3v2 (code-review). No stored
  match has one, and the suggested fix (players present at the end) misreads three real ones. Watch list.
- [Fixed] On a partly compared session the visible note gave only "30-day avg (2)" and "12 of 20 matches", so a pill could
  say higher beside a big number under the average; the note now gives the compared value too (code-review).
- [Fixed] A first session at one size, with earlier matches only at others, said nothing (code-review). The line now
  stays away only when the 30 days before had no match under the filters: new `matchesBefore` on the wire. This is what
  the plan's "as today" meant.
- [Fixed] The remark log couldn't explain a fresh mood: `groupCounts` now has decided matches on both sides (arch).
- [Fixed] `query/comparison` logs the teammate filter, and names the matches with no group (arch).
- [Fixed] `recap_rates` lists `BASELINE_MIN_N`; `baseline_30_day` says when the line stays away (arch).
- [Fixed] `Sizes` duplicated `LobbyMatch["sizes"]` (arch).
- [Verified, no fix needed] `notComparedNote` tells "at" from "in" by the group's name (arch): one use; step 2 puts a helper
  in `compare-group.ts` if `mixParts` needs it.
- [Fixed] Simplify: one `Judged` builder in `tiers.ts`; the floor (`need`) travels with the comparison; the baseline floor,
  a rate's n and decided matches each have one definition; Honor Duel's name comes from `playlists.ts`.
- [Verified, no fix needed] Simplify: the one-group shortcuts in `noise.ts` stay (they give exactly the plain z, which the
  plan asks for), its two sums stay (it imports nothing from `aggregate.ts`), and `like` stays a string.

**Step 1, round 2** (2026-12-26, delta only): correctness-reviewer, arch-reviewer (Sonnet), security-reviewer. No findings but
one comment to re-wrap [Fixed]. One-size identity again: 657 comparisons, 0 differences. Review closed.

**Step 2, round 1** (2026-12-26): code-review high, arch-reviewer (Opus), security-reviewer (no findings), simplify.
- [Fixed] On Trends a tick's own save could drop the tick, so a quick second one lost the first (code-review, arch). And Back
  after a first tick showed the picks just saved, not what Trends had opened on (both). One cause: a URL without modes read
  the saved picks live. Trends now writes its opening modes into the URL, as Recap does. Both failed in e2e before the fix.
- [Fixed] With a teammate filter, "has none of these modes" could be said of a session that has them, without that friend
  (code-review). It then says "has no match under both filters".
- [Fixed] The index's "more with Sam in other modes" line could no longer show, since the reset always redirects first; it
  and `latest.withElsewhere` are gone (arch). The session page keeps its line.
- [Fixed] No test for Trends falling back to Ranked 2v2 on a failed request (arch); added.
- [Fixed] `playlist_filters` names that fallback; the scope map's index entry says its filters were replaced; two comments, a
  misleading name, one list formatter defined twice, a squeezed import (arch).
- [Verified, no fix needed] `stat-honesty` item 7 still says "under Classic" (arch): outside this diff.
- [Fixed] Simplify: one `toggledKey` and one `NOT_HERE` for both dropdowns; Trends uses `useEverPlayed`; `elsewhere` inlined;
  Recap's `resetByFilter` removed, as a pick no longer lands on a session that resets the friend.
- [Deferred → BACKLOG] Simplify: every control should start from the router's live location, not only the dropdowns through
  `useTicks`. Two different controls within one crossfade would be needed to lose a change. Watch list.
- [Verified, no fix needed] Simplify: a one-state `useTicks` would show a stale tick after Back, as "everything" is one string;
  Recap's read of `/api/friends` takes 16 ms at 514 matches, about a session's own 13 ms; the notes' re-filtering while new
  picks load, `OpenOn`, `PRIVATE_PART` and three one-line tidies stay.

**Step 2, round 2** (2026-12-26, delta only): correctness-reviewer, arch-reviewer (Sonnet), security-reviewer (no findings).
- [Fixed] The new e2e test for the lost tick on Trends couldn't fail in a full-file run: an earlier test had saved the same
  picks, so the save changed nothing (correctness). It now saves new ones; run in file order it fails on the old page and
  passes on the new one.
- [Verified, no fix needed] When the most played mode can't be fetched, Ranked 2v2 goes into the URL, so a reload keeps it
  (correctness). The Trends tab opens afresh, and the request is retried before the fallback.
- [Fixed] One comment and the test counts above (arch).

**Step 2, round 3** (2026-12-26, that test and comment): correctness-reviewer. One nit [Fixed]: the test now requires the save to
succeed. Review closed.

## Plan review
Independent review (plan-reviewer, 2026-12-26): the approach fits, no simpler one found. All 12 findings folded in:
the 10-match gate ahead of the shots gate (high; re-measured), empty session groups, clamping and no-variance rates, the
mood on a partly compared session, the mixing note by size, unthresholded friend pairs, Trends' fallback mode, saving
picks as a query value, the compared value in the hover, 2v1 vs 1v2, what replaces `linkPick`, one-group identity.

After the review, the user split Honor Duel from 1v1. The measured figures stand: the data has 4 duels in all, under the
10-match gate either way.

Chosen by Claude, for the user to check: the note on 2v2 with Extra modes of the same size, the mood's 75% share, the share card's fallback to the hardest shot, which filter
gives way when no session fits both, and the "newer session" line opening Everything.
