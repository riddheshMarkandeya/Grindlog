# Season recap WP2: fact cards

Tier: Substantial

## Context

BACKLOG "Next up" step 6 builds the season recap from the frozen map `docs/plans/2026-12-12-season-recap-map.md` in
five work packages. WP1 (`docs/plans/2026-12-14-season-recap-wp1-core.md`, commit `858e385`) built the state, the
counted matches, Season in numbers and `GET /api/recap/:id`. WP2 adds the data for the **fact cards** to a `ready`
recap: Teammates, Best night, Streaks, Comebacks, Close games, New records, each with its gate, plus the registry rules.
No UI (WP4) and no claim lines (WP3: with-vs-without, overtime, previous season).

Binding (map "Card list", "Unseen card states", "Build rules"): fixed order and gates: Teammates (top friend ≥ 10
matches; top friend, then the others, then the solo share), Best night (busiest day ≥ 5; best session ≥ 5, by matches
played), Streaks (win run, card only if ≥ 3; losing run as a note), Comebacks (≥ 1; leads-held line needs ≥ 10 leads;
the biggest comeback with its score; "trailed by 2 or more"), Close games (≥ 5), New records (single-occasion bests
only: busiest day, longest win run, biggest comeback deficit; beats **all** earlier tracked data, strictly; "earlier" =
counted matches before the season's `range.from`; needs earlier data plus ≥ 1 record). Comebacks and Close games on
`clutchStats`, Streaks on `streaks()`'s definition. A gated card drops out (no filler). Every gate and definition is a
registry stat rule.

**User decision this session (2026-12-14): no firsts.** The map's "firsts as a line under New records" and "Firsts
since tracking began" are dropped ("they don't feel that interesting"). New records is records only. Recorded here and
in the commit body and BACKLOG; the frozen map is not edited (it says later changes go in the WP plans).
**Also (user, plan review):** New records needs a previous season with a recap (≥ 30 counted matches), not just any
earlier match. **Close games** uses clutch's one-goal set (see below), a small narrowing of the map's wording.

## Step 0

`git status` clean at start. Save this plan as `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`, add it to
PROJECT_INDEX "Plans", and reword the BACKLOG WP2 item (firsts dropped, user 2026-12-14).

## Design

### Pure card builders (`src/shared/recap-cards.ts`, new; `shared/recap.ts` stays the state + numbers module)

`recapCards(input) → { cards: RecapCards; gated: GatedCard[]; clutchSkipped: { season: number; earlier: number } }`.
`RecapCards` has one key per card, `null` when gated; `gated` lists `{ card, reason, value }` for the log.

Input (the server gathers it, the function does no I/O): `counted: Played[]` (season, start order), `goals: Goal[]`
for them, `sessions: { guids: string[] }[]`, `friends: Friend[]` (id, name), `earlier: Played[]` (counted, before
`range.from`), `earlierGoals`, and `seasonOf(ms) → { id, name } | null` for a record's old occasion.

- **Teammates**: per friend id, counted matches with that id in `m.friends`: matches (no-results included, as
  everywhere in the recap), wins, losses. Top = most matches, tie → name, then id; `others` in the same order. Gate:
  top's matches ≥ `TOP_FRIEND_MIN` (10). Card: `{ top, others: [every other friend with ≥ 1 match], solo: { matches,
  of } }` where solo = counted matches passing `withTeammate(m.friends, "solo")` (`teammate-filter.ts`) and `of` =
  counted n (a share, a fact).
  Names from `reader.readFriends()` (nickname, else last seen name, else id); a friend removed from the list is not
  in `m.friends` (computed at read), the same as Trends.
- **Best night**: busiest day = most counted matches on one `dayOf` day, tie → earlier day:
  `{ day, matches, wins, losses, playedMs (clamped as in seasonNumbers), goals (your goals) }`. Gate: matches ≥
  `BUSIEST_DAY_MIN` (5). Best session (a line, its own gate `BEST_SESSION_MIN` 5): the session (cut by
  `cutSessions` over all recorded matches and breaks, as `pages.index()` does) with most counted matches of this
  season, tie → earlier: `{ startedAt, matches, wins, losses }`, where `startedAt` is the session's **first counted
  match of this season** (a session can open on a spectated, private or previous-season match); null under 5. If the
  busiest day fails, the card is gated whatever the session.
- **Streaks**: `streaks()` (`src/shared/aggregate.ts:129`) over the season's counted matches (no-result skipped, not a
  break). Extend `streaks()` to also return `bestWinEndedAt` (start time of the best win run's last match; the first
  run to reach the best length) so New records can date it, keeping one definition. `aggregate()` (`:222`) spreads
  `...streaks(played)` today: change it to pick `bestWinStreak`, `bestLossStreak`, `endedOn` explicitly so the new
  field never leaks into Trends/session/friend aggregates (test: aggregate's keys unchanged). Gate: best win ≥
  `WIN_RUN_MIN` (3). Card: `{ win, winEndedAt, loss }`.
- **Comebacks**: `clutchStats(counted, goals)` (`src/shared/clutch.ts:262`). Null (no match counts for clutch) →
  Comebacks and Close games gated, reason `no_clutch`. Gate: `comebacks.n ≥ COMEBACK_MIN` (1). Card: `{ n, of,
  leadsHeld: { n, of } | null (null under LEADS_HELD_MIN 10 leads), biggest: { startedAt, by, at, score } }` straight
  from `stats.best` (`ClutchRef`; `score` is already the final score yours first, tie → newer, clutch's own).
- **Close games**: the same `clutchStats` call. The set is clutch's `oneGoal` (final score one apart, overtime ones
  included); overtime = `oneGoal − oneGoalNoOt`, so it is always a subset of the card's matches. Gate: `oneGoal.w +
  oneGoal.l ≥ CLOSE_MIN` (5). Card: `{ matches, wins, losses, overtime: { wins, losses } }`. This narrows the map's
  "one-goal or overtime": the only overtime matches it leaves out end tied (left or forfeited in overtime), which
  aren't "decided by one goal" (the card's kicker). Test: an overtime match left at a tie counts in neither.
- **New records**: gate first on a **previous season with a recap** (user, 2026-12-14): some season before this one
  has ≥ `RECAP_FLOOR` counted matches in `earlier` (matches grouped by `seasonOf`; matches before the first season
  belong to none). Reason `no_earlier_recap`. Then three candidates, each the season's best against the same measure
  over **all** `earlier` (same helpers: busiest day, `streaks()`, `clutchStats` over `earlier` + `earlierGoals`),
  kept only when strictly greater: `{ kind: "busiest_day" | "win_run" | "comeback", value, at, was: { value, at,
  season } }`. Win runs in `earlier` are cut at season boundaries (`streaks()` per season, max taken), the same as the
  season's own run, so a run is never longer just for spanning two seasons. Gate: ≥ 1 record (reason `none_beaten`).
  A measure with no earlier occasion (no earlier comeback, or `clutchStats(earlier)` null) gives no record: "beats"
  needs something beaten. Wording stays "new record", never "better" (WP4).

Constants (`TOP_FRIEND_MIN`, `BUSIEST_DAY_MIN`, `BEST_SESSION_MIN`, `WIN_RUN_MIN`, `COMEBACK_MIN`, `LEADS_HELD_MIN`,
`CLOSE_MIN`) live in `recap-cards.ts` and are pinned by the registry.

### Server (`src/server/api/recap.ts`)

On a `ready` `get` only (never on `latest()`'s count-only path):
- `earlier = reader.readMyMatches({ to: range.from })` filtered to played + `isCounted` (same account scoping as
  `periodRows`); `range.from` null → `[]`.
- `trackingStartDay` now reads `earlier[0]` (else the season's first) instead of scanning `readResults()`: same
  definition, one fewer read; WP1's coverage tests guard it.
- `reader.readGoals` for `counted` and for `earlier` (`match_goals` rows are kept when raw events thin, so old seasons
  still have them).
- Sessions: `cutSessions(reader.readResults(), reader.readBreaks())`.
- `seasonOf`: the season whose `periodRange` contains the time (seasons from `readSeasons()`, already read).
- Response: `ready` gains `cards` (`src/shared/schemas/responses.ts`, each card schema nullable).

### Registry (`src/server/rules/registry.ts`, area `queries`, applied `read`, v1, refs map + this plan)

Six rules, added one at a time (`bun run rules-diff`, expect no change; `bun run definitions`):
`season_recap_teammates` (TOP_FRIEND_MIN, the solo definition, top tie), `season_recap_best_night` (BUSIEST_DAY_MIN,
BEST_SESSION_MIN, by matches played, ties), `season_recap_streaks` (WIN_RUN_MIN, no-result skipped),
`season_recap_comebacks` (COMEBACK_MIN, LEADS_HELD_MIN, on clutch's swing), `season_recap_close_games` (CLOSE_MIN, on
clutch's one-goal set, overtime as its subset, tied overtime matches out), `season_recap_records` (the three
measures, strictly greater than all earlier counted matches, earlier win runs cut per season, needs a previous
season with ≥ RECAP_FLOOR counted matches; no firsts, user 2026-12-14). `RECAP_RULES` in `api/recap.ts` gains these
six plus `clutch_goal_order`, `clutch_one_goal`, `clutch_playlists`, `streaks` and `session_cut` (ids checked in
`registry.ts`).

### Logging (category `recap`, existing `recap` event)

Questions: which cards showed and why each gated one didn't (which gate, its value); how many matches clutch skipped
(goal order not adding up) in the season and in the earlier data; what the records compared against.
- `cards: { kept: [...], gated: [{ card, reason, value }] }` filled for real; `clutchSkipped: { season, earlier }`;
  `earlier: n` (earlier counted matches); `records: [kind…]`; `rules` widened as above.

## Noise (stat-honesty checklist)

1. Unit and n: every card is a count over the season's counted matches; each line carries its n (matches together,
   matches on the day/session, "of" for comebacks, leads held and solo).
2. Floor: the gates above (each a registry rule); New records needs a previous season past the recap floor, so a
   thin history can't make filler records. No rates are sent; WP4 shows W–L, not win %.
3. Comparison: none against a baseline. A record is "more than every earlier occasion" (a fact: a max beats a max),
   worded "new record", never "better"; longer seasons make records likelier, which the wording doesn't deny.
   With-vs-without and overtime are WP3 claims.
4. Many stats scanned: none (no claims).
5. Wording: facts only; no tiers, arrows or colour beyond W/L on results.
6. Scope: counted set (Classic + Duel + Extra), private/offline/hidden/spectated out; clutch's own exclusions
   (no result, no team, goal order not adding up: logged).
7. Mode mix: no rate, so none.
8. Session length: busiest day and best session are "most matches", a count, not a "played well" claim.
9. Facts vs claims: all facts.
10. Registry: six rules. House method only (no new test or threshold of significance), so no permutation run.

## Implementation order (TDD: each test written and seen red first)

1. Step 0.
2. `streaks()` `bestWinEndedAt` (test in `aggregate.test.ts`; existing tests green).
3. Registry rules one at a time as each card lands (rules-diff, definitions).
4. `recap-cards.ts` + `recap-cards.test.ts`, card by card: each gate at its boundary (9/10, 4/5, 2/3, 0/1, 9/10 leads,
   4/5); ties (top friend by name then id, busiest day earlier, best session earlier); solo with no friends at all; a
   friend only on the other team not counted; best session across two days counting only this season's counted
   matches, its `startedAt` the first counted one when the session opens on a spectated/private match; a no-result
   inside a win run; `clutchStats` null → Comebacks and Close games gated `no_clutch`; an overtime match left at a tie
   in neither close count; New records: earlier season at 29 counted → gated `no_earlier_recap`, at 30 → checked;
   equal → no record; greater → record with `was` and its season; a measure with no earlier occasion (incl.
   `clutchStats(earlier)` null) → no record; a win run spanning the season boundary in `earlier` counted per season.
5. `api/recap.ts` + schema; `recap.test.ts` on real storage: a ready season returns every card; earlier data from a
   previous season gives a record; a private match before the season doesn't count as earlier; logs carry kept/gated,
   reasons, `clutchSkipped`, `earlier`; `latest()` still reads no goals (count-only path).
6. `api.test.ts`: the `ready` shape parses with `cards`.
7. `bun run check`, `bun run e2e`.

Compact offer after step 5 is green.

## Verification

- `bun run check`, `bun run e2e`.
- Real data, read-only: a `VACUUM INTO` copy of the dev `tracker.db` with S25 set to 14 Dec, throwaway script in
  `%TEMP%`, `now` = 17 Dec 05:00. Expect S24 near the research figures: top friend 254 (126–127), others 98 and 93,
  solo ≈ 69–71 of 433; busiest day 46 on Sat 15 Nov (24–22); best session 19 (13–6); win run 8, losing 11; 14
  comebacks of 168, leads held 150 of 176, biggest 4 down; close 192 (87–105), overtime 23–45; New records gated
  `no_earlier`. Then, in the same copy only, add a season starting 15 Nov: the later part must show New records
  against 19 Oct–14 Nov data (that part must pass 30 counted matches, else it shows `no_earlier_recap`; or
  `none_beaten`), with sensible `was` values. Record aggregates only in Results.
- Read the `recap` log line once.

## Documentation on finish

Commit body (firsts dropped, user 2026-12-14; close games on clutch's one-goal set); PROJECT_INDEX line for
`shared/recap-cards.ts`; BACKLOG WP2 ticked; plan Results and Review log. No ADR (within the map; the firsts drop is a
scope cut recorded here).

## Plan review

`plan-reviewer` (opus), 2026-12-14. All folded in:
1. Clutch's one-goal set isn't "one-goal or overtime" (a tied overtime leave) → one-goal set only, overtime as
   `oneGoal − oneGoalNoOt`, narrowing recorded in the rule; test added.
2. Extending `streaks()` would leak into every aggregate via the spread → `aggregate()` picks its three fields; keys
   test.
3. New records had no floor on earlier data → user chose "a previous season with a recap" (≥ 30 counted); boundary
   test.
4. `clutchStats` null unhandled → `no_clutch` gate reason; no earlier occasion → no record; tests.
5. Win runs in earlier data could span seasons → cut per season.
6. `final` re-read off `counted` → `ClutchRef.score` is already the final score, yours first.
7. Teammates tie said "as `duo()`" but differs → own rule (matches, name, id), `others` order, no-results counted,
   `withTeammate(…, "solo")` reused.
8. Vague rule ids → `clutch_goal_order`, `clutch_one_goal`, `clutch_playlists`, `streaks`, `session_cut`.
9. Best session `startedAt` could be an uncounted match → the first counted one; tested.

## Results

Built 2026-12-14.

- `streaks()` returns `bestWinEndedAt` (the first run to reach the best length); `aggregate()` picks its three streak
  fields, so the new one never reaches an aggregate (keys test).
- `shared/recap-cards.ts`: `recapCards(input)` → `{ cards, gated, clutchSkipped }`, the seven gate constants.
  `shared/recap.ts` gained `playedTime` (the clamped duration sum), shared by Season in numbers and Best night.
  `newRecords` is the array of records or null; `NewRecord.at` is the day's first match, the run's last match or the
  comeback match, `was.season` the season of the old occasion (null before the first season).
- Gate reasons: `below_min`, `no_clutch`, `no_earlier_recap` (value: the largest earlier season's counted matches),
  `none_beaten`.
- `api/recap.ts`: on a ready `get` only: earlier counted matches (`readMyMatches({ to: range.from })`, played and
  counted), goals for both, sessions over all results and breaks, friends, `seasonOf` from the season ranges.
  `trackingStartDay` now reads the earliest earlier match (one read fewer). `RECAP_RULES` widened to 17.
  The `recap` log gains `cards.kept/gated` for real, `clutchSkipped`, `earlier`, `records`.
- Registry: six rules, each added alone with `bun run rules-diff` "no change"; `bun run definitions` (99 rules).
- Tests: `aggregate.test.ts` (+2), `recap-cards.test.ts` (20), `server/api/recap.test.ts` (+3, log line and banner
  test extended: `latest()` reads no goals), `api.test.ts` (ready shape with `cards`).
- `bun run check`: 2605 passed, 1 skipped; lint and typecheck clean. `bun run e2e`: 189 passed.

Real data, read-only (a `VACUUM INTO` copy of the dev `tracker.db`, S25 set to 14 Dec in the copy, `now` 17 Dec
05:00, throwaway script in `%TEMP%`), S24, 433 counted:

- Teammates: top 254 (126–127), others 99 (47–51) and 94 (46–47), solo 71 of 433. The research's 98 and 93 were
  decided matches; the card counts no-results too, as the plan says.
- Best night: busiest day Sun 1 Nov, 46 (24–22), about 5.6 h, 57 goals (the plan's "Sat 15 Nov" was a mislabel;
  15 Nov had 13). Best session 21 (11–10) from 19 Nov 23:13; the research's 19 (13–6) is 1 Nov's session, third by
  matches played after 21 and 20 (26 Nov).
- Streaks: win 8, losing 11. Comebacks 14 of 168, leads held 150 of 176, biggest from 1–5 to 7–6 (4 down). Close
  games 192 (87–105), overtime 23–45. New records gated `no_earlier_recap` (value 0). `clutchSkipped` 0 / 0.
- A season split at 15 Nov (copy only): 164 counted, 269 earlier; New records `none_beaten` (busiest 25 vs 46).
- Split at 1 Nov: 315 counted, 118 earlier; records busiest day 46 (was 35, 30 Oct, S24) and win run 8 (was 5,
  S24); no comeback record (the 4-down one is in October).
- The `recap` log line read once: kept `numbers, teammates, bestNight, streaks, comebacks, closeGames`, gated
  `[{ newRecords, no_earlier_recap, 0 }]`, `clutchSkipped { season: 0, earlier: 0 }`, `earlier: 0`, `records: []`,
  17 rule versions.

## Review log

Tier at review: Substantial (design tier; 229 non-test lines). Snapshot `4e342bb`.

### Round 1: /code-review high, arch-reviewer (opus), security-reviewer, /simplify

- code-review (important): a record could be under its own card's minimum (a 2-win run as a "new record" while
  Streaks is gated). [Fixed] a record is only set for a card that shows; rule text updated; test.
  arch-reviewer raised the same as a question; same fix.
- code-review (nit): the best-session and leads-held lines dropped out with nothing in the log. [Fixed] they are
  gated entries (`bestNight.bestSession`, `comebacks.leadsHeld`) through the same `gate`; tests.
- code-review (nit): earlier goals and the earlier clutch pass ran even when New records was gated `no_earlier_recap`.
  [Fixed] `earlierGoals` is a thunk read only past the floor; `clutchSkipped.earlier` is null when not read; test.
- arch (nit): `earlierThan` repeated the played/counted filter. [Fixed] `pages.playedBetween` (the existing `mine`)
  plus one `countedOf` for the season and the earlier set.
- arch (nit): the log's records were bare kinds typed `string[]`. [Fixed] `{ kind, value, was, season }`.
- arch (nit): the aggregate keys test only checked one key. [Fixed] it pins the streak keys.
- arch (nit): a passed gate whose build returns undefined drops out of the log. [Verified, no fix needed] the
  invariant holds (top friend at ≥ 10, busiest day at ≥ 5, `bestWinEndedAt` at a run ≥ 3, `clutch.best` with ≥ 1
  comeback); the comment states it, and no handling for impossible states.
- security: none.
- /simplify applied: one `longest()` for busiest day and best session; `gate` also gates sub-lines; `noClutch`
  replaces the mutable pair; New records in its own `newRecordsOf` (no tri-state `undefined`); `sum()` reused; the
  server's log is one `RecapLog` value (`readyRecap`, `NOT_READY_LOG`). Skipped: `pickStreaks` (plan decision, kept
  with its test), the double `RECAP_FLOOR` pin (registry's existing pattern), moving `seasonFinder` to periods.ts
  and a shared `bestOccasions` (no second caller), exporting one W–L tally for four modules (outside the diff),
  caching a finished recap (not polled).
- After fixes: `bun run check` 2606 passed, 1 skipped; lint and typecheck clean.

### Round 2 (full: the fixes touched `pages.ts`): /code-review high, arch-reviewer (sonnet), security-reviewer

- code-review (nit): with every card gated, New records still read the earlier goals. [Fixed] early `none_beaten`
  before the read; test counts 0 reads.
- code-review (nit): `readMyMatches` for the earlier set is heavier than WP1's `readResults` scan. [Verified, no fix
  needed] the comeback record needs full rows for `clutchStats`; the real-data run (269 earlier) was instant, and the
  efficiency pass judged it negligible at a few thousand matches.
- code-review (nit): the busiest day's clamped durations weren't logged. [Fixed] `busiestDayClamped` in the result
  and the `recap` log; tests.
- code-review (nit): the name tie-break's `localeCompare` takes the default locale. [Verified, no fix needed] the
  repo's convention (`pages.ts`, `read.ts`, `triggers.ts`); the id tie-break makes the order total on one machine.
- arch (nit): indirect `clutchSkipped` type. [Fixed] exported `ClutchSkipped`.
- arch (nit): `readyRecap` took five params. [Fixed] takes the `SeasonState`.
- arch (nit): shared `NOT_READY_LOG` arrays could be mutated by a sink. [Verified, no fix needed] the logger
  serialises and never mutates.
- arch (nit): inline non-ready body in a ternary. [Verified, no fix needed] style call.
- security: none.
- After fixes: `bun run check` 2606 passed, 1 skipped.

### Round 3 (delta): correctness-reviewer, arch-reviewer (sonnet), security-reviewer

- arch (nit): `readyRecap` takes the narrowed `status` beside the `SeasonState` that carries it. [Verified, no fix
  needed] the narrowed param is what types the ready body's spread.
- correctness, security: none. Review done.
