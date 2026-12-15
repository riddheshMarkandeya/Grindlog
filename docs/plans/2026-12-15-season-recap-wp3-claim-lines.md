# Season recap WP3: claim lines

Tier: Substantial

## Context

BACKLOG "Next up" step 6 builds the season recap from the frozen map `docs/plans/2026-12-12-season-recap-map.md`.
WP1 (`858e385`) built state, counted set, Season in numbers and `GET /api/recap/:id`; WP2 (`f9741d8`) built the fact
cards. WP3 adds **claim lines**: tested win-rate comparisons that attach to a shown card only when they clear the noise
bar and say something positive. No UI or wording strings (WP4); the response carries what WP4 needs to word them.

Binding (map "Card list", "Partial baseline", "Build rules", "Unseen card states"):
- Claims are never cards, only lines on a related card. A fail drops the line (no filler).
- Per playlist: only playlists with ≥ 60 decided matches this season, tested against the rest of that playlist's
  season, with the playlist named and n shown.
- Positive only. At most 3 per recap, strongest |z| first, z ≥ 2.5 (`NOISE_Z`).
- Previous season: only the season directly before. Both seasons need ≥ 60 decided matches in the playlist, else no
  line and no substitute. Win rate per playlist, a line on Season in numbers, sharing the cap. A partly tracked
  previous season is a fair baseline (no coverage minimum); its coverage is sent only when partial.
- Ranked Doubles vs Ranked Standard: each ≥ 60 decided, a line on Season in numbers under the better one.
- Each claim's (group A, group B, test, positive direction) is written down. The seeded permutation null runs on S24
  before shipping, with noise lines per recap recorded.
- Logging: the `recap` event lists each claim tested with n, z and kept or dropped (why).

