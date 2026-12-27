import { describe, expect, test } from "vitest";
import { NOISE_Z, stratifiedMeanZ, stratifiedRateZ, tier, tToZ, twoProportionZ, twoSampleZ, wilson } from "./noise";
import { mulberry32 } from "./random";

describe("tier", () => {
  test("no z is too few to tell", () => {
    expect(tier(null)).toBe("few");
  });
  test("just under the bar is usual, at the bar it counts, either way", () => {
    expect(tier(2.49)).toBe("usual");
    expect(tier(-2.49)).toBe("usual");
    expect(tier(NOISE_Z)).toBe("higher");
    expect(tier(-NOISE_Z)).toBe("lower");
  });
});

describe("twoProportionZ", () => {
  test("9 of 12 against 105 of 210 is about 1.69 on the pooled rate", () => {
    // pooled 114/222; SE = sqrt(0.51351 · 0.48649 · (1/12 + 1/210)) = 0.14835; (0.75 − 0.5) / 0.14835
    expect(twoProportionZ(9, 12, 105, 210)).toBeCloseTo(1.6852, 3);
    expect(twoProportionZ(3, 12, 105, 210)).toBeCloseTo(-1.6852, 3);
  });
  test("an empty side or no spread at all can't tell", () => {
    expect(twoProportionZ(0, 0, 5, 10)).toBeNull();
    expect(twoProportionZ(5, 10, 0, 0)).toBeNull();
    expect(twoProportionZ(0, 10, 0, 20)).toBeNull();
    expect(twoProportionZ(10, 10, 20, 20)).toBeNull();
  });
});

describe("tToZ", () => {
  test("a big baseline leaves the statistic almost as it is", () => {
    expect(tToZ(2.5, 1000)).toBeCloseTo(2.5, 2);
    expect(tToZ(-2.5, 1000)).toBeCloseTo(-2.5, 2);
  });
  test("t 3 on 12 degrees of freedom is about z 2.51 (exact t tail 0.0056)", () => {
    expect(tToZ(3, 12)).toBeCloseTo(2.51, 1);
    expect(Math.abs(tToZ(3, 12) - 2.51)).toBeLessThan(0.05);
  });
  test("a baseline of 4 matches can never reach 2.5: the guard caps it near 2.24 at 3 degrees of freedom", () => {
    expect(tToZ(1e6, 3)).toBeCloseTo((1 - 1 / 12) * Math.sqrt(6), 3);
    expect(tToZ(1e6, 3)).toBeLessThan(NOISE_Z);
  });
});

describe("twoSampleZ", () => {
  test("2 a match over 12 against 1 ± 1 over 13 is 2.50 raw, 2.18 after the small-baseline guard", () => {
    // raw: (2 − 1) / (1 · sqrt(1/12 + 1/13)) = 2.4980; guard at 12 df: 2.4980 · (1 − 1/48) / sqrt(1 + 2.4980² / 24)
    expect(twoSampleZ({ mean: 2, n: 12 }, { mean: 1, sd: 1, n: 13 })).toBeCloseTo(2.179, 2);
    expect(twoSampleZ({ mean: 0, n: 12 }, { mean: 1, sd: 1, n: 13 })).toBeCloseTo(-2.179, 2);
  });
  test("a session under 5 matches can't tell", () => {
    expect(twoSampleZ({ mean: 9, n: 4 }, { mean: 1, sd: 1, n: 200 })).toBeNull();
  });
  test("a baseline with no spread, no SD or a single match can't tell", () => {
    expect(twoSampleZ({ mean: 2, n: 12 }, { mean: 1, sd: 0, n: 200 })).toBeNull();
    expect(twoSampleZ({ mean: 2, n: 12 }, { mean: 1, sd: null, n: 200 })).toBeNull();
    expect(twoSampleZ({ mean: 2, n: 12 }, { mean: 1, sd: 1, n: 1 })).toBeNull();
  });
});

describe("stratifiedMeanZ", () => {
  const a = { s: { mean: 2, n: 6 }, b: { mean: 1, sd: 1, n: 30 } };
  const b = { s: { mean: 3, n: 4 }, b: { mean: 3, sd: 2, n: 20 } };
  test("one group is the two-sample z, its gates included", () => {
    expect(stratifiedMeanZ([a])).toBe(twoSampleZ(a.s, a.b));
    expect(stratifiedMeanZ([b])).toBeNull(); // 4 session matches
  });
  test("two groups: weighted by session share, each on its own spread", () => {
    // diff 0.6 · 1; variance 0.36 · 0.2 + 0.16 · 4 · 0.3 = 0.264; t 1.1678 on 32.9 degrees of freedom
    expect(stratifiedMeanZ([a, b])).toBeCloseTo(1.147, 3);
  });
  test("under 5 session matches in all, no spread in any group, or no groups can't tell", () => {
    expect(stratifiedMeanZ([{ ...a, s: { mean: 2, n: 2 } }, { ...b, s: { mean: 2, n: 2 } }])).toBeNull();
    const flat = { s: { mean: 2, n: 6 }, b: { mean: 1, sd: 0, n: 30 } };
    expect(stratifiedMeanZ([flat, flat])).toBeNull();
    expect(stratifiedMeanZ([])).toBeNull();
  });
});

