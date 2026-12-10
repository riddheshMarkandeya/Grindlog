---
name: stat-honesty
description: Use when adding or changing any number the dashboard shows or says: a stat, tile, rate, arrow or delta, a comparison with a baseline or previous period, a highlight ("stood out"), a mood band, a remark trigger, a share card claim or a chart line.
---

# Stat honesty: chance must not read as change

The bar every shown number meets. Small samples make noise look like form: at 12 matches one SD of a win % is about
±14 pts, so a ▲ on that alone is a coin flip. Worked examples of every method below:
[references/methods.md](references/methods.md).

## Checklist

Answer each item in the stat's plan, under a `Noise:` line.

1. **Unit and n:** what is counted, over what, and is n shown beside it?
2. **Floor:** below what n does it show "Too few to tell"? For rates: Wilson, MIN_N 10, FIRM_N 60.
3. **Comparison:** any "vs average" or "vs last period" goes through the tiers at z 2.5:
   - two-proportion z for rates (pooled rate);
   - two-sample z for per-match means, (m_S − m_B) / (sd_B · √(1/n_S + 1/n_B));
   - session n ≥ 5;
   - never a flat % threshold.
4. **Many stats scanned at once:** the 2.5 bar plus a top-3 cap.
5. **Wording:** claims on tiles and cards use three tiers: "Too few to tell", "About your usual", "Higher (Lower)
   than usual".
   - Arrow and colour appear only in the third tier.
   - Never "significant"; n always shown.
   - The one ruled exception: playful remark mood bands use z 1 and 2.5 (usual / good or rough / great or disaster).
6. **Scope words:** you vs your team; which matches count (forfeits, left, joined in progress, private, overtime).
7. **Mode mix:** under Classic, does the 2v2/3v3 mix move the stat by itself? Say so, or compare like with like.
8. **Session length:** if a count implies "a lot", it fires on a per-match rate against the baseline instead.
9. **Facts vs claims:** shares of a total and plain counts are facts; keep them, with n. Only claims of change or of
   being unusual need the test.
10. **Rules registry:** a gate's constants are stat rules. They go through the `CONTRIBUTING.md` "Changing a stat
    rule" sequence (version bump, `rules-diff`, `definitions`).

## Measure only when a stat leaves the house method

A stat built on the house tiers needs no run, because WP1's unit tests cover the method. A new test, threshold or
unit does:

- Run a seeded permutation null on real data: pool session and baseline, shuffle, re-split, 1,000 times.
- Start from the audit script: `git show 7cb996f:scripts/honesty-audit.ts` (branch `prototype/honesty-audit`, local
  only; don't delete it, the BACKLOG Watch list relies on it too). Work on a throwaway branch.
- Bar: at or under about 0.11 noise flags per session for a highlight list (what the house method gives), and about
  1–2% for a single comparison.
- Record the figures in the plan.

## Where the method lives

`src/shared/noise.ts`, pure and shared by the server and the web:

- `wilson(w, n)`, the floor constants `MIN_N` and `FIRM_N`;
- `twoProportionZ(k1, n1, k2, n2)` for rates (no min-N inside: the caller gates);
- `twoSampleZ(session, baseline)` for per-match means, with the small-baseline guard `tToZ` (t on n_B − 1 degrees
  of freedom mapped to z) and `SESSION_MIN_N`;
- `tier(z)` at `NOISE_Z`, and `STOOD_OUT_MAX` for highlight lists.

A null z (too few matches, or a baseline with no spread) is tier "few"; word it by n. The baseline's per-match SD is
on every aggregate (`sd`, and `demosTaken.sd` over its own matches). Registry rules: `noise_tier`, `stood_out`.

## Review

The plan's `Noise:` answers go to `plan-reviewer` with the plan, and to `arch-reviewer` as spec.
