# Stats honesty audit (BACKLOG "Next up" step 5): the audit part

Tier: Substantial

## Context
The BACKLOG item "Stats honesty audit" (user, 2026-11-25, widened 2026-11-26) asks for every dashboard stat to be checked for
noise and for misleading wording, and then kept, reworded, given a noise check (as Tilt has) or dropped. It is to
be planned with `research` on methods and a prototype on real data. It also replaces the dated
`STOOD_OUT_MIN_PCT` check in the v1 roadmap item (dated around 2026-12-27), and it adds win % by demo
difference.

**User's decisions (2026-12-09):**
- **Audit first.** This plan covers the audit only: methods, a read-only measurement on the real data, and a
  findings table with a proposed verdict per stat. The user rules on each stat. The fixes are then built as work
  packages, each with its own short plan. `/wayfinder` was declined.
- **`research` on methods first.** Done; its findings are summarised below, and the notes file is written after
  approval.

**Real data (2026-12-09, read-only):** 471 matches in the dev `tracker.db` (about 46 days). There are 41 sessions,
cut over every playlist. Sizes: median 12, middle half 8–14, max 25.

## What the inventory found (seeds for the audit; verified spots marked ✓)
Every stat on Recap, Trends (tiles, chart, Clutch, Demos, Tilt), Friends, the match page and the remark triggers
was listed with its code, unit and gate. The inventory is reproduced in the findings doc. Gates vary from stat to
stat:

| Where | Gate today |
|---|---|
| Tilt | Wilson 95% whiskers, z ≥ 2.5, MIN_N 10, FIRM_N 60 (`src/shared/tilt.ts:9-17,98-171`): the one honest model |
| Recap "Win % vs 30-day avg" ✓ | baseline ≥ 10 matches (`BASELINE_MIN_N`); **no session-size gate**, so a 1-match session reads "▲ 48 pts" (`src/web/logic/recap.ts:33`) |
| "What stood out" ✓ | flat ±10% on the rounded %, top 3 (`recap.ts:137-153`); no session-size gate, no spread |
| Mood band ✓ | z = (win% − base) / (50/√n), n ≥ 4; **under 10 baseline matches it compares against 50%** while Recap says "too few to compare" beside it (`src/server/remarks/triggers.ts:44-55`) |
| Trends tile ▲/▼ ✓ | `FEW = 3` matches per period (`src/web/logic/trends.ts:267-290`), so 1–2 vs 2–1 reads "▲ 33 pts" |
| Clutch tiles and ladder rungs | none: a 1-match rung reads 100%. Comebacks and Blown leads show a % under a label that reads like a count |
| Demos tile ("Demo, then a goal") | none: 1 of 1 reads 100% |
| Friends tiles | none, except best/worst playlist (≥5 decided, ranked on raw win %). The Friends set includes private matches, so the same W-L differs from Recap |
| Count remarks (hat_trick, crossbar, demos_given ≥5, demoed_a_lot ≥6, close_losses ≥3, marathon) | absolute counts, so they fire more in long sessions |
| Recap Shooting % tile | a points delta against the baseline with no shots gate (`recap.ts:78-83`) |
| Share card | "N% above 30-day avg" headline from `stoodOut` (`share-card.ts:78`): the claim most widely shared |
| Contribution shares, Touches by third, "Where the goals came from" %, match page | shares with no n shown or gated (named in the BACKLOG item) |
| Tilt wording | "your other matches" means the other streak buckets only. Game and streak buckets overlap, and the "1 in 11" note assumes they're independent |

## Methods (research findings; cited sources go in the notes file)
- **Proportions:** keep **Wilson**. Brown, Cai & DasGupta (2001) recommend Wilson or Jeffreys for n ≤ 40, and the
  intervals converge above that. At n < 10 every interval spans most of 0–1, so a "too few" state matters more
  than which interval is used.
- **Per-match means against the baseline** (first draft; the audit replaced it with the two-sample z under House
  method): z = (session mean − baseline mean) / (baseline match-to-match SD / √n).
  It uses the player's own spread, so it absorbs overdispersion that a Poisson z would ignore. The min-N is about
  5 session matches. Both the min-N and the dispersion are unverified, so the audit measures them.
- **Shrinkage** (empirical Bayes) is built for ranking many players. With one player it is at most an option for a
  single headline rate. Default: show the raw count and n, with a Wilson interval or a "too few" state.
- **Many stats scanned at once** ("What stood out" scans 7 cards per session; remarks fire on about 25 triggers):
  use a high fixed threshold plus a top-3 cap rather than Benjamini–Hochberg, because the stats are correlated
  and the list isn't a scientific claim. Pick the threshold from a measured false-flag rate, not by assumption.
- **Products** (Garmin HRV, Fitbit) pair a personal baseline with a data-amount gate, a range band and a "no
  status" label. That is the same shape as the house method below.
- **Wording:** a few fixed tiers with fixed meanings, never "significant", and n always shown:
  "Too few to tell" / "About your usual" / "Higher or lower than usual".
- Several sources were read only as abstracts or search summaries (BCD, BH, Spiegelhalter, IPCC). The notes file
  marks them so, and no verdict leans on their exact wording.

