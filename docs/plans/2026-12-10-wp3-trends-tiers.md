# WP3 of the stats honesty audit: Trends on the noise tiers

Tier: Substantial

(BACKLOG tags it Standard. Reclassified, as WP2 was: it adds a shared shuffle-band function, a response-schema
change, two new registry rules, a StatCard API change and a prototype.)

## Amendment A (2026-12-10): chance range on every metric, Auto window on the chart

**Status when written:** steps 1–5 are done and uncommitted on master (1,089 unit tests pass; typecheck and lint
are clean). Step 6 (prototype) is done. This amendment replaces step 7 and adds to steps 8–9. Where it conflicts
with the sections below, the amendment wins. The original text stays as the record of what was approved first.

### Prototype verdict (step 6)
- **Branch:** `prototype/swing-band`, commit `4e12324`. Committed at the user's request; never merged.
- **Chosen: A3.** A faint fill behind the line, with the y scale fitted to the line rather than the band. When the
  band is wider than the line's range, it runs off the plot. The key states its range.
- **Rejected:**
  - **A** (fill, with the scale widened to hold the band): the line gets squashed flat on all time.
  - **A2** (nested 50% and 99% fills): the 50% band invites the reading "outside it means something".
  - **A4** (fill fading at its edges): blurs the one thing the band claims, which is its edge.
  - **B** (dashed edges) and **C** (edge labels): replaced early in favour of the fill family. They were busier,
    and their edge lines fall off the plot on long lines.
  - **Run-off markers ("↑ to 74%"):** declined by the user, since the key already gives the range.

### User decisions (2026-12-10, after the prototype)
1. **Name "chance range"**, replacing "everyday swing" everywhere (code, rule, key, summary). The key's tooltip
   reads:
   "Chance range: if these 422 matches came in a random order, the line would stay between 23% and 74% 99 times in
   100. A rise or dip inside it may be chance alone; one past it likely means something changed."
2. **The range shows on every metric's By match line**, not just Win %.
3. **Auto window.** The chart picks the largest of 20, 30, 50 and 100 that fits into the period's matches 5 times.
   That gives 20 under 150 matches, 30 from 150, 50 from 250 and 100 from 500. These four choices plus Auto are
   enough (window 10 already gives 0–100%).
4. **The window control moves onto the chart:** `Window: Auto (50) · 20 · 30 · 50 · 100`, By match only. It's saved
   to the same stored setting, so it survives a reload. The window field leaves the Settings page.
5. **Auto window is folded into WP3**, not split into a separate package (same chart, request and rule).

### A1. Range for any metric: `chanceRange` (rename and generalise step 5's `swingBand`)
**Renames** (each uncommitted, v1 and never shipped): `swingBand` → `chanceRange`; `insideSwing` → `insideRange`;
`SWING_*` → `RANGE_*`; rule `swing_band` → `chance_range`; log event `swing` → `range`.

**Input: one `(num, den)` pair per match**, so a window's value is Σnum/Σden, as the line itself counts:
win `[win ? 1 : 0, decided ? 1 : 0]`; shooting `[goals, shots]`; per-game stats `[value, 1]`; demosTaken
`[taken, 1]` when measured, else `[0, 0]`. A pure `rangePair(metric, m: Played)` sits in `src/shared/trends.ts`. A
test pins each metric's Σnum/Σden against `trendStats(aggregate(window))` on the same fixture.

**Canonical pool:** the pairs sorted lexicographically before the seeded shuffle, so the range depends only on the
multiset. The rest of step 5 is unchanged (centre = pooled Σnum/Σden; Σden-0 windows skipped; 99% simultaneous
quantile of the max |point − centre|; `insideRange` with 1e-9).

**Clamping and nulls:** `lo` clamps at 0; `hi` clamps at 1 only for the two rates. Null with no full window, with
Σden 0, or with zero spread in the pool (every pair the same ratio, or a rate at exactly 0 or 1).

**Tests:** step 5's tests move over, plus a per-game case, Demos taken with unmeasured matches, and shooting with
0-shot matches.

### A2. Range on demand: its own endpoint
Eight ranges on all time take about 70–80 ms, over the 50 ms budget, and only the charted metric needs one. So the
`swing` field leaves the period response for its own request.
- **`GET /api/range`:** the period's params (spec, `filter`, `with`) plus `window` (resolved, 20/30/50/100) and
  `metric` (`MetricId`, moved to `src/shared`). Answers `{ lo, hi, n } | null`.
- **Shared selection:** `pages.ts` gets `periodMatches(spec, filter, teammate)`, extracted from `period()` plus
  `rolling()`'s reach-back read, so the range and the line run over the same sequence.
- **Validation:** zod; a bad metric or window returns 400.
- **Log:** `logger.info(C, "range", { metric, window, matches, points, halfWidth, ms, readMs })`.
- **Web:** `useRange(...)` in `src/web/queries.ts`, By match only. While it loads, or on an error, no range and no
  key entry; the line is never blocked. Errors log `console.warn("[grindlog] trends/range_failed", …)`.

### A3. Auto window
- `WINDOWS = [20, 30, 50, 100] as const`, `AUTO_FITS = 5`, pure `autoWindow(n)` in `src/shared/trends.ts`
  (replacing `ROLLING_WINDOW = 20`).
- The setting is `trendsWindow: "auto" | 20 | 30 | 50 | 100`, default `"auto"` (review finding 2 below). `windowParam`
  accepts the same values.
- `period()` resolves Auto by the count of the period's own matches (after filters, excluding the reach-back). The
  response gains `window: number`; it logs `window` `{ asked, used, matches }`.
- Settings page: the window leaves `SETTINGS_SECTIONS.defaults`; `WindowInput` is deleted; `HEADER_SETTINGS` is
  renamed `OUTSIDE_SETTINGS` = `["account", "trendsWindow"]`.
- Chart control: a `WindowPicker` in `TrendChart`'s aside, By match only, a group of `aria-pressed` buttons labelled
  "Window": `Auto (n)`, 20, 30, 50, 100. A click saves through `useSaveSettings`; a failed save logs and the control
  stays on the stored value. Heading and key use the response's `window`.
