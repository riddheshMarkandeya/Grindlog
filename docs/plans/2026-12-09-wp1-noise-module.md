# WP1: shared noise module, and "What stood out" on it (stats honesty audit, Part 2)

Tier: Substantial

## Context
The stats honesty audit (`docs/plans/2026-12-09-stats-honesty-audit.md`, ruled 2026-12-09) found that Recap's
"What stood out" (flat ±10% on the rounded %, top 3) flags as much on shuffled noise as on real sessions: 2.98 noise
flags per session against 3.00 real ones. The share card's headline ("N% above 30-day avg") reuses it, so the most
widely shared claim is noise. The ruled house method: the two-sample z at 2.5 with 5+ session matches and a top-3 cap
(0.11 noise flags against 0.67 real), and three wording tiers. WP1 builds the shared method module the later WPs
(WP2–WP5) use, and moves "What stood out" and the share card onto it. That also closes the dated
`STOOD_OUT_MIN_PCT` item (already deleted from the roadmap by the audit).

Bound by: the audit's "House method (fixed)" and Part 2 WP1; `CONTRIBUTING.md` (tests first, "Changing a stat
rule" sequence, "Adding or changing a shown stat"); the `stat-honesty` checklist; the user's round 1 ruling
(no flag → "Nothing stood out").

Out of scope (later WPs): the per-game card ▲/▼ arrows (row 4, WP2), win %/Shooting % comparisons (WP2), the mood
bands (WP2), Trends (WP3), Clutch/Demos/Tilt/Friends (WP4), "a lot" remarks (WP5). The tier *look* waits for the
prototype; WP1 keeps today's "!" mark and adds only one quiet text line.

## Gap the audit didn't name: the baseline SD isn't on the wire
The two-sample z needs the baseline's per-match SD. `Aggregate` (`src/shared/aggregate.ts:59-92`) has totals and
per-game means only, and the web only sees `AggregateWire`. Fix (one reasonable approach): `aggregate()` also
computes a sample SD (n − 1; null under 2 matches) per counted stat, `sd: Record<Counted, number | null>`, and
`demosTaken` gains `sd: number | null` over its own subset. `aggregateSchema` (`src/shared/schemas/responses.ts:27`)
gets the same fields. Every aggregate on the wire grows by 7 numbers; nothing else reads them yet.

## Design

### `src/shared/noise.ts` (new, pure)
- **Constants:** `NOISE_Z = 2.5`, `SESSION_MIN_N = 5`, `STOOD_OUT_MAX = 3`; `MIN_N = 10` and `FIRM_N = 60` **move here from `tilt.ts`**
  (values unchanged; `tilt.ts` imports them, and keeps `TILT_Z` and its comment, which WP4 fixes). Each constant
  gets a one-line why.
- **`wilson(w, n)`** moves verbatim from `src/shared/tilt.ts:97-106`; `tilt.ts` imports it. Its tests move from
  `tilt.test.ts:77-…` to `noise.test.ts`.
- **`twoProportionZ(k1, n1, k2, n2): number | null`** — pooled-rate z; null when either n is 0 or the pooled SE is 0.
  No min-N inside: WP2 rules on the rates' floor (noted in WP2's backlog line).
