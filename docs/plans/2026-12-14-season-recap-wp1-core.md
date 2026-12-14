# Season recap WP1: core and endpoint

Tier: Substantial

## Context

BACKLOG "Next up" step 6 builds the season recap from the frozen map `docs/plans/2026-12-12-season-recap-map.md`
(frozen 2026-12-14) in five work packages. WP1 is the server core every later package reads: which seasons are
finished and available, which matches count, the 30-match floor, the Season in numbers card's data, the
dismissed-banner state, the logs. No UI (WP4 builds the Stage, banner and Trends link on top of this).

Binding decisions (map "Decisions so far"): **Build rules** (compute on read, nothing snapshotted; `periodRange` /
period selection plus `isCounted`, so totals agree with Trends; days split at `DAY_CUTOFF_HOUR`; Trends' playlist
and teammate filters never apply; dismissed season server-side in `meta`, keyed by season id; logging list),
**Recap floor** (≥ 30 counted matches, one registry rule, no coverage minimum, below it no recap, a quiet line
with the count), **Partial seasons** (shown, coverage on the first card), **Matches counted** (Classic + Duel +
Extra; private, offline, hidden out; local start time decides the season). Added after the freeze (user,
2026-12-14, BACKLOG WP1 item): the recap becomes available **3 days after the season ends**, so a season-date fix
lands first; the 3 days are a registry stat rule.

User decision this session: besides `GET /api/recap/:season`, add `GET /api/recap/latest` (the banner's season,
worked out on the server) and `POST /api/recap/:season/dismiss`. The recap content is still computed in one place;
this revisits the map's "one endpoint" wording only for banner state, which the map didn't route.

## Step 0: housekeeping (before any code)

`git status` shows the map freeze docs uncommitted (`BACKLOG.md`, `PROJECT_INDEX.md`, the map). They are finished
work this task builds on: commit them alone first (`docs: season recap map frozen; WP1–WP5 on the backlog`). Then
save this plan as `docs/plans/2026-12-14-season-recap-wp1-core.md` and add it to PROJECT_INDEX "Plans".

## Design

### States of a season's recap (pure, `src/shared/recap.ts`, new)

From the season's `periodRange` (`src/shared/periods.ts:106`) and `now`:

- `running`: `range.running`, or no next season (open-ended), or the season hasn't begun. Nothing shows.
- `waiting`: ended, but `now < availableAt`, where `availableAt = dayStart(shiftDay(dayOf(range.to), RECAP_WAIT_DAYS))`
  (calendar days at the cutoff hour, DST-safe; S24 ends 14 Dec 04:00, available 17 Dec 04:00). Nothing shows: no
  banner, link or quiet line, since a date fix in this window may still move the count.
- `below_floor`: available, counted n < `RECAP_FLOOR` (30). Carries `counted` and `floor` for the quiet line.
- `ready`: available, n ≥ 30. Carries `dismissed` and the Season in numbers data.

Constants `RECAP_FLOOR = 30`, `RECAP_WAIT_DAYS = 3` live here (pure, imported by the registry).

### Season in numbers (pure, same module)

`seasonNumbers(counted: Played[], range, trackingStartDay)` reuses `aggregate` and `byPlaylist`
(`src/shared/aggregate.ts:181,230`) so matches, W, L, no-result, goals, assists, saves equal Trends' own
aggregate over the same matches. Adds:

- `playedMs`: sum of `endedAt − startedAt` over counted matches, each clamped at 0 (`summary.ts:409` gives
  `endedAt` 0 for a match with no events); the number clamped goes in the `recap` log (the card shows whole hours;
  display is WP4).
