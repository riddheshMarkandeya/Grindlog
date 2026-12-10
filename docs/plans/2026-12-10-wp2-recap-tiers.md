# WP2 of the stats honesty audit: Recap on the noise tiers

Tier: Substantial

(BACKLOG tags it Standard. It's reclassified because it adds a shared tier module and pill component that WP3 and WP4
reuse, plus three registry rule changes.)

## Context
The audit (`docs/plans/2026-12-09-stats-honesty-audit.md`, rows 2–5) found that Recap's comparisons read noise as form:
- the Win % "▲ vs 30-day avg" shows even on a 1-match session;
- the Shooting % delta shows on a handful of shots;
- per-game cards get an arrow at 3%;
- 51% of shuffled-noise sessions land in a non-usual mood band.

WP1 built the house method (`src/shared/noise.ts`) and moved "What stood out" onto it. The prototype picked the look:
**CE, the tier pill on the tile's top edge.** WP2 puts Recap's rates, per-game cards and mood on the tiers in that look.

**User decisions (2026-12-10, this session):**
1. The Win % floor follows the house rule: FEW under **MIN_N 10** decided matches, on either side. Shooting %: FEW under
   10 shots on either side. No change to noise_tier.
2. **No cap on cards.** Each per-game card shows its real tier, so a 4th card past the bar still shows HIGHER/LOWER.
   The STOOD_OUT_MAX cap stays only on `stoodOut()`, the highlight list the share card headline reads.
3. The mood z is **`twoProportionZ`**, the same as the Win % pill. Bands: usual when |z| < 1, good or rough from 1 to
   2.5, great or disaster from 2.5. A thin baseline gets the short set, and the 50% stand-in goes.
   - "Thin" means under BASELINE_MIN_N **decided** baseline matches, the same count the pill's floor uses.
3a. **The mood is the exception, asked twice and confirmed** ("Lets have exceptions on the mood line"). Every band
   stays open from 4 decided matches. So a 4–9 match session can be great or disaster while the Win % pill says FEW,
   because z reaches about 3.7 on a 4–0 against a 100-match 20% baseline. The `mood_band` evidence says so.
4. Stored mood picks: when a finished session's stored band differs from the newly computed one, **re-pick the mood
   line** and keep the quip. Reconfirmed after a correction: the band also moves on data, not only on rule changes. A
   late import into the session, or matches added to its baseline afterwards, both move it. This release re-picks every
   old session whose band moved, once each, on its next view.
5. **Revisits decision 3's "a thin baseline gets the short set"** (raised mid-implementation, 2026-12-10). New
   information: every short-set line is about a short session ("Blink and you'd miss it."), so a 20-match session with
   little history would read wrong. The user picked a new **`fresh` band**: 4+ decided matches but a baseline under
   BASELINE_MIN_N decided matches gets its own 5 lines ("New here? I'm still learning your normal."). The short set
   stays for under 4 matches. No spread at all (all wins, or all losses, then and now) reads **usual**. Rejected:
   rewording the short lines to fit both (they lose the joke), and the 50% stand-in (a made-up baseline).