- **`twoSampleZ(s: { mean, n }, b: { mean, sd, n }): number | null`** — (m_S − m_B) / (sd_B · √(1/n_S + 1/n_B)),
  then the **small-baseline guard**; null when n_S < `SESSION_MIN_N`, n_B < 2, or sd_B is null or 0 (no spread:
  can't tell).
- **Small-baseline guard (picked in TDD).** First candidate: treat the statistic as t with ν = n_B − 1 and map it to
  the normal scale, z = t·(1 − 1/(4ν)) / √(1 + t²/(2ν)), applied at every baseline size (continuous; at ν = 209 it
  moves a 2.5 to about 2.48, so the audit's 0.11 stands). If the synthetic bound below isn't met, fall back to an SD
  floor and record why.
- **`tier(z: number | null): "few" | "usual" | "higher" | "lower"`** — null → few; |z| < `NOISE_Z` → usual; else by
  sign. Raw direction only; "lower is better" stays a colour concern of the caller. Note for WP2–WP4 (in the
  `noise.ts` doc comment and BACKLOG WP2 line): null also covers "baseline has no spread" (sd 0), which a big
  baseline can hit; a caller that words "few" as "Too few to tell" must branch on n, as WP1's empty line does.

### Registry (`src/server/rules/registry.ts`, area `queries`, `applied: "read"`, version 1)
- **`noise_tier`**: the house method in one rule — Wilson floor (`MIN_N`, `FIRM_N`), two-proportion z for compared
  rates, two-sample z with the t guard and `SESSION_MIN_N` for per-match stats, tiers at `NOISE_Z`. Evidence: the
  audit's M2/M3 and calibration figures (measured without the guard; the guard only removes flags, and only on
  baselines under ~30), plus WP1's guarded synthetic rates. Refs: audit plan, this WP's plan.
- **`stood_out`**: a per-game stat stands out when its two-sample tier is higher or lower against the compared
  (10+ match) baseline; up to `STOOD_OUT_MAX = 3`, clearest (largest |z|) first; the share card headlines the first
  where a rise is good. Evidence: ±10% at 2.98 noise / 3.00 real; this rule 0.11 / 0.67.
- `tilt_verdict` keeps listing `MIN_N`/`FIRM_N` (import path changes, values don't, so no bump).
- Read rules move no stored values: `rules-diff` runs as the sequence says and is expected to report nothing.
  `bun run definitions` regenerates `docs/definitions.md` and the pins.

### Recap (`src/web/logic/recap.ts`)
- `STOOD_OUT_MIN_PCT` goes. `stoodOut(a, base)` keeps its shape (`null` without a baseline, `[]` when none):
  for each `PER_GAME` stat, session `{ perGame, n: a.matches }` against the baseline's `{ perGame, sd, matches }`;
  **Demos taken** uses each side's own subset, `demosTaken.{ perGame, sd, matches }`, and compares only when the
  baseline's taken subset has `BASELINE_MIN_N` (10) matches, the same gate the whole baseline has (a 210-match
  baseline can hold 3 taken matches). Keep tier higher/lower; sort by |z| desc; top `STOOD_OUT_MAX` (in
  `src/shared/noise.ts`: the server registry can't import `src/web`). A stat whose `vs` is null
  (average 0, no fair %) is still dropped, as today. `StoodOut` gains `z`.
- `stoodOutNote(rank, vs, n)` is reworded to the tiers with n, and ranks by clearness, not size, e.g.
  "Higher than usual over 12 matches: up 79% on your 30-day average, more than the everyday swing. Up to 3 stats past
  that bar are marked; this is the clearest." (`RANK` → "clearest" / "2nd-clearest" / "3rd-clearest").
- New `stoodOutEmptyNote(a, base): string | null` — the quiet line for the per-game section when a compared
  baseline exists and nothing is marked: under `SESSION_MIN_N` session matches "Too few matches to tell what stood
  out (5 needed)", else "Nothing stood out from your 30-day average this session." Null without a compared baseline
  (the thin-baseline note already covers that).
- `Overview.tsx` `PerGame` renders that line in the section (same quiet style as the thin-baseline note), passes n
  to the note, and the comment at line 231 is updated.

### Share card (`src/web/logic/share-card.ts:76-84`)
Logic unchanged: it already reads `stoodOut()`; with no flag it falls back to Hardest shot (honest). Text stays
"N% above/below 30-day avg" — now only past the bar. n is on the card already (the W–L record and a dot per match),
so the headline doesn't repeat it.

### Logging and errors
All pure, deterministic code with no external calls or failure paths: no logging points. Degenerate inputs (no
spread, empty sides) return null → "few", tested.

## Noise:
1. **Unit and n:** per-match means of 7 counted stats over the session's matches (taken: its own subset); n shown in
   the note and the empty line.
2. **Floor:** session under 5 → "Too few matches to tell"; baseline under 10 → no comparison (existing gate).
3. **Comparison:** two-sample z at 2.5, session n ≥ 5, t guard for baselines 10–29 (no longer an open flag).
4. **Many stats:** 2.5 bar plus top 3.
5. **Wording:** tiers in the note and empty line; never "significant". The card arrows stay until WP2 (row 4).
6. **Scope:** "you"; the baseline's existing filter scope.
7. **Mode mix:** under Classic a session heavier on 2v2 than its baseline can flag goals by mix alone (2v2 goals
   1.75 vs 3v3 0.31 per match). The permutation null can't see this; the existing BACKLOG item on per-mode playlist
   baselines covers it. Mixed SD inflates the denominator, which is conservative.
8. **Session length:** n/a (means, not counts).
9. **Facts vs claims:** this is a claim of unusual, so it takes the test.
10. **Registry:** `noise_tier`, `stood_out` added through the sequence.

## Steps
1. Save this plan to `docs/plans/2026-12-09-wp1-noise-module.md`.
2. **TDD `noise.ts`** (`src/shared/noise.test.ts`):
   - Unit cases: `tier` at null / 2.49 / 2.5 / −2.5; `twoProportionZ` known value and nulls; `twoSampleZ` known
     value **after the guard** (with the raw statistic shown in the test), n_S 4 → null, sd 0/null → null, n_B 1 →
     null; the guard as its own exported helper (`tToZ(t, df)`): ν 1000 ≈ identity, ν 12 / t 3 → 2.51 ± 0.05; a
     baseline of 4 can never reach 2.5 (cap (1−1/(4ν))·√(2ν) = 2.24 at ν 3), stated in the test name.
   - **Synthetic calibration as tests** (seeded mulberry32 in the test file, Knuth Poisson; ~20,000 draws per case):
     Poisson(1.2) two-sample flag rate at |z| ≥ 2.5 within [0.5%, 2.3%] (normal tail 1.24%; reviewer measured
     guarded 1.3–1.9%) for (n_S, n_B) = (12, 200), (12, 30), (5, 30), (12, 13), (5, 10). Red first without the guard:
     expect (12, 13) and (5, 10) over 2.3% (reviewer measured 3.6% and 3.9%); if they aren't, stop and report
     before adding the guard. Bernoulli(0.5) two-proportion: (12, 210) and (12, 13) within [0.5%, 2%]; (5, 210)
     ≤ 2% only (discreteness puts it near 0.2%). Keep runtime under ~2 s.
   - Move `wilson` and its tests; `tilt.ts` imports `wilson`, `MIN_N`, `FIRM_N`; tilt tests stay green.
3. **Aggregate SD** — tests first in `aggregate.test.ts` (known SD; null under 2; taken's own subset), then
   `aggregate.ts` and `aggregateSchema`; fix the test helpers that build aggregates (`recap.test.ts:48`,
   `share-card.test.ts`, `aggregate.test.ts`, `src/shared/trends.test.ts:181`'s `demosTaken` literal).
4. **Registry:** add `noise_tier`, `stood_out` (constants from `src/shared/noise.ts`), `bun run rules-diff`,
   `bun run definitions`.
5. **Recap** — rewrite `stoodOut` / `stoodOutNote` tests (`recap.test.ts:392-418`, `:76-82`) first: flagged by z
   not %, a 15% move on a noisy stat not flagged and a steady one flagged, top 3 by |z|, session of 4 → none,
   taken not compared on a baseline with under 10 taken matches, `stoodOutEmptyNote` both lines; then the code and `Overview.tsx` (invoke `ui-implementation-guidelines` for the
   one line). Share card tests: headline only past the bar, fallback otherwise.
6. **e2e** (`test/e2e/recap.spec.ts:107-138, 190`): the long session's "goals up 12%" mark won't clear the bar;
   adjust the fixture so one stat clearly does (and keep a non-marked one), assert the new note text, and assert
   "Nothing stood out" / "Too few matches" where no mark shows.
7. `bun run check`, `bun run e2e`; look at Recap in the real app (`run` skill) on a session with and without a mark.
8. **Docs:** `stat-honesty` skill "Where the method lives" rewritten to `src/shared/noise.ts` (exports listed,
   guard named) and checklist item 3's "Until WP1…" sentence dropped; check `references/methods.md` for the guard;
   `PROJECT_INDEX.md` (noise.ts; tilt line); BACKLOG WP1 closed and WP2's line notes the rate floor;
   audit plan Part 2 WP1 marked done with a pointer. `documentation-backlog-hygiene` for the ADR gate (likely
   none: the audit plan holds the decision).
9. `independent-review-pass`.

## Verification
- `bun run check` (typecheck, lint 0 warnings, unit tests incl. the calibration tests and the registry pin test).
- `bun run e2e`.
- Real app: a recent ≥ 5-match session shows 0–3 marks with the new note; a short one shows "Too few matches…";
  a session with nothing past the bar shows "Nothing stood out…"; the share card headline matches.

## Plan review
`plan-reviewer` (opus), 2026-12-09. It ran Monte Carlo checks of the bounds and checked the t→z formula against the exact t tail.
1. Medium: the "`recap.ts` or `noise.ts`" option for `STOOD_OUT_MAX` would make the server import web code. **Fixed:** it lives in `noise.ts`.
2. Medium: the baseline side of Demos taken wasn't specified, and a big baseline can hold only a few taken matches.
   **Fixed:** taken uses each side's own subset and needs 10 taken matches in the baseline. Tested.
3. The (12, 13) bound had little headroom (guarded rate about 1.8%). **Fixed:** the upper bound is now 2.3%. Unguarded runs at 3.6–3.9%, so the test still tells the two apart.
4. The two-proportion calibration had no lower bound. **Fixed:** [0.5%, 2%] on (12, 210) and (12, 13).
5. The t→z formula is accurate and errs on the conservative side, but the plan only tested it near the identity case.
   **Fixed:** `tToZ` is a helper with a known pair (ν 12, t 3 → 2.51), the baseline-of-4 cap is tested, and the known value is pinned to after the guard.
6. `trends.test.ts:181` builds a `demosTaken` literal without `sd`. **Fixed:** it's added to step 3.
7. The share card headline doesn't show n. **No change:** the card already shows n (the W–L record and a dot per match). The reason is in the plan.
8. `tier(null)` also covers a baseline with no spread. **Fixed:** this is noted in the doc comment and on the BACKLOG WP2 line.
9. The audit's 0.11 / 0.67 figures were measured without the guard. **Fixed:** the registry evidence says so.

## Results (2026-12-09)
- **Guard:** the t → z candidate held, so no SD floor was needed. Unguarded, the calibration went red at 3.49% (12 / 13)
  and 3.91% (5 / 10). Guarded, 20,000 draws each on Poisson(1.2): 1.35% at 12 / 200, 1.35% at 12 / 30, 1.63% at 5 / 30,
  1.69% at 12 / 13, 1.67% at 5 / 10. Coin flips, two-proportion: 1.03% at 12 / 210, 1.46% at 12 / 13, 0.17% at 5 / 210.
- **Beyond the plan:** `StoodOut` carries `n` as well as `z`, so a Demos taken mark's note gives that stat's own match
  count rather than the session's.
- **e2e seeds:** both the rich seed's baseline (10 identical matches) and the share seed's had no spread, so under the
  method nothing could stand out against them. Rich: the baseline now has score 75/85 and shots 1/3 in turn, so only
  Score is marked on the 26-match session, while goals (+12%, no spread) and shots (usual) aren't. Share: baseline
  saves 0/2 in turn. "Too few matches…" is asserted on e2e-first-a (4 matches). "Nothing stood out" is covered by the
  unit tests only: no seeded session of 5+ matches has a compared baseline with nothing past the bar, and adding one
  would change the other specs' session counts.
- **`rules-diff`:** no change (471 recomputed, 0 failed), as expected for read rules.
- **Real app** (a snapshot of the dev install's data, my build, port 49113): of 40 sessions, 15 show 1–3 marks. The rest
  show "Nothing stood out…" (5+ matches) or "Too few matches…" (1–4 matches). Dec 4 (13 matches): only Shots, +79%,
  z 4.0, is marked, and Goals' +67% isn't; the share card headlines Shots. Nov 30 (12 matches): "Nothing stood out",
  with moves of up to 30% shown unmarked. Nov 27 (1 match): "Too few matches to tell what stood out (5 needed)". No
  console errors.

## Review log
Diff tier: Substantial (design tier). Round 1 snapshot `f0f7289`.

### Round 1: `/code-review high`, arch-reviewer (opus), security-reviewer, `/simplify`
- code-review, important: a very steady stat could pass the bar on a move that rounds under 3%, so a mark sat beside
  "about the same" and the note could read "up 0%" (the mark, note and share card took direction from the rounded %).
  **[Fixed]** `stoodOut` skips stats whose shown move is "same"; direction then always matches z. Regression test;
  the `stood_out` rule text says so.
- code-review, nit: "Nothing stood out" showed when no stat could be tested (baseline without spread).
  **[Fixed]** `stoodOutEmptyNote` says "Can't tell what stood out: your 30-day average doesn't vary enough to compare
  with." when nothing got a z. Test.
- code-review + arch, nit: `RANK` (3 words) wasn't tied to `STOOD_OUT_MAX`. **[Fixed]** the rank word comes from
  `ordinal` (format.ts); a test checks a distinct word per mark up to the cap.
- code-review + arch, nit: `FIRM_N` comment still tilt-worded. **[Fixed]** reworded for any rate.
- arch, nit: `stood_out` evidence lacked the "measured before the guard" caveat (plan review item 9). **[Fixed]**
- arch, nits: `sampleOf` doc "taken" ambiguous; e2e `stack.ts` share-seed comment wrap. **[Fixed]**
- security: no findings.
- simplify (4 angles):
  - `stoodOutEmptyNote` ran `tested()` twice. **[Fixed]** one pass, marks derived by `marksOf`. Overview still calls
    `stoodOut` and the note separately (about 7 O(1) stats per render): **[Verified, no fix needed]**.
  - tilt's `bucketsOf` hand-rolled the pooled-rate SE. **[Fixed]** it calls `twoProportionZ(...) ?? 0` (same
    formula and empty/no-spread cases; tilt tests green), which also gives `twoProportionZ` a production caller.
  - `twoProportionZ` "unused, YAGNI": **[Verified, no fix needed]** the plan requires it for WP2, and tilt now uses it.
  - `sampleSd` multi-pass / Welford: **[Verified, no fix needed]** ~ms at realistic sizes; two-pass is exact.
  - Uniform `{mean, sd, n}` per stat instead of `sampleOf`'s Demos taken branch; "visible and past the bar" as a
    noise.ts predicate; `stoodOutNote(rank, s)` signature; `Math.abs(z) >= NOISE_Z` over `tier`; a `perStat` helper;
    one-sample z in `remarks/triggers.ts moodOf`: **[Verified, no fix needed]** for WP1 (one caller each; WP2–WP5 own
    the remarks and arrows and can lift the predicate when a second caller appears).
- Verified after fixes: `bun run check` 2449 passed, 1 skipped, lint 0; e2e recap + share specs 57 passed. One full
  check run failed `tray.test.ts` (tray goes red within ~5 s) under load; it passed alone (7 passed).

### Round 2 (delta `git diff f0f7289`): correctness-reviewer, arch-reviewer (sonnet), security-reviewer
- Every round-1 [Fixed] entry confirmed closed; `bucketsOf` z confirmed equal to the old inline SE (empty sides and
  pool 0/1 → 0).
- arch, nit: `marksOf`'s parameter `tested` shadowed the function. **[Fixed]** renamed `scored`.
- arch, nit: `stoodOutNote` doc said rank "(0–2)". **[Fixed]** "0 to STOOD_OUT_MAX − 1".
- arch, note: the tray flake has no BACKLOG pointer. **[Verified, no fix needed]** already tracked (BACKLOG
  test-coverage item on `tray.test.ts` "goes red within ~5 s").
- correctness, security: no findings.
- Nit fixes only, so the review closes: 2 rounds, 10 fixed, 0 deferred. Typecheck, lint and `src/web/logic` tests
  green after them.