**User decisions this session (2026-12-15):**
- **Tilt is dropped** as a claim. A positive tilt line can only be "won more right after a loss", which ranked
  matchmaking inflates (Trends' own `TILT_NOTE`), and splitting by playlist cuts sessions apart. Trends' Tilt view is
  unchanged. This is a scope cut against the frozen map, recorded here, in the commit body and on the BACKLOG item.
- **Teammates compares any friend vs none**, one test per playlist (the S24 research's measure).

## Step 0

`git status` clean. Save this plan as `docs/plans/2026-12-15-season-recap-wp3-claim-lines.md`, add it to
PROJECT_INDEX "Plans", and reword the BACKLOG WP3 item (Tilt dropped, user 2026-12-15; any friend vs none).

## Design

### Claim set (`src/shared/recap-claims.ts`, new, pure)

The decided matches in a playlist are `result !== null` (no-result left out of every rate). For playlist P with
≥ `CLAIM_PLAYLIST_MIN` (60) decided this season:

| kind | host card | group A | group B | test | positive when |
|---|---|---|---|---|---|
| `teammates` | `teammates` | P's decided matches with ≥ 1 friend (`!withTeammate(m.friends, "solo")`) | P's solo decided matches | `twoProportionZ` on wins | A's win % higher |
| `overtime` | `closeGames` | P's decided matches with `m.overtime` | P's decided matches without | `twoProportionZ` on wins | A's win % higher |
| `late_goals` | `closeGames` | late goals (`clutchStats(P).clock.lateScored` of `lateScored + lateConceded`) | the other clock-checked goals (`yourGoals − lateScored` of `yourGoals + theirGoals − late`) | `twoProportionZ` on your team's share | A's share higher |
| `previous_season` | `numbers` | P's decided matches this season | P's decided matches in the season directly before (needs ≥ 60 there too) | `twoProportionZ` on wins | A's win % higher |

Plus one cross-playlist claim when Ranked Doubles (11) and Ranked Standard (13) each have ≥ 60 decided:
`ranked_split`, host `numbers`, A = the higher win % of the two, B = the other, two-proportion z, positive by
construction (worded "won more in X than in Y"; `playlistId` = the better one, so WP4 puts it under that bar).

Each group also needs ≥ `CLAIM_GROUP_MIN` (`MIN_N`, 10) on both sides, else the test isn't run (`group_min`).
`late_goals` counts goals, not matches: goals within a match aren't independent, so its null keeps each match's goals
together (see Noise). Group B includes overtime goals (clutch's `isLate` is regulation only and clutch exposes no
overtime-goal count); the rule text says so.

**Selection:** a claim is kept when z is not null, z ≥ `NOISE_Z` (one-sided: positive direction only) and its host
card is shown (not gated in `recapCards`). Kept claims sort by z descending, ties by the table's kind order, then
playlist id. The first `CLAIM_MAX` (3, = `STOOD_OUT_MAX`) are returned; the rest log `over_cap`. Drop reasons:
`group_min`, `below_bar`, `negative`, `host_gated`, `over_cap`.

**Input** (`ClaimsInput`, gathered by the server): `counted`, `goals` (already read for the cards), `shownCards:
Set<CardName | "numbers">`, `previous: { season: { id, name }, matches: Played[], coverage: Coverage } | null`.
`recapClaims(input) → { claims: RecapClaim[]; tested: ClaimLog[] }`.

`RecapClaim` (discriminated on `kind`, no z sent; WP4 never says "significant"):
`{ kind, card, playlistId, a: { k, n }, b: { k, n } }`, plus `previous: { season: { id, name }, coverage }` on
`previous_season` and `otherPlaylistId` on `ranked_split`. `ClaimLog`: `{ kind, playlistId, a, b, z, kept, reason }`.

Constants `CLAIM_PLAYLIST_MIN`, `CLAIM_GROUP_MIN` (= `MIN_N`), `CLAIM_MAX` (= `STOOD_OUT_MAX`) live in
`recap-claims.ts`, pinned by the registry. Reuse: `twoProportionZ`, `NOISE_Z`, `MIN_N`, `STOOD_OUT_MAX` (`noise.ts`),
`clutchStats` (`clutch.ts`), `withTeammate` (`teammate-filter.ts`).

### Shared tweaks

- `shared/recap.ts`: export `coverageOf` (the previous season's coverage, same formula and tracking start).
- `recap-cards.ts` unchanged: the server derives the shown cards with the existing `keptCards`.

### Server (`src/server/api/recap.ts`)

On a ready `get` only (never on `latest()`):
- Previous season: the season directly before by `seasonsByStart`; its range and counted matches from the existing
  `stateOf(prev, at, seasons)` (Trends' `periodRows` path, so totals agree with Trends); coverage via
  `coverageOf(prev range, trackingStartDay)`. No season before → `previous: null`; a season before with 0 or few
  matches is passed as is and its playlists simply fail the 60 gate.
- `shownCards` = `"numbers"` + `keptCards(cards.cards)`; `goals` is the season's goals already read in `cardsOf`
  (lift the read so it happens once).
- `ready` gains `claims` (`responses.ts`, a discriminated union schema).
- Log: `claims: tested` (replaces today's `claims: []`); `RECAP_RULES` gains `season_recap_claims`, `noise_tier` and `stood_out`.

### Registry (area `queries`, applied `read`, v1)

One rule `season_recap_claims`: the four per-playlist tests and `ranked_split` (groups, test, positive direction as
in the table), `CLAIM_PLAYLIST_MIN` 60, `CLAIM_GROUP_MIN` 10, `CLAIM_MAX` 3, one-sided at `NOISE_Z`, host card must
show, previous = the season directly before with ≥ 60 decided in the playlist, Tilt not a claim (user, 2026-12-15).
Evidence: the permutation null figures. `bun run rules-diff` (expect no change to existing), `bun run definitions`.

### Logging (category `recap`)

Questions: which claims were tested, on what n, at what z; why each dropped; whether the previous season was found
and how partial it was.
- `claims: ClaimLog[]` (every test run, kept or not, with reason); `previous: { season, decided per playlist,
  coverage } | null`; untested playlists (under 60) are not listed one by one: `claimPlaylists: { tested: [ids],
  under: n }`.

## Noise (stat-honesty checklist)

1. Unit and n: win % of decided matches (goal share for `late_goals`); both groups' k and n are sent and shown.
2. Floor: playlist ≥ 60 decided (`FIRM_N`), each group ≥ 10 (`MIN_N`); previous season ≥ 60 in the playlist.
3. Comparison: two-proportion z, pooled, at 2.5, one-sided positive; never a flat threshold.
4. Many stats scanned: per recap about 3–4 playlists × up to 4 tests + 1 (~13–17). One-sided at 2.5 is ~0.62% per
   test on pure noise, so ~0.1 noise lines per recap expected; cap 3. Measured by the null below.
5. Wording (WP4): third tier only ("won more"), playlist named, n on both sides, never "significant"; no arrows or
   colour beyond result chips.
6. Scope: counted set; within one playlist (no mixed team sizes); no-results out; `late_goals` on clutch's
   clock-checked matches (skips logged).
7. Mode mix: every test is within one playlist except `ranked_split`, which compares two modes like for like on win %.
8. Session length: no counts implying "a lot".
9. Facts vs claims: all five are claims, all tested.
10. Registry: `season_recap_claims`. Leaves the house method (new scan, one-sided, a goal-level rate), so it **needs
    the seeded permutation null**.

**Permutation null** (before shipping; throwaway script in `%TEMP%` on a `VACUUM INTO` copy of the dev `tracker.db`,
S25 set to 14 Dec in the copy; start from `git show 7cb996f:scripts/honesty-audit.ts`; `%TEMP%` rather than a
throwaway branch, as in WP2: nothing of it is committed): seed fixed, 1,000 shuffles, each running `recapClaims` with
every host card shown:
- match-level kinds: within each playlist, permute results among its decided matches (this season and the previous
  season pooled, so `previous_season` is tested too);
- `ranked_split`: pool Ranked Doubles' and Ranked Standard's decided matches and permute results across both;
- `late_goals`: keep each match's goals and their for/against labels together, and permute the late / not-late label
  among each match's own goals (keeps within-match clustering, the thing that inflates a goal-level z).
Record: mean kept lines per recap, share of recaps with ≥ 1 line, per-kind flag rate. Bar: ≤ ~0.11 lines per recap.
Runs: S24 whole (no previous) and S24 split at 15 Nov in the copy (previous_season live if both halves reach 60 in
Ranked Doubles; else split where they do). **Fallback, decided now** (the estimate ~0.105 leaves little slack): over
the bar → drop `late_goals` and re-run; still over → `CLAIM_GROUP_MIN` 20 and re-run; still over → back to the user.

## Implementation order (TDD: each test seen red first)

1. Step 0.
2. Export `coverageOf`; existing tests green.
3. `recap-claims.ts` + `recap-claims.test.ts`, kind by kind: playlist gate 59/60 decided (no-results not counted);
   group 9/10; z just under / at 2.5; negative direction dropped even at |z| ≥ 3; host gated → `host_gated`;
   friend on the other team doesn't make "with a friend" (via `m.friends`); overtime flag split; late goals from
   clutch counts, zero clock-checked goals → `group_min` (no null branch: a playlist past the gate is counted, so
   `clutchStats` isn't null); previous_season: none → not tested, 59 in previous → not tested, partial
   coverage passed through; ranked_split picks the better side and only with both ≥ 60; cap at 3 with sort ties by
   kind then playlist id; `over_cap` logged.
4. Registry rule (rules-diff, definitions).
5. `api/recap.ts` + schema; `recap.test.ts` on real storage: ready recap returns `claims`; previous season found by
   start order and coverage partial when tracking began inside it; a season before with 0 matches or under 60 in
   the playlist → no `previous_season` test; log carries `claims` with reasons; `latest()`
   still reads no goals.
6. `api.test.ts`: the ready shape parses with `claims`.
7. `bun run check`, `bun run e2e`.
8. Permutation null and the real-data run (Verification); record figures in Results and the rule's evidence.

Compact offer after step 5 is green.

## Verification

- `bun run check`, `bun run e2e`.
- Real data, read-only (same copy, `now` 17 Dec 05:00): S24 tests Ranked Doubles, Doubles, Ranked Standard (230/106/83
  matches, minus no-results). Expect no kept claims: overtime 23–45 is negative, teammates z ≈ 1.8 overall (per
  playlist will differ), ranked split z ≈ 0.9 at most. Then the 15 Nov split in the copy for `previous_season`.
  Aggregates only in Results.
- The null's figures recorded in Results; read the `recap` log line once.

## Documentation on finish

Commit body (Tilt dropped and any friend vs none, user 2026-12-15; null figures); PROJECT_INDEX line for
`shared/recap-claims.ts`; BACKLOG WP3 ticked; plan Results and Review log; `docs/definitions.md` via
`bun run definitions`. No ADR (within the map; the Tilt drop is a scope cut recorded here).

## Plan review

`plan-reviewer` (opus), 2026-12-15:
1. The null shuffled goal labels across matches, which removes the clustering it claimed to cover → `late_goals`
   null keeps each match's goals together and permutes late/not-late within a match. Folded in.
2. The null never tested `ranked_split` → its own pooled shuffle across both playlists. Folded in.
3. Little slack under the bar → fallback order decided now (drop `late_goals`, then `CLAIM_GROUP_MIN` 20, then the
   user). Folded in.
4. Record the Tilt cut on the frozen map → **not applied**: the map says edits stop and later changes go in the WP
   plans, and WP2's firsts drop followed that (plan, commit body, BACKLOG only). Same here; WP4's plan reads this one.
5. "clutch null" test is an impossible state → replaced by zero clock-checked goals → `group_min`. Folded in.
6. `late_goals` B includes overtime goals → kept and stated in the rule text (clutch exposes no count to remove them).
7. Previous season via `seasonFinder` instead of Trends' path → reuses `stateOf` (`periodRows`). Folded in.
8. Missing seams and refs → tests for a season before with 0 / under 60 matches; `stood_out` in `RECAP_RULES`;
   `%TEMP%` instead of a throwaway branch stated as deliberate. Folded in.

## Results

Built as planned. `shared/recap-claims.ts` (`recapClaims`, 22 unit tests), `api/recap.ts` (previous season by start
order through `stateOf`, the season's goals read once, `claims` on a ready body, the `recap` log's `claims`,
`previous`, `claimPlaylists`), the `claims` schema, registry rule `season_recap_claims` v1 (rules-diff: no change).
`bun run check`: 2,633 passed, 1 skipped. `bun run e2e`: 189 passed.

Deviations from the plan, small: the server's test fixture gives every match one goal a side, so `late_goals`
there is `group_min` on A only; `recapClaims` also returns `playlists: { tested, under }` for the log (the plan
named the log field, not where it came from).

**Real data** (copy of the dev `tracker.db`, S25 set to 14 Dec, now 17 Dec 05:00, aggregates only):
- S24 whole: ready, 433 counted. Tested Doubles (2), Ranked Doubles (11), Ranked Standard (13); 10 under 60.
  10 tests, none kept: largest z 1.57 (teammates in Doubles); overtime negative in all three (z −2.16, −1.84,
  −0.90, all inside the bar); teammates in Ranked Standard `group_min` (no solo matches); ranked split z 0.26. S23
  is the season before but has no decided matches, so no `previous_season` test.
- S24 split at 15 Nov: 164 counted, Ranked Doubles tested; `previous_season` 46/96 vs 69/132, z −0.65 (dropped);
  the earlier half's coverage partial (4 of 8 weeks from 19 Oct), sent as such.
- Log oddity, fixed in review round 1: a season before with no tracked matches at all logged coverage `weeks 1 of 15` (the
  shared `coverageOf` floored weeks at 1); it now logs 0 weeks. It never reached a claim: one needs 60 decided matches there.

**Permutation null** (seed 20261215, 1,000 shuffles, every host card shown, script in `%TEMP%`, not committed).
Results shuffled within each playlist's pool (Ranked Doubles and Standard one pool, both seasons pooled), which is
null for every match-level claim at once; late goals' scoring team shuffled within each match (per-team counts,
clock readings and match clustering kept).

| run | tests | lines per recap | recaps with ≥ 1 |
|---|---|---|---|
| S24 whole | 10 | 0.041 | 4.1% |
| S24 from 15 Nov | 4 | 0.013 | 1.3% |

Per test on noise (whole run; previous_season from the split): teammates 0.60%, overtime 0.40%, late_goals
0.13%, previous_season 0.70%, ranked_split 1.30%. Ranked split picks the better side, so it is two-sided in effect
(~1.24% expected at 2.5), as its rule text says. Both runs are under the ~0.11 bar, so no fallback was needed.

## Review log

Diff re-classified at review: about 260 non-test lines, Substantial by design tier. Snapshot `a67cf61`.

**Round 1**: `/code-review high`, `arch-reviewer` (opus), `security-reviewer`, `/simplify`. No bugs; all nits.
- code-review: a previous season tracking never saw logs coverage "1 of N weeks" → `coverageOf` returns 0 weeks when tracking began after the range ended; tests in `recap.test.ts` (shared and server). [Fixed]
- code-review: the log can't tell "no season before" from "a season before whose range didn't resolve" → the second can't happen: the season before comes from the same list `periodRange` looks it up in, so its range always resolves. [Verified, no fix needed]
- code-review: `ranked_split`'s log entry doesn't say what it was compared against → `ClaimLog.otherPlaylistId` on `ranked_split`; asserted in `recap-claims.test.ts`. [Fixed]
- code-review + arch: the partial-coverage schema is written twice → shared `partialCoverage` const. [Fixed]
- code-review: the season before's rows are read again through `stateOf` although `earlierThan` already holds them → kept: the plan reads it on Trends' path (`periodRows`) so the totals agree with Trends; one extra season read per recap view. [Verified, no fix needed]
- code-review + arch: `byStrength =(` spacing. [Fixed]
- arch: `test` reads like the vitest global, and its chained ternary is hard to read → `testClaim` with early returns. [Fixed]
- arch: the candidate line is one long expression → `perPlaylist` named first. [Fixed]
- arch: BACKLOG WP3 not ticked and Review log empty → done on finish. [Fixed]
- security: no findings.
- simplify, applied: the season before via `previousSpec` (trends) instead of a third copy of the sort/findIndex step; the shown-card list built once for the claims and the log; the top `CLAIM_MAX` sliced once; `NO_CLOCK` replaced by an early return; the claim `card` enum derived from the `recapCards` schema keys, so a new card can't be left out; `coverageOf`'s new case as an early return.
- simplify, skipped: a shared `tally`/`wins` export (would change WP2's `recap-cards.ts`); named playlist ids in `playlists.ts` (only this file uses them); generic A-vs-B claim scopes in place of `rankedSplit` (one cross-playlist claim; YAGNI); single-pass partitions and goal pre-grouping (a few hundred rows, 2–4 playlists); `recapClaims` returning the season before's decided counts in place of `previousLog` (moves a log concern into the pure module); a ctx object for `cardsOf`; a `NOT_READY_LOG` factory.

**Round 2** (delta from `a67cf61`): `correctness-reviewer`, `arch-reviewer` (sonnet), `security-reviewer`. Correctness and security: no findings (all refactors checked equivalent; `weeks: 0` reaches only a season before with no matches, which no claim uses, and nothing under `src/web` reads coverage yet).
- arch: round 1 marked the BACKLOG tick [Fixed] before it was made → ticked. Docs only, so the round doesn't reopen. [Fixed]

Review done: 2 rounds, 10 fixed, 2 verified with no fix, 6 simplify edits, none deferred.