- Registry rule `rolling_window` (new, v1, read), constants `{ WINDOWS, AUTO_FITS }`.

### A4. Draw it (A3 look; replaces step 7)
In By match on any metric, once `useRange` has data: a pure `bandGeometry(range, g)` clips the band to the plot (the
scale stays fitted to the line); key entry `chance range 23–74%` in the metric's formatter, its `title` the decision 1
text with the metric's values and `n`; `chartSummary` gains "; chance range 23–74% over 422 matches"; `.bandFill`
rewritten fresh (dataviz skill loaded); the band fades in with the dots. The step 4 team-size note stays.

### A5. Measurement re-run
Every metric, Classic, last 30 days / last 3 seasons / all time, each period's Auto window plus 20. Recorded per
metric: the range, fresh-seed exit share, real-line exit rate across stepped weeks/months/seasons, ms for one range on
all time (end to end, with the read). Per-game exits re-run on Doubles alone to separate mode mix from form.

### Noise (amendment)
- **Chance range on per-game lines and Shooting %:** unit and n are the line's own (Shooting %: shots), pool n in the
  key title and summary; no range without a full window or with a zero-spread pool; the same permutation null over
  the metric's pairs (measured, A5); simultaneous coverage; wording "chance range", inside "may be chance alone",
  past it "likely means something changed", no "significant"; same filters as the line; a mixed-size pool makes the
  range a mix too, the step 4 note shows on those lines and A5 checks single-playlist exits; line is fact, range is the
  claim; rules `chance_range` and `rolling_window`.
- **Auto window:** changes how much each point averages, not a claim. Rule `rolling_window`; the heading always
  states the window.

### Interaction contract (amendment rows)
| Trigger | What shows | Focus |
|---|---|---|
| Click a window choice | line and range refetch with the new window; choice saved | stays on the button |
| Reload / other tab | the saved window choice; Auto re-resolves per period | — |
| Switch tile in By match | the old range goes, then the new metric's range fades in | stays on the tile |
| By date | no range, no window control | stays on the toggle |
| Range request fails | line and key without the range; warning logged | — |
| Save fails | control stays on the stored value; warning logged | — |

### Amendment plan review (plan-reviewer, opus, round 1): verdict sound; every finding folded in
These override the A-sections above where they differ.
1. **High: a kept range would draw on the wrong scale.** → `useRange` has no placeholder; the range and its key entry
   are absent while loading, then fade in. e2e: a tile switch never shows the old metric's range in the key.
2. **Med: a stored 20 isn't a real choice** (reset wrote 20). → The stored key is renamed `trendsWindow`; an old
   `rollingWindow` row is deleted on first read and logged `converted` (before `get()` would log `unknown_key`). A
   user who deliberately set 20 lands on Auto once.
3. **Med: a stale window during refetch.** → `useRange` is enabled only when `period.data` is fresh
   (`!isPlaceholderData`), and takes its window from that response.
4. **Med: A5 needed a pass/fail rule and had to run before A2.** → A5 runs right after A1. Rule, written before the
   run: (a) every metric's fresh-seed exit share within 0.5–2%; (b) one `/api/range` on all time ≤ 50 ms end to end;
   (c) if a per-game metric's real-line exit rate under Classic is more than twice its rate under Doubles alone, the
   mix drives the exits, and per-game ranges show only when `teamSizesOf(playlistsShown)` has one size. If (a) fails
   for a metric, it gets no range and the user is told.
5. **Med: the budget includes the read.** → `readMs` beside `ms`.
6. **Low: the tooltip's n** counts pairs with den > 0.
7. **Low: known breakages and missing tests:** `src/server/api/api.test.ts` (rollingWindow=35),
   `src/server/settings.test.ts`, `src/shared/schemas/settings.test.ts` (`windowParam`), `src/web/logic/settings.ts`'s
   `windowParam` import, `convert()`'s `from: string`; new cases for a failed window save and a `useRange` error.
8. **Low: a window change refetches the whole period.** Accepted for a local app; A5 times it.

### Amended steps (replace steps 7–9)
1. Append this amendment. 2. A1, TDD (renames, generalisation, `n`, rule rename). 3. A5 (decide before building).
4. A3, TDD. 5. A2 (offer `/compact` after). 6. A4 with e2e cases. 7. Step 8 docs plus PROJECT_INDEX entries for
`/api/range`, `autoWindow`, `rangePair`, `trendsWindow`. 8. Step 9 checks, e2e, browser pass (window control at
320px), then `independent-review-pass`.

### Progress (2026-12-10)
- **Done:** amended steps 1–5. Steps 2 (A1), 3 (A5, figures under Results) and 5 (A2) are complete; step 4 (A3) is complete except its e2e run. `bun run check` passes (2,517 tests).
- **What was built:**
  - `chanceRange` over `rangePair`s; `MetricId`/`METRIC_IDS` in `src/shared/trends.ts`; rules `chance_range` (renamed; its text now covers the one-team-size gate) and `rolling_window` (new);
  - `WINDOWS`/`AUTO_FITS`/`autoWindow`/`resolveWindow`; the `trendsWindow` setting, where an old `rollingWindow` row is deleted on read and logged `converted`; `OUTSIDE_SETTINGS`; the window left the Settings page;
  - the period response's `window` (logged `window`), with `swing` removed; `periodMatches`/`reachBack` in pages.ts; `GET /api/range` (`rangeParams`, `rangeResponse`, logged `range` with `readMs`);
  - web: `useRange` (no placeholder, gated on a fresh period, By match and `rangeShown`); `rangeShown`; `teamSizeNote` By match wording; `WindowPicker` on the chart.
