import { describe, expect, test } from "vitest";
import { amountText, avgText, comparisonText, fewJudged, meanCompared, meanJudged, nText, overText, pillTone, rateCompared, rateJudged, shootingJudged, tierSentence, toneOf, vsAverage, winJudged } from "./tiers";
import { agg, none } from "./test-aggregate";

const vs30 = { unit: "match", against: "30-day avg" } as const;
const m30 = { against: "30-day avg", lowerIsBetter: false } as const;

describe("vsAverage", () => {
  test("whole-percent change with its direction", () => {
    expect(vsAverage(1.4, 1.04)).toEqual({ pct: 35, dir: "up" });
    expect(vsAverage(0.72, 1)).toEqual({ pct: -28, dir: "down" });
  });
  test("under 3% either way is 'same'; 3% is not", () => {
    expect(vsAverage(1.029, 1)).toEqual({ pct: 3, dir: "up" });
    expect(vsAverage(1.024, 1)).toEqual({ pct: 2, dir: "same" });
    expect(vsAverage(0.976, 1)).toEqual({ pct: -2, dir: "same" });
  });
  test("no fair ratio without an average or with a zero one", () => {
    expect(vsAverage(1, null)).toBeNull();
    expect(vsAverage(1, 0)).toBeNull();
  });
});

describe("toneOf", () => {
  test("the colour follows the arrow, flipped where lower is better; same stays same", () => {
    expect(toneOf("up", false)).toBe("up");
    expect(toneOf("up", true)).toBe("down");
    expect(toneOf("down", true)).toBe("up");
    expect(toneOf("same", true)).toBe("same");
  });
});

describe("rateJudged", () => {
  test("too few under 10 on the session side; 10 is enough", () => {
    expect(rateJudged(9, 9, 50, 100, vs30)).toMatchObject({ tier: "few", few: "n", n: 9 });
    expect(rateJudged(10, 10, 50, 100, vs30)).toMatchObject({ tier: "higher", few: null, n: 10 });
  });
  test("too few under 10 on the baseline side; 10 is enough", () => {
    expect(rateJudged(10, 10, 5, 9, vs30)).toMatchObject({ tier: "few", few: "baseline" });
    expect(rateJudged(10, 10, 5, 10, vs30).few).toBeNull();
  });
  test("both sides at 100% (or 0%) can't tell", () => {
    expect(rateJudged(10, 10, 20, 20, vs30)).toMatchObject({ tier: "few", few: "steady", z: null });
    expect(rateJudged(0, 10, 0, 20, vs30).few).toBe("steady");
  });
  test("the bar at 2.5: 10/10 vs 50% is past it (z ≈ 3.03), 9/10 isn't (≈ 2.42), 0/10 is past it below", () => {
    const hi = rateJudged(10, 10, 50, 100, vs30);
    expect(hi.z).toBeCloseTo(3.03, 2);
    expect(rateJudged(9, 10, 50, 100, vs30)).toMatchObject({ tier: "usual" });
    expect(rateJudged(9, 10, 50, 100, vs30).z).toBeCloseTo(2.42, 2);
    expect(rateJudged(0, 10, 50, 100, vs30).tier).toBe("lower");
  });
  test("more goals than shots (some goals aren't counted as shots): judged at 100%, the shown value kept", () => {
    const j = rateJudged(12, 10, 9, 10, { unit: "shot", against: "30-day avg" });
    expect(j.value).toBe(1.2);
    expect(j.z).not.toBeNaN();
    expect(j).toMatchObject({ tier: "usual", few: null });
    expect(rateJudged(12, 10, 8, 10, { unit: "shot", against: "30-day avg" }).tier).toBe("usual");
    expect(rateJudged(10, 10, 12, 10, { unit: "shot", against: "30-day avg" }).few).toBe("steady");
  });
  test("past the bar on a gap that rounds to 0 points reads usual", () => {
    // 40.4% vs 40.0% over 400,000 each is z ≈ 3.65, but both show as 40%.
    const j = rateJudged(161_600, 400_000, 160_000, 400_000, vs30);
    expect(j.z).toBeGreaterThan(2.5);
    expect(j.tier).toBe("usual");
  });
  test("carries the value, the average and the unit", () => {
    expect(rateJudged(4, 32, 10, 100, { unit: "shot", against: "30-day avg" })).toMatchObject({ value: 0.125, avg: 0.1, rate: true, unit: "shot", lowerIsBetter: false });
  });
});

