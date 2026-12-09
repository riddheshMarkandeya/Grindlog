# Demo stats (BACKLOG "Next up" step 3)

Tier: Substantial

Why Substantial rather than the backlog's Standard tag: a new stored rule and table, a real storage fork
(per-event table vs per-player columns), and ~500+ lines across recorder, read path, three pages and remarks.
Too big for one sitting, so it's split into three ordered work packages. Each WP gets TDD, `bun run check`,
`bun run e2e` where web/server changed, its own `independent-review-pass`, and its own commit (when the user asks).
Step 0 on approval: copy this plan to `docs/plans/2026-12-07-demo-stats.md`.

## Context

The `Demolish` statfeed names the attacker (`MainTarget`) and the victim (`SecondaryTarget`). Today only
demos given are recorded (scoreboard `match_players.demos`; the statfeed count in `match_player_statfeed`).
The victim is ignored (`summary.ts:264` and `play.ts:491` read MainTarget only), so the `demoed_a_lot`
remark is inert (`src/server/remarks/copy.ts:269-277`), and nothing has a demo clock. The user wants:
demos taken, given and the net on Recap and Trends; a Demos row in Contribution; two "near, not
necessarily the cause" counts; and a revenge remark. Closes BACKLOG item "Demo stats" (line 137) and the
trigger item "deciding to record demos taken" (line 360).

## Prototype: choosing N (done, read-only, recorded here)

A read-only measurement over the real install (`%LOCALAPPDATA%\Grindlog`, raw.db + tracker.db, 455
matches) answered the question, so no throwaway file or branch was made. Method: events in seq order;
the clock is the last `ClockUpdatedSeconds`; a goal is the live `GoalScored` (the replay repeats it, so
copies after `GoalReplayStart` until `RoundStarted` were skipped); "before a goal" means the same stretch
(between kickoff and that goal).

| N | your demo → your team's goal | you demoed → concede |
|---|---|---|
| 3 s | 3 / 142 (2.1%) | 12 / 201 (6.0%) |
| 5 s | 3 / 142 (2.1%) | 20 / 201 (10.0%) |
| 10 s | 9 / 142 (6.3%) | 32 / 201 (15.9%) |
| 15 s | 11 / 142 (7.7%) | 41 / 201 (20.4%) |

Other findings:
- The median gap from a demo to the stretch's goal is 27 s, so neither count gets close to "nearly every
  demo".
- 45 demos came between a goal and the next kickoff. They count in the totals but never as "before a goal".
- 2 demos had no clock reading yet (kickoff).
- Name+team matched exactly one `match_players` row for all 1049 attackers and victims: 0 unresolved, 0
  ambiguous. Every real Demolish and every fixture has a `SecondaryTarget`.
- Revenge (B demos A after A demoed B), across all players: 9 pairs fall in the same clock second with
  adjacent seq. Those are mutual trades from one head-on hit, not revenge. The rest are spread over
  5–30 s. Yours: 2–3 in 455 matches.

**User decisions (2026-12-07):**
- **N = 5 s, keep both counts, show them on Trends only.** Per session they'd nearly always be 0.
- **Revenge window up to 30 s, rare tier.** Same-instant trades are excluded with a 3 s minimum gap,
  since respawn takes about 3 s.
- **Display:** Recap gets a "Demos taken" per-game card where up reads as bad, and the Demos card's note
  shows the net per game. Trends gets "Demos / game" and "Demos taken / game" metrics, with the net in the
  tile note.
- **Contribution's Demos row** (share of your team's demos given) shows on both Recap and Friends, since
  they share `Contribution.tsx` and `carryOf` (`src/shared/friend-stats.ts:138`).

## Approach

Store every demo as a row (`match_demos`), with both keys, the clock, whether it happened in play, and how
many goals came before it. Decide everything else at read time, the way `clutch.ts` works from
`match_goals` clocks. This keeps N and the revenge window changeable without a recompute, and the planned
"Later: demos between you and a friend" needs exactly these pairs. Rejected: per-player columns for the
near counts, which would bake N in at record time and couldn't support pairs.

### WP1: Record demos (recorder, storage, rule)

