import { describe, expect, test } from "vitest";
import { modeOf } from "./lobby";
import { friendCard, friendView, playlistLabel, together } from "./friend-stats";
import type { LobbyFriend, LobbyMatch } from "./lobby";

const SAM = "Epic|sam|0";
const line = (score: number, goals = 0, playerKey = "Epic|me|0") => ({ playerKey, score, goals, assists: 0, saves: 0, shots: goals, demos: 0, thirds: null });
const sam = (side: LobbyFriend["side"], score = 200, goals = 0, over: Partial<LobbyFriend> = {}): LobbyFriend => ({ ...line(score, goals, SAM), id: SAM, side, switched: false, ...over });

let clock = 1_000_000;
/** A match you played; by default an online 2v2 (Ranked Doubles) you won 3–1 with Sam on your team. */
const match = (over: Partial<LobbyMatch> = {}): LobbyMatch => {
  clock += 600_000;
  return {
    guid: `G${String(clock)}`,
    startedAt: clock,
    endedAt: clock + 300_000,
    playlistId: 11,
    overtime: false,
    result: "win",
    goalDiff: 2,
    sizes: { mine: 2, other: 2 },
    me: line(300, 1),
    myTeamTotals: { score: 500, goals: 1, assists: 0, saves: 0, shots: 1, demos: 0 },
    touches: null,
    mvpKey: null,
    mvpOnMyTeam: null,
    youSwitched: false,
    friends: [sam("with")],
    ...over,
  };
};
const won = (over: Partial<LobbyMatch> = {}) => match({ result: "win", goalDiff: 1, ...over });
const lost = (over: Partial<LobbyMatch> = {}) => match({ result: "loss", goalDiff: -1, ...over });

describe("which matches count", () => {
  test("Friends' set counts: Classic, Duel, Extra and private stay in; offline and hidden are left out", () => {
    const ms = [won({ playlistId: 8 }), won({ playlistId: 27 }), won({ playlistId: 10 }), won({ playlistId: 6 }), won({ playlistId: 38 }), won({ playlistId: null }), won({ playlistId: 34 }), won()];
    expect(friendView(ms, [SAM], () => null).with.record).toEqual({ w: 4, l: 0, n: 4 });
  });

  test("a hidden match with the friend is out of every with/against figure and counted in uncounted", () => {
    const hidden = (over: Partial<LobbyMatch> = {}) => won({ playlistId: 38, overtime: true, ...over });
    const ms = [won(), lost(), hidden(), hidden({ friends: [sam("against")] }), hidden({ friends: [] }), won({ playlistId: 8 })];
    const v = friendView(ms, [SAM], () => "s");
    expect(v.with.record).toEqual({ w: 1, l: 1, n: 2 });
    expect(v.with.playlists.map((r) => r.label)).toEqual(["Ranked Doubles"]);
    expect(v.with.streak).toEqual({ result: "loss", length: 1 });
    expect(v.with.overtime.n).toBe(0);
    expect(v.against.record.n).toBe(0);
    expect(v.against.matches).toEqual([]);
    // Two hidden matches had Sam on one side; the one without Sam and the offline one don't count.
    expect(v.uncounted).toBe(2);
    expect(friendCard(ms, [SAM])).toEqual({ with: { w: 1, l: 1, n: 2 }, against: { w: 0, l: 0, n: 0 }, lastPlayed: ms[1]?.startedAt, uncounted: 2 });
  });

  test("a friend met only in hidden matches reads 0–0 with the hidden count", () => {
    const ms = [won({ playlistId: 65 }), lost({ playlistId: null, friends: [sam("against")] })];
    expect(friendCard(ms, [SAM])).toEqual({ with: { w: 0, l: 0, n: 0 }, against: { w: 0, l: 0, n: 0 }, lastPlayed: null, uncounted: 2 });
    expect(friendView(ms, [SAM], () => null).with.record.n).toBe(0);
  });

  test("together leaves hidden and offline matches out", () => {
    const ms = [won(), won({ playlistId: 6 }), won({ playlistId: 38 }), won({ playlistId: 8 }), won({ friends: [sam("against")] })];
    expect(together(ms, [SAM]).map((m) => m.playlistId)).toEqual([11, 6, 11]);
  });

  test("a hidden match where the pair split sides is not uncounted", () => {
    const ALEX = "Steam|alex|0";
    const alex = (side: LobbyFriend["side"]): LobbyFriend => ({ ...line(100, 0, ALEX), id: ALEX, side, switched: false });
    const ms = [won({ playlistId: 38, friends: [sam("with"), alex("with")] }), won({ playlistId: 38, friends: [sam("with"), alex("against")] })];
    expect(friendCard(ms, [SAM, ALEX]).uncounted).toBe(1);
  });

  test("only standard soccar with a teammate and even private 2v2/3v3 have a mode", () => {
    expect(modeOf(match({ playlistId: 11 }))).toBe("2");
    expect(modeOf(match({ playlistId: 2 }))).toBe("2");
    expect(modeOf(match({ playlistId: 13, sizes: { mine: 3, other: 3 } }))).toBe("3");
    expect(modeOf(match({ playlistId: 12 }))).toBe("3");
    expect(modeOf(match({ playlistId: 4 }))).toBe("4");
    expect(modeOf(match({ playlistId: 10 }))).toBeNull();
    expect(modeOf(match({ playlistId: 27 }))).toBeNull(); // Ranked Hoops
    expect(modeOf(match({ playlistId: 63 }))).toBeNull(); // Ranked Heatseeker
    expect(modeOf(match({ playlistId: 38 }))).toBeNull(); // an LTM
    expect(modeOf(match({ playlistId: null }))).toBeNull();
    expect(modeOf(match({ playlistId: 6, sizes: { mine: 2, other: 2 } }))).toBe("p2");
    expect(modeOf(match({ playlistId: 26, sizes: { mine: 3, other: 3 } }))).toBe("p3");
    expect(modeOf(match({ playlistId: 6, sizes: { mine: 2, other: 1 } }))).toBeNull();
    expect(modeOf(match({ playlistId: 6, sizes: { mine: 4, other: 4 } }))).toBeNull();
  });
});

