import { describe, expect, test } from "vitest";
import type { ClutchGoal, GoalClock } from "./clutch";
import { DEMO_NEAR_SECONDS, nearGoalCounts, REVENGE_MAX_SECONDS, REVENGE_MIN_SECONDS, revenges, type Demo, type MatchDemos, type NearMatch } from "./demos";

const ME = "me";
const FOE = "foe";
const MATE = "mate";

let n = 0;
/** You on team 0 as `me`, a completed 2–1 win without overtime. */
const match = (over: Partial<NearMatch> = {}): NearMatch => ({
  guid: `G${String(++n)}`,
  startedAt: 1000 + n,
  playlistId: 11,
  endKind: "completed",
  overtime: false,
  scoreTeam0: 2,
  scoreTeam1: 1,
  result: "win",
  me: { playerKey: ME, teamNum: 0 },
  ...over,
});

const reg = (seconds: number): GoalClock => ({ seconds, overtime: false });
const ot = (seconds: number): GoalClock => ({ seconds, overtime: true });

/** A live-play demo in the first stretch, at `clock`. */
const demo = (attackerKey: string, victimKey: string, clock: GoalClock | null, over: Partial<Demo> = {}): Demo => ({ attackerKey, victimKey, clock, inPlay: true, goalsBefore: 0, ...over });

const demosOf = (m: NearMatch, demos: Demo[], over: Partial<MatchDemos> = {}): MatchDemos => ({ guid: m.guid, goalsPlaced: false, switched: [], demos, ...over });

/** Goals for `m` in order: [team, clock]. */
const goals = (m: NearMatch, spec: readonly (readonly [number, GoalClock | null])[]): ClutchGoal[] => spec.map(([teamNum, clock], idx) => ({ matchGuid: m.guid, idx, teamNum, clock }));

describe("nearGoalCounts", () => {
  test("your demo within DEMO_NEAR_SECONDS before your team's goal counts; one a second further doesn't", () => {
    const m = match();
    const ds = [demo(ME, FOE, reg(200 + DEMO_NEAR_SECONDS)), demo(ME, FOE, reg(160 + DEMO_NEAR_SECONDS + 1), { goalsBefore: 1 })];
    const r = nearGoalCounts([m], [demosOf(m, ds)], goals(m, [[0, reg(200)], [0, reg(160)], [1, reg(100)]]));
    expect(r.counts).toEqual({ yourDemos: 2, nearScored: 1, demoed: 0, nearConceded: 0 });
  });

  test("being demoed within the window before a concede counts; before your own goal it doesn't", () => {
    const m = match();
    const ds = [demo(FOE, ME, reg(203)), demo(FOE, ME, reg(152), { goalsBefore: 1 })];
    const r = nearGoalCounts([m], [demosOf(m, ds)], goals(m, [[1, reg(200)], [0, reg(150)], [0, reg(100)]]));
    expect(r.counts).toEqual({ yourDemos: 0, nearScored: 0, demoed: 2, nearConceded: 1 });
  });

  test("a demo at the goal's own second counts; your demo before their goal doesn't", () => {
    const m = match();
    const ds = [demo(ME, FOE, reg(200)), demo(ME, FOE, reg(152), { goalsBefore: 1 })];
    const r = nearGoalCounts([m], [demosOf(m, ds)], goals(m, [[0, reg(200)], [1, reg(150)], [0, reg(100)]]));
    expect(r.counts.nearScored).toBe(1);
  });

  test("only the goal of the demo's own stretch, and only in live play", () => {
    const m = match();
    // Before their goal at 200, so not near your goal at 199 in the next stretch; then a demo in the
    // replay after their goal (the clock stopped at its reading), 1 s before your goal by the clock.
    const ds = [demo(ME, FOE, reg(204)), demo(ME, FOE, reg(200), { inPlay: false, goalsBefore: 1 })];
    const r = nearGoalCounts([m], [demosOf(m, ds)], goals(m, [[1, reg(200)], [0, reg(199)], [0, reg(100)]]));
    expect(r.counts).toEqual({ yourDemos: 2, nearScored: 0, demoed: 0, nearConceded: 0 });
  });

  test("demos with no clock, and demos after the last goal, count in the denominators only", () => {
    const m = match();
    const ds = [demo(ME, FOE, null), demo(FOE, ME, reg(20), { goalsBefore: 3 })];
    const r = nearGoalCounts([m], [demosOf(m, ds)], goals(m, [[0, reg(200)], [0, reg(150)], [1, reg(100)]]));
    expect(r.counts).toEqual({ yourDemos: 1, nearScored: 0, demoed: 1, nearConceded: 0 });
  });

  test("across overtime: regulation demo before an overtime goal, and an overtime demo before an overtime goal", () => {
    const m = match({ overtime: true });
    const reachesOt = [demo(ME, FOE, reg(2))];
    const inOt = [demo(FOE, ME, ot(40))];
    const a = match({ overtime: true });
    const r = nearGoalCounts(
      [m, a],
      [demosOf(m, reachesOt), demosOf(a, inOt)],
      [...goals(m, [[0, ot(3)]]), ...goals(a, [[1, ot(44)]])],
    );
    expect(r.counts).toEqual({ yourDemos: 1, nearScored: 1, demoed: 1, nearConceded: 1 });
  });

  test("an overtime demo is never near a regulation goal, whatever the readings", () => {
    const m = match();
    const r = nearGoalCounts([m], [demosOf(m, [demo(ME, FOE, ot(2))])], goals(m, [[0, reg(5)]]));
    expect(r.counts).toEqual({ yourDemos: 1, nearScored: 0, demoed: 0, nearConceded: 0 });
  });

  test("teammates' demos and demos between others aren't yours", () => {
    const m = match();
    const ds = [demo(MATE, FOE, reg(202)), demo(FOE, MATE, reg(201))];
    const r = nearGoalCounts([m], [demosOf(m, ds)], goals(m, [[0, reg(200)]]));
    expect(r.counts).toEqual({ yourDemos: 0, nearScored: 0, demoed: 0, nearConceded: 0 });
  });

  test("a match where you switched teams, one flagged goals_placed, and one failing the clock check are left out whole", () => {
    const sw = match();
    const placed = match();
    const badClock = match();
    const ok = match();
    const ds = (m: NearMatch, over: Partial<MatchDemos> = {}) => demosOf(m, [demo(ME, FOE, reg(202))], over);
    const r = nearGoalCounts(
      [sw, placed, badClock, ok],
      [ds(sw, { switched: [ME] }), ds(placed, { goalsPlaced: true }), ds(badClock), ds(ok)],
      [...goals(sw, [[0, reg(200)]]), ...goals(placed, [[0, reg(200)]]), ...goals(badClock, [[0, reg(200)], [0, reg(250)]]), ...goals(ok, [[0, reg(200)]])],
    );
    expect(r.counts).toEqual({ yourDemos: 1, nearScored: 1, demoed: 0, nearConceded: 0 });
    expect(r.skipped).toEqual({ switched: [sw.guid], goalsPlaced: [placed.guid], clock: [badClock.guid] });
  });

  test("a friend's switch doesn't leave the match out; a match with no team of yours or no demos row is passed over", () => {
    const m = match();
    const noTeam = match({ me: { playerKey: ME, teamNum: null } });
    const noRow = match();
    const r = nearGoalCounts(
      [m, noTeam, noRow],
      [demosOf(m, [demo(ME, FOE, reg(202))], { switched: [MATE] }), demosOf(noTeam, [demo(ME, FOE, reg(202))])],
      [...goals(m, [[0, reg(200)]]), ...goals(noTeam, [[0, reg(200)]])],
    );
    expect(r.counts).toEqual({ yourDemos: 1, nearScored: 1, demoed: 0, nearConceded: 0 });
  });
});