**Proposed house method** (first draft, superseded by "House method (fixed)" under Verdicts): rates use Wilson with MIN_N 10 and FIRM_N 60
(Tilt's). Counts use the baseline-SD z with a session min-N of about 5. Flags need |z| ≥ the measured threshold,
top 3. Wording uses the three tiers.

## Part 1: the audit (this plan's build)
Throwaway measurement on branch `prototype/honesty-audit` off master. It is never merged; its commit hash goes in
the findings doc, as the Tilt and late-goals prototypes did. Being a one-shot script, it gets no TDD
(`tdd-live-code-carveout`), but a sanity check compares its totals with the dashboard's own numbers for one session
and one period.

**Script** `scripts/honesty-audit.ts` (on the branch only). It drives the numbers through the dashboard's own
composition, not a rebuilt read path:
- It opens the dev `tracker.db` with `openDb(path, { readonly: true })` (`src/server/db/sqlite.ts:46`; that file
  is the only one allowed to import `bun:sqlite`). This may create empty `-wal` and `-shm` files.
- It builds `createQueryReader` with the same `account` the dashboard uses (`src/server/main.ts:190`:
  `effectiveAccount(settings.account)`).
- It calls `createPages({ reader, logger, now })` (`src/server/api/pages.ts:33`) with a fixed `now`, and uses its
  `sessionDetail`, `period`, `friends` and `demos` methods.
- For remarks it calls only `moodOf` and `triggersFor` (`src/server/remarks/triggers.ts:45,110`), never
  `store.remarks()`, which writes picks to the database.
- For the null tests (below) it recomputes through the real pure functions: `aggregate`, `stoodOut`,
  `winPctDelta`, `metricDelta`, `moodOf` and `wilson`.
- It uses a seeded PRNG (mulberry32; `Math.random` can't take a seed) and writes the seed into the report.
- It writes a Markdown report to `%TEMP%` (no real data in the repo). Only aggregate figures go into the findings
  doc.

**Calibration first.** On synthetic iid data (Bernoulli at p = 0.5, and Poisson), the resampler must reproduce
the known answers: |z| ≥ 2 flags about 4.6% per card, and the win % delta spread matches 50/√n. This checks the
resampler itself, which a dashboard-total match can't, before its thresholds turn into registry constants.

**Null method: a permutation.** Pool a session's matches with its baseline matches (or, for Trends, two adjacent
periods), shuffle, re-split at the real sizes, and recompute 1,000 times. Both sides then carry noise, as on the
dashboard.

**Sizes come from the Classic default**, not from sessions cut over every playlist: session and period n are
reported under the filter the dashboard opens with.

**Measurements** (each answers one verdict question):
1. **Dispersion**, per playlist size (1v1, 2v2, 3v3) and pooled, because Classic mixes team sizes. For goals,
   saves, shots, assists and demos it reports the variance-to-mean ratio. For score, which isn't a count, it
   reports the SD and the coefficient of variation. The question is whether a Poisson z is too confident.
2. **"What stood out" false flags** (permutation null; the share card's "N% above 30-day avg" headline reuses
   `stoodOut`, `src/web/logic/share-card.ts:78`, so it is covered too). Run every session with a baseline of 10+
   matches through each rule:
   - today's ±10%;
   - |z| ≥ 2 / 2.5 / 3, using t-critical values (or a floor on the baseline SD) because a 10-match SD is itself
     noisy;
   - Demos taken over its measured matches only.

   Report the expected noise flags per session beside the real sessions' flag counts, and the session min-N
   candidates (3 / 5 / 8).
3. **Win % and Shooting % deltas**: Recap against the baseline, and Trends against the previous period, under the
   permutation null at session sizes 1, 3, 5, 8, 12 and 20. Measure the spread of the "▲ N pts" a player would
   see from noise alone, and what gate (min-N, or Wilson overlap) silences it. Shooting % is a rate over shots
   (`recap.ts:78-83`), so its n is shots, not matches.
4. **Mood band:** band frequencies on real sessions and under the null, with the 50% fallback switched on and off.
   The output is how often "great" or "disaster" is noise.
5. **The n behind shares and small-sample tiles:** for each Clutch tile and rung, Demos tile, Friends tile and
   Contribution share (`src/shared/contribution.ts`), and for Touches by third and the "Where the goals came from"
   percentages, report the n and the Wilson width at that n. Do this for the This week, This month and All
   periods (Classic) and for each listed friend. The question is which of them sit under MIN_N most of the time.
6. **Remark triggers:** how often each fires per session, and how strongly that tracks session length (count
   triggers vs a per-match version).
7. **Win % by demo difference** (demos given minus `demos_taken`, measured matches only): buckets ≤ −2, −1, 0,
   +1, ≥ +2, each with n, win %, Wilson and overtime share. Game length and overtime confound it, so it also gets
   a wording row: it must not read as "demo more, win more".
8. **Trends lines:** shuffle the match order many times, and compare the real rolling-20 line's max−min range with
   the shuffled ranges. A ±SE band is the wrong test, because neighbouring rolling points overlap.

**Wording and unit pass** (no numbers; done by reading code and the UI): for every Clutch, Tilt, Recap and Friends
label, check what it counts (team vs you, which matches; forfeits, left matches, overtime, joined in progress,
private on Friends) and whether the text says so. The inventory's flags above are the starting list.

**Findings doc** `docs/plans/2026-12-09-stats-honesty-audit.md` (this plan copied in at step 1, then grown). It
has one table row per stat with these columns: stat · where · unit · n typical · noise measured · problem · proposed
verdict (keep / reword / noise check / drop) · proposed fix. It also holds the house method with the measured
thresholds, and a draft of the work packages (below).

**Verdicts:** the user rules row by row (via AskUserQuestion, in rounds grouped by page). The rulings go into the
table. **Round 1 settles the judgment calls the others lean on:** the acceptable noise flags per session (about
0.3 is proposed) and the three wording tiers.

## Results (2026-12-09)
`scripts/honesty-audit.ts` on `prototype/honesty-audit` (commit `7cb996f`), run as `--seed 20261209 --iters 1000 --now 1796806874338`.
Permutations per test: 1,000 in M2, M3 and the week pairs; 200 per session in M4; 500 per line in M8; 4,000 draws in
the calibration. The data is the dev `tracker.db` under the Classic default: 422 played matches in 41 finished
sessions. Session sizes: median 12, middle half 8–13, max 21. The 30-day baselines are large (median 210 matches),
and 40 of the 41 sessions have 10+.

**Sanity and calibration passed.**
- Every number in the dashboard sample matched the live API: one session's matches, wins, saves per game, baseline
  size and win %; last 30 days' Clutch matches and 1-goal W–L; one friend card.
- Synthetic win % spread around a true 50% came out at 28.9 / 22.0 / 14.4 / 11.1 pts for n = 3 / 5 / 12 / 20,
  against 50/√n of 28.9 / 22.4 / 14.4 / 11.2. There is no baseline noise in this one; M3 adds it.
- Poisson(1.2) flag rates at |z| ≥ 2 (theory: 4.6%):

  | Session n | Baseline n | House z | Welch | Two-sample | Two-sample after the null's shuffle |
  |---|---|---|---|---|---|
  | 12 | 200 | 5.8% | 6.9% | 5.0% | 4.3% |
  | 12 | 30 | 9.8% | 5.7% | 5.4% | 5.5% |
  | 5 | 30 | 7.2% | 10.5% | 5.3% | 6.0% |
  | 12 | 13 | 18.4% | 6.3% | 8.3% | 7.5% |

  - The house z divides by sd_B/√n_S and ignores the baseline mean's own error. Its variance is about
    1 + n_S/n_B, so it runs liberal on small baselines. A t value or an SD floor can't fix that.
  - The **two-sample z**, (m_S − m_B) / (sd_B · √(1/n_S + 1/n_B)), stays near 5% down to a 30-match baseline. The
    8.3% left at 13 matches comes from estimating the SD on so few, and a t critical value or an SD floor covers
    that part.
  - Passing the same data through the null's Fisher–Yates shuffle leaves the rate where it was, so the resampler
    is sound.

**M1 Dispersion.** Variance/mean per match is 0.9–1.1 for every count within a team size (2v2, 3v3). Pooled across
Classic, goals reach 1.27 and shots 1.41, because 2v2 and 3v3 differ (goals 1.75 against 0.31 per match). So
**within a team size the counts are close to Poisson**, but the Classic mix inflates the spread. Score's CV is
0.44 in 2v2 and 0.55 in 3v3.

**M2 "What stood out"** (40 sessions; flags per session, capped at 3; plain normal cutoffs, since the median baseline
is 210 matches):

| Rule | Real flags | Noise flags |
|---|---|---|
| **±10% (today)** | **3.00** | **2.98** |
| house z ≥ 2.5, session n ≥ 5 | 0.83 | 0.16 |
| **two-sample z ≥ 2.5, n ≥ 5** | **0.67** | **0.11** |
| two-sample z ≥ 2.5, any n | 0.55 | 0.12 |
| two-sample z ≥ 3, n ≥ 5 | 0.50 | 0.04 |
| Welch z ≥ 2.5, n ≥ 5 | 0.93 | 0.29 |

**Today's rule is pure noise.** Shuffled sessions get as many stood-out marks as real ones, and the share card's
"N% above 30-day avg" headline inherits that. The two-sample z at 2.5 with 5+ matches keeps about 0.11 noise flags
per session against 0.67 real ones.

**M3 Win % and Shooting % deltas.** This table's null deviates from the plan: it draws random sessions of n and a
210-match baseline from all Classic matches, to show the noise at each session size. The plan's per-session null
(each session pooled with its own baseline) was run too, and it agrees; see the last bullet.

| Session n | Win Δ median | Win Δ p90 | Noise flagged at two-proportion z ≥ 2.5 (win) | Shooting Δ median | Shooting Δ p90 | Noise flagged (shots) |
|---|---|---|---|---|---|---|
| 1 | 50 | 54 | 0% | 24 | 51 | 2.0% |
| 3 | 18 | 51 | 0% | 14 | 34 | 2.1% |
| 5 | 13 | 33 | 0.3% | 10 | 25 | 0.8% |
| 12 | 10 | 25 | 0.9% | 7 | 15 | 2.3% |
| 20 | 8 | 19 | 1.3% | 5 | 12 | 1.6% |

- A typical 12-match session shows "▲/▼ 10 pts" from noise, and 1 in 10 shows 25+.
- A "baseline outside the session's Wilson 95% range" gate still lets about 5–6.5% of noise sessions through. That is
  a z of about 1.96, below the ruled 2.5.
- A two-proportion z at 2.5 lets through about 1% (win) and about 2% (shots). Shots run higher because goals cluster
  in matches.
- Shooting % sits on a median of 32 shots per session (p25: 14).
- The plan's per-session null gives the same picture:

  | Gate | Noise sessions flagged | Real sessions flagged (of 40) |
  |---|---|---|
  | Win %, Wilson-outside | 5.1% | – |
  | Win %, two-proportion z ≥ 2.5 | 0.7% | **0** |
  | Shooting %, two-proportion z ≥ 2.5 | 1.9% | 3 |

  So under the ruled bar a session's win % almost never reads as higher or lower than usual: 12 matches can't tell
  ±10 pts from chance.
- Trends' win % deltas over 6 pairs of adjacent 7-day blocks (counted from the first match, not the dashboard's
  calendar weeks; FEW checked by hand, not through `metricDelta`) run −10 to +6 pts, with two-proportion z between
  −0.83 and 0.62. All sit inside noise: 45–94% of shuffles are at least as big.

