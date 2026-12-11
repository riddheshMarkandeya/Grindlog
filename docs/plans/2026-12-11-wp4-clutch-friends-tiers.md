# WP4 of the stats honesty audit: Clutch, Demos, Tilt and Friends on the noise tiers

Tier: Substantial

(BACKLOG tags it Standard. Reclassified, as WP2 and WP3 were: it changes a response shape (`ClutchStats`, Friends'
`PerMatch`), adds three registry rules and bumps one, and touches four page sections.)

## Context
BACKLOG "Next up" step 5. The audit (`docs/plans/2026-12-09-stats-honesty-audit.md`, rows 8–13, user verdicts
2026-12-09) ruled that:
- Clutch tiles and rungs, the Demos tiles and Friends' thin "against" side show 100% on 1 match, with no "too few"
  state;
- Clutch wording is ambiguous (W1–W3);
- Tilt's streak chart doesn't say it leaves out each session's first match (W4);
- Friends' best and worst playlists are ranked on the raw win % (≥5 decided).

The look is settled: the prototype verdict CE (branch `prototype/noise-tiers`, `59a65c8`) puts a dashed FEW pill
on the tile's top edge, and Clutch tiles and rungs show FEW only. No new prototype is needed: every look used here
already exists (the CE pill on tiles, the inline pill, a "–" tile state, and the Diff colour now gated).

**User decisions (2026-12-11, this session):**
1. **Friends' Contribution "Diff" column is included.** The audit didn't list it, but it colours every with-vs-other
   difference with no noise check. It now colours only past z 2.5: two-proportion for Win %, two-sample for the
   per-match rows, with "other matches" as the baseline.
2. **Best and worst playlist when the Wilson ranges overlap:** both tiles show "–" with the note "no clear gap yet".
3. **The Friends scorebug's WITH · AGAINST win %:** a side under 10 decided matches keeps its % and gets an inline
   FEW pill. Its W–L record beside the pill is the n.
4. **The Diff column gets no top-3 cap**, extending WP2's ruling for the Recap cards (after plan review).

**Prior decision upheld (§4):** row 13 ruled "best/worst only when the Wilson ranges don't overlap", and round 2
moved rows 2, 3 and 6 from Wilson-overlap to the two-proportion z. Row 13 stays Wilson. The round-2 change fixed a
gate that let too much noise through (≈ z 1.96, below the bar), whereas non-overlap errs the other way (≈ z 2.8 at
equal n). It doesn't fully cover the max/min pick over k playlists (k = 6 gives 15 pairs, so roughly 8% of pages
with no real gap could still show one), but it's the stricter of the two tests. Nothing new has come up since, so
the ruling stands.

## Approach

### 1. Shared gate wording: `src/web/logic/tiers.ts`
- `Judged.unit` widens to `"match" | "shot" | "goal" | "demo"`, and `nText` covers the new units ("12 goals",
  "7 demos").
- New `fewJudged(n, unit): Judged | null`. It returns a `Judged` with tier `few`, few `"n"`, need `MIN_N`, `avg` null,
  `against` "" when 0 < n < MIN_N, and null otherwise: no pill at 0, where the tile shows "–", or from MIN_N. The
  sentence comes from the existing `tierSentence` case `"n"`: "Too few to tell · 7 matches (10 needed)".
- TDD in `tiers.test.ts`: the boundaries 0, 1, 9 and 10, and each unit's sentence.

### 2. Clutch, server and shared: `src/shared/clutch.ts`, `schemas/responses.ts`
- `blownLeads` → `leadsHeld: { n, of }`, where n counts the **wins** among the matches that were 2+ up (with
  `swings`). Counted matches are always a win or a loss (`matchClutch` drops `result === null`), so held + blown =
  of, but the code counts the wins directly.
- `worst` (the worst-collapse link) still comes from `c.blownFrom`. The `blown_lead` remark (`triggers.ts:145`)
  reads `blownFrom` per match and is untouched (audit row 17, keep).
