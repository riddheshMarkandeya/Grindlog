import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { aggregate, type MyMatch, type MyRow } from "./aggregate";
import { dayStart, periodRange, type PeriodSpec, type Season } from "./periods";
import { autoWindow, bucketKind, buckets, chanceRange, insideRange, METRIC_IDS, nextSpec, previousRange, previousSpec, rangePair, rangeShown, resolveWindow, rollingWindows, trendStats } from "./trends";
import type { RangePair } from "./trends";

function inZone(zone: string) {
  const before = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = zone;
  });
  afterAll(() => {
    process.env.TZ = before;
  });
}

const H = 3_600_000;
const utc = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);

function must<T>(x: T | null | undefined): T {
  if (x === null || x === undefined) throw new Error("missing");
  return x;
}

describe("bucketKind", () => {
  test.each([
    [{ kind: "last7" }, "day"],
    [{ kind: "last30" }, "day"],
    [{ kind: "week", day: "2026-10-19" }, "day"],
    [{ kind: "month", day: "2026-10-01" }, "day"],
    [{ kind: "season", id: 1 }, "week"],
    [{ kind: "this_year" }, "week"],
    [{ kind: "all" }, "month"],
  ] as [PeriodSpec, string][])("%o buckets by %s", (spec, kind) => {
    expect(bucketKind(spec)).toBe(kind);
  });
});

