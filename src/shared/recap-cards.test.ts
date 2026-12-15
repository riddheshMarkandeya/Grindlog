import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import type { MyRow, Played } from "./aggregate";
import type { ClutchGoal } from "./clutch";
import { recapCards, type CardsInput } from "./recap-cards";

// Local days follow the process's zone; UTC keeps the expected instants readable (the day cuts at 04:00).
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "UTC";
});
afterAll(() => {
  process.env.TZ = zone;
});

const utc = (mo: number, d: number, h = 12, mi = 0) => Date.UTC(2026, mo - 1, d, h, mi);
const MIN = 60_000;
const RANKED = 13;

const me = (over: Partial<MyRow> = {}): MyRow => ({
  playerKey: "Epic|me|0",
  teamNum: 0,
  score: 300,
  goals: 1,
  shots: 2,
  assists: 1,
  saves: 2,
  demos: 0,
  demosTaken: 0,
  touches: 20,
  hardestShotKmh: null,
  woodworkHits: null,
  aerialTouches: null,
  carMs: null,
  boostAvg: null,
  supersonicMs: null,
  emptyBoostMs: null,
  ...over,
});

let n = 0;
afterEach(() => {
  n = 0;
});
/** A 6-minute Ranked match on team 0; a win ends 2–0, a loss 0–2, a no-result 0–0. */
const match = (startedAt: number, result: Played["result"], over: Partial<Played> = {}): Played => ({
  guid: `G${String(++n)}`,
  startedAt,
  endedAt: startedAt + 6 * MIN,
  playlistId: RANKED,
  arena: null,
  endKind: "completed",
  closedVia: "destroyed",
  overtime: false,
  scoreTeam0: result === "win" ? 2 : 0,
  scoreTeam1: result === "loss" ? 2 : 0,
  winnerTeamNum: result === null ? null : result === "win" ? 0 : 1,
  mvpKey: null,
  flags: [],
  friends: [],
  me: me(),
  result,
  goals: [],
  statfeed: {},
  ...over,
});
/** `k` matches 10 minutes apart from `at`, each with these results in turn. */
const run = (at: number, k: number, results: readonly Played["result"][], over: Partial<Played> = {}): Played[] =>
  Array.from({ length: k }, (_, i) => match(at + i * 10 * MIN, results[i % results.length] ?? null, over));

const input = (over: Partial<CardsInput> = {}): CardsInput => ({
  counted: [],
  goals: [],
  sessions: [],
  friends: [],
  earlier: [],
  earlierGoals: () => [],
  seasonOf: () => null,
  ...over,
});

const SAM = { id: "Steam|sam", name: "Sam" };
const ALEX = { id: "Steam|alex", name: "Alex" };
const BO = { id: "Steam|bo", name: "Bo" };