- `src/server/recorder/summary.ts:264-277`: for `Demolish`, an unresolved or missing `SecondaryTarget`
  also bumps `facts.unresolvedStatfeed`, so the `statfeed_resolved` check (`checks.ts:118`) really covers
  victims. `resolveRef` alone wouldn't do this: it feeds `touches_resolved` and returns null without
  counting a non-object ref (`play.ts:213,220`).
  - This changes the statfeed summary, so bump the version of the rule whose text covers
    `unresolvedStatfeed`/`statfeed_resolved`, and update its text.
  - List `statfeed_resolved` in `demo_events`' `checks`.
  - A missing `SecondaryTarget` has never been seen, so add a BACKLOG Watch item: the match is flagged
    and kept, and the handling is fitted when a real one appears.
- `src/server/recorder/play.ts`:
  - In the `StatfeedEvent` handler, `Demolish` resolves both targets with `resolve` (not `resolveRef`, so
    `touches_resolved` stays about touches).
  - It pushes `play.demos: { attackerKey, victimKey, clock, inPlay: phase === "play", goalsBefore }` only
    when both keys resolve. Rows are therefore never null-keyed, and an unresolved demo is already flagged
    by the summary.
  - `goalsBefore = play.goals.length + (pendingGoal ? 1 : 0)`: settled goals, so it lines up with
    `match_goals.idx` even after a dropped goal (`play.ts:417-420`).
  - It skips after `Win`/`ended`, like `recordMoment`.
  - Generalise `clockBeforeFirstTick` to fill demo clocks too (the 2 real no-clock demos). The no-clock
    count is taken from the stored demos for the summary log line (round-1 simplify dropped the fact).
- Migration (`src/server/db/migrations.ts`, next tracker migration):
  - Table `match_demos(match_guid, idx, attacker_key, victim_key, clock_seconds, clock_overtime, in_play,
    goals_before, PRIMARY KEY(match_guid, idx))`.
  - Column `match_players.demos_taken INTEGER`, null until recompute. Not every match will get it:
    - recompute skips trimmed, open and lobby-held matches (`recompute.ts:68-82`);
    - an extras failure writes all nulls (`record.ts:71`);
    - dev builds never auto-recompute.

    So the read side treats it as a nullable extra (WP2).
  - Thinning keeps Name/Shortcut/TeamNum (`thin.ts:15`), and clock and phase come from events that are
    never thinned, so the rule isn't dense.
  - A new recorded rule changes `RECORDED_RULE_VERSIONS`, so retention re-decides every past-window match
    (`registry.ts:148`). That's expected; say so in the commit body.
- `src/server/records/save.ts`:
  - Add `match_demos` to `deleteRows` (`save.ts:65-71`; there are no FK cascades). Without it a re-save
    hits a PK violation, and ignored-playlist removal leaves orphans.
- `src/server/records/rules-diff.ts`:
  - Add `match_demos` to `TABLES` (`rules-diff.ts:18-24`).
- `demos_taken` goes in as a `PLAYER_EXTRAS` entry (`src/server/recorder/extras.ts`). It counts
  `play.demos` by victim, so `save.ts` picks the column up automatically.
- `match_demos` rows are written by `src/server/records/save.ts` from `record.ts` (`toRecord`), following
  `match_goals`.
- `src/server/rules/registry.ts`: new rule `demo_events` (outputs `match_demos.*` and
  `match_players.demos_taken`). Then `bun run rules-diff`, which should move only those outputs, and
  `bun run definitions`.
- `scripts/screens-data.ts`: copy `match_demos` with pseudonymised keys. Add it to the leak scan if the
  scan lists tables.
- Tests first:
  - `play.test.ts`: attacker+victim, the replay-phase demo (`inPlay` false), `goalsBefore` across a
    goal, the no-clock kickoff demo, the missing SecondaryTarget.
  - `record.test.ts`: fixture `completed` has 11 Demolish; assert the rows and that the taken total
    equals the given total.
  - `summary`/`checks.test.ts`: an unresolved victim and a missing victim each flag `statfeed_resolved`.
  - `play.test.ts`: `goalsBefore` next to a dropped goal.
  - `save` re-write test: saving twice leaves one set of rows, and removal deletes them.
  - `rules-diff.test.ts` covers `match_demos`.
  - `src/server/db/migrate.test.ts`: the new table and column exist after migrating; the CHECKs and
    nullability are as specified.

### WP2: Taken and net on Recap, Trends, and the Contribution Demos row

- Read path: `demos_taken` is a nullable extra, not `COUNTED`. `COUNTED` sums over all matches and
  divides by all n (`aggregate.ts:54,157,169`), so a null would read as 0, deflate taken and inflate the
  net.
  - Aggregate it over the `computed` subset like the other extras (`aggregate.ts:112-129`), and compute
    the net per game over that same subset: given minus taken on the matches that have taken.
  - Thread it through the `read.ts` player reads the way `touches_*` was (`read.ts:94-102,625,670`), and
    through the response schema.
  - Test a mixed set (some nulls).
