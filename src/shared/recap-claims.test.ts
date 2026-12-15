import { afterEach, describe, expect, test } from "vitest";
import type { MyRow, Played } from "./aggregate";
import type { ClutchGoal } from "./clutch";
import { recapClaims, type ClaimsInput } from "./recap-claims";

const DOUBLES = 11;
const STANDARD = 13;
const MIN = 60_000;
const T0 = Date.UTC(2026, 9, 1, 12);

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
/** A 6-minute match on team 0; a win ends 2–0, a loss 0–2, a no-result 0–0. */
const match = (result: Played["result"], over: Partial<Played> = {}): Played => {
  const startedAt = T0 + ++n * 10 * MIN;
  return {
    guid: `G${String(n)}`,
    startedAt,
    endedAt: startedAt + 6 * MIN,
    playlistId: DOUBLES,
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
  };
};
/** `w` wins then `l` losses, all with `over`. */
const wl = (w: number, l: number, over: Partial<Played> = {}): Played[] => [
  ...Array.from({ length: w }, () => match("win", over)),
  ...Array.from({ length: l }, () => match("loss", over)),
];

const ALL_SHOWN = new Set(["numbers", "teammates", "bestNight", "streaks", "comebacks", "closeGames", "newRecords"] as const);
const input = (over: Partial<ClaimsInput> = {}): ClaimsInput => ({ counted: [], goals: [], shownCards: ALL_SHOWN, previous: null, ...over });
const tested = (r: ReturnType<typeof recapClaims>, kind: string) => r.tested.filter((t) => t.kind === kind);

// With a friend 25–5 against solo 10–20: z = 3.93 (pooled 35/60).
const strongTeammates = () => [...wl(25, 5, { friends: ["F1"] }), ...wl(10, 20)];

describe("teammates", () => {
  test("kept when with a friend wins clearly more, with both sides' k and n", () => {
    const r = recapClaims(input({ counted: strongTeammates() }));
    expect(r.claims).toEqual([{ kind: "teammates", card: "teammates", playlistId: DOUBLES, a: { k: 25, n: 30 }, b: { k: 10, n: 30 } }]);
    expect(tested(r, "teammates")[0]).toMatchObject({ kept: true, reason: null, z: expect.closeTo(3.93, 2) as number });
  });

  test("a playlist with 59 decided matches isn't tested; no-results don't count toward 60", () => {
    const counted = [...wl(25, 5, { friends: ["F1"] }), ...wl(10, 19), match(null), match(null)];
    const r = recapClaims(input({ counted }));
    expect(r.claims).toEqual([]);
    expect(r.tested).toEqual([]);
    expect(r.playlists).toEqual({ tested: [], under: 1 });
  });

  test("no-results stay out of both groups", () => {
    const r = recapClaims(input({ counted: [...strongTeammates(), match(null, { friends: ["F1"] }), match(null)] }));
    expect(r.claims[0]).toMatchObject({ a: { k: 25, n: 30 }, b: { k: 10, n: 30 } });
  });

  test("a group under 10 isn't tested (group_min); 10 is", () => {
    const nine = recapClaims(input({ counted: [...wl(9, 0, { friends: ["F1"] }), ...wl(20, 31)] }));
    expect(tested(nine, "teammates")[0]).toMatchObject({ kept: false, reason: "group_min", z: null, a: { k: 9, n: 9 } });
    const ten = recapClaims(input({ counted: [...wl(10, 0, { friends: ["F1"] }), ...wl(20, 30)] }));
    expect(ten.claims.map((c) => c.kind)).toEqual(["teammates"]);
  });

  test("z just under 2.5 is dropped (below_bar), at 2.5 or over kept", () => {
    // 20–10 vs 11–19: z = 2.33; 21–9 vs 11–19: z = 2.59.
    const under = recapClaims(input({ counted: [...wl(20, 10, { friends: ["F1"] }), ...wl(11, 19)] }));
    expect(tested(under, "teammates")[0]).toMatchObject({ kept: false, reason: "below_bar", z: expect.closeTo(2.33, 2) as number });
    const over = recapClaims(input({ counted: [...wl(21, 9, { friends: ["F1"] }), ...wl(11, 19)] }));
    expect(tested(over, "teammates")[0]).toMatchObject({ kept: true, z: expect.closeTo(2.59, 2) as number });
  });

  test("a clear drop with a friend is never a line (negative)", () => {
    const r = recapClaims(input({ counted: [...wl(5, 25, { friends: ["F1"] }), ...wl(20, 10)] }));
    expect(r.claims).toEqual([]);
    expect(tested(r, "teammates")[0]).toMatchObject({ kept: false, reason: "negative" });
    expect(tested(r, "teammates")[0]?.z).toBeLessThan(-3);
  });

  test("a gated host card drops the line (host_gated)", () => {
    const r = recapClaims(input({ counted: strongTeammates(), shownCards: new Set(["numbers", "closeGames"] as const) }));
    expect(r.claims).toEqual([]);
    expect(tested(r, "teammates")[0]).toMatchObject({ kept: false, reason: "host_gated" });
  });

  test("a friend on the other team doesn't make a match 'with a friend' (friends lists only your team)", () => {
    // The same 60 matches with nobody in `friends`: every one is solo, so there's no "with" group.
    const r = recapClaims(input({ counted: [...wl(25, 5), ...wl(10, 20)] }));
    expect(tested(r, "teammates")[0]).toMatchObject({ reason: "group_min", a: { k: 0, n: 0 }, b: { k: 35, n: 60 } });
  });

  test("each playlist is tested on its own matches", () => {
    const counted = [...strongTeammates(), ...strongTeammates().map((m) => ({ ...m, playlistId: STANDARD }))];
    expect(recapClaims(input({ counted })).claims.filter((c) => c.kind === "teammates").map((c) => c.playlistId)).toEqual([DOUBLES, STANDARD]);
  });
});


