# Noise methods, worked

Examples for learning the house method. Aggregates only. Full record: `docs/plans/2026-12-09-stats-honesty-audit.md`.

## Coin noise

One SD of a win % over n matches is 50/√n pts: ±29 at 3, ±14 at 12, ±5 at 100. The audit's synthetic run gave
28.9 / 22.0 / 14.4 / 11.1 at n = 3 / 5 / 12 / 20, against a predicted 28.9 / 22.4 / 14.4 / 11.2.

## Shuffle test (permutation null)

A 12-match session plus a 210-match baseline become a 222-match pool. Shuffle it, deal 12 as a fake session, and
run the dashboard's code; repeat 1,000 times. Whatever it flags is noise by construction.

| Gate | Real flags / session | Noise flags / session |
|---|---|---|
| ±10% (the old rule) | 3.00 | 2.98 |
| two-sample z ≥ 2.5, n ≥ 5 | 0.67 | 0.11 |

## Two-sample z (per-match means)

z = (m_S − m_B) / (sd_B · √(1/n_S + 1/n_B))

Saves 2.4 per match over 12 matches against 1.8 over 210, SD 1.3. SE = 1.3 · √(1/12 + 1/210) = 0.386, so z = 1.55:
about your usual. With a 13-match baseline, SE = 0.52 and z = 1.15, while the first-draft formula (1.3/√12, which
ignores the baseline mean's own error) still says 1.6.

## Why 2.5

"What stood out" checks 7 cards.

- At z ≥ 2 each card has a 4.6% false-alarm chance, so 1 − 0.954⁷ ≈ 28% of sessions get at least one.
- At z ≥ 2.5 each card is at 1.24%, so about 8% of sessions do.
- The cards are correlated, so both figures are approximate.

## Wilson interval (rates)

1 of 1 → 21–100%; 6 of 12 → 25–75%; 102 of 210 → 42–55%. The textbook ± 1.96·SE gives 100% ± 0 for 1 of 1.

## Two-proportion z (compared rates)

8 of 12 (67%) against 102 of 210 (49%) has a pooled rate of 110/222 ≈ 0.50.
SE = √(0.5 · 0.5 · (1/12 + 1/210)) ≈ 0.148, so z ≈ 1.2: about your usual, even though a delta tile would show
▲ 18 pts. It takes about 11 of 12 to clear 2.5. In the audit, 0 of 40 real sessions had a win % past the bar.

## Dispersion

Variance/mean ≈ 1 means the counts behave like Poisson. Within a team size it was 0.9–1.1. Pooled across Classic,
goals reached 1.27 and shots 1.41, because 2v2 and 3v3 differ. Score isn't a count, so it uses the CV instead
(0.44–0.55).

## Rolling-line shuffle

The rolling-20 win % ranged 60 pts, and 29% of shuffled orders swung wider, so it is ordinary streakiness. The
per-game lines swung wider than 99% of shuffles: real change, though the 2v2/3v3 mix moves them as much as form.

## Calibration

Flag rate at |z| ≥ 2 on synthetic data; theory says 4.6%.

| Session / baseline n | First draft | Welch | Two-sample |
|---|---|---|---|
| 12 / 200 | 5.8% | 6.9% | 5.0% |
| 12 / 30 | 9.8% | 5.7% | 5.4% |
| 5 / 30 | 7.2% | 10.5% | 5.3% |
| 12 / 13 | 18.4% | 6.3% | 8.3% |

What's left at 13 baseline matches comes from estimating the SD on so few. The small-baseline guard (`tToZ` in
`src/shared/noise.ts`) reads the statistic as t on n_B − 1 degrees of freedom and maps it to the normal scale; with it,
the flag rate at |z| ≥ 2.5 on Poisson(1.2) is 1.35–1.69% from 12 / 200 down to 5 / 10 (3.5–3.9% without it at 12 / 13
and 5 / 10; the normal tail is 1.24%). A baseline under 5 matches can't reach 2.5 at all.