**M4 Mood.** Under pure noise, the bands come out as follows:

| Band | Share under noise |
|---|---|
| short | 23% |
| usual | 26% |
| good or rough | 40% |
| great or disaster | 11% |

So "good" and "rough" are mostly coin-flip readings. The 50% fallback mattered for only 1 session here, but every
new install starts there.

**M5 The n behind tiles** (Wilson half-width in points):
- This month (12 Clutch matches so far): every tile and rung has n of 1–7, at ±20–40 pts.
- Last 30 days (227 matches): every tile is past MIN_N 10, but several are under FIRM_N 60:
  - Late winners: 17 (±21).
  - Overtime: 26 (±16).
  - Ladder rungs at 31–59 (2 down 31, 3+ down 52, 2 up 38, 3+ up 56, 1 down 59).
- Late winners is the thinnest tile over 30 days and all-time: 35 all-time (±16).
- Contribution: a median of 12 steady matches per session (p25: 8).
- Touches by third: about 28 touches per match.
- Friends: the "with" records are firm (104–255). The "against" records are thin (13–31, ±16–22).

**M6 Remark triggers.** The count triggers track session length. In sessions at or above the median length
compared with shorter ones, they fire this often:

| Trigger | Long sessions | Short sessions |
|---|---|---|
| epic_saves | 100% | 47% |
| ot_losses | 95% | 26% |
| savior | 95% | 47% |
| loss_streak | 77% | 21% |
| demoed_a_lot | 55% | 11% |
| win_streak | 73% | 16% |