- Recap (`src/web/logic/recap.ts`):
  - Add `demosTaken` to `PER_GAME` with a `lowerIsBetter` flag, so `StoodOutMark` and any arrow colour
    flip for it.
  - The Demos card's note gives the net per game, signed (`+0.4 net`).
  - Update e2e `recap.spec.ts:112` (6 → 7 cards), `recap.test.ts`.
  - Leave the share card alone.
- Trends:
  - Add `demos` and `demosTaken` to `MetricId`/`METRICS` (`src/web/logic/trends.ts:17`), to
    `TrendStats.perGame`/`trendStats()` (`src/shared/trends.ts`) and to `trendStatsSchema`.
  - `rawValue`/`formatMetric`/`metricDelta` handle them. For taken, `dir` stays literal (a rise shows ▲),
    and only the good/bad colour flips, the same `lowerIsBetter` idea as Recap (`trends.ts:263-275`).
  - The demos tile's note shows the net.
  - Update `trends.test.ts` and e2e `trends.spec.ts`.
- Contribution:
  - `demos` goes into `Line`/`Stats` (`src/shared/lobby.ts:16-28`), the `readLobbies` SQL and
    `myTeamTotals` (`read.ts:456,510-516`), `Carry` (`src/shared/contribution.ts:9-22`) and
    `carrySchema`.
  - `Stats` also types `friend-stats.ts` (`:34-35,105-109`) and its schema. Add `demos` there too,
    keeping `Stats` as one shape rather than splitting a type for one field, and update its tests.
    `demos` (given) is the non-null scoreboard column, so it has no null issue.
  - Add a "Demos" tuple to `Contribution.tsx:25`, which lands on both Recap and Friends.
  - Update `contribution.test.ts`, e2e `recap.spec.ts:244-270`, and `friends-page.spec.ts:134`'s row list.
- UI work runs under `ui-implementation-guidelines`, with a real-browser check of Recap, Trends and
  Friends.

### WP3: Near counts (Trends) and remarks

- New pure module `src/shared/demos.ts`, TDD'd:
  - `nearGoalCounts(matches)`:
    - Your demo with `inPlay`, `goalsBefore === g.idx` and `secondsBetween(demo, g) ≤ DEMO_NEAR_SECONDS`
      (5) before your team's goal g.
    - The same for being demoed before a concede.
    - Reuse `secondsBetween` and the clock checks from `src/shared/clutch.ts:178-192`.
    - Skip matches where you switched teams, as `steadyOnly` does.
    - Skip matches flagged `goals_placed` (review round 1): a dropped goal isn't counted in `goalsBefore`,
      so its stretch merges with the next stored goal's.
  - `revenges(demos, mine)`: you demo X between `REVENGE_MIN_SECONDS` (3) and `REVENGE_MAX_SECONDS` (30)
    of game clock after X demoed you. It crosses goals, since the clock stops in replays. Demos without a
    clock are skipped.
- Read-time rules in the registry: `demos_near_goals` and `demo_revenge`, with constants, modelled on
  `clutch_late_goals` (`registry.ts:896`).
- Trends:
  - `pages.period` (`src/server/api/pages.ts:240`) reads the period's `match_demos` and returns the two
    counts plus their denominators (your demos, times demoed) in `periodResponse`.
  - A small "Demos" section after Clutch (`TrendsPage.tsx:171-176`), with two `Tile`s and notes.
    The section intro says these are demos "near, not necessarily the cause" of the goal, within 5 s.
  - It's hidden when you have no demos in the period.
- Remarks (`src/server/remarks/`):
  - Make `demoed_a_lot` live (drop `inert`), with a `demosTaken` threshold in `THRESHOLDS`
    (`triggers.ts:10-31`). Set the threshold from real sessions so it fires about as often as
    `demos_given` (5); the count goes in the commit body.
  - Add a `revenge` trigger, tier rare, with new line ids in `copy.ts`. `SessionFacts` gains the session's
    demos so `revenges()` can run. They're read wherever `SessionFacts` is built for
    `remarks/store.ts:52`: find that builder and add a `match_demos` read for the session's matches.
  - Tests in `triggers.test.ts` and `copy.test.ts`.