- **Real log lines:** `window {asked:"auto",used:50,matches:422}` on all time and `{asked:"auto",used:30,matches:212}` on last 30 days.
- **Step 6 (A4) done:**
  - `bandGeometry` (clipped to the plot; `LineGeometry` gained `yOf`), `rangeText`, `rangeTitle` (its "99 times in 100" comes from `RANGE_COVERAGE`) and `chartSummary`'s range clause, each TDD'd in `trend-chart.test.ts`.
  - TrendChart draws `.bandFill` behind the line (fading in; after the dots on the first draw), adds the key entry with its title, and passes `mode` to `teamSizeNote`.
  - Theme check (dataviz): the band sits at the grid's own contrast against the panel, 1.15–1.20:1 on carbon, slate and oled. The line stays at 7.3–17:1 over it, and the average label at 6.6–8.3:1. The range is also in text (key, summary), so the fill doesn't need 3:1.
  - 7 new e2e cases in `trends.spec.ts`. Per-game ones use `filter=13`: the rich seed has under 20 Doubles matches. Each test resets `trendsWindow` afterwards, because the stack is shared.
- **Step 7 (docs) done:** BACKLOG (the a11y and WP3 items closed, "Next up" moved to WP4), the audit plan (WP3 done) and PROJECT_INDEX. CHANGELOG: left for the release, as nothing since 0.1.7 is under Unreleased. The window reset to Auto goes in the commit body.
- **Step 8, checks:** `bun run check` passes 2,521 tests; one tray timing test, `tray.test.ts:178` (7.6 s against a 6.5 s cap under full-suite load), passed 7/7 when rerun alone. `bun run e2e` passes 189/189; the Trends spec passed 25/25 again after the CSS fix below.
- **Step 8, browser pass** (a scratch copy of the real DB, `.dev-data/wp3`; Chrome at 1440, headless Chrome at 320/768/1024):
  - all time Win %: Auto (50), range 24–73%, which fills the 30–70% plot; window 20 gives 7–90%;
  - Goals on Classic: no range, and the note says why; on Doubles: 0.67–2.95 over 224 matches, with the tooltip text as decided;
  - no sideways scroll, no clipped control and no console errors at any width.
  - **Fixed at 320:** "Auto (30)" wrapped inside its button. Now buttons stay on one line, with tighter padding under 400px, and the label may wrap above.
  - **Seen, not this change:** the "avg" label crosses the line at 320 (it did before).
- **Review:** done 2026-12-11, 3 rounds (Review log below; summary `docs/reviews/2026-12-11-wp3-trends-tiers.md`).
- **Next:** commit when the user asks.

## Context
The audit (`docs/plans/2026-12-09-stats-honesty-audit.md`, rows 6–7, M8) found two problems on Trends:
- **Tile deltas:** ▲/▼ show from `FEW = 3` matches per period on a flat points/percent gap
  (`src/web/logic/trends.ts` `metricDelta`), so 1–2 vs 2–1 reads "▲ 33 pts". Every real week delta it checked was
  inside noise.
- **Lines:** the rolling-20 win % line's 60-pt range sits within what shuffled match orders give, so it reads as form
  when it's chance. The per-game lines swing beyond shuffles, but the Classic 2v2/3v3 mix moves them as much as form
  does.

WP1 built the house method (`src/shared/noise.ts`). WP2 built `src/web/logic/tiers.ts` and `TierPill`/`TierNote` in the
prototype's CE look. WP3 puts the Trends tiles on the tiers, adds the "everyday swing" band and the team-size note, and
closes the BACKLOG a11y item first, because Trends tiles are buttons.

**User decisions (2026-12-10, this session):**
1. **Band width 99%:** the band is the range that 99% of shuffled lines stay entirely inside. That matches the house
   bar (z 2.5 ≈ 1.2% two-sided), so noise pokes out about 1 time in 100.
2. **Band look gets prototyped first** (step 6). Shaded fill and dashed edges were offered, but nothing has been
   prototyped yet. The tiles, note and a11y fix don't wait on the prototype.
3. **Team-size note trigger:** only on a per-game metric (Goals, Shots, Assists, Saves, Demos, Demos taken), and only
   when the period's matches under the current filters include both a 2v2 and a 3v3 playlist. Not on Win % or
   Shooting %.
   - *Widened by the plan review:* the Extra filter can also mix 4v4 (Quads), so the trigger is "more than one team
     size" and the note names the sizes it found. Flagged to the user at approval.

**Held from earlier rulings (not re-raised):**
- CE look: pill on the tile's top edge, with `previous period (49%)` and n under the value. This is the prototype
  verdict, which named Trends tiles and their `previous period` wording.
- House floors: rates use MIN_N on each side; per-match means need SESSION_MIN_N session matches and a baseline
  (here the previous period) of BASELINE_MIN_N, as on Recap.

## Approach

### 1. A11y first: StatCard's pill sentence → `aria-describedby` on a button card
- `StatCard`'s `pill` prop changes from `ReactNode` to `Judged | null` (`src/web/components/StatCard.tsx`). StatCard
  renders the pill itself.
  - **div card:** `<TierPill j placement="edge" />` as today, with its visually-hidden sentence.
  - **button card:** `<TierPill j placement="edge" sr={false} />`, which renders no hidden span. The button gets
    `aria-describedby={id}` (from `useId`), and `<span id={id} hidden>{tierSentence(j)}</span>` sits as a sibling
    *outside* the button inside the `<li>`. A `hidden` element referenced by describedby still gives the description,
    and the button's name stays its visible text (label, value, average, n).
- `TierPill` gets `sr?: boolean` (default true). Why not two props on StatCard (`pill` node plus `description`
  string): the two could drift apart; one `Judged` can't.
- Recap's call site (`src/web/pages/recap/Overview.tsx:195`) becomes `pill={c.judged}`. The inline Win % `TierNote`
  and the Recap `Tile` are untouched.
