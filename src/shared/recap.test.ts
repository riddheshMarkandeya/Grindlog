import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import type { MyRow, Played } from "./aggregate";
import { periodRange, type PeriodRange, type Season } from "./periods";
import { accountsPlayed, RECAP_FLOOR, recapStatus, seasonNumbers } from "./recap";

// Local days follow the process's zone; UTC keeps the expected instants readable.
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "UTC";
});
afterAll(() => {
  process.env.TZ = zone;
});

const S24: Season = { id: 24, name: "Season 24", startDate: "2026-09-23" };
const S25: Season = { id: 25, name: "Season 25", startDate: "2026-12-14" };
const range = (id: number, now: number, seasons: readonly Season[] = [S24, S25]): PeriodRange => {
  const r = periodRange({ kind: "season", id }, { now, seasons });
  if (!r) throw new Error(`no season ${String(id)}`);
  return r;
};
const utc = (mo: number, d: number, h = 0, mi = 0, y = 2026) => Date.UTC(y, mo - 1, d, h, mi);

describe("recap status", () => {
  test("a running season, an open-ended one and one not begun show nothing", () => {
    expect(recapStatus(range(24, utc(12, 1)), utc(12, 1), 100)).toEqual({ state: "running" });
    expect(recapStatus(range(25, utc(12, 20)), utc(12, 20), 100)).toEqual({ state: "running" });
    const S26: Season = { id: 26, name: "Season 26", startDate: "2027-03-01" };
    const S27: Season = { id: 27, name: "Season 27", startDate: "2027-06-01" };
    expect(recapStatus(range(26, utc(12, 20), [S24, S25, S26]), utc(12, 20), 100)).toEqual({ state: "running" });
    expect(recapStatus(range(26, utc(12, 20), [S24, S25, S26, S27]), utc(12, 20), 100)).toEqual({ state: "running" });
  });

  test("a finished season waits three local days from the next season's start, to the cutoff", () => {
    const availableAt = utc(12, 17, 4);
    expect(recapStatus(range(24, utc(12, 14, 5)), utc(12, 14, 5), 100)).toEqual({ state: "waiting", availableAt });
    expect(recapStatus(range(24, availableAt - 1), availableAt - 1, 100)).toEqual({ state: "waiting", availableAt });
    expect(recapStatus(range(24, availableAt), availableAt, 100)).toEqual({ state: "ready", availableAt, counted: 100 });
  });

  test("the floor: 29 counted matches is below it, 30 is a recap", () => {
    const now = utc(12, 20);
    expect(RECAP_FLOOR).toBe(30);
    expect(recapStatus(range(24, now), now, 29)).toEqual({ state: "below_floor", availableAt: utc(12, 17, 4), counted: 29, floor: 30 });
    expect(recapStatus(range(24, now), now, 30)).toEqual({ state: "ready", availableAt: utc(12, 17, 4), counted: 30 });
  });

  describe("in London", () => {
    beforeAll(() => {
      process.env.TZ = "Europe/London";
    });
    afterAll(() => {
      process.env.TZ = "UTC";
    });

    test("the wait counts calendar days across the March clock change, so it still ends at 04:00 local", () => {
      const seasons: Season[] = [
        { id: 1, name: "A", startDate: "2027-01-01" },
        { id: 2, name: "B", startDate: "2027-03-27" },
      ];
      const now = utc(4, 10, 0, 0, 2027);
      // 27 Mar 04:00 GMT is 04:00 UTC; 30 Mar 04:00 BST is 03:00 UTC, 71 h later.
      expect(recapStatus(range(1, now, seasons), now, 50)).toEqual({ state: "ready", availableAt: utc(3, 30, 3, 0, 2027), counted: 50 });
    });
  });
});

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
const MIN = 60_000;
let n = 0;
afterEach(() => {
  n = 0;
});
const match = (startedAt: number, minutes: number, playlistId: number, result: Played["result"], over: Partial<Played> = {}): Played => ({
  guid: `G${String(++n)}`,
  startedAt,
  endedAt: startedAt + minutes * MIN,
  playlistId,
  arena: null,
  endKind: "completed",
  closedVia: "destroyed",
  overtime: false,
  scoreTeam0: 1,
  scoreTeam1: 0,
  winnerTeamNum: result === null ? null : 0,
  mvpKey: null,
  flags: [],
  friends: [],
  me: me(),
  result,
  goals: [],
  statfeed: {},
  ...over,
});