- Test seams:
  - an API test on `/api/period` for the two counts and their denominators;
  - e2e in `trends.spec.ts` for the Demos section, shown with the seeded demos and hidden for a period
    without them. The e2e seed (`test/e2e/stack.ts`) needs demo rows.
- Close both BACKLOG items, and note that the honesty audit's "win % by demo difference" can now use
  `demos_taken`.

## Logging and failure points

- Missing or off-roster victim → the summary's `unresolvedDemoVictims` fact, named apart in the
  `statfeed_resolved` detail (the match gets flagged and kept).
- A demo play drops anyway (play and the summary resolve separately) → `demos_match_statfeed` compares each
  attacker's rows with their Demolish statfeed tally.
- Demos without a clock → counted from the stored demos and logged on the recorder's `summary` line (no
  fact, no check).
- `rules-diff` output goes in each WP's commit body.

## Verification

- `bun run check` and `bun run e2e` per WP.
- The prototype figures (142/201/3/20) come from the release dir (`Grindlog`), while dev tools use
  `GrindlogDev`. Before WP1's recompute, re-run the read-only measurement on `GrindlogDev` and use those
  figures as expected values. Alternatively, point `GRINDLOG_DATA_DIR` at a copy of the release dir.
  Never point it at the live release dir.
- WP1: `bun run rules-diff` should move only `demo_events` outputs, `match_demos` and the bumped summary
  rule's flag. The taken total should equal the given total on every match not flagged
  `statfeed_resolved`. Then `bun run recompute` on the dev install, and check that your taken sum equals
  the re-measured figure.
- WP2: in the browser on the dev install (`bun run start`, port 49102):
  - the Recap shows the Demos taken card (up shown as bad) and the net note;
  - the Trends demos metrics chart;
  - the Contribution Demos row shows on Recap and Friends.
- WP3: Trends' Demos section over all time shows the re-measured figures, and revenge over all time
  agrees with the measurement. Fire `demoed_a_lot` and `revenge` via `triggers.test.ts` fixtures.

## Plan review

plan-reviewer (opus), round 1. All findings folded in:

1. **High.** The victim flag was wired to the wrong check. Fixed: the summary counts unresolved or missing
   victims into `unresolvedStatfeed`, with a rule version bump and `statfeed_resolved` listed in the
   rule's checks. Rows are written only when both keys resolve.
2. **High.** `COUNTED` would read a null `demos_taken` as 0. Fixed: it's a nullable extra over the
   `computed` subset, with the net over that same subset.
3. **High.** The prototype figures came from the release dir. Fixed: re-measure on `GrindlogDev` before
   comparing.
4. **Med.** `match_demos` was missing from `deleteRows` and from rules-diff's `TABLES`. Both added, with
   tests.
5. **Med.** `goalsBefore` must count settled goals. It now does, with a test next to a dropped goal.
6. **Med.** `Stats` also reaches `friend-stats.ts`. It's added there, with its schema and tests.
7. **Low.** The Trends delta: `dir` stays literal and only the colour flips.
8. **Low.** The retention re-decision is noted for the commit body.
9. **Low.** Test seams added: the period API test, the Trends e2e shown/hidden checks, the e2e seed,
   `migrate.test.ts`, the SessionFacts builder, and row nullability (keys never null).

## Results

### WP1 (2026-12-07)

- `bun run deploy` (check, e2e, install, recompute on `GrindlogDev`): 2,371 unit tests passed (1 skipped), e2e
  179 passed, recompute failed 0. One earlier full `check` run had a tray-exe timing failure
  (`tray.test.ts`, "goes red within ~5 s") that passed alone and in the deploy run. It's load-related, not from
  this change.
- Correction to the plan: fixture `completed` has 3 Demolish statfeeds, not 11 (the 11 counted `bDemolished`
  state fields too). `record.test.ts` asserts the 3: one in play, one after a goal (`inPlay` false), and one at 0:00.