- The doc comment on StatCard is updated ("`pill` must hold no control" goes away, since it's now data).

### 2. Shared judged builders take their `against`
- `winJudged`, `shootingJudged` and `sampleOf` move from `src/web/logic/recap.ts` to `src/web/logic/tiers.ts`. Each
  takes `against` as a parameter, and recap passes its `AGAINST` (`30-day avg`). They keep their current null rules
  (`base.matches === 0` → null; no decided match or no shots → null).
  - `sampleOf` is typed on `StatId`, and the Trends per-game `MetricId`s are a subset of it.
- `perGameCards`' baseline gate (`b.n >= BASELINE_MIN_N ? b : null`) becomes a small exported `comparedSample(b)` in
  tiers.ts, so Recap and Trends share one gate.

### 3. Trends tiles on the tiers (replacing `FEW` deltas)
- **New `metricJudged(id, cur: AggregateWire, prev: AggregateWire | null): Judged | null`** in
  `src/web/logic/trends.ts`, with `against = "previous period"`:
  - `win` → `winJudged`; `shooting` → `shootingJudged`;
  - per-game ids → `meanJudged(sampleOf(cur), comparedSample(sampleOf(prev)), { lowerIsBetter })`;
  - null when `prev` is null, `prev.matches === 0`, or the current side has nothing measured. These states already
    say why in the header ("nothing earlier" / "the week before had no matches here").
- **Removed:** `metricDelta`, `Delta`, `DeltaText` and its `DirArrow` import in `MetricTiles.tsx`, plus the
  `metricDelta` tests.
- **`FEW` stays only as the hollow chart dot hint** (a bucket's value is thin, not a claim of change). It moves from
  `trends.ts` to `trend-chart.ts`, its only remaining user, and its comment drops "no ▲/▼ from it".
  `metricMatches` stays (the chart uses it).
- **`MetricTiles`:** passes the full aggregates (`view.aggregate`, `view.previous?.aggregate`), not `trendStats`, so
  the SDs and totals are there. Each tile gets `vs={j ? <TierNote j={j} /> : ""}` (the empty line keeps the row even)
  and `pill={j}`.
- **Registry rule `trends_tiers` (new, v1, area queries, applied read):** "Each Trends tile shows its noise_tier
  against the previous period under the same filters: Win % (decided matches) and Shooting % (n = shots) by the
  two-proportion z with MIN_N on each side; per-game stats by the two-sample z with SESSION_MIN_N in the period and
  BASELINE_MIN_N in the previous period (Demos taken over each side's own matches with taken). No previous period, or
  one with no matches, shows no tier." Constants `{ MIN_N, SESSION_MIN_N, BASELINE_MIN_N, NOISE_Z }`. Evidence is
  audit row 6. Then the CONTRIBUTING sequence: `bun run rules-diff` (a read rule, so it should move no stored match),
  then `bun run definitions`.

### 4. Team-size note on per-game lines
- **Server:** `periodResponse` gains `playlistsShown: number[]`, which is `playlistsPresent(matches.map((m) =>
  m.playlistId))` over the matches that pass the playlist *and* teammate filters (`src/server/api/pages.ts`
  `period()`). The existing `playlistsPresent` is over unfiltered rows and feeds the picker. Schema:
  `src/shared/schemas/responses.ts`.
- **Shared:** `TEAM_SIZE: Readonly<Record<number, number>>` in `src/shared/playlists.ts` for every pickable
  playlist with a fixed size:
  - Classic: 2, 11 → 2; 3, 12, 13 → 3;
  - Extra: 17, 27 (Hoops) and 63 (Ranked Heatseeker, seen live as 2v2) → 2; 15, 30 (Snow Day), 18, 28 (Rumble) and
    23, 29 (Dropshot) → 3; 4 (Casual Quads) → 4.

  A pure `teamSizesOf(ids)` returns the sorted distinct sizes among the mapped ids. Duel ids aren't needed: no filter
  mixes them with team modes. The Extra filter mixes sizes too (review finding 1).
- **Trigger:** more than one distinct size. That's the user's "2v2 and 3v3" generalised to Extra's 4v4 (Quads with
  3v3). The note names the sizes it found.
- **Web:** `TrendChart` shows a `styles.note` paragraph under the plot, in both By date and By match, when the metric
  isn't a rate and `teamSizesOf(view.playlistsShown).length > 1`. Text comes from a pure `teamSizeNote(sizes)` in
  `trend-chart.ts`: "These matches mix 2v2 and 3v3, which run different per-game numbers, so the mix moves this line
  as well as your form. Pick one playlist to compare like with like." It says "one playlist", not named picks,
  because the names differ under classic-ranked and Extra.
- **Known gap, accepted with a code comment:** By match windows reach up to `size − 1` matches before the period,
  which `playlistsShown` doesn't cover. So an all-2v2 period reaching back into 3v3 shows no note. This is rare, and a
  missing caveat on a 19-match tail is smaller than the cost of a second server field.

### 5. Swing band core (built before the prototype, so the prototype draws real bands)
- **Seeded RNG:** `mulberry32` moves from `src/shared/noise.test.ts` to a new `src/shared/random.ts` (with a
  `shuffleInPlace(xs, rand)` Fisher–Yates). The test re-imports it.
- **New pure `swingBand(before, inPeriod, size, { shuffles, coverage, seed })`** in `src/shared/trends.ts`. Inputs are
  the results (`"win" | "loss" | null`) of the same sequence `rollingWindows` runs over: reach-back plus period, in
  start order.
  - **pool:** the sequence's counts (wins, losses, no-results), rebuilt into a canonical array (wins, then losses,
    then nulls) before shuffling. This makes the band depend only on the counts, never on the real order (review
    finding 2). `p` = wins over decided matches.
  - For each of `shuffles` seeded shuffles: build the rolling win % at the same window-end positions as the real
    line, with sliding sums (O(N), no slices). Skip windows with no decided match. Record the line's max
    |point − p|.
  - `c` = the `coverage` quantile of those maxima (the 990th of 1,000 sorted). The band is `{ lo: max(0, p − c),
    hi: min(1, p + c) }`.
  - **Edge rule (review finding 3):** points only take values k/d, so c lands exactly on reachable values. One
    exported helper, `insideSwing(x, p, c) = |x − p| ≤ c + 1e-9`, defines inside, and an edge point counts as inside.
    It's used by `swingBand`'s quantile reasoning, its tests and the measurement script, with a tie-case test.
  - **Null when:** there's no full window (no rolling points), no decided match, or `p` is 0 or 1 (a degenerate,
    zero-width band).
  - The centre is the pooled rate, which includes the up-to-19 reach-back matches. It can sit a few points off the
    chart's period-average line on a short period. That's accepted and noted in the chart's code comment. Centring on
    the period average would mix two pools in one statistic.
