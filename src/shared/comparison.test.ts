import { describe, expect, test } from "vitest";
import type { Aggregate, MyMatch, MyRow } from "./aggregate";
import { compareGroup } from "./compare-group";
import { compareGroups, comparedMean, comparedRate, groupCounts, type GroupComparison } from "./comparison";
import { tier, twoProportionZ, twoSampleZ } from "./noise";

const START = Date.UTC(2026, 9, 20, 12);
const DAY = 86_400_000;
let nth = 0;
const match = (playlistId: number, row: Partial<MyRow> = {}, over: Partial<MyMatch> = {}): MyMatch => ({
  guid: `g${String(nth++)}`, startedAt: START, endedAt: START + 300_000, playlistId, arena: null, endKind: "completed", closedVia: "destroyed", overtime: false,
  scoreTeam0: 1, scoreTeam1: 0, winnerTeamNum: 0, mvpKey: null, flags: [], result: "win", goals: [], statfeed: {}, friends: [],
  me: { playerKey: "me", teamNum: 0, score: 0, goals: 0, shots: 0, assists: 0, saves: 0, demos: 0, demosTaken: null, touches: 0, hardestShotKmh: null, woodworkHits: null, aerialTouches: null, carMs: null, boostAvg: null, supersonicMs: null, emptyBoostMs: null, ...row },
  ...over,
});
/** One match per goal count. */
const goals = (playlistId: number, counts: readonly number[], extra: Partial<MyRow> = {}) => counts.map((g) => match(playlistId, { goals: g, shots: 4, ...extra }));
const cycle = (xs: readonly number[], n: number) => Array.from({ length: n }, (_, i) => xs[i % xs.length] ?? 0);
const compare = (session: MyMatch[], before: MyMatch[]): GroupComparison<Aggregate>[] =>
  compareGroups(session, before.map((m) => ({ ...m, startedAt: START - DAY })), START, (m) => compareGroup(m.playlistId, undefined));
const only = (c: readonly GroupComparison<Aggregate>[]) => {
  const [g, ...rest] = c;
  if (!g || rest.length) throw new Error("expected one group");
  return g;
};

describe("compareGroups", () => {
  test("one entry per group in the session, most matches first, each with its own earlier matches", () => {
    const c = compare([...goals(13, [1]), ...goals(2, [1]), ...goals(11, [1])], [...goals(11, [1, 1, 1]), ...goals(3, [1, 1]), ...goals(17, [1])]);
    expect(groupCounts(c)).toEqual([
      { group: "2v2", matches: 2, decided: 2, earlier: 3, earlierDecided: 3, compared: false },
      { group: "3v3", matches: 1, decided: 1, earlier: 2, earlierDecided: 2, compared: false },
    ]);
  });
  test("a match with no group is in none; matches before the window don't count as earlier", () => {
    const old = goals(11, [1]).map((m) => ({ ...m, startedAt: START - 40 * DAY }));
    expect(groupCounts(compareGroups([...goals(8, [1]), ...goals(11, [1])], old, START, (m) => compareGroup(m.playlistId, undefined)))).toEqual([{ group: "2v2", matches: 1, decided: 1, earlier: 0, earlierDecided: 0, compared: false }]);
  });
  test("Honor Duel is never compared with 1v1; casual and ranked 1v1 are one group", () => {
    const c = compare([...goals(53, [1]), ...goals(1, [1])], goals(10, cycle([1, 2], 10)));
    expect(groupCounts(c)).toMatchObject([
      { group: "Honor Duel", matches: 1, earlier: 0, compared: false },
      { group: "1v1", matches: 1, earlier: 10, compared: true },
    ]);
  });
});