describe("meanJudged", () => {
  const base = { mean: 1, sd: 0.5, n: 50 };
  test("too few under 5 session matches; 5 is enough", () => {
    expect(meanJudged({ mean: 1.5, n: 4 }, base, m30)).toMatchObject({ tier: "few", few: "n", n: 4 });
    expect(meanJudged({ mean: 1, n: 5 }, base, m30).few).toBeNull();
  });
  test("a thin baseline (null) is too few", () => {
    expect(meanJudged({ mean: 1.5, n: 10 }, null, m30)).toMatchObject({ tier: "few", few: "baseline", avg: null });
  });
  test("no spread (SD 0 or null, as a zero average gives) can't tell", () => {
    expect(meanJudged({ mean: 1.5, n: 10 }, { mean: 1, sd: 0, n: 50 }, m30)).toMatchObject({ tier: "few", few: "steady" });
    expect(meanJudged({ mean: 1.5, n: 10 }, { mean: 1, sd: null, n: 50 }, m30).few).toBe("steady");
    expect(meanJudged({ mean: 1, n: 10 }, { mean: 0, sd: 0, n: 50 }, m30).few).toBe("steady");
  });
  test("past the bar is higher (z ≈ 2.76), under it usual", () => {
    const j = meanJudged({ mean: 1.5, n: 10 }, base, m30);
    expect(j).toMatchObject({ tier: "higher", value: 1.5, avg: 1, rate: false });
    expect(j.z).toBeCloseTo(2.76, 2);
    expect(meanJudged({ mean: 1.2, n: 10 }, base, m30).tier).toBe("usual");
    expect(meanJudged({ mean: 0.5, n: 10 }, base, m30).tier).toBe("lower");
  });
  test("past the bar on a move that rounds under 3% reads usual", () => {
    const j = meanJudged({ mean: 102, n: 10 }, { mean: 100, sd: 1, n: 50 }, m30);
    expect(j.z).toBeGreaterThan(2.5);
    expect(j.tier).toBe("usual");
  });
});

describe("text", () => {
  const base = { mean: 1.2, sd: 0.2, n: 50 };
  test("amount: shown points for a rate, relative % for a mean; null without an average", () => {
    expect(amountText(rateJudged(10, 10, 48, 100, vs30))).toBe("52 pts");
    expect(amountText(meanJudged({ mean: 1.416, n: 12 }, base, m30))).toBe("18%");
    expect(amountText(meanJudged({ mean: 1.4, n: 12 }, null, m30))).toBeNull();
  });
  test("comparison: the change and the average, or just the average when usual", () => {
    expect(comparisonText(rateJudged(10, 10, 48, 100, vs30))).toBe("up 52 pts from 30-day avg (48%)");
    expect(comparisonText(meanJudged({ mean: 1.2, n: 12 }, base, m30))).toBe("30-day avg (1.2)");
  });
  test("n in its unit", () => {
    expect(nText(rateJudged(4, 9, 10, 100, vs30))).toBe("9 matches");
    expect(nText(rateJudged(1, 32, 10, 100, { unit: "shot", against: "30-day avg" }))).toBe("32 shots");
    expect(nText(rateJudged(1, 1, 10, 100, { unit: "shot", against: "30-day avg" }))).toBe("1 shot");
  });
});