- **Constants** in `src/shared/trends.ts`: `SWING_SHUFFLES = 1000`, `SWING_COVERAGE = 0.99`, `SWING_SEED` (fixed, so a
  reload draws the same band).
- **Server:** `rolling()` in `pages.ts` also returns `swing`. `periodResponse` gains `swing: { lo, hi, n } | null`
  (documented as for the By match win % line, over the request's window).
  - **Logging:** `logger.info(C, "swing", { matches, points, halfWidth, ms })`. It answers how wide the band was,
    over how many matches, and whether it's slow on all time.
  - **Error handling:** none new. The function is pure over in-memory arrays, and a null is a normal outcome.
- **Registry rule `swing_band` (new, v1, applied read):** "Trends' By match win % line shows an everyday swing band:
  the pooled win % over the windows' matches ± the half-width that SWING_COVERAGE of SWING_SHUFFLES seeded shuffles
  of those matches keep their whole rolling line inside." Constants `{ SWING_SHUFFLES, SWING_COVERAGE }`. It follows
  the sequence after `trends_tiers` (one rule at a time).
- **Measurement (stat-honesty: a new method).** Run a throwaway script on a scratch branch off the audit script
  (`git show 7cb996f:scripts/honesty-audit.ts`), over the real DB, for last 30 days, each of the last 3 seasons, and
  all time, Classic, window 20. For each, record:
  - the band's half-width;
  - as a sanity check only, the share of 1,000 *fresh-seed* shuffled lines that leave the band (about 1% by
    construction, so it shows the code works rather than the method);
  - **the figure that counts (review finding 4):** across every stepped week, month and season with a band, how
    often the real line leaves its band (M8 expects near 1% if the line is mostly noise);
  - the server ms on all time, against a budget: if the band takes more than 50 ms on all time, it moves on demand
    (computed only for a By match request with `metric=win`) instead of on every period request (review finding 7).
  The figures go into this plan and the rule's evidence.

### 6. Prototype the band look (`prototype` skill, throwaway branch `prototype/swing-band`, never merged)
- 2–3 switchable variants on the real By match win % chart, using step 5's real band:
  - **A**, a faint shaded fill behind the line;
  - **B**, dashed edge lines;
  - **C**, the fill plus small edge labels ("everyday swing 31–69%").
  Each comes with its key entry.
- The user picks. Record the verdict and the rejected looks here. **Pause point:** step 7 waits for the pick (steps
  1–5 can finish first).

### 7. Build the chosen band look
- In `TrendChart` (`Plot`), only when `mode === "match"`, `metric === "win"` and `view.swing` isn't null:
  - draw the band behind the line, in `lineGeometry`'s y scale. A pure `bandGeometry(swing, g)` in `trend-chart.ts`
    returns the y edges, clamped to the plot;
  - add a key entry ("everyday swing");
  - `chartSummary` gains "; everyday swing 31–69% over 214 matches" for screen readers. The key entry's title says
    the same. The response's `swing` carries `n` (pool size) for this (review finding 8);
  - colours come from existing tokens in `src/web/styles/tokens.css` (the dataviz skill is loaded at this step).
- The motion follows the line's existing draw/tween: the band fades in with the dots, with no new animation model.

### 8. Docs
- BACKLOG: close the a11y item and the WP3 item (with the record path). Update "Next up" step 5 to "next is WP4".
- Audit plan: mark the WP3 line done.
- `PROJECT_INDEX.md`: add `random.ts`, `swingBand`, `playlistsShown`/`swing` in the period response, and the new
  rules.
- `docs/definitions.md` is regenerated.

## Noise:
Answers for each new or changed number.
- **Trends tile tiers** (Win %, Shooting %, six per-game):
  1. **Unit and n:** decided matches for Win %, shots for Shooting %, matches for per-game (Demos taken: its own
     matches). n shows under the value via `TierNote`.
  2. **Floor:** MIN_N 10 per side for rates. Per-game needs SESSION_MIN_N 5 in the period and BASELINE_MIN_N 10 in the
     previous period. Under the floor reads FEW, worded by why (`tierSentence`).
  3. **Comparison:** two-proportion z (rates) and two-sample z (means) at NOISE_Z 2.5, through `rateJudged` and
     `meanJudged`. No flat %. Both periods carry noise, which these tests count (audit row 6).
  4. **Many stats scanned at once:** eight tiles at 2.5. No top-3 cap: each tile is its own claim, as WP2's per-game
     cards ruled. The cap applies only to highlight lists.
  5. **Wording:** the three tiers via the pill and `tierSentence`. Arrow and colour show only when higher or lower.
  6. **Scope words:** the tiles are "you" (your stats), with the same filters on both periods. No change.
  7. **Mode mix:** a shift in the 2v2/3v3 share between periods can move a per-game tier by itself. Step 4's note
     covers the per-game *line* only (user's trigger). The tiles' mix effect is left to the existing BACKLOG item
     "Per-mode playlist categories vs a mode-matched baseline" (Option B fixes it at the root), and this plan says so.
  8. **Session length:** not a count claim. N/A.
  9. **Facts vs claims:** the values are facts and stay. Only the comparison is tiered.
  10. **Rules registry:** new rule `trends_tiers`.
  - **Measurement:** none, since it's the house method (WP1's tests cover it).
- **Swing band:**
  1. **Unit and n:** the rolling window of `size` played matches (in the heading already) and the pool size. The
     key says "everyday swing", and the summary gives the range.
  2. **Floor:** no band without a full window or with a degenerate pool.
  3. **Comparison:** a seeded permutation null on the line itself, 99% simultaneous coverage. This is a new method,
     measured in step 5.
  4. **Many stats scanned at once:** simultaneous coverage handles the many overlapping points (the audit's reason
     against a ±SE band).
  5. **Wording:** "everyday swing", no "significant". Inside the band reads as chance, and no claim is made outside
     it.
  6. **Scope words:** the same filters as the line.
  7. **Mode mix:** win % isn't mix-driven like the per-game stats (the audit flagged only the per-game lines).
  8. **Session length:** N/A.
  9. **Facts vs claims:** the band is the claim; the line stays as fact.
  10. **Rules registry:** new rule `swing_band`.
- **Team-size note:** a caveat, not a number. No test needed. It shows only when the shown matches really mix team
  sizes.

## Interaction contract
| Trigger | What shows | Focus |
|---|---|---|
| Click/Enter/Space on a tile | picks the charted metric (unchanged); `aria-pressed` | stays on the tile |
| Hover the pill | `title` = full tier sentence | — |
| Screen reader on a tile button | name: label, value, average, n; description: the tier sentence | — |
| Period ‹ › / quick pick / filter / teammate change | tiles, pills, note and band re-render from the new response (existing loading model) | unchanged |
| By date ↔ By match | band only in By match on Win %; note in both on a per-game metric | stays on the toggle |
| Metric switch to/from Win % | band appears or goes; note appears or goes | stays on the tile |
| No previous period / previous with 0 matches | no pill, empty comparison line | — |
| Reload | the same band (fixed seed) | — |
| Fetch error / slow load | existing Trends page states, unchanged | — |

## Files
- `src/web/components/StatCard.tsx`, `src/web/components/TierPill.tsx`
- `src/web/logic/tiers.ts`, `src/web/logic/recap.ts`, `src/web/pages/recap/Overview.tsx`
- `src/web/logic/trends.ts`, `src/web/logic/trend-chart.ts`, `src/web/pages/trends/MetricTiles.tsx`,
  `src/web/pages/trends/TrendChart.tsx`, `src/web/pages/trends/Trends.module.css`
- `src/shared/trends.ts`, `src/shared/random.ts` (new), `src/shared/playlists.ts`,
  `src/shared/schemas/responses.ts`, `src/shared/noise.test.ts`
- `src/server/api/pages.ts`, `src/server/rules/registry.ts`, `docs/definitions.md`,
  `src/server/rules/constant-pins.json`
- Tests: `src/web/logic/{tiers,recap,trends,trend-chart}.test.ts`, `src/shared/{trends,random,playlists}.test.ts`,
  `src/server/api/pages.test.ts`, `test/e2e/{trends,trends-few,recap}.spec.ts`, `test/e2e/pills.ts` (new)

## Steps
1. Copy this plan to `docs/plans/2026-12-10-wp3-trends-tiers.md`.
2. §1 a11y, TDD:
   - an e2e that fails today: a Trends tile button with a pill has an accessible name without the sentence and an
     `toHaveAccessibleDescription` equal to it. It's written against step 3's tiles, so steps 2–3 land together. A
     Recap div card keeps its `.visually-hidden` sentence (existing recap.spec assertions).
3. §2 + §3:
   - unit tests first for the moved builders (existing recap tests move with them) and for `metricJudged`: each
     few/usual/higher/lower case, prev null or empty, Demos taken over its own n, lower-is-better colour;
   - then MetricTiles;
   - extract recap.spec's "pill clear of every word at 320px" check into a shared `test/e2e/pills.ts` helper and run
     it on Trends tiles too;
   - then `trends_tiers` through the rule sequence.
4. §4 note:
   - tests for `teamSizesOf`/`teamSizeNote`, including Extra with Hoops and Snow Day, and Quads with 3v3;
   - `playlistsShown` in `src/server/api/pages.test.ts` (the `period()` tests): a classic-ranked mix, a teammate
     filter dropping the only 3v3, and a single-playlist filter;
   - then an e2e for the note shown and hidden.
5. §5 band core: TDD `random.ts` and `swingBand`:
   - fixed-seed determinism;
   - null cases;
   - an alternating vs a streaky sequence with the same counts gives the identical band (canonical pool);
   - c is larger at 400 points than at 25 (far apart, one seed);
   - an `insideSwing` tie case at exactly p ± c;
   - a 100%-coverage sanity check against brute force on a tiny pool.
   Then the API field, logging (fire the call once and read the real log line), `swing_band` through the sequence,
   and the measurement script, recording its figures here.
   - Offer `/compact` here (midpoint, suite green).
6. §6 prototype (pause for the user's pick).
7. §7 build the chosen look: tests for `bandGeometry` and `chartSummary`, then the e2e for the band shown only on By
   match Win %.
8. §8 docs.
9. `bun run check` and `bun run e2e` (including 320px), then a real-browser pass via `/run` and Claude in Chrome at
   320/768/1024/1440:
   - keyboard-only on the tiles;
   - no console errors;
   - the states: a 2-match running week (FEW pills), all time (no pills), By match Win % (band), Goals on Classic
     (note).
   Then `independent-review-pass`.

## Verification
- `bun run check` (typecheck, lint, vitest) is green, and `bun run e2e` is green, including the new Trends a11y,
  pill-overlap, note and band specs.
- `bun run rules-diff` reports no stored match moved for either new read rule. `bun run definitions` leaves no diff
  after regenerating.
- The measurement figures for the band are recorded (fresh-seed exit share ≈ 1%, within the 1–2% bar), and so is the
  all-time ms.
- Browser pass as in step 9, plus a usability read: the tile reads as value, average and n, and the band and note
  read without explanation.
- Residual for the user to check by eye: how the band reads across themes, and on long all-time lines.

## Results

### Swing band measurement (step 5, 2026-12-10)
A throwaway script (untracked, deleted after the run) read the dev tracker.db read-only through `createPages`, Classic,
window 20, with the shipped constants (1,000 shuffles, 99%, fixed seed). 422 played Classic matches in all.

| period | matches in the windows | half-width | band | fresh-seed exit (sanity) | real line leaves | server ms |
|---|---|---|---|---|---|---|
| last 30 days | 231 | 41.0 pts | 7–89% | 0.9% | no | 10 |
| season 3 | 422 | 41.4 pts | 7–90% | 0.2% | no | 11 |
| all time | 422 | 41.4 pts | 7–90% | 0.2% | no | 9 |

- Seasons 2 and 4 hold no full window under Classic, so no band.
- **The figure that counts, the real line against its band** across every stepped period with a band: weeks 0 of 7,
  months 1 of 3, seasons 0 of 1. That's 1 exit in 11 periods. It's too few periods to estimate a rate; it's
  consistent with M8 (the rolling win % line is mostly chance), and the one month that leaves is worth a look in the
  browser pass.
- **Fresh-seed exits** are at or under 1%, never over. They fall under 1% on long lines because points land on k/d
  values, so many shuffles tie exactly at the half-width and count as inside (`insideSwing`). Conservative, not
  broken.
- **Speed:** all time ran 7, 8, 8, 7 and 7 ms on five more calls, well under the 50 ms budget, so the band stays on
  every period request.
- **The band is wide.** A rolling 20 swings about ±41 points on chance alone over a few hundred matches. That's the
  honest answer the audit predicted, and it's what the prototype has to make readable.
- A real log line: `{"event":"swing","fields":{"matches":422,"points":403,"halfWidth":0.414354066985646,"ms":7}}`.

### Chance range measurement, every metric (A5, 2026-12-10)
Two throwaway scripts (untracked, deleted after the run) read the dev tracker.db read-only, using the generalised
`chanceRange` and `rangePair` with the shipped constants. Classic has 422 played matches, Doubles (11) 230 and
Standard (13) 83. Seasons 2 and 4 hold no Classic match.

**Ranges under Classic, Auto window** (last 30 days: 212 matches, so Auto is 30; season 3 and all time: 422, so 50):

| metric | last 30 days (w30) | all time (w50) | all time (w20, for step 5) |
|---|---|---|---|
| Win % | 17–80% | 24–73% | 7–90% |
| Goals | 0.54–2.23 | 0.75–2.16 | 0.26–2.65 |
| Shots | 1.60–4.03 | 1.88–3.96 | 1.14–4.70 |
| Shooting % | 28–70% | 34–66% | 21–79% |
| Assists | 0.02–0.87 | 0.13–0.80 | 0.00–1.10 |
| Saves | 0.58–2.27 | 0.79–2.04 | 0.33–2.50 |
| Demos | 0.00–0.77 | 0.02–0.62 | 0.00–0.90 |
| Demos taken | 0.00–0.77 | 0.04–0.76 | 0.00–1.05 |

**(a) Fresh-seed exit share, at 10,000 shuffles** (1,000 is too noisy at 1%: its SD is about 0.3 pts):
- **Auto windows** (last 30 days w30, all time w50): every metric falls between 0.49% and 1.63%. Demos taken on all
  time w50 is 0.49%, just under the bar.
- **Window 20:** some metrics fall under 0.5%:
  - last 30 days: assists 0.19%, saves 0.43%;
  - all time: assists 0.36%, demos 0.37%.
- **Why:** shuffles that land exactly on the edge count as inside (`insideRange`). Small integer counts tie a lot:
  0.4–1.2% of shuffles land on the edge for per-game stats, and almost none for Shooting %. Exits plus edge ties
  always come to 0.69–3.08%.
- So the low shares are the conservative direction (a range a little wide), not a broken method. Shooting %, which
  barely ties, sits at 0.93–1.13%.

**(b) Speed:** one all-time range end to end, with the read: 28–32 ms per metric (read 17–22 ms, range about 9–10
ms). **Passes** the 50 ms budget.

**(c) Mode mix:** how often the real line leaves its range, Auto window, over stepped weeks + months + seasons:

| metric | Classic | Doubles alone | Standard alone |
|---|---|---|---|
| Win % | 0 of 11 | 2 of 11 | 0 of 6 |
| Goals | 2 of 11 | 0 of 11 | 0 of 6 |
| Shots | 4 of 11 | 0 of 11 | 0 of 6 |
| other per-game | 0 of 11 | 0 of 11 | 0 of 6 |

- At window 20, Classic Shots leaves in 5 of 11.
- Goals and Shots leave their ranges only under the 2v2/3v3 mix and never within one playlist. So by rule (c) the mix
  drives the exits.
- Doubles Win % left in 2 of 11 periods; Classic Win % never did.

**Outcome:** (b) passes. (c) triggers: per-game ranges show only when the shown matches hold one team size. Under a
strict reading, (a) fails some metric and window pairs at window 20 only, and they all fail on the conservative side.
Both outcomes go to the user before step 6.

**User decision (2026-12-10):** every metric keeps its range. The lower bound of (a) is restated as exits plus edge
ties ≥ 0.5%: on stepped values the 99% edge can't land exactly on 1%, and counting the edge as inside errs toward
"may be chance". (c) applies as written: per-game ranges only when `teamSizesOf(playlistsShown)` has one size.

**Revisited by the user the same day:** under the default Classic filter, 6 of 8 charts get no band. Four options were
weighed:
1. keep (c);
2. gate only Goals and Shots, the two that left their ranges;
3. show every band with the note as a caveat;
4. a stratified shuffle within team size.

(c) stands for now. Proper use is to watch trends within one team size or mode. Option 4 waits for the playlist filter
redesign: it goes on the BACKLOG item "Per-mode playlist categories vs a mode-matched baseline".

## Plan review
`plan-reviewer` (opus), round 1. The verdict was a sound approach. Every finding is folded in:
1. **Med:** Extra mixes team sizes too (Hoops and Heatseeker 2v2, Snow Day, Rumble and Dropshot 3v3, Quads 4v4), and
   "Pick Doubles or Standard" is wrong under classic-ranked and Extra. → §4 maps the Extra sizes, triggers on more than
   one size, and says "pick one playlist".
2. **Med:** an alternating-vs-streaky equality test would fail, because the same-seed Fisher–Yates permutes different
   inputs differently. → The pool is rebuilt canonically from counts.
3. **Med:** the band's edges are reachable k/d values, and ≤ vs < was undefined. → One `insideSwing` helper (≤ with
   1e-9) and a tie test.
4. **Low/med:** the fresh-seed exit share is self-fulfilling. → Kept as a sanity check, and the real-line exit rate
   across stepped periods is now the recorded figure.
5. **Low:** the wrong test file was named. → `pages.test.ts`, with three cases.
6. **Low:** By match reach-back isn't in `playlistsShown`. → Accepted with a code comment (rare; a second field
   isn't worth it).
7. **Low:** the band is computed on every period request. → A 50 ms all-time budget, or it moves on demand.
8. **Low:** the Noise answer claimed the pool n is shown. → `swing.n` goes into the summary and the key title.
9. **Low:** "c grows with points" was fragile at nearby sizes. → Tested at 25 vs 400.

## Review log

### Round 1 (2026-12-10): code-review high, arch-reviewer (opus), security-reviewer, /simplify
Substantial by design tier (about 570 changed non-test lines). Snapshot: `1271d40` (a commit-tree of the working
tree; `git stash create` refuses intent-to-add entries).

**code-review high**
1. Duel per-game lines never got a chance range: `TEAM_SIZE` left out 1, 10 and 53, so `rangeShown` saw no size and no
   note said why. **[Fixed]** Duels map to 1; `rangeShown(goals, [10, 1])` test. (arch-reviewer found it too.)
2. After a live match, the range could refetch and land before the period, pooling a match the line doesn't show.
   **[Fixed]** `useRange` keys on the period answer's `dataUpdatedAt` and waits while the period refetches; the
   shown band stays meanwhile.
3. Under x=auto, picking a bigger window can push the line under the By match minimum, so the chart drops to By date
   and the picker goes. **[Deferred → BACKLOG]** Watch list (outside the interaction contract; By match stays one
   click away).
4. While the next period loads, `Auto (n)` and the heading read the old period. **[Verified, no fix needed]** That's
   the page's dimmed placeholder state, as every other number on it.
5. Shooting %'s range stops at 100% while a window with goals not counted as shots could pass it.
   **[Deferred → BACKLOG]** Unseen input shape: Watch list, fitted when a real window shows it.
6. The range runs synchronously and grows with history. **[Deferred → BACKLOG]** Watch list on the logged `ms`.
7. Two sources for which metrics are rates. **[Fixed]** Web uses `isRateMetric`; `METRICS` loses `rate`.

**arch-reviewer (opus)**
1. Duel gap (Med). **[Fixed]** as code-review 1.
2. The one-team-size gate lived only in the client. **[Fixed]** `rangeShown` moved to `src/shared/trends.ts`;
   `range()` returns null on a mix, logged `skipped: "team_sizes"`.
3. `range()` gave no log line for an unknown season. **[Fixed]** Logged `skipped: "unknown_season"`; it stays a 200
   with null, as the page never asks for one.
4. `RANGE_SEED` wasn't pinned. **[Fixed]** In `chance_range`'s constants and constant-pins.json.
5. `rangeParams.window` rebuilt `windowParam`'s parse. **[Fixed]** `windowParam.pipe(z.literal(WINDOWS))`.
6. Duplicate rate lists. **[Fixed]** as code-review 7.
7. `retire`'s impossible `undefined` branch. **[Fixed]** `RETIRED` is a Map; `get()` passes the new key.
8. `metricJudged` doc hardcoded 5 and 10. **[Fixed]** Names the constants.
9. Missing blank line after `rangePair`. **[Fixed]**
10. `chartSummary`'s 7 params; `useRange`'s `window: number`. **[Verified, no fix needed]** Nits, no drift risk now.
11. rules-diff not recorded. **[Fixed]** `bun run rules-diff`: recomputed 471, failed 0, no change.

**security-reviewer:** no findings.

**/simplify** (4 angles). Applied: `range()` reads only the results for its reach-back (no session cut); one
`skip` helper for its two null paths; `TrendChart` derives `chance` and `band` from one `live` range; the
`isRate` alias dropped; `TEAM_SIZE` no longer exported; a stray blank line in Settings.module.css. Skipped:
`TEAM_SIZE` into `PLAYLISTS` and one per-metric descriptor (no third use yet); `insideRange` kept as the tested
edge rule; `retire` folded into `convert` (different behaviour); a shared period cache, a reused shuffle buffer and
`window=auto` on `/api/range` (within budget; Watch list on `ms`); the gate over reach-back matches (the user's
rule is the shown matches).

**After the fixes:** typecheck and lint clean; vitest 2,523 passed, 1 skipped, 1 failed (the tray timing test under
load; 7/7 alone); `bun run e2e` 189/189.

### Round 2 (2026-12-10): correctness-reviewer, arch-reviewer (sonnet), security-reviewer on `git diff 1271d40`
- **security:** no findings.
- **arch:** two stray blank lines (`src/web/logic/trends.ts`, `trend-chart.test.ts`). **[Fixed]** (nit)
- **correctness:** round 1's fix 2 is only part-closed. A live match invalidates every query but settings
  (`staleAfterLive`), so the enabled range still refetches beside the period and can land first; then the new
  `asOf` key drops the band and asks again. Second finding on the same loading race → taken to the user (stop rule).
  **[Fixed]** per the user's pick (2026-12-11): `invalidateFresh` never refetches or cancels a `range` query, for
  every caller; the range is keyed on the period answer's `dataUpdatedAt`, so it refetches only once its line lands.
  The `!period.isFetching` gate went with it. Test: `invalidation.test.ts`, a range under all three predicates.
  The other option offered was to accept the brief mismatch on the Watch list.
- **correctness (nit):** every period refetch makes a new range key and request, even with unchanged data.
  **[Verified, no fix needed]** About 30 ms each; no loop.

### Round 3 (2026-12-11): correctness-reviewer, security-reviewer on the invalidation fix
`invalidation.ts` was outside round 1's diff, so the delta got correctness and security again (it's small and holds
no new design, so the rest of the table wasn't re-run).
- **security:** no findings (an account switch refetches the period, so a cached range can't cross accounts).
- **correctness (nit):** the band goes for one round trip after each live refetch. **[Verified, no fix needed]**
  This is the behaviour the user picked.
- **correctness (risk):** a range that fails while its period succeeds isn't retried until the period refetches, an
  input changes or the page remounts. **[Verified, no fix needed]** The line drops just the range and a warning is
  logged; any match, filter, tile or window change retries it.
- No new finding: the review is done. After round 3: typecheck and lint clean; vitest 2,525 passed, 1 skipped;
  Trends e2e 26/26; full `bun run e2e` 189/189.