describe("teammates", () => {
  test("gated under 10 matches with the top friend; at 10 the card shows", () => {
    const nine = run(utc(11, 1), 9, ["win"], { friends: [SAM.id] });
    const nineCards = recapCards(input({ counted: nine, friends: [SAM] }));
    expect(nineCards.cards.teammates).toBeNull();
    expect(nineCards.gated).toContainEqual({ card: "teammates", reason: "below_min", value: 9 });
    n = 0;
    const ten = [...run(utc(11, 1), 10, ["win", "loss"], { friends: [SAM.id] }), match(utc(11, 2), "win")];
    expect(recapCards(input({ counted: ten, friends: [SAM] })).cards.teammates).toEqual({
      top: { id: SAM.id, name: "Sam", matches: 10, wins: 5, losses: 5 },
      others: [],
      solo: { matches: 1, of: 11 },
    });
  });

  test("no friends at all: gated at 0, every match solo", () => {
    const r = recapCards(input({ counted: run(utc(11, 1), 3, ["win"]) }));
    expect(r.gated).toContainEqual({ card: "teammates", reason: "below_min", value: 0 });
  });

  test("a top tie goes to the name, then the id; the others follow in the same order; no-results count as matches", () => {
    const together = [
      ...run(utc(11, 1), 10, ["win"], { friends: [SAM.id, ALEX.id] }),
      match(utc(11, 2), null, { friends: [BO.id] }),
    ];
    const card = recapCards(input({ counted: together, friends: [SAM, ALEX, BO] })).cards.teammates;
    expect(card?.top.name).toBe("Alex");
    expect(card?.others.map((o) => o.name)).toEqual(["Sam", "Bo"]);
    expect(card?.others[1]).toEqual({ id: BO.id, name: "Bo", matches: 1, wins: 0, losses: 0 });
    expect(card?.solo).toEqual({ matches: 0, of: 11 });
    const twin = { id: "Steam|alex2", name: "Alex" };
    n = 0;
    const tied = run(utc(11, 1), 10, ["win"], { friends: [twin.id, ALEX.id] });
    expect(recapCards(input({ counted: tied, friends: [twin, ALEX] })).cards.teammates?.top.id).toBe(ALEX.id);
  });

  test("a friend only ever on the other team isn't a teammate (m.friends is your team only), so the match is solo", () => {
    const r = recapCards(input({ counted: run(utc(11, 1), 10, ["win"], { friends: [SAM.id] }).concat(match(utc(11, 3), "loss")), friends: [SAM, BO] }));
    expect(r.cards.teammates?.others).toEqual([]);
    expect(r.cards.teammates?.solo).toEqual({ matches: 1, of: 11 });
  });
});

describe("best night", () => {
  test("the busiest day gates at 5 matches; it carries W–L, time played and your goals", () => {
    const four = recapCards(input({ counted: run(utc(11, 1), 4, ["win"]) }));
    expect(four.cards.bestNight).toBeNull();
    expect(four.gated).toContainEqual({ card: "bestNight", reason: "below_min", value: 4 });
    n = 0;
    // The day runs 04:00 to 04:00: the 02:00 match on the 2nd belongs to the 1st.
    const five = [...run(utc(11, 1, 22), 4, ["win", "loss"]), match(utc(11, 2, 2), null, { me: me({ goals: 3 }), endedAt: 0 })];
    const fiveR = recapCards(input({ counted: five }));
    // The match with no end time is left out of the time played, and the log says so.
    expect(fiveR.busiestDayClamped).toBe(1);
    expect(fiveR.cards.bestNight?.busiestDay).toEqual({
      day: "2026-11-01",
      matches: 5,
      wins: 2,
      losses: 2,
      playedMs: 4 * 6 * MIN,
      goals: 7,
    });
  });

  test("a busiest-day tie goes to the earlier day", () => {
    const counted = [...run(utc(11, 1), 5, ["loss"]), ...run(utc(11, 2), 5, ["win"])];
    expect(recapCards(input({ counted })).cards.bestNight?.busiestDay.day).toBe("2026-11-01");
  });

  test("the best session counts only this season's counted matches across midnight, opens on its first counted one, gates at 5", () => {
    const spectated = "SPEC";
    const late = run(utc(11, 1, 23, 30), 5, ["win", "win", "loss"]);
    const counted = [...run(utc(11, 1, 12), 5, ["loss"]), ...late];
    const sessions = [{ guids: counted.slice(0, 5).map((m) => m.guid) }, { guids: [spectated, ...late.map((m) => m.guid)] }];
    // Both sessions have 5; the tie goes to the earlier one.
    expect(recapCards(input({ counted, sessions })).cards.bestNight?.bestSession).toEqual({ startedAt: utc(11, 1, 12), matches: 5, wins: 0, losses: 5 });
    const later = [{ guids: [spectated, ...late.map((m) => m.guid)] }];
    expect(recapCards(input({ counted, sessions: later })).cards.bestNight?.bestSession).toEqual({ startedAt: late[0]?.startedAt, matches: 5, wins: 4, losses: 1 });
    const thin = [{ guids: [spectated, ...late.slice(0, 4).map((m) => m.guid)] }];
    const thinR = recapCards(input({ counted, sessions: thin }));
    expect(thinR.cards.bestNight?.bestSession).toBeNull();
    expect(thinR.gated).toContainEqual({ card: "bestNight.bestSession", reason: "below_min", value: 4 });
  });

  test("a quiet busiest day gates the card whatever the session", () => {
    const counted = [...run(utc(11, 1, 23), 3, ["win"]), ...run(utc(11, 2, 5), 3, ["win"])];
    const r = recapCards(input({ counted, sessions: [{ guids: counted.map((m) => m.guid) }] }));
    expect(r.cards.bestNight).toBeNull();
  });
});