**CE look (prototype verdict, branch `prototype/noise-tiers` `59a65c8`):**
- **Pill labels:** `FEW` (dashed outline, surface fill so the border doesn't show through), `USUAL` (grey), and
  `▲ HIGHER` / `▼ LOWER` (filled in the tone colour; lower-is-better stats flip the colour).
- **Placement:** on cards and tiles the pill straddles the top border at the right and adds no height. Inline on the
  Win % line: `Win % [USUAL] · 30-day avg (48%) · 9 matches`.
- **Under the value:** the plain average (`30-day avg (1.2)`; left out when FEW) and n (`12 matches`, `32 shots`).
- **Hover title and screen-reader text:** the full sentence, e.g. "Higher than usual · up 52 pts from 30-day avg
  (48%) · 9 matches". Amounts are in pts for rates and in relative % for per-match means.
- **Removed:** the "!" stood-out mark.

## Approach

### 1. Shared tier logic: `src/web/logic/tiers.ts` (new, pure; WP3 and WP4 reuse it)
- **`Judged` type:**
  ```
  { tier, z, few: "n" | "baseline" | "steady" | null, n, unit: "match" | "shot", value,
    avg: number | null, rate, against, lowerIsBetter }
  ```
- **`rateJudged(k1, n1, k2, n2, { unit, against })`:**
  - `few: "n"` when n1 < MIN_N;
  - `"baseline"` when n2 < MIN_N;
  - otherwise `twoProportionZ`, where a null z means `"steady"` (both sides 0% or both 100%).
- **`meanJudged(session, baseline | null, { against, lowerIsBetter })`:**
  - `few: "n"` when session n < SESSION_MIN_N;
  - `"baseline"` when the baseline is null (thin);
  - `"steady"` when `twoSampleZ` is null for any other reason (SD 0 or null).
  - A mean past the bar whose move rounds under 3% (the `vsAverage` rounding) reads `usual`, as stood_out already
    rules, so a pill never says HIGHER beside "up 0%". A zero average gives SD 0, so it lands on "steady" by itself.
- **Text helpers:**
  - `amountText`: `"52 pts"` for a rate (shown % minus shown %), `"18%"` for a mean.
  - `comparisonText`: `"up 52 pts from 30-day avg (48%)"`, or just `"30-day avg (48%)"` when usual.
  - `nText`: `"9 matches"` or `"32 shots"`.
- **`tierSentence`, branching by n as the BACKLOG note asks:**
  - few "n": `Too few to tell · 7 matches (10 needed)`;
  - few "baseline": `Too few to tell · too few in your 30-day avg · 12 matches`;
  - few "steady": `Too few to tell · your 30-day avg doesn't vary enough · 12 matches`;
  - otherwise: `About your usual · 30-day avg (1.2) · 12 matches` or `Higher than usual · up 18% from 30-day avg (1.2) ·
    12 matches`.
- **`pillTone(j)`:** the tone colour via `toneOf`.
- **Moved here from `recap.ts`:** `Dir`, `toneOf`, `Vs` and `vsAverage`.
  - `recap.ts` and `trends.ts` re-import them. `trends.ts:11` imports `toneOf`, `vsAverage` and `Dir` from `./recap`
    today, and `metricDelta` (`trends.ts:285-289`) calls `vsAverage`; its behaviour is unchanged.
  - Their tests (`recap.test.ts:325-337, 386-391`) move to `tiers.test.ts`.

### 2. Recap logic: `src/web/logic/recap.ts`
- `winJudged(a, base)` takes decided matches (wins + losses) on both sides. `shootingJudged(a, base)` takes goals over
  shots, n = shots. Both return null when there's no compared baseline (`base.matches === 0` after
  `comparedBaseline`) or nothing on the session side.
- `perGameCards` carries a `judged: Judged | null` per card, null with no compared baseline:
  - it reuses `sampleOf`;
  - the baseline side is null under BASELINE_MIN_N of its own matches, as `tested()` does today.
- `tested()` / `stoodOut()` rebuild on the same judged values. The behaviour is unchanged: past the bar, |z| order,
  capped at STOOD_OUT_MAX, used only by `share-card.ts:78`. The `StoodOut` shape keeps `vs: Vs`, because
  `share-card.ts:80-81` reads `top.vs.pct`. `share-card.test.ts` must pass unchanged, and that's the seam.
- **Removed (callers checked, none left):**
  - `winPctDelta`, `winPctVs`, `vsAvgText`;
  - `Tile`'s old `TileVs` and `VsText`;
  - `stoodOutNote`, `stoodOutEmptyNote`.
  - The empty note goes along with the "!": a row of USUAL or FEW pills already says it, and "Too few to tell · 3
    matches (5 needed)" sits on every card.

### 3. Components
- `src/web/components/TierPill.tsx` + `TierPill.module.css` (new):
  - **`<TierPill j placement="edge" | "inline" />`:**
    - the visible label is `aria-hidden` and carries the `title`;
    - the full sentence also goes in a sibling `visually-hidden` span, so screen readers read it once and not twice
      (the prototype put `title` on the wrapper);
    - it's non-interactive, so there are no focus stops;
    - edge = `position:absolute; right:10px; top:0; translate:0 -50%`.
  - **`<TierNote j />`:** the average line (left out when FEW) and the n line, stacked as in the prototype.
- **`Tile.tsx`:**
  - `vs` becomes `vs?: ReactNode` (it holds `TierNote`);
  - a new `pill?: ReactNode` prop;
  - `li` gets `position: relative`;
  - `VsText` and `TileVs` are deleted (Friends never passes `vs`).