Some fire in most sessions: crossbar 80%, epic_saves 76%, hat_trick and savior 73%. The lines state counts, which
are true, but a few imply "a lot" ("The respawn screen knows you by name"). At 6 in 15 matches, that is your
normal rate of about 0.4 per match. The plan's "per-match version" of each trigger wasn't measured: only WP5's two
"a lot" triggers need one, and WP5 measures its own threshold.

**M7 Win % by demo difference** (418 measured matches):

| Demos given − taken | n | Win % | Wilson 95% |
|---|---|---|---|
| ≤ −2 | 18 | 39% | 20–61 |
| −1 | 84 | 50% | 40–61 |
| 0 | 241 | 51% | 45–57 |
| +1 | 62 | 45% | 33–58 |
| ≥ +2 | 13 | 23% | 8–50 |

Every range overlaps 50%, and the end buckets are too thin to read. The overtime share runs 6–21% across buckets
and match length is flat (7.0–7.7 min). **Nothing to show yet.**

**M8 Rolling-20 lines.**
- The win % line's range (60 pts) is within the range shuffled matches give (29% of shuffles are wider).
- Goals, shots, saves and score per game swing more than shuffles do (0–1% wider). That is real change, but the
  2v2/3v3 mix moves the per-game lines as much as form does.

**Open questions from the research notes:**
- **Within-session autocorrelation** (warm-up, tilt) would break the permutation null's exchangeability. The M2
  gap between real flags (0.67) and noise flags (0.11) may partly be form within a day, which is a real signal for
  "stood out" rather than a flaw. Deferred: WP1 keeps the bar at 2.5, and a later re-run can compare a
  within-day null.
- **A practical-size gate beside the z** (the old ±10%): not kept. At z ≥ 2.5 with 5+ matches and a 210-match
  baseline, a flagged per-game change is already large. WP1 can add a floor if a real session shows a tiny but
  "significant" change.

**Wording and unit pass** (code read; not measured):
- **W1.** Clutch "Scored first … when you opened the scoring": "you" means your team (the intro says so), but the
  note reads as personal. Change it to "your team".
- **W2.** The Comebacks and Blown leads values are a % under labels that read as counts. Blown leads' % is the
  share *lost*, the opposite sense of every other % tile.