describe("revenges", () => {
  test("demoing back the player who demoed you, between the minimum and maximum gap, is one revenge", () => {
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, FOE, reg(200 - REVENGE_MIN_SECONDS))], ME)).toBe(1);
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, FOE, reg(200 - REVENGE_MAX_SECONDS))], ME)).toBe(1);
  });

  test("a same-instant trade and a payback after the window aren't revenge", () => {
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, FOE, reg(200 - REVENGE_MIN_SECONDS + 1))], ME)).toBe(0);
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, FOE, reg(200 - REVENGE_MAX_SECONDS - 1))], ME)).toBe(0);
  });

  test("only on the one who demoed you, and only after it", () => {
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, MATE, reg(190))], ME)).toBe(0);
    expect(revenges([demo(ME, FOE, reg(200)), demo(FOE, ME, reg(190))], ME)).toBe(0);
  });

  test("each demo on you is paid back once; a second demo on them needs a second one on you", () => {
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, FOE, reg(190)), demo(ME, FOE, reg(180))], ME)).toBe(1);
    expect(revenges([demo(FOE, ME, reg(200)), demo(FOE, ME, reg(195)), demo(ME, FOE, reg(190)), demo(ME, FOE, reg(185))], ME)).toBe(2);
  });

  test("your demo pays back the oldest demo on you still in the window, so a later one can pay the newer", () => {
    // 172 paying 175 would leave 168 32 s after 200; paying 200 first leaves 175 for 168.
    expect(revenges([demo(FOE, ME, reg(200)), demo(FOE, ME, reg(175)), demo(ME, FOE, reg(172)), demo(ME, FOE, reg(168))], ME)).toBe(2);
  });

  test("a regulation demo never pays back an overtime one", () => {
    expect(revenges([demo(FOE, ME, ot(2)), demo(ME, FOE, reg(10))], ME)).toBe(0);
  });

  test("it crosses goals and overtime; demos without a clock are skipped", () => {
    expect(revenges([demo(FOE, ME, reg(10)), demo(ME, FOE, ot(5), { goalsBefore: 2, inPlay: false })], ME)).toBe(1);
    expect(revenges([demo(FOE, ME, null), demo(ME, FOE, reg(190))], ME)).toBe(0);
    expect(revenges([demo(FOE, ME, reg(200)), demo(ME, FOE, null)], ME)).toBe(0);
  });
});