- **`StatCard.tsx`:**
  - `mark` becomes `pill`, rendered in **both** branches (today `mark` is only in the `<div>` branch, `StatCard.tsx:36`).
    A non-interactive pill is fine inside a button card, which WP3 needs.
  - The doc comment at `:17-18` is updated.
  - `.card` is already `position: relative`.
- **`Overview.tsx`:**
  - The Win % line becomes `Win % <TierPill inline/> · 30-day avg (x%) · n matches`. It's shown when `winJudged` is
    non-null, with the parts dot-separated and tight spacing as in the prototype.
  - The Shooting tile and per-game cards get the pill and `TierNote`.
  - Removed: `StoodOutMark` and its CSS (`.mark`, `.bang`, `.tip`, `.open`), plus the empty note line.

### 4. Mood: `src/server/remarks/triggers.ts`, `pick.ts`, `store.ts`
- `THRESHOLDS`:
  - `usualBelowZ: 1`;
  - `extremeFromZ` is removed in favour of NOISE_Z;
  - `shortUnder: 4` stays.
- `moodOf(session, base: Pick<Aggregate,"wins"|"losses"|"matches">)`:
  - **short** when n < 4; **fresh** (decision 5) when the base has under BASELINE_MIN_N **decided** matches (bw + bl);
  - otherwise z = `twoProportionZ(w, n, bw, bn)`, with a null z (no spread) reading usual;
  - bands at 1 and NOISE_Z, every band open from 4 matches (decision 3a: the mood is the exception).
- `pick.ts` `keptMood`: `refit && band !== mood ? null : band` → `band !== mood ? null : band`.
- **`store.ts` logging:**
  - the `remark_picked` reason gets `"band_changed"` when the stored band differs from the computed one on a finished
    session. It's checked **before** `kept_changed` in the ternary at `store.ts:76`. The log gains a `storedBand` field;
  - the line-79 comment says a thin baseline is now the fresh set.
  - The log answers: why did an old session's mood change, from which band to which, and on what z and n.

### 5. Rules registry: `src/server/rules/registry.ts`, one rule at a time per `CONTRIBUTING.md`
- **`baseline_30_day` v3:** "under that … the mood line is the fresh set" (no more 50%).
- **`stood_out` v2:**
  - each Recap per-game card shows its two-sample tier, with no cap;
  - a move rounding under 3% reads about your usual;
  - the capped, clearest-first list feeds only the share card headline.
- **`recap_rates` (new, v1):**
  - Recap's Win % (decided matches) and Shooting % (goals over shots) show their noise_tier against the compared
    baseline, by the two-proportion z;
  - too few under MIN_N on either side;
  - constants `{ MIN_N, NOISE_Z }`;
  - evidence: audit rows 2–3, about 1% and 2% of noise sessions flagged.
- **`mood_band` (new, v1):**
  - constants `{ shortUnder, usualBelowZ, NOISE_Z, BASELINE_MIN_N }` from `THRESHOLDS`;
  - evidence: audit row 5, the user's retune. It says plainly that great or disaster can show on 4–9 matches while the
    Win % pill says FEW (the playful exception, confirmed by the user).
- After each change: `bun run rules-diff` (read-time rules, so the expectation is no stored match moves) and
  `bun run definitions`.