- **W3.** Matches you left (20 of 471, 4%) count in 1-goal games and the ladder at the score when you left. Forfeits
  (108 of 471, 23%) count everywhere, as the intro says. Joined-in-progress matches drop out of goal-order stats
  when goals are missing.
- **W4.** On Tilt's streak chart, "your other matches" (`src/web/logic/tilt.ts:71,102-104`) leaves out every
  session's first decided match, which has no streak bucket (`src/shared/tilt.ts:51`). The "1 in 11" figure is only
  a code comment on `TILT_Z` (`tilt.ts:9-10`), not UI text, and it assumes independent buckets.
- **W5.** Friends counts private matches, and already says so: "Private matches count here; Recap and Trends leave
  them out…" (`src/web/pages/friends/zones.tsx:63`). Nothing to fix.
- **W6.** Recap's "Win % ▲ vs 30-day avg" shows on a 1-match session, and so does the Shooting % delta on a few
  shots.

## Findings table (proposed verdicts; the user rules)

| # | Stat | Where | n typical | Noise measured | Problem | Proposed verdict | Proposed fix |
|---|---|---|---|---|---|---|---|
| 1 | What stood out (and the share card headline) | Recap | 12 matches, 210 baseline | ±10%: 2.98 noise flags/session of 3.00 | pure noise | **noise check** | two-sample z ≥ 2.5 (0.11 noise flags against 0.67 real), session n ≥ 5, top 3; no flag → "Nothing stood out" |
| 2 | Win % vs 30-day avg | Recap | 12 | 10 pts median noise | arrow on noise | **noise check** | arrow only at two-proportion z ≥ 2.5 (about 1% of noise sessions); otherwise "about your usual" |
| 3 | Shooting % vs avg | Recap | 32 shots | 7 pts median, 15 p90 | arrow on noise | **noise check** | the same two-proportion z on goals over shots (about 2% of noise sessions) |
| 4 | Per-game cards ▲/▼ % | Recap | 12 | same as #1 | arrow at 3% | **noise check** | no arrow or colour within noise: they appear only past #1's bar (the round 1 ruling) |
| 5 | Mood band | Recap | 12 | 51% of noise sessions land good/rough/great/disaster | most bands are chance | **reword or retune** | widen the bands (usual under z 1, good or rough 1–2.5, great or disaster from 2.5); drop the 50% fallback (short band instead) |
| 6 | Trends tile deltas | Trends | 25–90 per week | every real week delta inside noise | FEW = 3 | **noise check** | the same two-proportion / two-sample z as #2 and #1, replacing FEW; both periods carry noise, which these tests count |
| 7 | Rolling and per-bucket lines | Trends | 20 window | win % within noise; per-game lines mix team sizes | reads as form | **reword** | an "everyday swing" band (shuffled range) on the win % line; a note that the Classic mix moves per-game lines |
| 8 | Clutch tiles and ladder rungs | Trends | 1–7 this month; 17–227 over 30 days | ±20–40 pts this month | 100% on 1 match | **noise check** | stripe or grey under MIN_N 10, as Tilt; show n on every tile |
| 9 | Clutch wording (W1–W3) | Trends | – | – | ambiguous | **reword** | "your team opened"; "Comeback wins" and "Leads held", both win-side % (round 2 ruling); intro line on left matches |
| 10 | Late winners tile | Trends | 17 / 30 days | ±21 | thinnest tile | **noise check** | covered by #8 |
| 11 | Demos tile ("Demo, then a goal") | Trends | 82 / 30 days | small this month | 1 of 1 = 100% | **noise check** | #8's gate |
| 12 | Tilt wording (W4) | Trends | – | – | streak chart's "other matches" leaves out first matches | **reword** | say the comparison leaves out each session's first match; fix the "1 in 11" code comment (overlapping buckets) |
| 13 | Friends tiles, biggest win, best/worst playlist | Friends | with 104–255; against 13–31 | ±16–22 against | thin "against" | **noise check** | n on "against"; best/worst playlist only when Wilson ranges don't overlap |
| 14 | Friends scope (W5) | Friends | – | – | already explained on the page | **keep** | nothing to do (`zones.tsx:63`) |
| 15 | Contribution shares | Recap | 12 steady matches | not measured as a z | shares on a handful | **keep** | shares of totals are facts; show n (already "over N matches") |
| 16 | Touches by third, goal map % | Match / Recap | ~28 touches, ~16 goals | – | small counts | **keep** | facts about one match or session; no comparison claimed |
| 17 | Count remarks (epic_saves, savior, crossbar, hat_trick, ot_losses…) | Recap | – | track session length | not claims of unusual | **keep** | counts are true |
| 18 | "A lot" remarks (demos_given, demoed_a_lot) | Recap | – | 6 taken ≈ normal rate | imply unusual | **noise check** | fire on a per-match rate past the baseline (two-sample z), not a count |
| 19 | Win % by demo difference | (new) | 13–241 per bucket | all ranges overlap 50% | nothing there | **drop** (don't build) | re-check at ~1,000 measured matches (Watch list) |

## Verdicts (user, 2026-12-09)
- **Round 1:**
  - **Noise bar: z ≥ 2.5** with a session min-N of 5. About 0.16 noise flags per session, the same bar as Tilt. (After
    review the per-match test became the two-sample z at the same 2.5 bar: 0.11 noise flags with n ≥ 5.)
  - **Wording: three tiers.** "Too few to tell" under the minimum; "About your usual" within noise; "Higher than
    usual" / "Lower than usual" past the bar. Arrows and colour appear only in the third tier. Never
    "significant", and n always shown.
  - **Mood: retune the bands.** Usual under z 1, good or rough from 1 to 2.5, great or disaster from 2.5. A thin
    baseline gets the "short" set instead of the 50% stand-in. The lines stay playful.
  - **Win % by demo difference: not built.** It goes on the Watch list, to re-check at about 1,000 measured matches.
- **Round 2:**
  - **Every other row as proposed** (rows 2–4 and 6–18).
  - **Changed after review (2026-12-09), to fit the round 1 bar:** row 2–3's gate was "baseline outside the
    session's Wilson range", which flags at about z 1.96, below the ruled 2.5, and lets 5% of noise through. Rows
    2, 3 and 6 now use a two-proportion z at 2.5. Row 4 drops its arrows within noise, as round 1 ruled. Row 14
    became keep: Friends already explains the scope. Row 12 was reworded to the real gap.
  - **Clutch swing tiles become "Comeback wins" and "Leads held".** Both are win-side %: wins from 2+ down, and
    wins after 2+ up. Higher is better on every tile, and the notes keep the counts.

**House method (fixed):**
- Rates use Wilson 95%: "too few" under 10, firm from 60 (Tilt's constants).
- A compared rate (win %, Shooting %) uses a two-proportion z on the pooled rate: "higher" or "lower" than usual
  at z ≥ 2.5, otherwise "about your usual". It counts noise on both sides, which Trends' previous period needs.
- Per-match stats use the two-sample z = (session mean − baseline mean) / (baseline SD · √(1/n + 1/n_B)): flagged at
  z ≥ 2.5, with a session of 5+ matches. The first draft's house z (baseline SD / √n) ignored the baseline mean's
  own error and ran at 18% instead of 5% against a 13-match baseline.
- What's left at very small baselines (8% at 13 matches) comes from the SD estimate. Under 30 baseline matches WP1
  adds a t critical value or an SD floor, picked in TDD against the synthetic rates.
- No practical-size floor beside the z for now (see the open questions under Results).

## Part 2: work packages (each gets its own short plan before it's built)
- **WP1, shared noise module and "What stood out"** (Substantial: a new module and rule changes). **Done** 2026-12-09:
  `docs/plans/2026-12-09-wp1-noise-module.md` (the guard picked is t → z on n_B − 1 degrees of freedom).
   - `src/shared/noise.ts`: Wilson moves here from `tilt.ts` (Tilt re-imports it), plus the two-sample and
     two-proportion z with the small-baseline guard, `tier()` → `"few" | "usual" | "higher" | "lower"`, and the constants.
   - Rules registry entries with versions (`noise_tier`, `stood_out`), following the `CONTRIBUTING.md` sequence.
   - `stoodOut` (`src/web/logic/recap.ts:137-153`) moves onto it, and so does the share card headline
     (`share-card.ts:78`). That closes the dated `STOOD_OUT_MIN_PCT` item.
   - TDD throughout: the synthetic calibration rates become unit tests.
- **Prototype: how the tiers look** (runs `prototype` and `ui-implementation-guidelines`). Throwaway, on real
   data: "too few", "about your usual" and "higher/lower" on Recap tiles, per-game cards, Trends tiles and Clutch
   tiles. The user picks the look. It comes before any UI package.
   - **Verdict (user, 2026-12-10, three rounds on real data):** **CE, the tier pill on the tile's top edge.** The
     pill (`FEW` dashed outline, `USUAL` grey, `▲ HIGHER`/`▼ LOWER` filled in the tone colour) straddles the top
     border of the tile or card at the right, like a notch, so it adds no height. Under the value, the card or tile
     keeps the plain average (`30-day avg (48%)`, `previous period (49%)`) and n. On the Recap win % line the pill
     sits inline: `Win % [USUAL] · 30-day avg (48%) · 9 matches`, with tight spacing. The pill's hover title (and its
     screen-reader text) is the full sentence: "Higher than usual · up 52 pts from 30-day avg (48%) · 9 matches".
     That comparison wording is standard everywhere: `up/down X from <against> (<avg>)`, with X in pts for rates
     (win %, Shooting %; a relative % would read "up 108%") and in relative % for per-match means. The Recap "!"
     stood-out mark goes, as the pill makes it redundant. Clutch tiles and ladder rungs show `FEW` only.
   - Rejected: A, the tier in words on the comparison line (liked, but busier than a pill); E, the pill leading the
     coloured sentence (long text stretches small tiles); C, the pill top right in its own band (the band makes a
     whole row of Recap tiles taller); C2, bottom right (same height cost); CL, the pill on the label line (fine on
     big tiles, cramped on the small Recap ones); CV, beside the value (wraps under long values on narrow cards);
     B (stripes, dropping the round 1 wording) and D (a usual-range strip) in round 1.
   - Branch `prototype/noise-tiers`, commit `59a65c8`, never merged. WP2–WP4 rebuild CE under normal rules.
- **WP2, Recap.** Done 2026-12-10: `docs/plans/2026-12-10-wp2-recap-tiers.md`.
   - The win % and Shooting % comparisons move to the two-proportion tier (rows 2 and 3).
   - The per-game card arrows use the tiers (row 4).
   - The mood bands are retuned and the 50% fallback goes (row 5; `src/server/remarks/triggers.ts:11-55`).
- **WP3, Trends.** Done 2026-12-10: `docs/plans/2026-12-10-wp3-trends-tiers.md`. The band became the "chance range" on
  every By match line, with an Auto window on the chart.
   - The tile deltas use the tiers, replacing `FEW` (row 6; `src/web/logic/trends.ts:267-290`).
   - The rolling win % line gets the "everyday swing" band, and the per-game lines get a note on the team-size mix
     (row 7).
- **WP4, Clutch, Demos, Tilt and Friends.** Done 2026-12-11: `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`. It
  also colours Friends' Diff column only past the bar, and best/worst picks the highest Wilson floor and lowest ceiling.
   - Tiles and rungs under 10 are greyed, and every tile shows n (rows 8, 10 and 11).
   - Clutch wording: "your team", plus "Comeback wins" and "Leads held". Their value becomes wins after 2+ up, so
     `ClutchStats.blownLeads` changes meaning or gets a held count. Also an intro line on matches you left
     (row 9).
   - Tilt's streak chart says it leaves out each session's first match, and the `TILT_Z` comment's "1 in 11" is
     corrected (row 12).
   - Friends "against" n, and best/worst playlist only when the ranges don't overlap (row 13).
- **WP5, the "a lot" remarks.** Done 2026-12-11: demos_given and demoed_a_lot fire on the two-sample z of the per-match
  rate against the baseline at NOISE_Z, not on a count (row 18; rule `demo_remarks`; `git log --grep="stats honesty WP5"`).
  On the dev install demoed_a_lot fires in no real session yet; the user kept the bar.

Not built: win % by demo difference (Watch list). Kept as they are: rows 14–17.

## Steps
1. Copy this plan to `docs/plans/2026-12-09-stats-honesty-audit.md`. Write the research notes to
   `docs/research/2026-12-09-small-sample-methods.md`, citing every source and marking which ones were read only as
   summaries.
2. Create branch `prototype/honesty-audit`, write the script, and run the synthetic calibration. Then run the
   sanity check against the live dashboard on the same data, covering one session (Recap numbers, mood band,
   fired triggers), one period (Clutch tiles) and one friend's card.
3. Run measurements 1–8, then do the wording and unit pass.
4. Fill in the findings table and the measured house method.
5. Verdict rounds with the user, then fold the rulings in and draft Part 2's work packages.
6. Docs and commit (only when the user asks), on master: the findings doc, the research notes, a `PROJECT_INDEX.md`
   entry for each, and BACKLOG updates. Those updates are: the audit item → "audit done, WPs listed"; the
   `STOOD_OUT_MIN_PCT` item points to WP1 (done differently: the item is deleted, because it said "unless the audit
   has replaced the flat threshold" and WP1 does; its re-run record stays reachable through the index archive); "Next up" step 5 notes the WPs. The branch commit hash goes in the doc.

## Verification
- The synthetic calibration reproduces the known rates: about 4.6% at |z| ≥ 2, and a spread of 50/√n.
- The script's figures for the step-2 sample match what the dashboard shows on the same data.
- Each null test is reproducible: mulberry32 with the seed in the report.
- No real data, names or ids are in the committed docs: aggregate figures only (`CONTRIBUTING.md` Privacy).
- The `master` diff is docs only: `git diff --stat` shows no `src/` or `scripts/` change, so `bun run check` is
  untouched.
- Independent review per `independent-review-pass`, sized for a docs-only diff (an arch-reviewer pass on the
  findings doc's claims against the code).

## Plan review
`plan-reviewer` (opus), 2026-12-09. All 12 findings were folded in:
1. **High.** The null drawn from a fixed baseline left out the baseline's own noise. → Now a permutation null with
   both sides re-split; Trends permutes adjacent periods.
2. **High.** The sanity check couldn't catch a resampler bug. → Added a synthetic calibration and a named seeded
   PRNG.
3. **Med.** The read path was rebuilt piece by piece and would drift (it missed `played`, `yours` and the account
   scope). → The script uses `createPages` with the dashboard's account.
4. **Med.** `store.remarks()` writes to the database. → The script calls only `moodOf` and `triggersFor`.
5. **Med.** Raw `bun:sqlite` broke the `Db` seam. → It uses `openDb(…, { readonly: true })`.
6. **Med.** Contribution, Shooting %, the share card, Touches by third, goal-map % and the match page were
   missing. → Added gate-table rows and coverage in M3 and M5.
7. **Med.** The z didn't fit every card (score isn't a count; Demos taken has its own n; Classic mixes team sizes;
   a 10-match SD is noisy). → Dispersion is now per team size, score gets its SD and CV, and the z uses
   t-critical values or an SD floor.
8. **Med.** A ±1 SE band was the wrong test for rolling lines. → Replaced with a shuffled-order range test.
9. **Low.** Session sizes were quoted over all playlists. → All sizes now come from the Classic default.
10. **Low.** Win % by demo difference has confounders. → It gets a wording row and the overtime share per
    bucket.
11. **Low.** The 0.3 target and the wording tiers were presented as settled. → They move to verdict round 1.
12. **Low.** The sanity check was too narrow. → It now covers the mood band, triggers and one friend's card.

## Review log
Diff: the docs for master (this doc, the research notes, BACKLOG, PROJECT_INDEX and the archive move) plus the
branch-only `scripts/honesty-audit.ts`. Substantial by design tier. `/simplify` was skipped: the script is a
throwaway prototype that is never merged, and the rest is docs.

**Round 1** (snapshot `a2243f0`): `/code-review medium`, `arch-reviewer` (opus), `security-reviewer` (sonnet).
- **security-reviewer:** no findings (read-only DB, localhost fetch, report to `%TEMP%`, aggregates only).
- **code-review** (3 important, 6 nits), all [Fixed]:
  - M5's This week / This month used the UTC day; they now use `dayOf(NOW)` (local day, 4am cutoff).
  - The Trends week pairs compared non-adjacent blocks across gap weeks; they now pair by real block number.
  - M3 compared against a raw baseline; it now goes through `comparedBaseline`, as Recap does.
  - Nits: an unreachable dashboard prints one line instead of false mismatches; `--seed` and `--iters` are
    validated; no finished session exits cleanly; the calibration comment is corrected; M4's and M8's shuffle
    counts follow `--iters` and are printed; `rollRange` returns NaN on a short series.
- **arch-reviewer** (4 bugs, 4 important, 13 nits):
  - [Fixed] The calibration explanation was wrong: the house z ignores the baseline mean's error (variance about
    1 + n/n_B), which no t value or SD floor fixes. The script now measures a two-sample z (5.0–5.4% down to 30
    baseline matches), and the house method and WP1 use it.
  - [Fixed] M3's null departed from the plan's per-session pooling without saying so. The deviation is stated, and
    the per-session null now runs too (it agrees).
  - [Fixed] Row 4 kept arrows within noise, against the round 1 ruling. It drops them now.
  - [Fixed] The Wilson-overlap rate gate flags at about z 1.96, under the ruled 2.5, and lets 5% of noise through
    (measured). Rates now use a two-proportion z at 2.5 (about 1%). Recorded under Verdicts as a change after
    review.
  - [Fixed] W4 / row 12 / WP4 treated "1 in 11" as UI text; it is a code comment. Reworded to the real gap (the
    streak chart's "other matches" leaves out each session's first match).
  - [Fixed] W5 / row 14 / WP4: Friends already explains private matches (`zones.tsx:63`). Row 14 is keep; removed
    from WP4 and BACKLOG.
  - [Fixed] "Clears MIN_N except 17 and 26" contradicted itself; M5 now names the tiles under FIRM_N 60.
  - [Fixed] BACKLOG repeated the "1 in 11" and "private matches" items; removed.
  - [Fixed] Nits: WP tags `design` → `feature` (WP1 `refactor + feature`); stale `BACKLOG.md:NN` refs replaced by
    titles; Tilt constants cited at `tilt.ts:9-17`; permutation counts stated per measurement; shots-based
    silencing measured in M3; the week pairs are 7-day blocks and FEW is hand-coded (stated); the M6 per-match
    version noted as skipped; the STOOD_OUT deletion noted in Steps; the research open questions answered or
    deferred; `--now` added and the run pinned to it; the calibration now runs the null's shuffle (resampler
    check); M2's plain normal cutoffs noted; the unused M8 tuple element dropped.
  - [Fixed] The branch commit hash is in Results: `7cb996f` on `prototype/honesty-audit`.

**Round 2** (delta from `a2243f0`): `correctness-reviewer`, `arch-reviewer` (sonnet), `security-reviewer`.
- **security-reviewer:** no findings.
- **correctness-reviewer** (1 risk, 4 nits), all [Fixed]: a pinned `--now` made the dashboard checks disagree for no
  fault, so they are skipped with a line when `--now` is given (the earlier unpinned run matched); `--now` must be
  positive; the per-session shots rate has its own denominator; the week table's real Δ goes through
  `comparedBaseline`; a null z prints "–". Re-run figures unchanged.
- **arch-reviewer** (2 risks, 6 nits), all [Fixed]: the Methods bullet and the proposed house method are labelled
  first draft; the research notes and index entry note the two-sample z; the 0.16 verdict figure gets the 0.11
  note; row 9 uses the ruled labels; row 8 says 17–227; the Wilson leak says 5–6.5%; Late winners' "everywhere"
  narrowed; Part 2 bullets no longer numbered against the WP labels.
**Round 3** (script fixes only): `correctness-reviewer`, no findings. Review done.

After the fixes: `bun run typecheck` and eslint on the script clean. Re-run figures changed only where the fixes
reach (calibration table, M2 two-sample rows, M3 gates); M1, M4–M8 unchanged.