describe("sides", () => {
  test("with, against, and neither (no friend row) are counted apart", () => {
    const ms = [won(), lost({ friends: [sam("against")] }), won({ friends: [sam("against")] }), won({ friends: [] })];
    const v = friendView(ms, [SAM], () => null);
    expect(v.with.record).toEqual({ w: 1, l: 0, n: 1 });
    expect(v.against.record).toEqual({ w: 1, l: 1, n: 2 });
    expect(friendCard(ms, [SAM])).toEqual({ with: { w: 1, l: 0, n: 1 }, against: { w: 1, l: 1, n: 2 }, lastPlayed: ms[2]?.startedAt, uncounted: 0 });
  });

  test("a match with no result counts in n but not in w or l", () => {
    expect(friendView([won(), match({ result: null, goalDiff: null })], [SAM], () => null).with.record).toEqual({ w: 1, l: 0, n: 2 });
  });

  test("a friend with no matches has empty records and no last played", () => {
    expect(friendCard([won({ friends: [] })], [SAM])).toEqual({ with: { w: 0, l: 0, n: 0 }, against: { w: 0, l: 0, n: 0 }, lastPlayed: null, uncounted: 0 });
  });
});

describe("playlist rows", () => {
  test("private splits by team size, uneven last; online rows by playlist id first", () => {
    expect(playlistLabel(match({ playlistId: 6, sizes: { mine: 1, other: 1 } }))).toBe("Private 1v1");
    expect(playlistLabel(match({ playlistId: 26, sizes: { mine: 4, other: 4 } }))).toBe("Private 4v4");
    expect(playlistLabel(match({ playlistId: 6, sizes: { mine: 3, other: 2 } }))).toBe("Private · uneven");
    expect(playlistLabel(match({ playlistId: 6, sizes: { mine: 5, other: 5 } }))).toBe("Private · uneven");
    const ms = [won({ playlistId: 6, sizes: { mine: 3, other: 2 } }), won({ playlistId: 6 }), won({ playlistId: 13 }), lost({ playlistId: 11 }), won({ playlistId: 2 })];
    expect(friendView(ms, [SAM], () => null).with.playlists.map((r) => [r.label, r.w, r.l])).toEqual([
      ["Doubles", 1, 0],
      ["Ranked Doubles", 0, 1],
      ["Ranked Standard", 1, 0],
      ["Private 2v2", 1, 0],
      ["Private · uneven", 1, 0],
    ]);
  });
});