## Noise: (stat-honesty checklist)
- **Win %:**
  - unit: decided matches, n shown;
  - floor: MIN_N 10 on each side;
  - two-proportion z at 2.5 against the 30-day baseline;
  - wording: the three tiers, with arrow and colour only on HIGHER/LOWER;
  - scope: you, under the page filters (the mixed-modes note already covers Classic's mix, item 7).
- **Shooting %:**
  - unit: your goals over your shots, n = shots shown;
  - floor: 10 shots each side;
  - two-proportion z at 2.5.
  - Item 7 (mode mix): the existing mixed-modes note covers it.
- **Per-game cards:**
  - per-match means, n = session matches (Demos taken: matches that have it);
  - two-sample z with the t guard, session n ≥ 5, baseline side ≥ BASELINE_MIN_N of its own matches.
  - Item 4: seven stats are scanned at once. The 2.5 bar gives about 0.11 noise flags per session. The user dropped
    the cap on cards (each card is its own claim) and kept it for the share card headline list.
- **Mood:** the ruled exception (item 5), with z 1 and 2.5 on `twoProportionZ`; a thin decided baseline gives the fresh set (decision 5).
  It may disagree with a FEW pill on 4–9 matches (decision 3a).
- **n wording:** the Win % n counts decided matches but reads "N matches". It differs from played matches only by
  no-result matches (restarts), which are rare. The hover sentence uses the same count.
- **Facts kept:** the totals line on cards and the Contribution shares.
- **Item 10:** registry entries above, with versions.
- **Measurement:** none needed. Everything sits on the house tiers, which WP1's unit tests cover. Mood's z 1 is the
  ruled playful exception, not a highlight claim.

## Design and interaction contract
- **The screen's job:** say whether this session's number differs from your usual, without reading chance as change.
- **States:**
  - no compared baseline: today's thin note, with no pills and no Win % line;
  - FEW (any of its 3 reasons);
  - USUAL;
  - HIGHER and LOWER, in both tone colours.
- **Responsive:** the pill fits the narrowest Recap tile and card at 320px without overlapping the label (it sits on
  the border, right-aligned). Check 320, 768, 1024 and 1440.
- **Interaction contract:**

  | Trigger | What shows | Focus |
  |---|---|---|
  | Hover over a pill (mouse) | Native title with the full sentence | — |
  | Screen reader reaches the card | Label, value, the hidden sentence, then the average and n | — |
  | Keyboard Tab | No stop on the pill (non-interactive); the toggletip button is gone | Unchanged |
  | Session switch or filter change | Pills recompute from the new detail | Unchanged |
  | Thin baseline | Thin note, no pills | — |
- **Rejected patterns:** A, E, C, C2, CL, CV, B and D (prototype verdict); custom tooltips (a native title instead).

## Files
- **New:**
  - `src/web/logic/tiers.ts` and `tiers.test.ts`;
  - `src/web/components/TierPill.tsx` and `TierPill.module.css`.
- **Changed:**
  - Recap: `src/web/logic/recap.ts` and `recap.test.ts`, `src/web/pages/recap/Overview.tsx` and `Overview.module.css`;
  - components: `src/web/components/Tile.tsx` and `Tile.module.css`, `StatCard.tsx`;
  - remarks: `src/server/remarks/triggers.ts` and `triggers.test.ts`, `pick.ts` and `pick.test.ts`, `copy.ts` (the fresh lines), `store.ts` and
    `store.test.ts`;
  - imports only (behaviour unchanged): `src/web/logic/trends.ts` and `share-card.ts`, with their tests as the seams;
  - `src/server/rules/registry.ts`, `docs/definitions.md` (generated), `test/e2e/recap.spec.ts`.
- **Reused:** `twoProportionZ`, `twoSampleZ`, `tier`, `MIN_N`, `SESSION_MIN_N` and `NOISE_Z` (`src/shared/noise.ts`);
  `comparedBaseline` and `sampleOf` (`recap.ts`); `plural`, `decimal` and `whole` (`format.ts`); the `visually-hidden`
  class.

## Steps
1. Copy this plan to `docs/plans/2026-12-10-wp2-recap-tiers.md`.
2. TDD `tiers.ts`:
   - the floor edges (9 vs 10, on each side);
   - steady;
   - the z edges at ±2.5;
   - the 3% rounding;
   - the text and sentence for every tier and few reason;
   - the lower-is-better tone.
3. TDD the recap logic (`winJudged`, `shootingJudged`, `perGameCards.judged` with no cap, `stoodOut` unchanged), then
   delete the dead functions and their tests.
4. TDD mood:
   - `moodOf` at the band edges (z just under and over 1 and 2.5), a thin decided baseline → fresh, and a 4–0 against a
     20% baseline → great (the exception, pinned).
   - `keptMood` re-picks on a band change for a finished session.
   - Reversed for decision 4: `pick.test.ts:61` and `store.test.ts:181` ("a finished session keeps its lines even when
     its band would change").
   - The store reason `band_changed`, tested ahead of `kept_changed`.
   - Rewrite the store tests that expect "great" with no baseline (`store.test.ts:72, 151, 163, 164, 172`): they'd now
     get short. Seed a ≥10-decided-match baseline in their fixture to keep the non-short paths covered. Re-check the
     late-import and baseline-added cases (`:189`, `:197`) against the new rule.
5. The components and `Overview.tsx`; e2e updates in `recap.spec.ts`.
   - First, derive each long-session card's expected pill from the fixture by running the new logic. The review
     already found:
     - Score is HIGHER, "up 25% from 30-day avg (80) · 26 matches";
     - Goals is FEW steady (the baseline has no spread, `:134-135`);
     - Saves is FEW steady (zero average, `:131-132`);
     - Demos taken is likely FEW steady.
     - Win % (17–9) and Shooting % each get a concrete tier, replacing the regex at `:127`.
   - Delete the toggletip test (`:202-235`) and the "Stood out" button and empty-note assertions.
   - Also run at 320px.
6. Registry changes, one at a time: rules-diff and definitions after each.
7. `bun run check` and `bun run e2e`, all green. Then offer `/compact`.
8. See it in a real browser (`/run`, Claude in Chrome) on real data:
   - no console errors;
   - a keyboard pass;
   - the 4 breakpoints;
   - each state seen (FEW from a short session; HIGHER/LOWER from a session with one, if one exists, else the e2e
     fixtures cover it);
   - the usability review.
9. `independent-review-pass`.
10. Docs:
    - the BACKLOG WP2 item becomes done and "Next up" moves to WP3;
    - the audit plan's Part 2 WP2 line becomes Done, with this plan's path;
    - a `PROJECT_INDEX.md` entry;
    - the commit body (commit only when asked).

## Verification
- **Unit:** `bun run check` (typecheck, zero-warning lint, tests, the definitions sync test).
- **e2e:** `bun run e2e`. The long-session Overview shows a HIGHER pill on Score with the sentence "Higher than usual ·
  up 25% from 30-day avg (80) · 26 matches". The other cards show the tiers derived in step 5 (several are FEW
  steady). The short session shows FEW with "(5 needed)". Thin baseline: no pills.
- **Unchanged-behaviour seams:** `trends.test`/`trend-chart.test` (`metricDelta`) and `share-card.test` pass without
  edits beyond imports.

## Plan review
Round 1 (`plan-reviewer`, opus), with every finding folded in:
1. **High:** `vsAverage`, `toneOf` and `Dir` have callers in `trends.ts`, and `share-card.ts` reads `StoodOut.vs`.
   - Fix: they move to `tiers.ts` rather than being deleted, `StoodOut.vs` is kept, and both files and tests are
     listed as seams.
2. **High:** the claim "n = 4 never great" was false (z ≈ 4 on a 4–0 against a 20% baseline). The user, asked twice,
   kept the mismatch as the mood exception (decision 3a). The claim and test were replaced by a pinned "great at 4–0"
   test.
3. **High:** the store and pick test impact was underestimated. The rewrites are listed in step 4, with a seeded
   baseline fixture.
4. **Med:** the "fires only after a rule change" rationale was false. It was corrected, and the user reconfirmed
   decision 4. `band_changed` is ordered before `kept_changed`.
5. **Med:** the e2e expectations didn't fit the fixture. The per-card tiers are derived first, and the toggletip test is
   deleted.
6. **Med:** `StatCard` drew `mark` only in the div branch. `pill` is now drawn in both.
7. **Low:** the mood floor used all matches, the pill decided ones. The mood now gates on decided matches. The n wording
   is documented.
8. **Low:** the sentence could be read twice. `title` now sits on the `aria-hidden` label only.
9. **Low:** missing seams. `share-card.test` and the Trends tests were added.
- **Real browser:** as step 8. Pills never overlap labels at 320px.
- **Mood:** a server log line from a real finished session whose band moved shows `reason: "band_changed"`, with
  `storedBand` and the new band.

## Step 8: real browser (2026-12-10)
- Ran on a VACUUM copy of the real tracker.db. No console errors. Pills take no focus stops. Each hidden sentence matches
  its title. Checked at 320, 768, 1024 and 1440 with no sideways scroll; at 320 the edge pill sits clear of the value
  (a close-up crop shows it). FEW shows on a 3-match session, HIGHER (Shots) on a 13-match one, and USUAL elsewhere.
- Mood: opening the stored sessions logged 4 `band_changed` lines: disaster→rough (z −1.52, n 5), good→usual (0.89, 4),
  rough→usual (−0.62, 12), disaster→rough (−1.44, 10).

## Review log
**Round 1** (Substantial: code-review high, arch-reviewer opus, security-reviewer, simplify). Snapshot `11fa8dc`.
- Security: no issues (covers all files, including the logic ones on a follow-up).
- code-review 1 (important): goals > shots made Shooting % z NaN, which showed ▼ LOWER. **[Fixed]** Each side's goals
  are capped at its shots for the z; the shown value is kept; tested.
- code-review 2: the full sentence is mouse-only (title). **[Verified, no fix needed]** The contract chose a passive
  pill. The pill label and the visible note under it (average, n) carry the claim. Only the amount in pts or % is
  hover-only.
- code-review 3: the PickInput.refit doc is stale. **[Fixed]**
- code-review 4: band_changed re-picks on old sessions write remark_shown rows stamped now, so they crowd the
  recent-lines window. **[Verified, no fix needed]** Each old session does it once, on its first view after this
  release (decision 4 accepted that). The window only changes which lines repeat.
- code-review 5: screen readers hear the average and n twice (in the sentence and in the note). **[Verified, no fix
  needed]** The contract row "label, value, the hidden sentence, then the average and n" chose this.
- code-review 6: "Can't tell" is outside the house wording. **[Fixed]** It now reads "Too few to tell · your 30-day avg
  doesn't vary enough".
- code-review 7: four rules in one diff. **[Verified, no fix needed]** They were edited one at a time, with rules-diff
  ("no change") and definitions after each. The commit body says they ship together as WP2.
- code-review 8 / arch: a rate past the bar on a gap that rounds to 0 pts would say HIGHER. **[Fixed]** Demoted to usual,
  as meanJudged does; tested.
- arch 1: the plan's Noise section, step 4 and the Files list still said short and missed copy.ts. **[Fixed]**
- arch 2: the mood_band evidence "z ≈ 3.7" depends on the baseline's size. **[Fixed]** It now says "100-match".
- arch 3: the log's baseMatches counts all matches, but the gate counts decided ones. **[Fixed]** baseDecided was
  added.
- arch 4: in StatCard's button branch, the pill sentence becomes part of the accessible name. **[Deferred → BACKLOG]**
  for WP3, which first passes a pill to a button card.
- arch 5: Tile.module.css comment. **[Fixed]**
- arch 6: TierNote inline also draws the pill. **[Verified, no fix needed]** The reviewer marked it optional; one call
  keeps the Win % line's order and separators in one place.
- arch 7: stoodOut re-derived the tier. **[Fixed]** It now filters on the card's own `j.tier`.
- arch 8: tiers.ts header named a path. **[Fixed]**
- arch 9: pct was defined twice. **[Fixed]** It's defined in tiers and re-exported from recap.
- arch 10: the "(N needed)" floor was re-derived from `rate`. **[Fixed]** `need` is now carried on Judged.
- arch 11: pillTone duplicated the toneOf flip. **[Fixed]** It now calls toneOf.
- arch 12: no 320px e2e. **[Fixed]** A new e2e checks that each edge pill is clear of every glyph in its card at 320
  and stays on screen.
- After the fixes: `bun run check` 0 (2470 passed, 1 skipped); `bun run e2e` 0 (180 passed).
- simplify (4 angles). Applied: one `settled()` helper for the "shows the same, reads usual" demotion in both
  constructors; the TierPill `.n` override scoped to `.note .n`; recap_rates rule text now states the 100% cap and the
  0-pts rule. Skipped:
  - the twoProportionZ clamp in noise.ts (outside the diff; every other caller has k ≤ n);
  - repointing pct imports (5 files outside the diff, import-only);
  - `need` derivable (the arch reviewer asked for it as WP3's seam);
  - a `kind` replacing rate/unit, a tone instead of lowerIsBetter, StoodOut carrying Judged (share-card is outside the
    diff), Tile/StatCard taking Judged (Friends uses Tile generically), splitting TierNote (dispositioned as arch 6);
  - clamping the shown value (it stays past 100%, as the trend chart shows it);
  - a named SAME_PCT constant (the 3 predates this diff);
  - efficiency: nothing at this scale.

**Round 2** (delta vs `11fa8dc`: correctness-reviewer, arch-reviewer sonnet, security-reviewer). Correctness and
security found no issues. Arch raised 1 nit: plan line 75 still says "Can't tell" (still open, a wording fix only).
Paused by the user, then resumed: the nit is fixed [Fixed], the recap e2e passed (33), the arch 4 item is in
BACKLOG and the step 10 docs are done. A nit fix does not reopen a round, so the review is done.