describe("tierSentence", () => {
  const base = { mean: 1.2, sd: 0.2, n: 50 };
  test("too few by n, with what's needed: 10 for a rate, 5 for a mean", () => {
    expect(tierSentence(rateJudged(4, 7, 50, 100, vs30))).toBe("Too few to tell · 7 matches (10 needed)");
    expect(tierSentence(meanJudged({ mean: 1, n: 3 }, base, m30))).toBe("Too few to tell · 3 matches (5 needed)");
  });
  test("too few in the baseline", () => {
    expect(tierSentence(meanJudged({ mean: 1, n: 12 }, null, m30))).toBe("Too few to tell · too few in your 30-day avg · 12 matches");
  });
  test("a baseline with no spread", () => {
    expect(tierSentence(meanJudged({ mean: 1, n: 12 }, { mean: 1, sd: 0, n: 50 }, m30))).toBe("Too few to tell · your 30-day avg doesn't vary enough · 12 matches");
  });
  test("usual, higher and lower", () => {
    expect(tierSentence(meanJudged({ mean: 1.2, n: 12 }, base, m30))).toBe("About your usual · 30-day avg (1.2) · 12 matches");
    expect(tierSentence(meanJudged({ mean: 1.416, n: 12 }, base, m30))).toBe("Higher than usual · up 18% from 30-day avg (1.2) · 12 matches");
    expect(tierSentence(rateJudged(0, 10, 48, 100, vs30))).toBe("Lower than usual · down 48 pts from 30-day avg (48%) · 10 matches");
  });
});

describe("pillTone", () => {
  const base = { mean: 1, sd: 0.5, n: 50 };
  test("the direction's colour past the bar, flipped where lower is better; none otherwise", () => {
    expect(pillTone(meanJudged({ mean: 1.5, n: 10 }, base, m30))).toBe("up");
    expect(pillTone(meanJudged({ mean: 1.5, n: 10 }, base, { ...m30, lowerIsBetter: true }))).toBe("down");
    expect(pillTone(meanJudged({ mean: 1.1, n: 10 }, base, m30))).toBeNull();
    expect(pillTone(meanJudged({ mean: 1.5, n: 4 }, base, m30))).toBeNull();
  });
});

const A = "30-day avg";

describe("winJudged", () => {
  const base = agg({ matches: 100, wins: 50, losses: 50, winPct: 0.5 });
  test("decided matches on both sides, against the 30-day win %", () => {
    expect(winJudged(agg({ matches: 10, wins: 10, losses: 0, winPct: 1 }), base, A)).toMatchObject({ tier: "higher", n: 10, value: 1, avg: 0.5, unit: "match", rate: true, against: "30-day avg" });
  });
  test("too few under 10 decided matches, however many were played", () => {
    expect(winJudged(agg({ matches: 12, wins: 5, losses: 4, noResult: 3 }), base, A)).toMatchObject({ tier: "few", few: "n", n: 9 });
    expect(winJudged(agg({ matches: 10, wins: 7, losses: 3 }), agg({ matches: 12, wins: 5, losses: 4, noResult: 3 }), A)).toMatchObject({ tier: "few", few: "baseline" });
  });
  test("nothing to compare: no compared baseline, or no decided match in the session", () => {
    expect(winJudged(agg({}), none, A)).toBeNull();
    expect(winJudged(agg({ wins: 0, losses: 0, noResult: 4, winPct: null }), base, A)).toBeNull();
  });
});

describe("shootingJudged", () => {
  const base = agg({ matches: 30, totals: { ...agg({}).totals, goals: 30, shots: 100 } });
  test("your goals over your shots, n = shots", () => {
    expect(shootingJudged(agg({}), base, A)).toMatchObject({ tier: "usual", n: 10, value: 0.4, avg: 0.3, unit: "shot" });
    expect(shootingJudged(agg({ totals: { ...agg({}).totals, goals: 2, shots: 9 } }), base, A)).toMatchObject({ tier: "few", few: "n", n: 9 });
  });
  test("nothing to compare: no compared baseline, or no shots", () => {
    expect(shootingJudged(agg({}), none, A)).toBeNull();
    expect(shootingJudged(agg({ totals: { ...agg({}).totals, goals: 0, shots: 0 }, shootingPct: null }), base, A)).toBeNull();
  });
});