describe("with: tiles", () => {
  test("streaks skip no-result matches; time together sums durations; overtime is its own record", () => {
    const ms = [won(), won(), won(), lost(), match({ result: null, goalDiff: null }), won({ overtime: true }), lost({ overtime: true })];
    const w = friendView(ms, [SAM], () => null).with;
    expect(w.streak).toEqual({ result: "loss", length: 1 });
    expect(w.bestWinStreak).toBe(3);
    expect(w.timeMs).toBe(7 * 300_000);
    expect(w.overtime).toEqual({ w: 1, l: 1, n: 2 });
  });

  test("best and worst count online playlists with 5+ decided matches, and need two of them", () => {
    const five = (playlistId: number, wins: number) => Array.from({ length: 5 }, (_, i) => (i < wins ? won({ playlistId }) : lost({ playlistId })));
    const one = friendView([...five(11, 4), ...five(6, 5)], [SAM], () => null).with;
    expect(one).toMatchObject({ best: null, worst: null, bestWorst: "few" });
    const two = friendView([...five(11, 5), ...five(13, 0), ...five(6, 5), won({ playlistId: 2 })], [SAM], () => null).with;
    expect(two.best?.label).toBe("Ranked Doubles");
    expect(two.worst?.label).toBe("Ranked Standard");
    expect(two.bestWorst).toBe("shown");
  });

  test("best and worst show only when the best's Wilson range lies wholly above the worst's", () => {
    const five = (playlistId: number, wins: number) => Array.from({ length: 5 }, (_, i) => (i < wins ? won({ playlistId }) : lost({ playlistId })));
    // 4–1 against 1–4: 80% and 20%, but on 5 matches each the ranges overlap.
    const close = friendView([...five(11, 4), ...five(13, 1)], [SAM], () => null).with;
    expect(close).toMatchObject({ best: null, worst: null, bestWorst: "overlap" });
  });

  test("a thin perfect playlist doesn't hide a clear gap: best is the highest Wilson floor, worst the lowest ceiling", () => {
    const rows = (playlistId: number, wins: number, losses: number) => [
      ...Array.from({ length: wins }, () => won({ playlistId })),
      ...Array.from({ length: losses }, () => lost({ playlistId })),
    ];
    // 5–0 tops the raw win % but its range (floor ≈ 57%) overlaps 1–4's (ceiling ≈ 62%); 45–5 (floor ≈ 79%) doesn't.
    const w = friendView([...rows(10, 5, 0), ...rows(11, 45, 5), ...rows(13, 1, 4)], [SAM], () => null).with;
    expect(w.bestWorst).toBe("shown");
    expect(w.best).toMatchObject({ w: 45, l: 5 });
    expect(w.worst).toMatchObject({ w: 1, l: 4 });
  });
});

