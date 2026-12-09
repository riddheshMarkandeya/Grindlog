# Small-sample methods for the stats honesty audit (2026-12-09)

This feeds the house method in `docs/plans/2026-12-09-stats-honesty-audit.md`. That method decides, per stat,
whether to keep it, reword it, add a noise check or drop it, and how "What stood out" and the remark triggers
become noise-aware.

Tags: **[S]** a source says it; **[S, summary]** taken from an abstract or a search-result summary, because the
full text wasn't read (check it before quoting); **[I]** our inference.

## 1. Proportions on small n
- [S, summary] Brown, Cai & DasGupta (2001) recommend Wilson or the equal-tailed Jeffreys interval for n ≤ 40,
  and Agresti–Coull for larger n. Above 40 the three are similar, and the Wilson/Jeffreys choice is one of
  preference. https://projecteuclid.org/euclid.ss/1009213286
- [S] Their 2002 Annals companion finds Agresti–Coull the longest of the five intervals studied, with Wilson,
  likelihood-ratio and Jeffreys about equal. https://www.projecteuclid.org/euclid.aos/1015362189
- [I] Keep Wilson (Tilt already uses it). At n = 3–9 every interval spans most of 0–1, so a "too few" state
  matters more than which interval is chosen.

## 2. A session's per-match mean against the baseline
- [S, summary] The conditional exact test of two Poisson rates goes back to Przyborowski & Wilenski (1939), and
  R's `poisson.test` implements it. https://search.r-project.org/CRAN/packages/exactci/vignettes/exactci.pdf
- [S, summary] Negative binomial is a Poisson–gamma mixture, and it reduces to Poisson at dispersion 0.
  https://www.casrai.org/guides/negative-binomial-regression-overdispersion
- [I] Per-match counts are likely overdispersed, so a Poisson z would be too confident. The candidate measure is
  z = (session mean − baseline mean) / (baseline SD / √n_session). It uses the player's own spread. (The audit
  measured this as liberal on small baselines and moved to the two-sample z, which adds the baseline mean's error:
  baseline SD · √(1/n_session + 1/n_baseline). See the audit's House method.)
- [I] A 10–65-match baseline SD is itself noisy, so use t-critical values or a floor on the SD.
- [I] The min-N is about 5 session matches. All of this item's inferences are unverified, and the audit measures
  them.

## 3. Shrinkage versus raw plus interval
- [S] David Robinson's empirical Bayes post fits a beta prior over many players. Small samples are pulled toward
  the overall mean, and the method needs "a lot of examples". It gives point estimates only.
  https://www.r-bloggers.com/2015/09/understanding-empirical-bayes-estimation-using-baseball-statistics/ (repost;
  the original is on varianceexplained.org)
- [S] FanGraphs: "A statistic doesn't stabilize, it becomes more stable." It uses a 0.7 split-half correlation
  as the benchmark, for example about 60 PA for hitter K%. https://library.fangraphs.com/principles/sample-size/
- [I] With one player, there is little to fit a prior from. Default to raw k/n with a Wilson interval or a "too
  few" state. Shrinkage toward the player's own overall rate is at most an option for one headline rate.

## 4. Scanning many stats at once
- [S, summary] Benjamini–Hochberg (1995, JRSSB 57:289–300) controls the false discovery rate and has more power
  than Bonferroni. In its original form it assumes independence, and Benjamini–Yekutieli (2001) covers
  dependence. https://online.stat.psu.edu/stat555/print/book/export/html/56,
  https://confidence.spotify.com/glossary/benjamini-hochberg-correction
- [S, summary] Exploratory analyses may go uncorrected, but should report how many tests were run.
  https://www.stat.ethz.ch/education/semesters/ss2012/ams/slides/v8.2.pdf
- [I] For a non-scientific list of correlated stats, a high fixed |z| threshold plus a top-3 cap beats BH. The
  threshold comes from a measured false-flag rate.

## 5. How consumer products do it
- [S] Garmin HRV Status needs 3 weeks of data. "Balanced" means the 7-day average is within your baseline range,
  and with too little data it shows "No Status". The manual doesn't give the range formula.
  https://www8.garmin.com/manuals/webhelp/GUID-4462687B-8DF5-4719-872E-E16754F9D4B0/EN-US/GUID-5247CEC7-AF06-44FB-B6AD-87C53D4F7941.html
- [S, summary] Fitbit uses up to 30 days and a ±2 SD personal range. Whoop says there is no universal "good" HRV,
  and its baseline settles in about 2–3 weeks. These come from secondary sources; no official formula was found.
  https://www.whoop.com/the-locker/average-hrv-normal-heart-rate-variability/
- Not checked: Oura, Strava, ballchasing.com.
- [I] The shared pattern: a personal baseline, a gate on how much data there is, a range band and a "no status"
  label.

## 6. Wording uncertainty
- [S, summary] Spiegelhalter, Pearson & Short (2011) find probabilities hard to convey to lay audiences.
  https://ui.adsabs.harvard.edu/abs/2011Sci...333.1393S
- [S, summary] IPCC AR5 maps likelihood words to numeric ranges.
  https://www.ipcc.ch/site/assets/uploads/2017/08/AR5_Uncertainty_Guidance_Note.pdf
- [I] Use a few fixed tiers with fixed meanings, such as "Too few to tell", "About your usual" and "Higher or
  lower than usual". Never say "significant", and always show n.

## Open questions (the audit measures these)
- How large is the per-match overdispersion, per team size?
- Are matches within a session autocorrelated (warm-up, tilt)? If so, the effective n is below the match count.
- Should a practical-size gate (the old ±10%) stay beside the z?
- What false-flag rate is acceptable? The user sets it in verdict round 1.