- `days`: distinct `dayOf(startedAt)` among counted matches.
- `mostPlayed`: the playlist id with most counted matches; a tie goes to the lower id (byPlaylist's order).
- `byPlaylist`: every playlist's `{ playlistId, matches, wins, losses }`, sorted by matches desc (WP4 groups the
  tail into "N other playlists"; win % and its "Too few to tell" under `MIN_N` are WP4's, on `logic/tiers`).
- `coverage`: `seasonWeeks = round(seasonDays / 7)`; tracking start = the day of your first counted match ever.
  `weeks = max(1, round(daysBetween(trackingStartDay, endDay) / 7))` when tracking started after the season's
  start day; partial only if that `weeks < seasonWeeks` (a start a day or two late rounds to the full count and
  reads as full): `{ partial: true, weeks, of: seasonWeeks, from: trackingStartDay }`, else
  `{ partial: false, weeks: seasonWeeks, of: seasonWeeks }`. S24 (23 Sep to S25's 14 Dec start, first match
  19 Oct): 8 of 12 weeks. `daysBetween` already exists in `src/web/logic/trends.ts:324`: move it to
  `src/shared/periods.ts`, export it, and import it back in `web/logic/trends.ts` (its tests there keep guarding it).

### Server (`src/server/api/recap.ts`, new: `createRecap({ reader, tracker, pages, logger, now })`)

- Match selection: refactor `periodMatches` (`src/server/api/pages.ts:248`) to call a new exported
  `pages.periodRows(spec, at, seasons)` → `{ range, rows }` (the played matches; `periodMatches` keeps adding the
  filter). The recap takes `rows.filter(m => isCounted(m.playlistId))`, so it shares Trends' exact path, account
  narrowing included, and no filter applies.
- Tracking start: min `startedAt` over `reader.readResults()` with `played && isCounted(playlistId)`.
- `get(id)`: unknown season → null (route answers 404 and logs `unknown_season`). Else the state above.
- `latest()`: seasons newest first by start date, each resolved on a **count-only path** (state from the range
  plus `periodRows` + `isCounted` length; no Season in numbers built, no `recap` log line); skip
  `running`/`waiting`/`below_floor`; the first `ready` one is the candidate; returns `{ banner: { id, name } | null }`,
  null when that candidate is dismissed (no falling back to an older one past a dismissed newer recap: "always the
  latest"). `get()` and `latest()` share one `stateOf(season)` so the rule lives once.
- `dismiss(id)`: unknown → 404; a season not `ready` → 409 and a `dismiss_refused` log with its state (Dismiss is
  "the only thing that removes it for good", so it can't be pre-dismissed); else `INSERT … ON CONFLICT DO UPDATE`
  meta key `dismissKey(id)` (`recap_dismissed:<id>`) = `now` (same upsert as `release-recompute.ts:101`); answers
  with `latest()` (what the page shows after).
- `seasons.remove` (`src/server/seasons.ts:78`) also deletes `dismissKey(id)`, imported from one exported helper so
  the key can't drift: season ids are `INTEGER PRIMARY KEY` without AUTOINCREMENT, so a deleted newest id can be
  reused by the next added season. (`dismissKey` lives in a leaf module both can import without `seasons.ts`
  depending on the API layer, e.g. `src/server/recap-meta.ts`.)

Routes in `src/server/api/index.ts` next to `/api/seasons`: `GET /api/recap/latest`, `GET /api/recap/:id`,
`POST /api/recap/:id/dismiss`; params via `seasonIdParams` (it parses `id`, so the segment is `:id`; the router
ranks literal segments first, so `latest` is never read as an id). Response shapes in
`src/shared/schemas/responses.ts`: `recapResponse` (discriminated on `state`, with `season: { id, name }`) and
`recapLatestResponse`.

### Registry (`src/server/rules/registry.ts`, area `queries`, applied `read`, v1, ref the WP1 plan + map)

1. `season_recap_floor` `{ RECAP_FLOOR }`: a finished season gets a recap at ≥ 30 counted matches; evidence: at
   about 30, Best night, Streaks, Comebacks and Close games can all have material (map, Recap floor).
2. `season_recap_wait` `{ RECAP_WAIT_DAYS }`: available 3 local days after the next season starts, at the cutoff;
   evidence: S25's start moved 9 → 14 Dec after the fact (user, 2026-12-14).
3. `season_recap_numbers`: the counted set and season rules, hours from match durations, days, most played and
   its tie, the coverage formula.

Added one at a time per CONTRIBUTING "Changing a stat rule": `bun run rules-diff` (expect nothing moved: read
rules), `bun run definitions`.

### Logging (category `recap`, via the existing `Logger`)

Questions they answer: which state did a season resolve to and why; how many matches counted vs the floor;
which cards were kept or gated; which rule versions produced it; why the banner did or didn't show.

- `recap` on every `get` only: `{ season, state, counted, floor, availableAt, clampedDurations, cards: { kept,
  gated }, claims: [], rules: { … } }` (WP1 has one card; later WPs fill `cards`/`claims`). `rules` comes from a
  small `ruleVersions(ids)` export in the registry over the three new rules plus `season_range`,
  `playlist_filters` (the counted set) and the rule holding `DAY_CUTOFF_HOUR`, so a moved recap can be explained.
- `recap_latest`: `{ candidate, dismissed, checked: [{ season, state }] }`; `recap_dismissed`: `{ season }`;
  `dismiss_refused`: `{ season, state }`; `unknown_season`: `{ season, route }` on a 404.
- Web events (banner shown/dismissed, seasons query failing, export failures) are WP4/WP5's.

## Noise (stat-honesty checklist)

1. Unit and n: counts over counted matches of one season; n (matches) is on the card; per-playlist rows carry
   their own n.
2. Floor: the recap as a whole at 30 (`season_recap_floor`). Per-playlist win % under `MIN_N` reads "Too few to
   tell" (WP4, existing `logic/tiers`); the server sends counts, not rates.
3. Comparison: none in WP1 (claims and the previous-season line are WP3).
4. Many stats scanned: none in WP1.
5. Wording: facts only ("205–224", "50 h", "30 days"); no tiers, arrows or colour.
6. Scope: counted set only (Classic + Duel + Extra); private, offline, hidden out; spectated out; left-early and
   no-result matches count as matches (no-result in neither W nor L), as in Trends.
7. Mode mix: no overall win %: the record is W–L counts, and win % appears only per playlist.
8. Session length: n/a (no "a lot" claim).
9. Facts vs claims: all facts; no test needed.
10. Registry: the three rules above. House method only, so no permutation run in WP1.

## Implementation order (TDD: each test written and seen red first)

1. Step 0 commit, plan copy, index line.
2. Move `daysBetween` to `periods.ts` (a test there first; the web's trends tests stay green).
3. `src/shared/recap.ts` + `recap.test.ts` (TZ UTC like `pages.test.ts`): states incl. the exact `availableAt`
   instant, a season with no next row, a future season; one `availableAt` case under `Europe/London` across the
   March DST change; floor at 29/30; coverage full, partial, rounding, min 1, a late start that rounds to full
   reading `partial: false`, the S24-shaped 8-of-12 case; days with a 03:30 match counting the day before;
   `playedMs` with a clamped `endedAt` 0; most-played tie.
4. `periodRows` refactor in `pages.ts`; existing `pages.test.ts` stays green.
5. `src/server/api/recap.ts` + `recap.test.ts` on real storage (`seed()` pattern from `pages.test.ts:42`):
   private/offline/hidden and spectated excluded; recap matches/W/L/goals equal the sum of `pages.period`'s
   aggregates for the `classic`, `duel` and `extra` filters over the same season; editing the next season's start
   moves a match across and changes the count; deleting the next season → `running`; `latest` picks the newest
   ready, skips below-floor and waiting, falls back past a below-floor newer season, returns null once dismissed,
   and a newer ready season replaces an undismissed older one; `latest` writes no `recap` line; dismiss writes
   meta and survives a date edit; dismissing a running, waiting or below-floor season is refused and logged;
   deleting a season drops its meta row; logs carry the fields above (`memoryLogger`).
6. Routes + schemas; `api.test.ts`: 200 shapes, 404 + `unknown_season` log, dismiss round trip and 409, `latest`
   not captured by `:id`.
7. Registry rules one at a time, `rules-diff`, `definitions`.
8. `bun run check`, `bun run e2e`.

Compact offer after step 5 is green.

## Verification

- `bun run check` (typecheck, lint zero warnings, unit tests) and `bun run e2e`.
- Real data, read-only: copy the dev install's `tracker.db` to a temp dir, then a throwaway script (in `%TEMP%`,
  not committed) builds `createRecap` over it with `now` = 17 Dec 2026 05:00 and prints S24's result. Expect
  `ready`, counted ≈ 433 plus any 9–13 Dec matches, coverage 8 of 12 from 19 Oct, and matches equal to Trends' S24
  totals for Classic + Duel + Extra (read from the same copy via `pages.period`). With `now` = today (14 Dec) it
  must say `waiting`. Record the recomputed S24 figures (aggregates only) in the plan's Results.
- Read the `recap` log line from that run once.

## Documentation on finish

Commit body (the 3-day state behaviour and the `latest`/dismiss routes); PROJECT_INDEX code layout lines for
`shared/recap.ts` and `api/recap.ts`; BACKLOG WP1 ticked; plan Results and Review log. No ADR (within the map's
decisions).

## Plan review

`plan-reviewer` (opus), 2026-12-14. All folded in:
1. Route param must be `:id` for `seasonIdParams` → routes renamed.
2. `daysBetween` exists in `web/logic/trends.ts:324` → moved to `periods.ts`, not duplicated; one name.
3. `latest()` would build full data and log per season → count-only path, `recap` logged by `get()` only.
4. Dismiss accepted any existing season → 409 + `dismiss_refused` unless `ready`, tested.
5. Coverage could read "12 of 12, partial" → partial only when `weeks < of`, tested.
6. `endedAt` can be 0 → durations clamped at 0, count logged, tested.
7. Rule versions too narrow → `season_range`, `playlist_filters`, the cutoff rule added.
8. DST untested → one `Europe/London` case.
9. Route order note unneeded → dropped (router ranks literals first); the test stays.
10. Meta key in two files → one `dismissKey` in a leaf module.

## Results

Built as planned, 2026-12-14. One order change: the three registry rules went in before `api/recap.ts` (not after
the routes), so the `recap` log's `ruleVersions` had real rules to name; each still went in alone with
`rules-diff` (no change, 471 matches recomputed, each time) and `definitions` (93 rules).

- `ended` is read off the range alone: `recapStatus` treats a range as finished only when `!running && to <= now`.
  That covers the open-ended newest season and a season not begun (its range ends after now) without a separate
  "has a next season" flag.
- `POST /api/recap/:id/dismiss` answers 200 with `{ banner }` (`recapLatestResponse`, what the page shows after), `{ error: "not_found" }` (404) or `{ error: "not_ready", state }` (409,
  `recapNotReady`).
- Tests: `shared/periods.test.ts` (`daysBetween`, 5), `shared/recap.test.ts` (11), `server/api/recap.test.ts` (13;
  removing the meta delete in `seasons.remove` or the `isCounted` filter each turns one red),
  `api.test.ts` season recap (3), `registry.test.ts` `ruleVersions` (1).
- `bun run check`: 2579 passed, 1 skipped; lint and typecheck clean. `bun run e2e`: 189 passed.

Real data, read-only (a `VACUUM INTO` copy of the dev install's `tracker.db`, throwaway script in `%TEMP%`):

- The dev install still has S25 at 9 Dec (the repo's `seasons.json` says 14 Dec; the daily file sync hasn't moved
  it yet). On that copy S24 is already `ready` at 14 Dec, which is the case the 3-day wait exists for; with S25
  at 9 Dec the coverage reads 7 of 11 weeks.
- With S25 set to 14 Dec in the copy only: at 14 Dec 06:00 local S24 is `waiting`, `availableAt` 17 Dec 04:00
  local, `latest` null (checked S25 running, S24 waiting, S23 and S22 below the floor). At 17 Dec 05:00: `ready`,
  433 counted (no 9–13 Dec matches), 205–224 with 4 no-result, goals 633, assists 199, saves 621, about 50.0 h
  played (no clamped durations), 30 days, most played playlist 11, coverage 8 of 12 weeks from 19 Oct. Matches,
  W, L, goals, assists and saves equal the sum of Trends' Classic, Duel and Extra aggregates over S24 exactly.
- The `recap` line read once: `{ season: 3, state: "ready", counted: 433, floor: 30, availableAt, clampedDurations:
  0, cards: { kept: ["numbers"], gated: [] }, claims: [], rules: { season_recap_floor: 1, season_recap_wait: 1,
  season_recap_numbers: 1, season_range: 1, playlist_filters: 5, local_day: 1 } }`.

## Review log

Diff classified Substantial (design tier; 374 non-test lines). Snapshot for re-rounds: `5308c338`.

**Round 1**: `/code-review high`, `arch-reviewer` (opus), `security-reviewer`, `/simplify` (4 angles).

- security: no findings (the write guard covers the dismiss POST; ids go through `seasonIdParams`; SQL parameterized).
- arch: PROJECT_INDEX past the 50-entry cap. [Fixed] (account-profiles plan and review moved to the archive.)
- arch: `shared/recap.ts` layout line sits in the update/backup run. [Verified, no fix needed] (there is no
  grouped `shared/` run to move it to).
- arch: Results described `dismiss` as answering `{ ok, latest }`; the HTTP 200 body is `{ banner }`. [Fixed]
- arch: BACKLOG WP1 not ticked yet. [Fixed] (ticked with the commit).
- arch + code-review: `latest()` reads every season's matches, running and waiting ones included. [Fixed]
  (`stateOnly` settles running/waiting from the range, reads matches only past the wait.)
- code-review: a season under half a week read coverage "0 of 0". [Fixed] (`of` at least 1; test added, seen red.)
- code-review: deleting season N+1 reopens N, and N's old dismissal survives when it finishes again.
  [Verified, no fix needed] (the plan keeps a dismissal across date edits; a reopened season is the same
  season, and Dismiss is "the only thing that removes it for good").
- code-review: a second dismiss overwrites the stored time. [Verified, no fix needed] (nothing reads the value;
  presence is the state).
- arch + code-review + simplify: `trackingStartDay` scans all results on each ready `get`. [Verified, no fix
  needed] (about 470 matches; the plan names `readResults`; a `MIN(started_at)` reader if logs show it slow.)
- simplify: `coverageOf` duplicated the full-coverage literal. [Fixed]
- simplify, skipped: a `setMeta` helper (two call sites); log placeholders `cards.gated`/`claims` (the plan's
  log shape, filled by WP2/WP3); `DismissResult` vs `recapNotReady` enum (already compile-checked in
  `recapDismissed`); dismissed flag as a `seasons` column (the map's Build rules put it in `meta`); a
  count-free `recapStatus` split (the 0 count is never read before the wait ends); `isCounted` pushed into
  `periodRows` (Trends' rows need the uncounted ones for the filter).

**Round 2** (delta `git diff 5308c338`): `correctness-reviewer` (sonnet), `security-reviewer`. No findings; both
[Fixed] entries close without regressions. Review done: 2 rounds, 5 fixed, nothing deferred or disputed.
`bun run check` after the fixes: 2580 passed, 1 skipped.