- Schema: `blownLeads` → `leadsHeld`. TDD in `clutch.test.ts`: a held lead, a blown one, and one with no swing.
- Registry `clutch_goal_order` v1 → v2: the rule text keeps the blown-lead definition and its exclusion
  (`blownFrom` still feeds the `blown_lead` remark, the Recap match cards and the Worst link), and adds "a lead held is
  a win after being that many up". The left-out list reads "comebacks, blown leads, leads held and the ladder".

### 3. Clutch, web: `src/web/logic/clutch.ts`, `pages/trends/Clutch.tsx`
- `ClutchTile` gains `few: Judged | null`, filled by `fewJudged`:

  | Tile | n | Unit |
  |---|---|---|
  | 1-goal games, Overtime, Late winners, Scored first, Conceded first | decided matches | match |
  | Scored right back | their goals | goal |
  | Conceded right back | your goals | goal |
  | Comeback wins | `comebacks.of` | match |
  | Leads held | `leadsHeld.of` | match |

  Late goals and Forfeits get no gate: they are a count and a record, so they're facts (checklist 9).
- `Clutch.tsx` passes `pill={t.few && <TierPill j={t.few} placement="edge" />}` to `Tile`. `Tile`'s `li` is
  already `position: relative`.
- Ladder rungs: an inline `TierPill` from `fewJudged(w + l, "match")` after the record. The rung grid widens its last
  column when it holds a pill (`li:has(...)` in `Clutch.module.css`, as in the prototype).
- Wording:
  - **W1:** the Scored first note becomes "won … when your team opened the scoring".
  - **W2:** "Comebacks" → "Comeback wins" (same value and note). "Blown leads" → "Leads held": value
    `winPctText({ w: held.n, l: held.of − held.n })`, note "won X of Y after going 2+ up", icon `save` (higher is
    better now, so the down arrow goes).
  - **W3:** INTRO says "A comeback or lead held means 2+ goals down or up…" and adds: "A match you left counts at
    the score when you left; one you joined late drops out of the goal-order tiles if its early goals are missing."
    Late winners already leaves out left matches (rule `clutch_late_winner`).
  - The header comment in `Clutch.tsx` is updated to match.
- TDD in `logic/clutch.test.ts`: the labels and notes, the Leads held value, and `few` set and unset at the
  boundaries.

### 4. Demos: `src/web/logic/demos.ts`, `pages/trends/Demos.tsx`
- `DemoTile.few`: `fewJudged(yourDemos, "demo")` and `fewJudged(demoed, "demo")`. Edge pill, as for Clutch.
- TDD in `demos.test.ts`.

### 5. Tilt: `src/shared/tilt.ts`, `src/web/logic/tilt.ts`, `pages/trends/Tilt.tsx`
- **`TILT_Z` comment:** the figures are a union bound over the four one-sided checks (4 × 2.3% ≈ 1 in 11 at z 2;
  4 × 0.62% ≈ 1 in 40 at 2.5). The bound needs no independence, so it holds although the buckets share matches. Each
  check's rate is itself a normal approximation and runs a little high at small n, so the comment says "about, at
  most". The `tilt_verdict` evidence text ("~1 view in 11") is reworded to match. That's text only, with no constant
  or behaviour change, so no version bump.
- **Streak chart hint:** `Columns` gains an optional `hint`. "After…" gets "Each session's first match has no run
  before it, so it's left out here." The text lives in `logic/tilt.ts` (`STREAK_HINT`) beside `TILT_NOTE`. (Review round 1: "first decided match".)
- No logic change, so the only test is a text pin for the hint.

### 6. Friends: `src/shared/friend-stats.ts`, `schemas/responses.ts`, `pages/friends/zones.tsx`, `logic/friends.ts`
- **Best and worst (row 13):** after the ≥ `BEST_MIN` filter and the sort, both tiles show only when the best's
  Wilson interval lies wholly above the worst's (`wilson` from `noise.ts`); otherwise both are null. (Review round 1: best became the highest Wilson floor, worst the lowest ceiling.)
  - A new field, `bestWorst: "few" | "overlap" | "shown"`, lets the tile say why: "not enough yet" (fewer than 2
    rows ≥ BEST_MIN) or "no clear gap yet".
  - A shown tile whose playlist row has under MIN_N decided matches gets the edge FEW pill
    (`fewJudged(w + l, "match")`), as every other rate here does. 5–0 against 0–5 clears the Wilson test at n = 5.
  - `BEST_MIN` is exported for the registry.
  - TDD in `friend-stats.test.ts`: clearly apart → shown, overlapping → overlap, a single row → few.