describe("comparedMean", () => {
  test("one group is the two-sample z on the plain numbers", () => {
    const c = compare(goals(11, [2, 2, 3, 1, 2, 2]), goals(11, cycle([0, 1, 2], 30)));
    const g = only(c);
    expect(comparedMean(c, "goals")).toEqual({
      z: twoSampleZ({ mean: 2, n: 6 }, { mean: 1, sd: g.baseline.sd.goals, n: 30 }), few: null, n: 6, need: 5, value: 2, avg: 1,
    });
  });

  // 2v2 averages 3 goals and 3v3 averages 1, each ±1; the baseline is mostly 2v2.
  const base = [...goals(11, cycle([2, 3, 4], 60)), ...goals(13, cycle([0, 1, 2], 15))];
  test("a mostly-3v3 session at its usual rate isn't flagged, though pooled it would be", () => {
    const session = [...goals(13, cycle([0, 1, 2], 12)), ...goals(11, cycle([2, 3, 4], 3))];
    const c = comparedMean(compare(session, base), "goals");
    expect(c?.z).toBeCloseTo(0, 10);
    expect(c).toMatchObject({ few: null, n: 15 });
    expect(c?.value).toBeCloseTo(1.4, 10);
    expect(c?.avg).toBeCloseTo(1.4, 10);
    const pooled = compareGroups(session, base.map((m) => ({ ...m, startedAt: START - DAY })), START, () => "all");
    expect(tier(comparedMean(pooled, "goals")?.z ?? null)).toBe("lower");
  });
  test("a real shift in one size still flags", () => {
    const session = [...goals(13, cycle([3, 4, 5], 12)), ...goals(11, cycle([2, 3, 4], 3))];
    expect(tier(comparedMean(compare(session, base), "goals")?.z ?? null)).toBe("higher");
  });

  test("a group with 9 earlier matches is left out, with 10 it's in", () => {
    const session = [...goals(11, cycle([1, 2], 6)), ...goals(13, [9, 9])];
    const with3v3 = (n: number) => comparedMean(compare(session, [...goals(11, cycle([1, 2], 20)), ...goals(13, cycle([1, 2], n))]), "goals");
    expect(with3v3(9)).toMatchObject({ n: 6, value: 1.5, avg: 1.5 });
    expect(with3v3(10)).toMatchObject({ n: 8 });
  });
  test("a group whose baseline has no spread is left out; when it's the only one, that's the reason", () => {
    const session = [...goals(11, cycle([1, 2], 6)), ...goals(13, [2, 2, 2, 2, 2])];
    expect(comparedMean(compare(session, [...goals(11, cycle([1, 2], 20)), ...goals(13, cycle([1], 20))]), "goals")).toMatchObject({ few: null, n: 6 });
    expect(comparedMean(compare(session, goals(13, cycle([1], 20))), "goals")).toMatchObject({ few: "steady", z: null, n: 5 });
  });
  test("under 5 compared matches is too few, however many were played", () => {
    expect(comparedMean(compare([...goals(11, [1, 2, 3, 4]), ...goals(13, [1, 1, 1, 1])], goals(11, cycle([1, 2], 20))), "goals")).toMatchObject({ few: "n", z: null, n: 4 });
  });
  test("no group with 10 earlier matches: nothing to compare with", () => {
    expect(comparedMean(compare(goals(11, [1, 2]), goals(11, cycle([1, 2], 9))), "goals")).toBeNull();
    expect(comparedMean([], "goals")).toBeNull();
  });
  test("demos taken counts its own matches in each group's baseline", () => {
    const taken = (id: number, n: number, of: number) => Array.from({ length: of }, (_, i) => match(id, { demosTaken: i < n ? i % 2 : null }));
    const session = [...taken(11, 6, 6), ...taken(13, 2, 2)];
    expect(comparedMean(compare(session, [...taken(11, 12, 12), ...taken(13, 9, 20)]), "demosTaken")).toMatchObject({ few: null, n: 6 });
    expect(comparedMean(compare(session, [...taken(11, 9, 12), ...taken(13, 9, 20)]), "demosTaken")).toMatchObject({ few: "baseline", n: 8, avg: null });
    // No match with taken in the one compared group.
    expect(comparedMean(compare([...taken(11, 0, 6), ...taken(13, 2, 2)], taken(11, 12, 12)), "demosTaken")).toMatchObject({ few: "n", n: 0 });
  });
});