describe("stratifiedRateZ", () => {
  const a = { k1: 6, n1: 6, k2: 15, n2: 30 };
  const b = { k1: 2, n1: 4, k2: 10, n2: 20 };
  test("one group is the two-proportion z", () => {
    expect(stratifiedRateZ([a])).toBe(twoProportionZ(6, 6, 15, 30));
  });
  test("two groups: weighted by session share, each on its own pooled rate", () => {
    // diff 0.6 · 0.5; variance 0.36 · 0.24306 · 0.2 + 0.16 · 0.25 · 0.3 = 0.0295
    expect(stratifiedRateZ([a, b])).toBeCloseTo(1.7467, 3);
  });
  test("a group at 100% on both sides stays in, adding no difference and no variance; all of them can't tell", () => {
    const full = { k1: 6, n1: 6, k2: 30, n2: 30 };
    // half of a's difference over half of its standard error
    expect(stratifiedRateZ([a, full])).toBeCloseTo(twoProportionZ(6, 6, 15, 30) ?? 0, 6);
    expect(stratifiedRateZ([full, full])).toBeNull();
    expect(stratifiedRateZ([])).toBeNull();
  });
  test("more goals than shots count as all of them, on either side", () => {
    expect(stratifiedRateZ([{ k1: 8, n1: 6, k2: 15, n2: 30 }, b])).toBe(stratifiedRateZ([a, b]));
    expect(stratifiedRateZ([{ k1: 8, n1: 6, k2: 40, n2: 30 }])).toBeNull();
  });
});

describe("wilson", () => {
  test("no matches gives the whole range", () => {
    expect(wilson(0, 0)).toEqual([0, 1]);
  });
  test("0 of 10 and 10 of 10 stay inside 0–100% and aren't zero-width", () => {
    const [lo0, hi0] = wilson(0, 10);
    expect(lo0).toBe(0);
    expect(hi0).toBeCloseTo(0.2775, 3);
    const [lo1, hi1] = wilson(10, 10);
    expect(lo1).toBeCloseTo(0.7225, 3);
    expect(hi1).toBe(1);
  });
  test("5 of 10 is about 24–76%", () => {
    const [lo, hi] = wilson(5, 10);
    expect(lo).toBeCloseTo(0.2366, 3);
    expect(hi).toBeCloseTo(0.7634, 3);
  });
});

// Calibration: how often the method flags when session and baseline come from the same distribution.
// The normal tail past 2.5 is 1.24%; a method that flags much more often turns noise into highlights.

/** Knuth's Poisson sampler: fine for a small mean like goals a match. */
function poisson(rand: () => number, mean: number): number {
  const limit = Math.exp(-mean);
  let k = 0;
  let p = rand();
  while (p > limit) {
    k++;
    p *= rand();
  }
  return k;
}

const DRAWS = 20_000;

function meanSd(xs: number[]): { mean: number; sd: number } {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const ss = xs.reduce((a, x) => a + (x - mean) ** 2, 0);
  return { mean, sd: Math.sqrt(ss / (xs.length - 1)) };
}

function twoSampleFlagRate(nS: number, nB: number): number {
  const rand = mulberry32(nS * 1000 + nB);
  const draw = (n: number) => Array.from({ length: n }, () => poisson(rand, 1.2));
  let flags = 0;
  for (let i = 0; i < DRAWS; i++) {
    const s = meanSd(draw(nS));
    const b = meanSd(draw(nB));
    const t = tier(twoSampleZ({ mean: s.mean, n: nS }, { ...b, n: nB }));
    if (t === "higher" || t === "lower") flags++;
  }
  return flags / DRAWS;
}

function twoProportionFlagRate(nS: number, nB: number): number {
  const rand = mulberry32(nS * 7919 + nB);
  const wins = (n: number) => Array.from({ length: n }, () => (rand() < 0.5 ? 1 : 0)).reduce<number>((a, b) => a + b, 0);
  let flags = 0;
  for (let i = 0; i < DRAWS; i++) {
    const t = tier(twoProportionZ(wins(nS), nS, wins(nB), nB));
    if (t === "higher" || t === "lower") flags++;
  }
  return flags / DRAWS;
}

describe("calibration on pure noise", () => {
  test.each([
    [12, 200],
    [12, 30],
    [5, 30],
    [12, 13],
    [5, 10],
  ])("two-sample z on Poisson(1.2), session %i vs baseline %i, flags 0.5–2.3% of the time", (nS, nB) => {
    const rate = twoSampleFlagRate(nS, nB);
    expect(rate).toBeGreaterThanOrEqual(0.005);
    expect(rate).toBeLessThanOrEqual(0.023);
  });
  test.each([
    [12, 210],
    [12, 13],
  ])("two-proportion z on coin flips, session %i vs baseline %i, flags 0.5–2% of the time", (nS, nB) => {
    const rate = twoProportionFlagRate(nS, nB);
    expect(rate).toBeGreaterThanOrEqual(0.005);
    expect(rate).toBeLessThanOrEqual(0.02);
  });
  test("two-proportion z on coin flips, session 5 vs baseline 210, flags at most 2% (discreteness keeps it low)", () => {
    expect(twoProportionFlagRate(5, 210)).toBeLessThanOrEqual(0.02);
  });
});