describe("the accounts played", () => {
  const by = (playerKey: string, d: number) => match(utc(11, d, 20), 6, 13, "win", { me: me({ playerKey }) });

  test("most matches first, though another played first", () => {
    expect(accountsPlayed([by("A", 1), by("B", 2), by("C", 3), by("B", 4), by("C", 5), by("B", 6)])).toEqual([
      { id: "B", matches: 3 },
      { id: "C", matches: 2 },
      { id: "A", matches: 1 },
    ]);
  });

  test("a tie goes to the account played first", () => {
    expect(accountsPlayed([by("Z", 1), by("A", 2), by("A", 3), by("Z", 4)]).map((a) => a.id)).toEqual(["Z", "A"]);
  });

  test("one account is alone, and no matches is no accounts", () => {
    expect(accountsPlayed([by("A", 1), by("A", 2)])).toEqual([{ id: "A", matches: 2 }]);
    expect(accountsPlayed([])).toEqual([]);
  });
});

describe("season in numbers", () => {
  const r = range(24, utc(12, 20));
  const RANKED = 13;
  const DUEL = 1;

  test("counts, hours, days and the per-playlist rows; a match with no end adds no time; a most-played tie goes to the lower id", () => {
    const counted = [
      match(utc(11, 1, 20), 10, RANKED, "win", { me: me({ goals: 2, assists: 0, saves: 1 }) }),
      match(utc(11, 2, 3, 30), 7, RANKED, "loss", { endedAt: 0 }), // before the cutoff: 1 Nov
      match(utc(11, 3, 20), 6, DUEL, "win"),
      match(utc(11, 3, 21), 6, DUEL, null),
    ];
    const { numbers, clampedDurations } = seasonNumbers(counted, r, "2026-09-01");
    expect(clampedDurations).toBe(1);
    expect(numbers).toEqual({
      matches: 4,
      wins: 2,
      losses: 1,
      noResult: 1,
      goals: 5,
      assists: 3,
      saves: 7,
      playedMs: 22 * MIN,
      days: 2,
      mostPlayed: DUEL,
      byPlaylist: [
        { playlistId: DUEL, matches: 2, wins: 1, losses: 0 },
        { playlistId: RANKED, matches: 2, wins: 1, losses: 1 },
      ],
      coverage: { partial: false, weeks: 12, of: 12 },
    });
  });

  test("most played is the playlist with most matches, rows sorted by matches", () => {
    const counted = [match(utc(11, 1, 20), 5, DUEL, "win"), match(utc(11, 1, 21), 5, RANKED, "win"), match(utc(11, 1, 22), 5, RANKED, "loss")];
    const { numbers } = seasonNumbers(counted, r, "2026-09-01");
    expect(numbers.mostPlayed).toBe(RANKED);
    expect(numbers.byPlaylist.map((p) => p.playlistId)).toEqual([RANKED, DUEL]);
  });

  test.each([
    ["2026-09-23", { partial: false, weeks: 12, of: 12 }], // from the start
    ["2026-09-24", { partial: false, weeks: 12, of: 12 }], // a day late rounds to the full count
    ["2026-09-25", { partial: true, weeks: 11, of: 12, from: "2026-09-25" }],
    ["2026-10-19", { partial: true, weeks: 8, of: 12, from: "2026-10-19" }], // S24's shape
    ["2026-12-13", { partial: true, weeks: 1, of: 12, from: "2026-12-13" }], // at least one week
    ["2027-02-01", { partial: true, weeks: 0, of: 12, from: "2027-02-01" }], // tracking began after it: none of it seen
  ] as const)("coverage with tracking from %s", (from, coverage) => {
    expect(seasonNumbers([match(utc(12, 13, 20), 5, RANKED, "win")], r, from).numbers.coverage).toEqual(coverage);
  });

  test("a season shorter than half a week still reads as one week, not 0 of 0", () => {
    const short = range(1, utc(12, 20), [
      { id: 1, name: "Short", startDate: "2026-12-01" },
      { id: 2, name: "Next", startDate: "2026-12-04" },
    ]);
    const one = [match(utc(12, 2, 20), 5, RANKED, "win")];
    expect(seasonNumbers(one, short, "2026-09-01").numbers.coverage).toEqual({ partial: false, weeks: 1, of: 1 });
    expect(seasonNumbers(one, short, "2026-12-02").numbers.coverage).toEqual({ partial: false, weeks: 1, of: 1 });
  });
});