describe("streaks", () => {
  test("the win run gates at 3; a no-result inside it doesn't break it; the losing run rides along", () => {
    const two = recapCards(input({ counted: [match(utc(11, 1), "win"), match(utc(11, 1, 13), "win"), match(utc(11, 1, 14), "loss")] }));
    expect(two.cards.streaks).toBeNull();
    expect(two.gated).toContainEqual({ card: "streaks", reason: "below_min", value: 2 });
    n = 0;
    const counted = run(utc(11, 1), 7, ["win", null, "win", "win", "loss", "loss", "win"]);
    expect(recapCards(input({ counted })).cards.streaks).toEqual({ win: 3, winEndedAt: counted[3]?.startedAt, loss: 2 });
  });
});

/** Goals for `m` in this order, by team (0 is yours in these fixtures). */
const goalsOf = (m: Played, teams: readonly number[]): ClutchGoal[] => teams.map((teamNum, idx) => ({ matchGuid: m.guid, idx, teamNum, clock: null }));
/** A 3–2 win from 0–2 down. */
const comeback = (at: number, over: Partial<Played> = {}) => {
  const m = match(at, "win", { scoreTeam0: 3, scoreTeam1: 2, ...over });
  return { m, goals: goalsOf(m, [1, 1, 0, 0, 0]) };
};
/** A 2–0 win from 2–0 up: a lead held. */
const held = (at: number) => {
  const m = match(at, "win");
  return { m, goals: goalsOf(m, [0, 0]) };
};
const join = (xs: readonly { m: Played; goals: ClutchGoal[] }[]) => ({ counted: xs.map((x) => x.m), goals: xs.flatMap((x) => x.goals) });

describe("comebacks", () => {
  test("gated with no comeback; one shows it with its n, of and the biggest", () => {
    const none = recapCards(input(join([held(utc(11, 1))])));
    expect(none.cards.comebacks).toBeNull();
    expect(none.gated).toContainEqual({ card: "comebacks", reason: "below_min", value: 0 });
    const lost = match(utc(11, 1, 14), "loss", { scoreTeam0: 0, scoreTeam1: 2 });
    const one = comeback(utc(11, 1, 13));
    const r = recapCards(input(join([one, { m: lost, goals: goalsOf(lost, [1, 1]) }])));
    expect(r.cards.comebacks).toEqual({ n: 1, of: 2, leadsHeld: null, biggest: { startedAt: one.m.startedAt, by: 2, at: "0–2", score: "3–2" } });
  });

  test("the leads-held line needs 10 leads", () => {
    const nine = [comeback(utc(11, 1)), ...Array.from({ length: 9 }, (_, i) => held(utc(11, 2) + i * 10 * MIN))];
    const nineR = recapCards(input(join(nine)));
    expect(nineR.cards.comebacks?.leadsHeld).toBeNull();
    expect(nineR.gated).toContainEqual({ card: "comebacks.leadsHeld", reason: "below_min", value: 9 });
    const ten = [...nine, held(utc(11, 3))];
    expect(recapCards(input(join(ten))).cards.comebacks?.leadsHeld).toEqual({ n: 10, of: 10 });
  });

  test("no match counting for clutch gates comebacks and close games as no_clutch", () => {
    const r = recapCards(input({ counted: run(utc(11, 1), 3, [null]) }));
    expect(r.gated).toContainEqual({ card: "comebacks", reason: "no_clutch", value: 0 });
    expect(r.gated).toContainEqual({ card: "closeGames", reason: "no_clutch", value: 0 });
    expect(r.clutchSkipped).toEqual({ season: 0, earlier: null });
  });

  test("matches whose goals don't add up to the score are counted as skipped", () => {
    const r = recapCards(input({ counted: [match(utc(11, 1), "win")] }));
    expect(r.clutchSkipped.season).toBe(1);
  });
});