describe("compared by group", () => {
  const per = (goals: number) => ({ goals, assists: 0, saves: 0, shots: 0, demos: 0, score: 0 });
  const sd = { goals: 0.5, assists: 0, saves: 0, shots: 0, demos: 0, score: 0 };
  const g = (group: string, s: Parameters<typeof agg>[0], b: Parameters<typeof agg>[0]) => ({ group, session: agg(s), baseline: agg(b) });
  const twos = g("2v2", { matches: 10, perGame: per(2.4), wins: 8, losses: 2 }, { matches: 50, perGame: per(2.3), sd, wins: 25, losses: 25 });
  const threes = g("3v3", { matches: 2, perGame: per(1), wins: 2, losses: 0 }, { matches: 4, perGame: per(1), sd });
  test("one group gives the plain comparison's numbers", () => {
    const a = agg({ matches: 10, perGame: per(2.4), wins: 8, losses: 2 });
    const j = meanCompared(a, [twos], "goals", { against: A });
    expect(j).toEqual({ ...meanJudged({ mean: 2.4, n: 10 }, { mean: 2.3, sd: 0.5, n: 50 }, m30), like: "at the same size" });
    expect(rateCompared(a, [twos], "win", { against: A })).toEqual({ ...rateJudged(8, 10, 25, 50, vs30), like: "at the same size" });
  });
  test("some left out: n of the whole, and the sentence gives the compared value", () => {
    const j = meanCompared(agg({ matches: 12, perGame: per(2.17) }), [twos, threes], "goals", { against: A });
    if (!j) throw new Error("not compared");
    expect(j).toMatchObject({ value: 2.4, avg: 2.3, n: 10, of: 12, tier: "usual" });
    expect(nText(j)).toBe("10 of 12 matches");
    expect(overText(j)).toBe("2.4 over 10 of 12 matches");
    expect(avgText(j)).toBe("30-day avg (2.3)");
    expect(tierSentence(j)).toBe("About your usual · 30-day avg at the same size (2.3) · 2.4 over 10 of 12 matches");
  });
  test("too few of the session compared says how many of it", () => {
    const few = g("2v2", { matches: 4, perGame: per(2) }, { matches: 50, perGame: per(2), sd });
    const j = meanCompared(agg({ matches: 12 }), [few, threes], "goals", { against: A });
    expect(j && tierSentence(j)).toBe("Too few to tell · 4 of 12 matches (5 needed)");
    expect(j && overText(j)).toBe("4 of 12 matches");
  });
  test("nothing to compare: no group with enough earlier matches, or a session with no result or no shots", () => {
    expect(meanCompared(agg({}), [threes], "goals", { against: A })).toBeNull();
    expect(rateCompared(agg({ wins: 0, losses: 0 }), [twos], "win", { against: A })).toBeNull();
    expect(rateCompared(agg({ totals: { ...agg({}).totals, goals: 0, shots: 0 } }), [twos], "shooting", { against: A })).toBeNull();
  });
});

describe("against", () => {
  test("names the baseline it was passed", () => {
    const base = agg({ matches: 100, wins: 50, losses: 50, winPct: 0.5 });
    expect(winJudged(agg({}), base, "previous period")?.against).toBe("previous period");
    expect(shootingJudged(agg({}), base, "previous period")?.against).toBe("previous period");
  });
});

describe("fewJudged", () => {
  test("too few only between 0 and MIN_N: none at 0 (the tile shows –) or from 10", () => {
    expect(fewJudged(0, "match")).toBeNull();
    expect(fewJudged(1, "match")?.tier).toBe("few");
    expect(fewJudged(9, "match")?.few).toBe("n");
    expect(fewJudged(10, "match")).toBeNull();
  });
  test("worded by n in its unit", () => {
    const sentence = (n: number, unit: "match" | "shot" | "goal" | "demo") => {
      const j = fewJudged(n, unit);
      return j && tierSentence(j);
    };
    expect(sentence(7, "match")).toBe("Too few to tell · 7 matches (10 needed)");
    expect(sentence(1, "goal")).toBe("Too few to tell · 1 goal (10 needed)");
    expect(sentence(7, "demo")).toBe("Too few to tell · 7 demos (10 needed)");
    expect(sentence(3, "shot")).toBe("Too few to tell · 3 shots (10 needed)");
  });
});