describe("overtime", () => {
  test("overtime 25–5 against the rest 10–20: a line on Close games", () => {
    const r = recapClaims(input({ counted: [...wl(25, 5, { overtime: true }), ...wl(10, 20)] }));
    expect(r.claims).toEqual([{ kind: "overtime", card: "closeGames", playlistId: DOUBLES, a: { k: 25, n: 30 }, b: { k: 10, n: 30 } }]);
  });

  test("worse in overtime is never a line; Close games gated drops it", () => {
    const worse = recapClaims(input({ counted: [...wl(5, 25, { overtime: true }), ...wl(20, 10)] }));
    expect(tested(worse, "overtime")[0]).toMatchObject({ kept: false, reason: "negative" });
    const gated = recapClaims(input({ counted: [...wl(25, 5, { overtime: true }), ...wl(10, 20)], shownCards: new Set(["numbers"] as const) }));
    expect(tested(gated, "overtime")[0]).toMatchObject({ kept: false, reason: "host_gated" });
  });
});

/** A match and its goals: `mine` and `theirs` are clock readings (seconds left in regulation), played in clock order. */
function scored(mine: number[], theirs: number[]): { m: Played; goals: ClutchGoal[] } {
  const m = match(mine.length > theirs.length ? "win" : "loss", { scoreTeam0: mine.length, scoreTeam1: theirs.length });
  const all = [...mine.map((s) => ({ s, teamNum: 0 })), ...theirs.map((s) => ({ s, teamNum: 1 }))].sort((x, y) => y.s - x.s);
  return { m, goals: all.map((g, idx) => ({ matchGuid: m.guid, idx, teamNum: g.teamNum, clock: { seconds: g.s, overtime: false } })) };
}
const season = (parts: { m: Played; goals: ClutchGoal[] }[]) => ({ counted: parts.map((p) => p.m), goals: parts.flatMap((p) => p.goals) });

describe("late_goals", () => {
  test("your share of late goals against your share of the rest, counted in goals", () => {
    // 30 wins 2–1 (both yours in the last 30 s, theirs early), 30 losses 1–2 (yours early, theirs one early, one late).
    const parts = [...Array.from({ length: 30 }, () => scored([20, 10], [200])), ...Array.from({ length: 30 }, () => scored([250], [200, 10]))];
    const r = recapClaims(input(season(parts)));
    expect(r.claims).toEqual([{ kind: "late_goals", card: "closeGames", playlistId: DOUBLES, a: { k: 60, n: 90 }, b: { k: 30, n: 90 } }]);
  });

  test("no clock-checked goals: group_min", () => {
    const r = recapClaims(input({ counted: wl(30, 30) }));
    expect(tested(r, "late_goals")[0]).toMatchObject({ reason: "group_min", a: { k: 0, n: 0 }, b: { k: 0, n: 0 } });
  });
});