describe("close games", () => {
  /** A one-goal match: 2–1 or 1–2. */
  const close = (at: number, result: "win" | "loss", over: Partial<Played> = {}) =>
    match(at, result, { scoreTeam0: result === "win" ? 2 : 1, scoreTeam1: result === "win" ? 1 : 2, ...over });

  test("gates at 5 one-goal matches; overtime is the part of them that went to overtime", () => {
    const four = [close(utc(11, 1), "win"), close(utc(11, 1, 13), "loss"), close(utc(11, 1, 14), "win"), close(utc(11, 1, 15), "loss")];
    const r4 = recapCards(input({ counted: four }));
    expect(r4.cards.closeGames).toBeNull();
    expect(r4.gated).toContainEqual({ card: "closeGames", reason: "below_min", value: 4 });
    const five = [...four, close(utc(11, 1, 16), "win", { overtime: true })];
    expect(recapCards(input({ counted: five })).cards.closeGames).toEqual({ matches: 5, wins: 3, losses: 2, overtime: { wins: 1, losses: 0 } });
  });

  test("an overtime match left at a tie is in neither count", () => {
    const five = Array.from({ length: 5 }, (_, i) => close(utc(11, 1) + i * 10 * MIN, "win"));
    const tied = match(utc(11, 2), "loss", { overtime: true, endKind: "left", scoreTeam0: 1, scoreTeam1: 1 });
    expect(recapCards(input({ counted: [...five, tied] })).cards.closeGames).toEqual({ matches: 5, wins: 5, losses: 0, overtime: { wins: 0, losses: 0 } });
  });
});