describe("with: modes", () => {
  test("lists the modes played; one friend defaults to 2v2 when played, even behind 3v3 and Private", () => {
    const threes = () => won({ playlistId: 13, sizes: { mine: 3, other: 3 } });
    const ms = [won({ playlistId: 6 }), won({ playlistId: 6 }), won({ playlistId: 6 }), threes(), threes(), threes(), won()];
    const w = friendView(ms, [SAM], () => null).with;
    expect(w.modes.map((m) => [m.mode, m.matches])).toEqual([["2", 1], ["3", 3], ["p2", 3]]);
    expect(w.defaultMode).toBe("2");
  });

  test("no 2v2 with one friend falls back to the most-played online mode, else Private, else none", () => {
    const fours = () => won({ playlistId: 4, sizes: { mine: 4, other: 4 } });
    const ms = [won({ playlistId: 13, sizes: { mine: 3, other: 3 } }), won({ playlistId: 13, sizes: { mine: 3, other: 3 } }), fours(), won({ playlistId: 6 }), won({ playlistId: 6 }), won({ playlistId: 6 })];
    expect(friendView(ms, [SAM], () => null).with.defaultMode).toBe("3");
    expect(friendView([won({ playlistId: 6 })], [SAM], () => null).with.defaultMode).toBe("p2");
    expect(friendView([won({ playlistId: 27 })], [SAM], () => null).with.defaultMode).toBeNull();
  });

  test("carry: you, them and the rest of the team; switched matches are left out", () => {
    const ms = [
      won({ playlistId: 13, sizes: { mine: 3, other: 3 }, me: { ...line(300, 2), assists: 1, saves: 3, thirds: [2, 1, 1] }, myTeamTotals: { score: 900, goals: 3, assists: 5, saves: 6, shots: 3, demos: 0 }, touches: { team: [5, 3, 2], opponents: [4, 4, 4] }, friends: [sam("with", 400, 1, { assists: 2, saves: 1, thirds: [1, 1, 1] })], mvpKey: SAM, mvpOnMyTeam: true }),
      won({ playlistId: 13, sizes: { mine: 3, other: 3 }, me: { ...line(500, 1), saves: 2 }, myTeamTotals: { score: 1000, goals: 2, assists: 2, saves: 4, shots: 2, demos: 0 }, friends: [sam("with", 100, 0, { assists: 1 })], mvpKey: "Epic|me|0", mvpOnMyTeam: true }),
      won({ playlistId: 13, sizes: { mine: 3, other: 3 }, myTeamTotals: { score: 900, goals: 3, assists: 1, saves: 1, shots: 3, demos: 0 }, mvpKey: "Epic|x|0", mvpOnMyTeam: true }),
      won({ playlistId: 13, sizes: { mine: 3, other: 3 }, myTeamTotals: { score: 100, goals: 0, assists: 9, saves: 9, shots: 0, demos: 0 }, friends: [sam("with", 999, 9, { switched: true })] }),
      won({ playlistId: 13, sizes: { mine: 3, other: 3 }, myTeamTotals: { score: 100, goals: 0, assists: 9, saves: 9, shots: 0, demos: 0 }, youSwitched: true }),
    ];
    const carry = friendView(ms, [SAM], () => null).with.modes[0]?.carry;
    expect(carry).toEqual({ matches: 3, touchMatches: 1, score: [1100, 700, 1000], goals: [4, 1, 3], assists: [1, 3, 4], saves: [5, 1, 5], shots: [4, 1, 3], demos: [0, 0, 0], touches: [4, 3, 3], mvps: [1, 1, 1] });
  });

  test("compare: per match with them, without them at the same mode (as an opponent too), and theirs", () => {
    const ms = [
      won({ me: line(400, 2), friends: [sam("with", 300, 1)] }),
      lost({ me: line(200, 0), friends: [sam("with", 100, 1)] }),
      won({ me: line(100, 0), friends: [] }),
      lost({ me: line(300, 1), friends: [sam("against")] }),
      lost({ me: line(999, 9), playlistId: 13, sizes: { mine: 3, other: 3 }, friends: [] }),
      lost({ me: line(999, 9), playlistId: 27, friends: [] }),
    ];
    const c = friendView(ms, [SAM], () => null).with.modes.find((m) => m.mode === "2")?.compare;
    const near = (x: number) => expect.closeTo(x, 3) as unknown;
    expect(c?.with).toEqual({ matches: 2, wins: 1, losses: 1, winPct: 0.5, score: 300, goals: 1, assists: 0, saves: 0, shots: 1, sd: { score: near(141.421), goals: near(1.414), assists: 0, saves: 0, shots: near(1.414) } });
    expect(c?.without).toEqual({ matches: 2, wins: 1, losses: 1, winPct: 0.5, score: 200, goals: 0.5, assists: 0, saves: 0, shots: 0.5, sd: { score: near(141.421), goals: near(0.707), assists: 0, saves: 0, shots: near(0.707) } });
    expect(c?.friends).toEqual([{ matches: 2, wins: null, losses: null, winPct: null, score: 200, goals: 1, assists: 0, saves: 0, shots: 1, sd: { score: near(141.421), goals: 0, assists: 0, saves: 0, shots: 0 } }]);
  });

  test("compare: one match has no spread, so its SDs are null", () => {
    const c = friendView([won()], [SAM], () => null).with.modes[0]?.compare;
    expect(c?.with.sd).toEqual({ score: null, goals: null, assists: null, saves: null, shots: null });
  });

  test("compare without any other match at the mode is null", () => {
    expect(friendView([won()], [SAM], () => null).with.modes[0]?.compare.without).toBeNull();
  });
});