- **Scorebug (decision 3):** in `Bug`, each side's win % gets an inline `TierPill` from `fewJudged(decided, "match")`.
  The pill uses `sr={false}`: `Scorebug` is `role="img"` with an `aria-label`, so its insides aren't read. The
  aria-label gets the tier sentence when few, through a pure `scorebugLabel` in `logic/friends.ts` (tested).
- **Diff column (decision 1):**
  - `PerMatch` gains `wins` and `losses` (null for the friends' columns, which have no results of their own) and
    `sd: { score, goals, assists, saves, shots }` (sample SD, null under 2). `sampleSd` is exported from
    `aggregate.ts` (minimal-solution ladder rung 2: reuse it).
  - The schema `perMatch` gains the same fields.
  - In `zones.tsx`, `Compare`:
    - **Win %:** `rateJudged(w.wins, wDecided, wo.wins, woDecided, { unit: "match", against: "other matches" })` (`tierSentence` adds "your" itself).
    - **Each stat:** `meanJudged({ mean, n: w.matches }, comparedSample({ mean, sd, n: wo.matches }), { against: "other matches" })`.
    - **The Diff cell:** its text is unchanged (the difference is a fact). It takes the `up`/`down` class only when
      the tier is higher or lower (lower-is-better: none of these rows), else `muted`. It gets `title` = the tier
      sentence, plus a visually-hidden tier word ("higher than usual") past the bar, so the colour isn't the only
      signal.
  - A pure helper, `diffJudged(...)`, sits in `logic/friends.ts`. It returns `{ cls: "up" | "down" | "muted", sentence,
    srWord } | null`, so the tier → class mapping is tested rather than living in `zones.tsx`. It returns null when
    `wo` is null or the with-side has no decided match (`rateJudged` needs n1 > 0).
  - TDD in `friends.test.ts`:
    - a big gap on large n is coloured, and the same gap on 4 matches is few;
    - an equal mean is usual;
    - a null `wo`, and 0 decided, give null;
    - the "baseline" and "steady" sentences read "your other matches" once.
  - No top-3 cap (user, 2026-12-11): WP2's no-cap ruling for the Recap cards is extended to this table. Every row is
    shown anyway, so a cap would grey a real 4th gap.
  - Mode mix: the compare is already per mode (like with like), so checklist 7 is met.

### 7. Rules registry, one at a time per `CONTRIBUTING.md`
Each new rule gets `evidence` text and a `refs` constant for this plan (`PLAN_WP4_CLUTCH_FRIENDS`, as
`PLAN_WP3_TRENDS`). Each rule: edit, version, `bun run rules-diff` (read-time rules, so expect no moved matches; recorded), then
`bun run definitions`.
1. `clutch_goal_order` v2 (§2).
2. New `few_floor` v1: "Clutch tiles and ladder rungs, the Demos tiles and the Friends scorebug's win % show 'too few
   to tell' (a FEW pill) when their n is above 0 and under MIN_N. n is decided matches, goals for the answered
   tiles, and demos for the Demos tiles. Friends' best and worst playlist tiles do the same on their row. Counts and
   records (Late goals, Forfeits) have no floor." Constants
   `{ MIN_N }`.
3. New `friends_best_worst` v1: "Best and worst playlist over the with-side online playlists with BEST_MIN+ decided
   matches, ranked on win %; shown only when there are 2+ such and the best's Wilson 95% interval lies wholly above
   the worst's." Constants `{ BEST_MIN }`. (Reworded in review round 1 to the floor/ceiling pick.)
4. New `friends_compare` v1: "The Contribution Diff is coloured only past noise_tier: Win % by the two-proportion z
   over decided matches (MIN_N each side), per-match stats by the two-sample z (SESSION_MIN_N with them,
   BASELINE_MIN_N in other matches), both within the mode shown." Constants `{ NOISE_Z, MIN_N, SESSION_MIN_N,
   BASELINE_MIN_N }`.

### Logging
WP4 adds no new failure path: everything is pure maths over data the pages already read. `pages.ts`'s
`friend_detail` and `pair_detail` logs gain `bestWorst` (it answers "why does Best say no clear gap?"). `clutch` keeps its existing
skip logs. No other log is needed.

## Noise: (stat-honesty checklist)
1. **Unit and n:**
   - Clutch % tiles: decided matches; their notes already state the record or "X of Y". The answered tiles are over
     goals.
   - Demos: over demos.
   - Rungs: the W–L record beside each one.
   - Friends: the W–L records; the Diff tooltip gives n.
2. **Floor:** MIN_N 10 Wilson for every rate here (`few_floor`). Best/worst: BEST_MIN 5 plus Wilson non-overlap.
3. **Comparison:** only Friends' Diff compares, through `rateJudged`/`meanJudged` at z 2.5 with n ≥ 5. Nothing
   else in WP4 claims a change.
4. **Many stats at once:**
   - The Diff table scans 6 rows per mode at 2.5 with no top-3 cap (user, 2026-12-11, extending WP2's Recap ruling).
   - Best/worst is a max/min pick and gets the stricter Wilson non-overlap, as ruled. It doesn't fully correct for k
     playlists.
5. **Wording:** FEW pill and "Too few to tell" sentences. The Diff colour appears only past the bar, with the tier
   word for screen readers. Never "significant".
6. **Scope words:**
   - W1 "your team".
   - W3 left and joined-late matches in the Clutch intro.
   - The streak chart leaves out first matches (W4).
   - Friends' private scope is already stated (row 14).
7. **Mode mix:** Clutch is team results, so per-game mixing doesn't apply. Friends' compare is per mode.
8. **Session length:** n/a, no count remarks (WP5).
9. **Facts vs claims:** Late goals, Forfeits, Diff text, records and the Tilt bars (already on the tilt model) are
   kept.
10. **Rules registry:** §7.

No new test or threshold leaves the house method, so no measurement run is needed (the skill's "Measure only
when…"). Wilson non-overlap for best/worst was ruled in the audit.

## Files
- **Shared:** `src/shared/clutch.ts`, `friend-stats.ts`, `aggregate.ts` (export `sampleSd`), `tilt.ts` (comment),
  `schemas/responses.ts`
- **Server:** `src/server/rules/registry.ts`, `constant-pins.json`, `docs/definitions.md` (generated), `api/pages.ts`
  (log field)
- **Web logic:** `src/web/logic/tiers.ts`, `clutch.ts`, `demos.ts`, `tilt.ts`, `friends.ts`, plus their tests
- **Web UI:** `src/web/pages/trends/Clutch.tsx` (+ `.module.css`), `Demos.tsx`, `Tilt.tsx`, `pages/friends/zones.tsx`
- **E2E:** update any spec that asserts "Comebacks" or "Blown leads", or the best/worst playlist text (grep
  `test/e2e`)
- **Docs:**
  - this plan copied to `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`;
  - BACKLOG (WP4 closed, "Next up" → WP5);
  - the audit plan (WP4 done);
  - `PROJECT_INDEX.md` (plan entry; `fewJudged` in the `logic/tiers.ts` description).

## Steps
1. Copy this plan to `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`.
2. Write `tiers.ts` `fewJudged` and the units (TDD).
3. Clutch shared `leadsHeld` and schema (TDD), then the `clutch_goal_order` rule sequence.
4. Clutch and Demos web logic (TDD), then the components. The `few_floor` rule sequence.
5. Tilt comment, hint and text pin.
6. Friends best/worst (TDD), the `friends_best_worst` rule. Then `PerMatch` SD and wins, `diffJudged` (TDD), Compare,
   the scorebug, and the `friends_compare` rule.
7. `bun run check`, then `bun run e2e`. Offer `/compact` here.
8. Real browser on the dev tracker (`ui-implementation-guidelines`), at desktop and narrow widths:
   - This month (thin) and All on Clutch: pills on tiles and rungs, the rung layout.
   - Demos.
   - Tilt's hint.
   - A friend page: the scorebug pill on the thin head-to-head, best/worst, Diff colours and tooltips.
9. `independent-review-pass` by the actual diff. The `Noise:` section goes to arch-reviewer as spec.
10. Docs (`documentation-backlog-hygiene`). Commit only when asked.

## Verification
- Unit tests (TDD per step). `bun run check` clean (typecheck, zero-warning lint, tests). `bun run e2e` green.
- The `rules-diff` output per rule is recorded (expected: no stored match moves).
- `bun run definitions` is in sync (the pin test passes).
- The browser check in step 8 runs on real data, at both widths.

## Plan review
`plan-reviewer` (opus), 2026-12-11. 11 findings: 10 folded in, and #8 put to the user.
1. **High.** The `clutch_goal_order` version was wrong, and the draft dropped the blown-lead definition. → Now v1 → v2,
   keeping the blown-lead definition and adding leads held.
2. **Med.** The Diff sentences would read "your your other matches". → `against: "other matches"`, with a test pinning
   the sentences.
3. **Med.** The multiple-comparison claim for Wilson on best/worst was overstated. → Softened in Context, and the
   evidence text says the same.
4. **Med.** Best/worst could show a % on 5 matches with no pill. → Edge FEW pill under MIN_N, named in `few_floor`.
5. **Low.** `diffJudged` edge cases: a null `wo` and 0 decided. → It returns null; both are tested.
6. **Low.** The new rules had no evidence or refs, and the `tilt_verdict` evidence disagreed with the comment. → Both
   added; the evidence is reworded with no bump.
7. **Low.** The `TILT_Z` comment overstated. → "About, at most", with the approximation noted.
8. **Low.** The Diff table has no top-3 cap. → The user ruled no cap (extending WP2).
9. **Low.** The scorebug pill's SR text is never read. → `sr={false}`; the aria-label carries the sentence
   (`scorebugLabel`, tested).
10. **Low.** `pair_detail` needs the log field too. → Added.
11. **Low.** Some test seams weren't named. → `diffJudged` returns the class, and `scorebugLabel` is tested. The rung
    pill is covered by `fewJudged` and the browser check.

## Status (2026-12-11)
- **Steps 1–6 done.** Rules, one at a time, `rules-diff` "no change" on each (471 recomputed, 0 failed):
  `clutch_goal_order` v2, `few_floor` v1, `friends_best_worst` v1, `friends_compare` v1; `definitions` in sync (89 rules).
  The `tilt_verdict` evidence was reworded (text only, no bump).
- **Small calls made while building:**
  - `tierSentence`'s steady case reads "don't" for a plural baseline ("your other matches don't vary enough").
  - Tiles that carry a pill get 2px more top padding (`Tile` `.pilled`): on a narrow centred tile at 320 the value's
    line box reached the pill's lower half by 1px (the e2e glyph check caught it).
  - Rung pills widen the ladder's last column to `4.5em + 44px`; under 480px the pill goes under the record instead
    (the first version, 8.5em, gave 26px of sideways scroll at 320).
  - The scorebug keeps each % and its pill on one line (`.bugWin`), so a narrow scorebug wraps at the dot.
  - The Tilt hint sits under the "After…" axis, not under its title, so both charts' baselines line up.
- **Step 7:** `bun run check` passes (2,540 tests, 1 skipped; zero-warning lint). `bun run e2e` passes 189/189. The
  specs that changed: Friends scorebug label and text (FEW on 9 decided together), the pair's label (3 decided),
  Clutch "won 1 of 2 after going 2+ up", and Trends' 320px pill count 8 → 17 (Clutch and Demos FEW pills, no clashes).
- **Step 8, browser pass** (a scratch copy of the real DB in `.dev-data/wp4`; headless Chrome at 1440 and 320, since
  the extension couldn't capture):
  - week of 2026-11-30: FEW on 1-goal games, Overtime, Late winners, Scored first, Comeback wins and every rung;
    none on Late goals or Forfeits; no sideways scroll or console errors at either width;
  - Demos tiles (10 and 14 demos): no pill, correctly;
  - a friend (116 together): best/worst "no clear gap yet" (7–7 against 40–42); every Diff muted, and the tooltips
    say "About your usual · other matches (489) · 14 matches";
  - another friend (253 matches): Score, Goals and Shots coloured "Higher than usual", the rest muted;
  - a pair with 0–2 against both: FEW beside 0% in the scorebug, and the aria-label carries the sentence.
- **Next:** step 9 in progress (Review log below).

## Review log

Diff re-classified at review: Substantial by design tier (~294 non-test lines). Snapshot `bcd3e4b`.

### Round 1: code-review high, arch-reviewer (opus), security-reviewer, /simplify
- [Fixed] **Important**, `friend-stats.ts` `bestAndWorst`: the Wilson test ran on the raw win % top and bottom, so a
  thin 5–0 (floor ≈ 57%) could overlap 1–4 (ceiling ≈ 62%) and hide a clear 45–5 gap (floor ≈ 79%). Best is now the
  row with the highest Wilson floor, worst the lowest ceiling (ties by win %); regression test. `friends_best_worst`
  text reworded, kept v1 (new in this change, never shipped); `rules-diff` no change, definitions regenerated.
- [Fixed] nit, `Clutch.module.css`: the pill column widened per ladder, so the two ladders' bars could differ;
  `:has` now sits on `.ladders`.
- [Fixed] nit, `zones.tsx` Diff cell: n and "too few" were hover-only. Screen readers now always hear the tier word
  ("Too few to tell", "About your usual", …); n sits in the table's Matches row.
- [Verified, no fix needed] nit, `friend-stats.ts` `perMatch` sends SDs nothing reads (only the other-matches side's
  is used): one uniform `PerMatch` shape for every column, five numbers each.
- [Fixed] nit, `STREAK_HINT`: it's the session's first *decided* match that drops out; hint and pin reworded.
- [Fixed] arch nit, `perMatch` casts: `PER_MATCH_STATS` is built from a `satisfies Record<PerMatchStat, 0>` object,
  so a missing stat fails typecheck.
- [Fixed] arch nit, `scorebugLabel` `.replace("Too few", …)`: generic `lowerFirst`.
- [Fixed] arch nit, Win % in `diffJudged` repeated `winJudged`: `winJudged` takes a structural `Results`, reused.
- [Fixed] arch nit, the tier word repeated `tierSentence`'s: `tierWord` exported and used by both.
- [Verified, no fix needed] arch / simplify nit, "don't"/"doesn't" by `against.endsWith("s")`: the three baselines
  are fixed strings ("30-day avg", "previous period", "other matches"); rewording would change WP2/WP3's sentences.
- security: no findings.
- /simplify applied: `WL` reused for the scorebug label; `decided(r)` in the rungs; `DiffJudged` unexported; `diff()`
  derives `points` from the row. Skipped: a `few` prop on `Tile` / a `FewPill` helper, and `fewJudged` as its own
  type (both reshape WP2/WP3's shared pill API for three callers); `BestWorst` from the zod enum; `winPct` off the
  wire; registry constants pinned per rule (the registry's pattern); efficiency (nothing material).

### Round 2 (delta `git diff bcd3e4b`): correctness-reviewer, arch-reviewer (sonnet), security-reviewer
- Every round-1 [Fixed] closes without regressions. diffJudged's Win % null on a 0-match baseline is unreachable
  (`without` is null then).
- [Fixed] arch nit: the Approach text (streak hint, best/worst pick, `friends_best_worst` wording) now notes the
  round-1 changes.
- No new findings.

### Round 3 (live: `bun run e2e` after round 2): correctness-reviewer on the CSS delta
- [Fixed] e2e "at 320px no page scrolls sideways" failed (+50px on the friend page). Round 2's always-on Diff tier word
  is a `.visually-hidden` span (absolute); `.tw`, the table's scroll box, wasn't positioned, so the spans escaped its
  clip. `.tw` is now `position: relative`. Measured: page overflow 22 → 0 at 320px (a throwaway probe spec, deleted).
  Note: a bare `playwright test` serves the last `vite build`; `bun run e2e` rebuilds first.
- correctness-reviewer: no findings (`.tw` has two users, both scroll regions; no sticky, z-index or custom popovers).
  **Review done:** 3 rounds, 10 fixed, 2 no-fix-needed, 0 deferred.