- `bun run rules-diff` on `GrindlogDev` (471 matches): only in the recompute: `match_demos` 1,115 rows. No flag
  moved for `statfeed_resolved`. Rule versions changed: `statfeed_counts` and `demo_events`. The other moves (one
  goal row's team/point, one `hardest_shot_kmh`, `own_goal`/`goal_team` versions) were already in the same day's
  diff before this change: the dev data hadn't been recomputed since `goal_team` v1 (2026-11-26).
- Re-measured first on `GrindlogDev`, read-only and independent of `play.ts` (raw Demolish statfeeds up to the
  first Win or MatchEnded, both players matched by name and team against `match_players`): 1,115 demos,
  0 unresolved; you took 207 and gave 147.
- After the recompute: 1,115 `match_demos` rows (46 not in play, 0 without a clock); no player row with a null
  `demos_taken`; your taken 207 and given 147, matching the measurement. Taken equals given on every match but
  one. That one was joined in progress: its scoreboard counts a demo from before the join, which has no statfeed
  (the reason `statfeed_matches_scoreboard` skips joined matches). WP2's net per game inherits this small bias
  on joined matches.
- `demosWithoutClock` has no check. It's logged on the recorder's `summary` line with the demo count, so a
  null-clock demo is visible without flagging the match.

### WP2 (2026-12-08)

- Correction to the plan: taken and the net are aggregated over **their own subset** (matches where
  `demos_taken` is non-null), not the `computed` extras subset. A trimmed match that recompute skipped keeps its
  extras but has no taken, so the extras subset would average nulls in as zeros. Trends carries that subset's
  count (`demosTakenMatches`) so the under-3 rule and hollow dots count the matches taken was measured in.
- The share card was left alone in look, but `stoodOut()` can now return Demos taken; the card skips
  lower-is-better stats so it never headlines a bad rise (its callout has no good/bad colour).
- `diffText` moved from `friends.ts` to `format.ts` (recap.ts can't import friends.ts, which imports it).
- Browser check: `bun run stop` was denied by the auto-mode classifier, so the source server ran on port 49103
  against a `VACUUM INTO` snapshot of the dev `tracker.db` (471 matches) in a scratch dir. Recap: Demos taken
  card in the red tone with a red stood-out mark when it rose; Demos card sub "5 total · −0.31 net"; Contribution
  "Demos". Trends: Demos tile with "−0.08 net", taken tile and chart. Friends: 8 Contribution rows. No console
  errors.
- Found in the browser check: Trends' 8 tiles wrapped 7 + 1 under auto-fit. Fixed with container-query steps
  (8, 4, 2, 1 across); checked at 1168, 700, 500 and 300px, and e2e asserts even rows.
- `bun run deploy` (check, e2e, install, recompute on `GrindlogDev`) after the review: exit 0; 2,394 unit tests passed (1 skipped), e2e 180 passed, recompute failed 0.

### WP3 (2026-12-08)

- `src/shared/demos.ts`: `nearGoalCounts` and `revenges`, with `DEMO_NEAR_SECONDS` (5), `REVENGE_MIN_SECONDS` (3) and
  `REVENGE_MAX_SECONDS` (30); rules `demos_near_goals` and `demo_revenge` (read). `readDemos(guids)` gives each match's demos
  with its `goals_placed` flag and the players seen on both teams (a malformed flag list reads as flagged).
- Choices the plan left open:
  - The near counts run over every match under the filters, like WP2's demo metrics, not only Clutch's counted set.
  - A match failing the Clutch clock check is left out whole, like a switched or `goals_placed` one (logged on
    the `demos` line, as `clutch` logs its skips). None fails on dev data.
  - Revenge pairs each demo on you with at most one payback: your demos, in order, each pay the oldest unpaid demo on
    you still in their window, which gives the most paybacks (review round 1; the first cut took the latest and could
    undercount). Dev count unchanged at 5.
  - The section sits between Clutch and Tilt and is hidden when you have no demo either way.
  - The tile notes give only the counts ("3 of your 135 demos"). The browser check showed the longer notes,
    with the 5 s window in them, cut off in the tiles; the intro gives the window.
  - `SessionFacts.demos` comes from `pages.demos(guids)` in `remarks/store.ts`, so the session response doesn't carry
    demos to the browser.
- Re-measured on `GrindlogDev` (469 matches), read-only and independent of `demos.ts`: near-scored 3 of 147, near-conceded
  20 of 207, 1 match left out for a team switch, 0 for `goals_placed`; 5 revenges by the pairing rule. Under the Classic
  filter: 3 of 135 and 16 of 169, which Trends showed exactly in the browser check.
- `demoed_a_lot` threshold: sessions cut at a 30-minute gap (approximate, unfiltered) give 15 of 40 with 5+ demos given and 15
  of 40 with 6+ taken, so `THRESHOLDS.demosTaken` is 6.
- Browser check: the source server on port 49103 (`GRINDLOG_STATIC_DIR` at `dist`) against a `VACUUM INTO` snapshot of
  the dev databases. All time, Classic: the Demos section after Clutch and before Tilt, tiles 2% and 9% with their
  counts. No console errors. The window resize didn't take, so narrow widths rest on the e2e 320px check (all time
  includes the section).
- `bun run check`: exit 0, 2,416 passed (1 skipped). One earlier run timed out in `record.test.ts` (overtime-leavers, 5 s)
  under load; it passed alone and on the rerun. `bun run e2e`: 181 passed.

## Review log

### WP1, round 1 (2026-12-07)

Classified Substantial by design tier (non-test diff 105+/16−, 11 files). Passes: `/code-review high`,
`arch-reviewer` (opus), `security-reviewer`, `/simplify`. Snapshot `e1f70703087ab301cd0e15aaed874414a33637f1`.

- code-review, important: demo rows can fall short of the Demolish statfeed with no flag, since play and the
  summary resolve separately (roster as built vs final). **[Fixed]** New check `demos_match_statfeed`
  (each attacker's rows vs their Demolish tally), listed in `demo_events`' checks. rules-diff on the dev
  install: no change, so it flags none of 471 matches.
- code-review, nit: the Watch trigger couldn't be read from the merged `statfeed_resolved` detail.
  **[Fixed]** Victims are their own fact, `unresolvedDemoVictims`, named apart in the detail.
- code-review, nit: a dropped goal merges its stretch with the next, so `goalsBefore` can tie a demo to the
  wrong goal. **[Verified, no fix needed]** for WP1: the match is flagged `goals_placed`, and WP3's
  `nearGoalCounts` now skips such matches (added to WP3 above).
- code-review, nit: `recompute.test.ts` `TABLES` lacked `match_demos`. **[Fixed]**
- code-review, pre-existing: a joined match starts in phase "play", so a demo during a replay before the first
  kickoff stores `in_play = 1`. **[Deferred → BACKLOG]** It only affects demos before a joined match's first
  kickoff, and a near-goal count also needs the clock within 5 s of a stored goal in the same stretch.
- code-review, nit: rule evidence gave release-install figures without saying so. **[Fixed]** Both rules and
  the Watch item name the install; `demo_events` adds the dev-install figures.
- code-review nit / arch q: "change one rule at a time" (CONTRIBUTING.md). **[Verified, no fix needed]** The
  `statfeed_counts` v2 bump is the flag widening `demo_events` depends on, and its rules-diff moved no flag,
  so the one diff shows only `demo_events`' outputs. Said in the commit body.
- arch, nit: the Logging section named a `facts.unresolved.demoVictim` that doesn't exist. **[Fixed]**
- arch, nit: no test showed `statfeed_resolved` firing for a victim. **[Fixed]** `checks.test.ts` covers
  the victim case and the split detail.
- arch, nit: `statfeed_counts` v2 refs lacked `PLAN_DEMO_STATS`. **[Fixed]** Definitions regenerated.
- security: no findings.
- simplify (reuse, simplification, efficiency, altitude agents):
  - `demosWithoutClock` was a Play fact only to feed a log line. **[Fixed]** Dropped; `recorder.ts` counts
    null-clock demos from `extras.demos`, and `clockBeforeFirstTick` is one `??=` loop again.
  - The post-Win cut-off was written in both `recordMoment` and `recordDemo`. **[Fixed]** Shared `pastEnd`.
  - The victim lookup is written in both summary and play. Skipped: each module has its own `resolve`
    over different roster state (that split is why `demos_match_statfeed` exists), and the check catches drift.
  - A victim-side count in `demos_match_statfeed`. Skipped: any dropped demo already shortens its attacker's
    rows, and an unresolved attacker is counted by `unresolvedStatfeed`.
  - Per-player `filter` in `demoMismatches` and `demos_taken`, and the hand-kept per-match table lists
    (`deleteRows`, rules-diff `TABLES`, screens-data). Skipped: negligible cost, and the lists follow the
    existing pattern (a cascade would be its own migration).
- After the fixes: `bun run check` exit 0, 2,376 tests passed (1 skipped). An earlier run in the round hit the
  known `tray.test.ts` timing flake (BACKLOG); it passed alone.

### WP1, round 2 (2026-12-07)

Delta `git diff e1f70703087ab301cd0e15aaed874414a33637f1`. Passes: `correctness-reviewer`, `arch-reviewer`
(sonnet), `security-reviewer`.

- correctness, risk: a Demolish statfeed after the first Win would flag `demos_match_statfeed` falsely, since
  `demo_events` stops at the Win. Unseen input shape (none in 471 dev matches): **[Deferred → BACKLOG]** Watch
  item; the check already flags it. Round-1 fixes and the simplify edits confirmed behaviour-preserving.
- security: no findings.
- arch (sonnet), nits: a stale `demosWithoutClock` doc comment in `play.ts` and a stale WP1 step in this plan.
  **[Fixed]** (comment/wording only, so the round isn't reopened).
- arch, q: the same post-Win Demolish question as correctness. Same disposition (Watch item).
  `moments_match_statfeed` has the same exposure by the same design, and neither fires on real data.
- arch, nit: an unresolved victim flags both `statfeed_resolved` and `demos_match_statfeed`. **[Verified, no fix
  needed]** Both flag the same match, and the Watch trigger reads the `statfeed_resolved` detail, which names
  victims apart.

Review closed: round 2 had no bug and no `/simplify` edit, only nits and one unseen-shape deferral.

### WP2, round 1 (2026-12-08)

Classified Substantial by design tier (non-test diff 150+/72−, 17 files). Passes: `/code-review high`,
`arch-reviewer` (opus), `security-reviewer`, `/simplify`. Snapshot `521adbc52c6ca6306388fb413fb8028f25c99817`.

- code-review important / arch low: the share card's stood-out line could headline Demos taken ("… above
  30-day avg", trend-up icon) when it rose. **[Fixed]** `stoodLine` takes the first stat that isn't
  lower-is-better; test in `share-card.test.ts`.
- code-review important / arch low: Trends' under-3 rule and hollow dots counted all matches, though taken is
  over its own subset. **[Fixed]** `TrendStats.demosTakenMatches` and `metricMatches()`, used by `metricDelta`
  and `linePoints`; tests in `trends.test.ts`, `trend-chart.test.ts`, `shared/trends.test.ts`.
- arch med: the plan didn't record the own-subset choice. **[Fixed]** WP2 Results above.
- code-review nit: the net (over the taken subset) can differ from Demos minus Demos taken per game (over all
  matches). **[Verified, no fix needed]** After WP1's recompute no player row has a null taken, so the subsets
  match on real data; the net must be over matches where both are known.
- code-review nit: the taken card doesn't say "over X of N matches". **[Verified, no fix needed]** Same reason;
  only stale data before a recompute differs.
- code-review pre-existing: `demoed_a_lot` remark still inert with "Demos taken aren't recorded". **[Verified,
  no fix needed]** WP3 wires remarks; its plan covers this remark.
- arch low: Recap's 7 cards can sit 6 + 1. **[Verified, no fix needed]** Seven can't split evenly at any width,
  and the old six already sat 5 + 1 or 4 + 2 at middle widths.
- arch nits: `netText` duplicated in two places, `lowerIsBetter` shaped two ways, the CSS steps' coupling to
  StatCard. **[Fixed]** `netText` in `format.ts` (tested), `METRICS.lowerIsBetter` a required boolean, comment
  names StatCard's minmax and `--s3`.
- security: no findings.
- simplify (reuse, simplification, efficiency, altitude agents):
  - `Delta.dir` repeated the `Dir` union. **[Fixed]**
  - Always set `tone` (`toneOf` is the identity when lower isn't better) so `?? dir` goes. Skipped: every
    `TileVs` producer and many test expectations would have to supply it, for no behaviour change.
  - A per-stat descriptor (source, matches, note) shared by `PER_GAME` and `METRICS` instead of `id ===`
    checks. Skipped: one subset-measured stat today (YAGNI); revisit if a second arrives.
  - Build the whole sub line in `perGameCards`; derive `StoodOutMark`'s direction from `vs.dir`; drop
    `StoodOut.lowerIsBetter`. Skipped: cosmetic, and the flag is what the share card filters on.
  - Efficiency: none.
- After the fixes: `bun run check` exit 0, 2,394 tests passed (1 skipped); `bun run e2e` 180 passed.

### WP2, round 2 (2026-12-08)

Delta `git diff 521adbc52c6ca6306388fb413fb8028f25c99817`. The fixes touched `share-card.ts` and `trend-chart.ts`,
outside round 1's diff, so the full table re-ran without `/simplify`: `/code-review high`, `arch-reviewer`
(sonnet), `security-reviewer`. All round-1 `[Fixed]` entries confirmed closed with no regression.

- code-review important: a match joined in progress has taken from statfeeds after the join but given from the
  full scoreboard, so taken reads low and the net high. **[Verified, no fix needed]** (user's choice,
  2026-12-08): the bias was recorded and accepted in WP1's Results (1 joined match in 471 on dev).
- code-review nit / arch nit: a Demos taken chart bucket with matches but no taken measured said "no
  matches". **[Fixed]** It says "not measured in its N matches"; test in `trend-chart.test.ts`. Delta checked by
  `correctness-reviewer`.
- code-review nit: rolling By-match points never go hollow when a window's taken subset is under 3.
  **[Verified, no fix needed]** A 20-match window with under 3 taken happens only on data not yet recomputed.
- security: no findings.

Review closed: round 2 found no bug to fix (one finding kept by the user, one nit fixed and checked clean).

### WP3, round 1 (2026-12-08)

Classified Substantial by design tier (non-test diff 317+/7−, 12 files). Passes: `/code-review high`, `arch-reviewer`
(opus), `security-reviewer`, `/simplify`. Snapshot `7256f2f6657f3f76a8a8e94f8e4d541f184b080f`.

- arch q: revenge's greedy pairing (each of your demos took the latest unpaid demo on you) can undercount: demoed at
  200 and 175, you demo back at 172 and 168 gives 1, though 2 pairings fit. **[Fixed]** Each of your demos pays the
  oldest unpaid one still in its window (the most paybacks); test added; rule text and Results reworded. Dev count
  unchanged (5).
- code-review nit: a demo's clock isn't checked against the goal or demo it's measured to, so an overtime reading
  before a regulation one would go through secondsBetween's both-in-overtime branch. **[Fixed]** `gapBetween` returns
  null for that order, in both counts, with tests. No real case: 0 dev demos in overtime before a regulation goal.
  Handled up front rather than flagged, since skipping an impossible order is cheap and obvious.
- code-review / arch nit: the intro named only team switches as left out. **[Fixed]** It names incomplete goals or
  goal clocks too.
- code-review / arch nit: `revenge-1` hard-coded "within 30 seconds". **[Fixed]** The number is gone.
- code-review / arch / simplify: `readGoals` ran twice per period (Clutch and Demos). **[Fixed]** `goalStats` reads
  once for both.
- code-review / arch / simplify nit: `hard_shot` mis-indented after the inserted block. **[Fixed]**
- arch nit: the `demos` log line had only a 5-guid sample per reason, no counts. **[Fixed]** Counts per reason plus
  one 5-guid sample.
- arch nit: the plan's Results said revenge took "the latest of your demos". **[Fixed]** with the pairing change.
- security: no findings.
- simplify (reuse, simplification, efficiency, altitude agents):
  - `revenges` kept a counter alongside the paid set. **[Fixed]** Returns `paid.size` from a plain loop.
  - The trigger joined guids to demos inline. **[Fixed]** `revengeCount(matches, demos)` in `shared/demos.ts`.
  - `demoTiles` repeated each zero check twice. **[Fixed]** One `tile()` helper.
  - The period helper `demos()` shared a name with `pages.demos`. **[Fixed]** Renamed `nearDemos`.
  - `youSwitched` and `goals_placed` on `MyMatch` instead of in `readDemos`. Skipped: it changes the shared
    `MyRow` wire type and its fixtures outside this diff, for one reader.
  - `pages.demos` as a pass-through to the reader. Skipped: `pages` already passes `seasons` through the same way,
    and it keeps demos out of the session response.
  - `winPctText` for a share, `NearCountsView` alias, the skip lists' shape. Skipped: Clutch's answered tiles use
    the formatter the same way, and the alias follows the Clutch and Tilt schemas.
- After the fixes: `bun run check` exit 0, 2,419 passed (1 skipped).

### WP3, round 2 (2026-12-08)

Delta `git diff 7256f2f6657f3f76a8a8e94f8e4d541f184b080f`; every fix stayed inside round 1's files. Passes:
`correctness-reviewer`, `arch-reviewer` (sonnet), `security-reviewer`. All round-1 `[Fixed]` entries confirmed closed with no
regression.

- arch nit: the `demos` log's one 5-guid sample doesn't say which reason skipped each guid. **[Verified, no fix needed]**
  The per-reason counts sit beside it, and on dev data a single match is skipped at all.
- correctness: no findings. security: no findings.

Review closed: round 2 found no bug, only one nit.