describe("against", () => {
  test("MVPs and goals you against them, biggest win, overtime, matches newest first with session keys", () => {
    const vs = (over: Partial<LobbyMatch>, theirs = sam("against", 200, 1)) => match({ playlistId: 6, sizes: { mine: 1, other: 1 }, friends: [theirs], ...over });
    const a = vs({ result: "win", goalDiff: 1, me: line(400, 2), mvpKey: "Epic|me|0", mvpOnMyTeam: true });
    const b = vs({ result: "win", goalDiff: 4, me: line(500, 4), overtime: true });
    const c = vs({ result: "loss", goalDiff: -2, me: line(100, 0), mvpKey: SAM, mvpOnMyTeam: false }, sam("against", 600, 3));
    const v = friendView([a, b, c, won()], [SAM], (g) => (g === b.guid ? "s-b" : null)).against;
    expect(v.record).toEqual({ w: 2, l: 1, n: 3 });
    expect(v.streak).toEqual({ result: "loss", length: 1 });
    expect(v.mvps).toEqual([1, 1]);
    expect(v.goals).toEqual([6, 5]);
    expect(v.biggestWin).toEqual({ guid: b.guid, startedAt: b.startedAt, label: "Private 1v1", goalDiff: 4 });
    expect(v.overtime).toEqual({ w: 1, l: 0, n: 1 });
    expect(v.matches.map((m) => [m.guid, m.mvp, m.sessionKey])).toEqual([[c.guid, 1, null], [b.guid, null, "s-b"], [a.guid, 0, null]]);
    expect(v.matches[0]).toMatchObject({ label: "Private 1v1", playlistId: 6, result: "loss", me: { score: 100, goals: 0 }, friends: [{ score: 600, goals: 3 }] });
  });

  test("no win means no biggest win", () => {
    expect(friendView([lost({ friends: [sam("against")] })], [SAM], () => null).against.biggestWin).toBeNull();
  });
});