describe("comparedRate", () => {
  const wl = (id: number, w: number, l: number, none = 0) => [
    ...Array.from({ length: w }, () => match(id)),
    ...Array.from({ length: l }, () => match(id, {}, { result: "loss" })),
    ...Array.from({ length: none }, () => match(id, {}, { result: null })),
  ];
  const shots = (id: number, n: number, goalsEach: number, shotsEach: number) => Array.from({ length: n }, () => match(id, { goals: goalsEach, shots: shotsEach }));

  test("one group is the two-proportion z", () => {
    expect(comparedRate(compare(wl(11, 8, 2), wl(11, 20, 20)), "win")).toEqual({ z: twoProportionZ(8, 10, 20, 40), few: null, n: 10, need: 10, value: 0.8, avg: 0.5 });
  });
  test("value and average cover the same groups in the session's shares", () => {
    const c = comparedRate(compare([...wl(11, 6, 2), ...wl(13, 0, 2)], [...wl(11, 30, 10), ...wl(13, 5, 15)]), "win");
    expect(c?.value).toBeCloseTo(0.6, 10); // 6 of 10
    expect(c?.avg).toBeCloseTo(0.65, 10); // 0.8 · 75% + 0.2 · 25%
  });
  test("a group with no decided match or no shots in the session is left out, not a division by zero", () => {
    expect(comparedRate(compare([...wl(11, 8, 2), ...wl(13, 0, 0, 3)], [...wl(11, 20, 20), ...wl(13, 10, 10)]), "win")).toMatchObject({ few: null, n: 10, value: 0.8 });
    expect(comparedRate(compare([...shots(11, 5, 1, 3), ...shots(13, 2, 0, 0)], [...shots(11, 20, 1, 2), ...shots(13, 20, 1, 2)]), "shooting")).toMatchObject({ few: null, n: 15 });
  });
  test("9 earlier matches with 20 shots stay out: matches come first", () => {
    expect(comparedRate(compare(shots(11, 5, 1, 3), shots(11, 9, 1, 3)), "shooting")).toBeNull();
    expect(comparedRate(compare(shots(11, 5, 1, 3), shots(11, 10, 1, 3)), "shooting")).toMatchObject({ few: null });
  });
  test("10 earlier matches with 9 shots, or 9 decided, are too few in the baseline", () => {
    expect(comparedRate(compare(shots(11, 5, 1, 3), [...shots(11, 9, 0, 1), ...shots(11, 1, 0, 0)]), "shooting")).toMatchObject({ few: "baseline", avg: null });
    expect(comparedRate(compare(wl(11, 5, 5), wl(11, 5, 4, 1)), "win")).toMatchObject({ few: "baseline" });
  });
  test("under 10 on the session side is too few; the floor can be lower for the mood", () => {
    const c = compare(wl(11, 4, 0), wl(11, 5, 15));
    expect(comparedRate(c, "win")).toMatchObject({ few: "n", n: 4, z: null });
    expect(comparedRate(c, "win", 4)).toMatchObject({ few: null, n: 4 });
  });
  test("more goals than shots: the shown value kept, the z on 100%", () => {
    expect(comparedRate(compare(shots(11, 5, 3, 2), shots(11, 20, 1, 2)), "shooting")).toMatchObject({ value: 1.5, z: twoProportionZ(10, 10, 20, 40) });
  });
  test("no variance in any group can't tell", () => {
    expect(comparedRate(compare([...wl(11, 6, 0), ...wl(13, 6, 0)], [...wl(11, 10, 0), ...wl(13, 10, 0)]), "win")).toMatchObject({ few: "steady", z: null, n: 12 });
  });
});