describe("buckets in London", () => {
  inZone("Europe/London");
  const now = utc(2026, 10, 27, 12); // Tue 27 Oct 12:00 GMT
  const seasons: Season[] = [
    { id: 1, name: "S24", startDate: "2026-10-21" },
    { id: 2, name: "S25", startDate: "2026-11-18" },
  ];
  const of = (spec: PeriodSpec, firstDay: string | null = null) => {
    return buckets(spec, must(periodRange(spec, { now, seasons })), { now, firstDay });
  };

  test("a week across the clock change: seven days, the Saturday 25 h", () => {
    const bs = of({ kind: "week", day: "2026-10-21" });
    expect(bs.map((b) => b.day)).toEqual(["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"]);
    expect(bs[0]?.from).toBe(utc(2026, 10, 19, 3)); // 04:00 BST
    expect(bs.at(-1)?.to).toBe(utc(2026, 10, 26, 4)); // 04:00 GMT
    // The clocks go back at 02:00 BST on Sunday the 25th, before the cutoff, so Saturday's day owns it.
    const saturday = must(bs[5]);
    expect(saturday.to - saturday.from).toBe(25 * H);
    for (let i = 1; i < bs.length; i++) expect(bs[i - 1]?.to).toBe(bs[i]?.from);
  });

  test("a running month runs to the month's end", () => {
    const bs = of({ kind: "month", day: "2026-10-27" });
    expect(bs).toHaveLength(31);
    expect(bs.at(-1)).toEqual({ from: dayStart("2026-10-31"), to: dayStart("2026-11-01"), day: "2026-10-31" });
  });

  test("last 30 days: 30 day buckets ending with today", () => {
    const bs = of({ kind: "last30" });
    expect(bs).toHaveLength(30);
    expect(bs[0]?.day).toBe("2026-09-28");
    expect(bs.at(-1)).toEqual({ from: dayStart("2026-10-27"), to: dayStart("2026-10-28"), day: "2026-10-27" });
  });

  test("a closed season's weeks are clipped to its edges; a bucket's day is its Monday", () => {
    const bs = of({ kind: "season", id: 1 });
    expect(bs.map((b) => b.day)).toEqual(["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(bs[0]).toEqual({ from: dayStart("2026-10-21"), to: dayStart("2026-10-26"), day: "2026-10-19" });
    expect(bs.at(-1)).toEqual({ from: dayStart("2026-11-16"), to: dayStart("2026-11-18"), day: "2026-11-16" });
  });

  test("an open season runs to the end of today", () => {
    const later = utc(2026, 11, 25, 12); // Wed
    const range = must(periodRange({ kind: "season", id: 2 }, { now: later, seasons }));
    const bs = buckets({ kind: "season", id: 2 }, range, { now: later, firstDay: null });
    expect(bs.map((b) => b.day)).toEqual(["2026-11-16", "2026-11-23"]);
    expect(bs.at(-1)?.to).toBe(dayStart("2026-11-26"));
  });

  test("a season entered ahead of time gives no buckets", () => {
    const range = must(periodRange({ kind: "season", id: 2 }, { now, seasons }));
    expect(range.to).toBeLessThanOrEqual(must(range.from));
    expect(buckets({ kind: "season", id: 2 }, range, { now, firstDay: null })).toEqual([]);
  });

  test("all time starts at the month of the first match, its last month clipped at the end of today", () => {
    const bs = of({ kind: "all" }, "2026-08-14");
    expect(bs.map((b) => b.day)).toEqual(["2026-08-01", "2026-09-01", "2026-10-01"]);
    expect(bs[0]?.from).toBe(dayStart("2026-08-01"));
    expect(bs.at(-1)?.to).toBe(dayStart("2026-10-28"));
  });

  test("all time with no matches gives no buckets", () => {
    expect(of({ kind: "all" })).toEqual([]);
  });

  test("this year: weeks from 1 January, the first one clipped", () => {
    const bs = of({ kind: "this_year" });
    expect(bs[0]).toEqual({ from: dayStart("2026-01-01"), to: dayStart("2026-01-05"), day: "2025-12-29" });
    expect(bs.at(-1)).toEqual({ from: dayStart("2026-10-26"), to: dayStart("2026-10-28"), day: "2026-10-26" });
  });
});

describe("previous and next periods", () => {
  inZone("America/New_York");
  const now = utc(2026, 10, 21, 16); // Wed 21 Oct 12:00 EDT
  const seasons: Season[] = [
    { id: 1, name: "S23", startDate: "2026-06-09" },
    { id: 2, name: "S22", startDate: "2026-03-11" },
    { id: 3, name: "S24", startDate: "2026-09-23" },
  ];

  test("a week across a year end, either way", () => {
    expect(previousSpec({ kind: "week", day: "2027-01-06" }, seasons)).toEqual({ kind: "week", day: "2026-12-28" });
    expect(nextSpec({ kind: "week", day: "2026-12-31" }, seasons)).toEqual({ kind: "week", day: "2027-01-04" });
  });

  test("January's previous month is December, and back", () => {
    expect(previousSpec({ kind: "month", day: "2027-01-15" }, seasons)).toEqual({ kind: "month", day: "2026-12-01" });
    expect(nextSpec({ kind: "month", day: "2026-12-15" }, seasons)).toEqual({ kind: "month", day: "2027-01-01" });
  });

  test("seasons step by start date; none past the table's ends", () => {
    expect(previousSpec({ kind: "season", id: 1 }, seasons)).toEqual({ kind: "season", id: 2 });
    expect(nextSpec({ kind: "season", id: 1 }, seasons)).toEqual({ kind: "season", id: 3 });
    expect(previousSpec({ kind: "season", id: 2 }, seasons)).toBeNull();
    expect(nextSpec({ kind: "season", id: 3 }, seasons)).toBeNull();
    expect(previousSpec({ kind: "season", id: 99 }, seasons)).toBeNull();
  });

  test.each([{ kind: "this_year" }, { kind: "all" }, { kind: "last7" }] as PeriodSpec[])("%o has no previous or next spec", (spec) => {
    expect(previousSpec(spec, seasons)).toBeNull();
    expect(nextSpec(spec, seasons)).toBeNull();
  });

  test("the previous range of a week, a month and a season is that period's range", () => {
    for (const spec of [{ kind: "week", day: "2026-10-21" }, { kind: "month", day: "2026-10-21" }, { kind: "season", id: 3 }] as PeriodSpec[]) {
      const range = must(periodRange(spec, { now, seasons }));
      expect(previousRange(spec, range, { now, seasons })).toEqual(periodRange(must(previousSpec(spec, seasons)), { now, seasons }));
    }
  });

  test("last 7 and last 30 days compare with the n days before", () => {
    const r7 = must(periodRange({ kind: "last7" }, { now, seasons }));
    expect(previousRange({ kind: "last7" }, r7, { now, seasons })).toEqual({ from: dayStart("2026-10-08"), to: dayStart("2026-10-15"), running: false });
    const r30 = must(periodRange({ kind: "last30" }, { now, seasons }));
    expect(previousRange({ kind: "last30" }, r30, { now, seasons })).toEqual({ from: dayStart("2026-08-23"), to: dayStart("2026-09-22"), running: false });
  });

  test("this year and all time have no previous range, nor the first season", () => {
    for (const spec of [{ kind: "this_year" }, { kind: "all" }, { kind: "season", id: 2 }] as PeriodSpec[]) {
      expect(previousRange(spec, must(periodRange(spec, { now, seasons })), { now, seasons })).toBeNull();
    }
  });
});

describe("trendStats", () => {
  test("an empty set gives nulls, not zeros", () => {
    expect(trendStats(aggregate([]))).toEqual({
      matches: 0,
      wins: null,
      losses: null,
      winPct: null,
      shootingPct: null,
      perGame: { goals: null, assists: null, saves: null, shots: null, demos: null, demosTaken: null },
      demoNet: null,
      demosTakenMatches: 0,
    });
  });

  test("demos given and taken per game, and the net", () => {
    const empty = aggregate([]);
    const s = trendStats({ ...empty, matches: 3, perGame: { ...empty.perGame, demos: 2 }, demosTaken: { matches: 2, total: 3, perGame: 1.5, netPerGame: 0.5, sd: null } });
    expect([s.perGame.demos, s.perGame.demosTaken, s.demoNet, s.demosTakenMatches]).toEqual([2, 1.5, 0.5, 2]);
  });
});

describe("rollingWindows", () => {
  const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

  test("the back-reach fills the first windows", () => {
    const out = rollingWindows(range(1, 19), range(100, 3), 20);
    expect(out.map((p) => p.n)).toEqual([1, 2, 3]);
    expect(out[0]?.window).toEqual([...range(1, 19), 100]);
    expect(out[2]?.window).toEqual([...range(3, 17), 100, 101, 102]);
  });

  test("a back-reach longer than size − 1 uses only its last size − 1", () => {
    const out = rollingWindows(range(1, 30), [100], 20);
    expect(out).toEqual([{ n: 1, end: 100, window: [...range(12, 19), 100] }]);
  });

  test("with a short back-reach the first point is the first full window, numbered by the period's match", () => {
    const out = rollingWindows(range(1, 5), range(100, 20), 20);
    expect(out.map((p) => p.n)).toEqual([15, 16, 17, 18, 19, 20]);
    expect(out[0]?.window).toEqual([...range(1, 5), ...range(100, 15)]);
  });

  test("with no back-reach the first point is the period's 20th match", () => {
    const out = rollingWindows([], range(100, 21), 20);
    expect(out.map((p) => p.n)).toEqual([20, 21]);
    expect(out[1]?.window).toEqual(range(101, 20));
  });

  test("fewer than size matches in all gives no points", () => {
    expect(rollingWindows(range(1, 10), range(100, 9), 20)).toEqual([]);
    expect(rollingWindows([], [], 20)).toEqual([]);
  });
});

describe("rangePair", () => {
  const played = (result: MyMatch["result"], me: Partial<MyRow>, i: number): MyMatch & { me: MyRow } => ({
    guid: `G${String(i)}`, startedAt: i, endedAt: i + 1, playlistId: 13, arena: null, endKind: "completed", closedVia: "destroyed",
    overtime: false, scoreTeam0: 1, scoreTeam1: 0, winnerTeamNum: 0, mvpKey: null, flags: [], friends: [], result, goals: [], statfeed: {},
    me: { playerKey: "me", teamNum: 0, score: 0, goals: 0, shots: 0, assists: 0, saves: 0, demos: 0, demosTaken: null, touches: 0, hardestShotKmh: null,
      woodworkHits: null, aerialTouches: null, carMs: null, boostAvg: null, supersonicMs: null, emptyBoostMs: null, ...me },
  });
  // A no-result, a match with no shot, and matches with and without demos taken measured.
  const window = [
    played("win", { goals: 2, shots: 3, assists: 1, saves: 0, demos: 1, demosTaken: 2 }, 1),
    played("loss", { goals: 0, shots: 0, assists: 0, saves: 3, demos: 0, demosTaken: null }, 2),
    played(null, { goals: 1, shots: 4, assists: 2, saves: 1, demos: 3, demosTaken: 0 }, 3),
    played("win", { goals: 1, shots: 1, assists: 0, saves: 2, demos: 0, demosTaken: null }, 4),
  ];

  test.each(METRIC_IDS)("%s: Σnum/Σden is the line's own value over the same window", (id) => {
    const s = trendStats(aggregate(window));
    const line = id === "win" ? s.winPct : id === "shooting" ? s.shootingPct : s.perGame[id];
    const pairs = window.map((m) => rangePair(id, m));
    const num = pairs.reduce((a, [n]) => a + n, 0);
    const den = pairs.reduce((a, [, d]) => a + d, 0);
    expect(line).not.toBeNull();
    expect(num / den).toBeCloseTo(line ?? NaN, 12);
  });

  test("an unmeasured or undecided match weighs nothing", () => {
    expect(rangePair("win", must(window[2]))).toEqual([0, 0]);
    expect(rangePair("shooting", must(window[1]))).toEqual([0, 0]);
    expect(rangePair("demosTaken", must(window[1]))).toEqual([0, 0]);
    expect(rangePair("saves", must(window[1]))).toEqual([3, 1]);
  });
});

describe("chanceRange", () => {
  const opts = { shuffles: 1000, coverage: 0.99, seed: 1, rate: true };
  // Win % pairs: a win [1, 1], a loss [0, 1], a no-result [0, 0].
  const seq = (s: string): RangePair[] => Array.from(s, (c): RangePair => (c === "W" ? [1, 1] : c === "L" ? [0, 1] : [0, 0]));
  const alternating = seq("WL".repeat(30));
  const full = (rate: boolean) => ({ shuffles: 2000, coverage: 1, seed: 1, rate });

  test("the pooled win % ± a half-width, the same on every call with one seed", () => {
    const b = chanceRange([], alternating, 20, opts);
    expect(b).not.toBeNull();
    expect(b?.centre).toBe(0.5);
    expect(b?.n).toBe(60);
    expect(b?.points).toBe(41);
    expect(b?.lo).toBeCloseTo(0.5 - (b?.halfWidth ?? 0), 12);
    expect(b?.hi).toBeCloseTo(0.5 + (b?.halfWidth ?? 0), 12);
    expect(chanceRange([], alternating, 20, opts)).toEqual(b);
  });

  test("the reach-back counts in the pool and the windows, as the line's do", () => {
    const b = chanceRange(seq("W".repeat(30)), seq("L".repeat(10)), 20, opts);
    // Only the last 19 of `before` reach a window: 19 wins and 10 losses.
    expect(b?.n).toBe(29);
    expect(b?.centre).toBeCloseTo(19 / 29, 12);
    expect(b?.points).toBe(10);
  });

  test("only the counts matter: alternating and streaky with the same counts give the same band", () => {
    const streaky = seq("W".repeat(30) + "L".repeat(30));
    expect(chanceRange([], streaky, 20, opts)).toEqual(chanceRange([], alternating, 20, opts));
  });

  test("a longer line strays further on chance alone, so its band is wider", () => {
    const short = chanceRange([], seq("WL".repeat(22)), 20, opts);
    const long = chanceRange([], seq("WL".repeat(210)), 20, opts);
    expect(short?.points).toBe(25);
    expect(long?.points).toBe(401);
    expect(long?.halfWidth ?? 0).toBeGreaterThan(short?.halfWidth ?? 1);
  });

  test("no band without a full window, a decided match, or with every decided match the same", () => {
    expect(chanceRange([], seq("WL".repeat(9) + "W"), 20, opts)).toBeNull();
    expect(chanceRange([], seq("-".repeat(25)), 20, opts)).toBeNull();
    expect(chanceRange([], seq("W".repeat(25)), 20, opts)).toBeNull();
    expect(chanceRange([], seq("L".repeat(20) + "--"), 20, opts)).toBeNull();
  });

  test("at full coverage the half-width is the widest any order can stray (brute force on a tiny pool)", () => {
    // 3 wins, 3 losses, windows of 3: some order puts three wins together, 100% against 50%.
    expect(chanceRange([], seq("WLWLWL"), 3, full(true))?.halfWidth).toBe(0.5);
    // A no-result is skipped: W– reads 100% and –L 0% over a window of 2.
    expect(chanceRange([], seq("WWLL-"), 2, full(true))?.halfWidth).toBe(0.5);
    // 4 wins, 2 losses, windows of 5: the worst order leaves a loss out of one window, 4/5 against 2/3.
    expect(chanceRange([], seq("WWWWLL"), 5, full(true))?.halfWidth).toBeCloseTo(4 / 5 - 2 / 3, 12);
  });

  test("n counts only the matches that weigh in: the decided ones for win %", () => {
    expect(chanceRange([], seq("WL".repeat(10) + "--"), 20, opts)?.n).toBe(20);
  });

  test("a per-game line: the range runs past 1, since only rates stop there, and stops at 0", () => {
    // 3, 0, 0, 0 goals over windows of 2: a window holding the 3 reads 1.5 against 0.75, one without it 0.
    const r = chanceRange([], [[3, 1], [0, 1], [0, 1], [0, 1]], 2, full(false));
    expect(r).toMatchObject({ centre: 0.75, halfWidth: 0.75, lo: 0, hi: 1.5, n: 4, points: 3 });
  });

  test("demos taken: unmeasured matches sit in the windows but weigh nothing", () => {
    // Taken 2 and 0 over two measured matches; a window may hold one measured match, or none (skipped).
    const r = chanceRange([], [[2, 1], [0, 0], [0, 1], [0, 0]], 2, full(false));
    expect(r).toMatchObject({ centre: 1, halfWidth: 1, lo: 0, hi: 2, n: 2 });
  });

  test("shooting %: a match with no shot weighs nothing, and the range stops at 100%", () => {
    // 1 of 2, no shots, 0 of 2: 25% pooled; a window reads 50%, 0% or 25%.
    expect(chanceRange([], [[1, 2], [0, 0], [0, 2]], 2, full(true))).toMatchObject({ centre: 0.25, halfWidth: 0.25, lo: 0, hi: 0.5, n: 2 });
    // 3 of 4, then 1 of 2 twice: a window of two 1-of-2s reads 50%, of 3-of-4 and 1-of-2 about 67%.
    expect(chanceRange([], [[3, 4], [1, 2], [1, 2]], 2, full(true))?.hi).toBeLessThanOrEqual(1);
  });

  test("no range when every match that weighs in has the same ratio", () => {
    expect(chanceRange([], Array.from({ length: 25 }, (): RangePair => [2, 1]), 20, { ...opts, rate: false })).toBeNull();
    expect(chanceRange([], [[1, 2], [2, 4], [0, 0], [3, 6]], 2, full(true))).toBeNull();
    expect(chanceRange([], Array.from({ length: 25 }, (): RangePair => [0, 0]), 20, { ...opts, rate: false })).toBeNull();
  });

  test("an edge point is inside: points land exactly on k/d, so the bound must hold through float error", () => {
    expect(0.55 - 0.4).toBeGreaterThan(0.15);
    expect(insideRange(0.4, 0.55, 0.15)).toBe(true);
    expect(insideRange(0.7, 0.55, 0.15)).toBe(true);
    expect(insideRange(0.39, 0.55, 0.15)).toBe(false);
    expect(insideRange(0.71, 0.55, 0.15)).toBe(false);
  });
});

describe("autoWindow", () => {
  test("the largest window the period's matches hold AUTO_FITS times over, else the smallest", () => {
    expect([0, 149, 150, 249, 250, 499, 500, 5000].map(autoWindow)).toEqual([20, 20, 30, 30, 50, 50, 100, 100]);
  });

  test("a picked window stands; auto resolves by the count", () => {
    expect(resolveWindow(30, 1000)).toBe(30);
    expect(resolveWindow("auto", 260)).toBe(50);
  });
});

describe("rangeShown", () => {
  test("always on a rate; on a per-game stat only over one kind and size of match, since a mix moves the line past chance", () => {
    expect(rangeShown("win", [11, 13])).toBe(true);
    expect(rangeShown("shooting", [])).toBe(true);
    expect(rangeShown("goals", [11, 2])).toBe(true);
    expect(rangeShown("goals", [10, 1])).toBe(true);
    expect(rangeShown("goals", [11, 13])).toBe(false);
    expect(rangeShown("demosTaken", [4, 15])).toBe(false);
    // No playlist with a known size (private matches): the mix can't be told, so none.
    expect(rangeShown("saves", [6])).toBe(false);
    // Same size, but played by other rules or lengths.
    expect(rangeShown("goals", [1, 53])).toBe(false);
    expect(rangeShown("goals", [11, 17])).toBe(false);
    expect(rangeShown("goals", [11, 6])).toBe(false);
    expect(rangeShown("goals", [17, 63])).toBe(true);
  });
});