describe("a pair", () => {
  const ALEX = "Steam|alex|0";
  const alex = (side: LobbyFriend["side"], score = 100, goals = 0, over: Partial<LobbyFriend> = {}): LobbyFriend => ({ ...line(score, goals, ALEX), id: ALEX, side, switched: false, ...over });
  const quads = (over: Partial<LobbyMatch>) => won({ playlistId: 4, sizes: { mine: 4, other: 4 }, ...over });

  test("defaults to 3v3 when played, even behind 4v4; otherwise the most-played online mode", () => {
    const threes = () => won({ playlistId: 13, sizes: { mine: 3, other: 3 }, friends: [sam("with"), alex("with")] });
    const fours = () => quads({ friends: [sam("with"), alex("with")] });
    expect(friendView([threes(), fours(), fours()], [SAM, ALEX], () => null).with.defaultMode).toBe("3");
    expect(friendView([fours(), fours(), won({ friends: [sam("with"), alex("with")] })], [SAM, ALEX], () => null).with.defaultMode).toBe("4");
  });

  test("with needs both on your team, against both on the other; one on each side counts on neither", () => {
    const ms = [
      won({ friends: [sam("with"), alex("with")] }),
      lost({ friends: [sam("against"), alex("against")] }),
      won({ friends: [sam("with"), alex("against")] }),
      won({ friends: [sam("with")] }),
    ];
    const v = friendView(ms, [SAM, ALEX], () => null);
    expect(v.with.record).toEqual({ w: 1, l: 0, n: 1 });
    expect(v.against.record).toEqual({ w: 0, l: 1, n: 1 });
    expect(friendCard(ms, [SAM, ALEX])).toEqual({ with: { w: 1, l: 0, n: 1 }, against: { w: 0, l: 1, n: 1 }, lastPlayed: ms[1]?.startedAt, uncounted: 0 });
  });

  test("carry: you, each friend in order, then a non-zero rest; a match where either switched is left out", () => {
    const ms = [
      quads({ me: line(300, 2), myTeamTotals: { score: 1000, goals: 4, assists: 0, saves: 0, shots: 4, demos: 0 }, friends: [sam("with", 200, 1), alex("with", 100, 0)], mvpKey: ALEX, mvpOnMyTeam: true }),
      quads({ me: line(100, 0), myTeamTotals: { score: 600, goals: 1, assists: 0, saves: 0, shots: 1, demos: 0 }, friends: [alex("with", 50, 0), sam("with", 50, 0)], mvpKey: "Epic|x|0", mvpOnMyTeam: true }),
      quads({ myTeamTotals: { score: 9999, goals: 9, assists: 0, saves: 0, shots: 9, demos: 0 }, friends: [sam("with"), alex("with", 999, 9, { switched: true })] }),
    ];
    const carry = friendView(ms, [SAM, ALEX], () => null).with.modes[0]?.carry;
    expect(carry).toEqual({ matches: 2, touchMatches: 0, score: [400, 250, 150, 800], goals: [2, 1, 0, 2], assists: [0, 0, 0, 0], saves: [0, 0, 0, 0], shots: [2, 1, 0, 2], demos: [0, 0, 0, 0], touches: [0, 0, 0, 0], mvps: [0, 0, 1, 1] });
  });

  test("compare: one line per friend, and without leaves out a match where only one of them was on your team", () => {
    const ms = [
      won({ me: line(400), friends: [sam("with", 300), alex("with", 100)] }),
      won({ me: line(999), friends: [sam("with")] }),
      lost({ me: line(999), friends: [alex("with"), sam("against")] }),
      lost({ me: line(200), friends: [sam("against"), alex("against")] }),
      won({ me: line(100), friends: [] }),
    ];
    const c = friendView(ms, [SAM, ALEX], () => null).with.modes[0]?.compare;
    expect(c?.without).toMatchObject({ matches: 2, winPct: 0.5, score: 150 });
    expect(c?.friends.map((p) => p.score)).toEqual([300, 100]);
  });

  test("against: MVPs, goals and match lines carry you then each friend", () => {
    const ms = [
      lost({ me: line(100, 1), friends: [sam("against", 300, 2), alex("against", 200, 3)], mvpKey: ALEX, mvpOnMyTeam: false }),
      won({ me: line(500, 2), friends: [alex("against", 100, 0), sam("against", 100, 1)], mvpKey: "Epic|me|0", mvpOnMyTeam: true }),
    ];
    const a = friendView(ms, [SAM, ALEX], () => null).against;
    expect(a.mvps).toEqual([1, 0, 1]);
    expect(a.goals).toEqual([3, 3, 3]);
    expect(a.matches.map((m) => [m.mvp, m.friends.map((f) => f.score)])).toEqual([[0, [100, 100]], [2, [300, 200]]]);
  });
});