describe("new records", () => {
  const S22 = { id: 22, name: "Season 22" };
  const S23 = { id: 23, name: "Season 23" };
  // S22 runs through September, S23 through October; the recapped season starts 1 Nov. Before September is no season.
  const seasonOf = (ms: number) => (ms >= utc(10, 1, 4) ? S23 : ms >= utc(9, 1, 4) ? S22 : null);
  /** `days` days of `perDay` alternating L/W matches in S23, from 1 Oct. */
  const s23 = (days: number, perDay: number) => Array.from({ length: days }, (_, d) => run(utc(10, 1 + d), perDay, ["loss", "win"])).flat();

  test("no earlier data, or no earlier season at the recap floor, gates it; matches before the first season count for none", () => {
    expect(recapCards(input({ counted: run(utc(11, 1), 7, ["win"]), seasonOf })).gated).toContainEqual({ card: "newRecords", reason: "no_earlier_recap", value: 0 });
    const noSeason = run(utc(8, 1), 40, ["win", "loss"]);
    const thin = recapCards(input({ counted: run(utc(11, 1), 7, ["win"]), earlier: [...noSeason, ...s23(1, 29)], seasonOf }));
    expect(thin.cards.newRecords).toBeNull();
    expect(thin.gated).toContainEqual({ card: "newRecords", reason: "no_earlier_recap", value: 29 });
    n = 0;
    let goalReads = 0;
    const noRecap = recapCards(input({ counted: run(utc(11, 1), 7, ["win"]), earlier: s23(1, 29), seasonOf, earlierGoals: () => (goalReads++, []) }));
    expect(goalReads).toBe(0);
    expect(noRecap.clutchSkipped.earlier).toBeNull();
    n = 0;
    const enough = recapCards(input({ counted: run(utc(11, 1), 7, ["win"]), earlier: s23(1, 30), seasonOf }));
    expect(enough.cards.newRecords).not.toBeNull();
  });

  test("a record must be strictly more than every earlier occasion; a measure with no earlier occasion gives none", () => {
    const earlier = s23(5, 6);
    // 7 on one day beats 6; a best win run of 1 only equals the earlier 1; a comeback has nothing earlier to beat.
    const day = run(utc(11, 2), 6, ["win", "loss"]);
    const back = comeback(utc(11, 2, 18), { result: "loss", winnerTeamNum: 1, scoreTeam0: 3, scoreTeam1: 4 });
    const won = comeback(utc(11, 3));
    const counted = [...day, back.m, won.m];
    const r = recapCards(input({ counted, goals: [...back.goals, ...won.goals], earlier, seasonOf }));
    expect(r.cards.newRecords).toEqual([
      { kind: "busiest_day", value: 7, at: day[0]?.startedAt, was: { value: 6, at: earlier[0]?.startedAt, season: S23 } },
    ]);
  });

  test("a record is only set for a card that shows: no busiest day under 5, no win run under 3", () => {
    // 30 earlier matches one a day, alternating: busiest day 1, best win run 1. A 3-match day with a 2-win run beats both
    // but is under its own card's minimum.
    const earlier = Array.from({ length: 30 }, (_, d) => match(utc(10, 1 + d), d % 2 ? "win" : "loss"));
    let goalReads = 0;
    const earlierGoals = () => (goalReads++, []);
    const r = recapCards(input({ counted: run(utc(11, 2), 3, ["win", "win", "loss"]), earlier, seasonOf, earlierGoals }));
    expect(r.cards.newRecords).toBeNull();
    // With no card shown nothing can be a record, so the earlier goals aren't read.
    expect(goalReads).toBe(0);
    expect(r.clutchSkipped.earlier).toBeNull();
    expect(r.gated).toContainEqual({ card: "newRecords", reason: "none_beaten", value: 0 });
  });

  test("nothing beaten gates it as none_beaten", () => {
    const r = recapCards(input({ counted: run(utc(11, 2), 6, ["win", "loss"]), earlier: s23(5, 6), seasonOf }));
    expect(r.gated).toContainEqual({ card: "newRecords", reason: "none_beaten", value: 0 });
  });

  test("a bigger comeback is a record against the earlier biggest", () => {
    const before = comeback(utc(10, 20, 20));
    const earlier = [...s23(5, 6), before.m];
    const m = match(utc(11, 2), "win", { scoreTeam0: 4, scoreTeam1: 3 });
    const r = recapCards(input({ counted: [m], goals: goalsOf(m, [1, 1, 1, 0, 0, 0, 0]), earlier, earlierGoals: () => before.goals, seasonOf }));
    expect(r.cards.newRecords).toEqual([{ kind: "comeback", value: 3, at: m.startedAt, was: { value: 2, at: before.m.startedAt, season: S23 } }]);
  });

  test("earlier win runs are cut at season boundaries", () => {
    // S22 ends on 3 wins and S23 opens on 3: two runs of 3, not one of 6; the season's 4 beats them.
    const across = [...run(utc(9, 30, 20), 3, ["win"]), ...run(utc(10, 1, 6), 3, ["win"])];
    const earlier = [...s23(5, 6).filter((m) => m.startedAt > utc(10, 1, 7)), ...across].sort((a, b) => a.startedAt - b.startedAt);
    const counted = run(utc(11, 2), 4, ["win"]);
    const r = recapCards(input({ counted, earlier, seasonOf }));
    expect(r.cards.newRecords).toEqual([{ kind: "win_run", value: 4, at: counted[3]?.startedAt, was: { value: 3, at: across[2]?.startedAt, season: S22 } }]);
  });
});