describe("previous_season", () => {
  const S23 = { id: 23, name: "Season 23" };
  const full = { partial: false, weeks: 13, of: 13 } as const;
  const partial = { partial: true, weeks: 5, of: 13, from: "2026-08-01" } as const;

  test("this season 40–20 against the season before 20–40: a line on Season in numbers; full coverage isn't sent", () => {
    const r = recapClaims(input({ counted: wl(40, 20), previous: { season: S23, matches: wl(20, 40), coverage: full } }));
    expect(r.claims).toEqual([
      { kind: "previous_season", card: "numbers", playlistId: DOUBLES, a: { k: 40, n: 60 }, b: { k: 20, n: 60 }, previous: { season: S23, coverage: null } },
    ]);
  });

  test("a partly tracked season before is a fair baseline; its coverage is sent", () => {
    const r = recapClaims(input({ counted: wl(40, 20), previous: { season: S23, matches: wl(20, 40), coverage: partial } }));
    expect(r.claims[0]).toMatchObject({ kind: "previous_season", previous: { season: S23, coverage: partial } });
  });

  test("no season before, or 59 decided there in the playlist: not tested", () => {
    expect(tested(recapClaims(input({ counted: wl(40, 20) })), "previous_season")).toEqual([]);
    const thin = recapClaims(input({ counted: wl(40, 20), previous: { season: S23, matches: [...wl(20, 39), match(null)], coverage: full } }));
    expect(tested(thin, "previous_season")).toEqual([]);
  });

  test("the season before counts only the same playlist", () => {
    const other = wl(20, 40).map((m) => ({ ...m, playlistId: STANDARD }));
    expect(tested(recapClaims(input({ counted: wl(40, 20), previous: { season: S23, matches: other, coverage: full } })), "previous_season")).toEqual([]);
  });
});

describe("ranked_split", () => {
  const standard = (w: number, l: number) => wl(w, l, { playlistId: STANDARD });

  test("the better of Ranked Doubles and Ranked Standard leads; the line sits under it on Season in numbers", () => {
    const r = recapClaims(input({ counted: [...wl(20, 40), ...standard(40, 20)] }));
    expect(r.claims).toEqual([{ kind: "ranked_split", card: "numbers", playlistId: STANDARD, otherPlaylistId: DOUBLES, a: { k: 40, n: 60 }, b: { k: 20, n: 60 } }]);
  });

  test("only with both at 60 decided", () => {
    expect(tested(recapClaims(input({ counted: [...wl(40, 20), ...standard(20, 39)] })), "ranked_split")).toEqual([]);
  });

  test("an equal win % is tested and below the bar", () => {
    expect(tested(recapClaims(input({ counted: [...wl(30, 30), ...standard(30, 30)] })), "ranked_split")[0]).toMatchObject({ reason: "below_bar", z: 0, playlistId: DOUBLES, otherPlaylistId: STANDARD });
  });
});

describe("cap", () => {
  test("at most 3 lines; equal z goes by kind, then playlist id; the rest log over_cap", () => {
    // In each playlist with a friend and in overtime are the same 30 matches: four claims at z 3.93.
    const both = (playlistId: number) => [...wl(25, 5, { friends: ["F1"], overtime: true, playlistId }), ...wl(10, 20, { playlistId })];
    const r = recapClaims(input({ counted: [...both(DOUBLES), ...both(STANDARD)] }));
    expect(r.claims.map((c) => [c.kind, c.playlistId])).toEqual([
      ["teammates", DOUBLES],
      ["teammates", STANDARD],
      ["overtime", DOUBLES],
    ]);
    expect(r.tested.filter((t) => t.reason === "over_cap").map((t) => [t.kind, t.playlistId])).toEqual([["overtime", STANDARD]]);
  });

  test("a stronger claim goes first", () => {
    // Teammates in Doubles 25–5 vs 10–20 (z 3.93) goes before overtime in Standard 22–8 vs 11–19 (z 2.85).
    const counted = [...wl(22, 8, { overtime: true, playlistId: STANDARD }), ...wl(11, 19, { playlistId: STANDARD }), ...strongTeammates()];
    expect(recapClaims(input({ counted })).claims.map((c) => c.kind)).toEqual(["teammates", "overtime"]);
  });
});
