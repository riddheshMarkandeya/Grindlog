import { describe, expect, test } from "vitest";
import type { MatchClutch } from "../../shared/clutch";
import type { AggregateWire, MatchDetail, MyMatchWire } from "../../shared/schemas/responses";
import { BASELINE_MIN_N } from "../../shared/constants";
import type { PlaylistFilter } from "../../shared/playlist-filter";
import {
  comparedBaseline,
  contributionNote,
  everyMatchTitle,
  hiddenOnlyText,
  sessionRows,
  uncountedLine,
  uncountedTag,
  WHAT_COUNTS,
  keepDetailWhileWithChanges,
  extrasCards,
  flagLines,
  flagShort,
  highlights,
  isDense,
  letter,
  matchLabel,
  mixedModesNote,
  newerSessionText,
  notInViewFix,
  clutchStory,
  lateWinnerMark,
  perGameCards,
  playlistRows,
  recapPath,
  withElsewhereText,
  resultWord,
  scoreboardTeams,
  scoreFor,
  stoodOut,
  stoodOutNote,
  thinBaselineNote,
  tilesFor,
  toneOf,
  vsAverage,
  vsAvgText,
  winPctDelta,
  winPctVs,
} from "./recap";

const KMH = { clock: "24h", speed: "kmh" } as const;
import { clock, dayLabel } from "./format";

const agg = (over: Partial<AggregateWire>): AggregateWire => ({
  matches: 4, wins: 3, losses: 1, noResult: 0, winPct: 0.75, leftEarly: 0, mvps: 2,
  totals: { goals: 4, assists: 1, saves: 3, shots: 10, demos: 0, score: 1600 },
  perGame: { goals: 1, assists: 0.25, saves: 0.75, shots: 2.5, demos: 0, score: 400 },
  shootingPct: 0.4, bestWinStreak: 3, bestLossStreak: 1, endedOn: { result: "win", length: 2 },
  extrasMatches: 0, hardestShotKmh: null, fastestGoalKmh: null, woodworkHits: null, aerialTouches: null, boostAvg: null, supersonicShare: null, emptyBoostShare: null, demosTaken: null,
  statfeed: {},
  ...over,
});
const none = agg({ matches: 0, wins: null, losses: null, winPct: null, mvps: null, shootingPct: null, bestWinStreak: null, bestLossStreak: null, endedOn: null });

describe("thin baseline gate", () => {
  // A thin baseline still has a win % and a shooting %, so the gate can't be a `matches === 0` check.
  const thin = agg({ matches: 9, winPct: 0.4, shootingPct: 0.2, perGame: { goals: 0.5, assists: 0.25, saves: 2, shots: 2.5, demos: 0, score: 300 } });
  const enough = { ...thin, matches: 10 };
  test("under 10 matches compares with nothing; 10 compares", () => {
    expect(BASELINE_MIN_N).toBe(10);
    expect(comparedBaseline(none)).toMatchObject({ matches: 0, winPct: null, shootingPct: null });
    expect(comparedBaseline(agg({ matches: 1 })).matches).toBe(0);
    expect(comparedBaseline(thin).winPct).toBeNull();
    expect(comparedBaseline(enough)).toBe(enough);
  });
  test("every comparison reads a thin baseline as none", () => {
    const b = comparedBaseline(thin);
    expect(winPctVs(agg({}), b)).toBeNull();
    expect(tilesFor(agg({}), b).find((t) => t.id === "shooting")?.vs).toBeUndefined();
    expect(perGameCards(agg({}), b).every((c) => c.avg === null && c.vs === null)).toBe(true);
    expect(stoodOut(agg({}), b)).toBeNull();
  });
  test("at 10 the comparisons come back", () => {
    const b = comparedBaseline(enough);
    expect(winPctVs(agg({}), b)).toEqual({ dir: "up", amount: "35 pts", rest: "vs 30-day avg (40%)" });
    expect(tilesFor(agg({}), b).find((t) => t.id === "shooting")?.vs).toEqual({ avg: "20%", dir: "up", points: 20 });
    expect(stoodOut(agg({}), b)?.map((s) => s.id)).toEqual(["goals", "saves", "score"]);
  });
  test("the quiet line: only from 1 to 9 matches", () => {
    expect(thinBaselineNote(none)).toBeNull();
    expect(thinBaselineNote(agg({ matches: 1 }))).toBe("1 match in the 30 days before: too few to compare (10 needed)");
    expect(thinBaselineNote(thin)).toBe("9 matches in the 30 days before: too few to compare (10 needed)");
    expect(thinBaselineNote(enough)).toBeNull();
  });
});

describe("vsAvgText", () => {
  test("up or down: the amount, then the average it's against", () => {
    expect(vsAvgText("up", "5 pts", "52%")).toEqual({ dir: "up", amount: "5 pts", rest: "vs 30-day avg (52%)" });
    expect(vsAvgText("down", "12%", "3.2")).toEqual({ dir: "down", amount: "12%", rest: "vs 30-day avg (3.2)" });
  });
  test("same: no amount; the ≈ is drawn by the caller", () => {
    expect(vsAvgText("same", "0 pts", "40%")).toEqual({ dir: "same", amount: null, rest: "30-day avg (40%)" });
    // A per-game stat under 3% off is "same", so it shows no amount either.
    const vs = vsAverage(1.024, 1);
    expect(vs && vsAvgText(vs.dir, `${String(Math.abs(vs.pct))}%`, "1").amount).toBeNull();
  });
});

describe("winPctVs", () => {
  test("points against the 30-day win %, either way, or level with it", () => {
    expect(winPctVs(agg({ winPct: 0.57 }), agg({ winPct: 0.52 }))).toEqual({ dir: "up", amount: "5 pts", rest: "vs 30-day avg (52%)" });
    expect(winPctVs(agg({ winPct: 0.4 }), agg({ winPct: 0.523 }))).toEqual({ dir: "down", amount: "12 pts", rest: "vs 30-day avg (52%)" });
    expect(winPctVs(agg({ winPct: 0.52 }), agg({ winPct: 0.521 }))).toEqual({ dir: "same", amount: null, rest: "30-day avg (52%)" });
  });
  test("nothing to compare: null", () => {
    expect(winPctVs(agg({}), none)).toBeNull();
  });
});

describe("winPctDelta", () => {
  test("points against the 30-day win %", () => {
    expect(winPctDelta(agg({}), agg({ winPct: 0.5 }))).toEqual({ points: 25, avg: 50 });
    expect(winPctDelta(agg({ winPct: 0.4 }), agg({ winPct: 0.523 }))).toEqual({ points: -12, avg: 52 });
  });

  test("nothing to compare: no baseline matches, or no decided match", () => {
    expect(winPctDelta(agg({}), none)).toBeNull();
    expect(winPctDelta(agg({ winPct: null }), agg({}))).toBeNull();
  });
});

test("a result's letter and word, a dash for no result", () => {
  expect([letter("win"), letter("loss"), letter(null)]).toEqual(["W", "L", "–"]);
  expect([resultWord("win"), resultWord("loss"), resultWord(null)]).toEqual(["win", "loss", "no result"]);
});

describe("tilesFor", () => {
  test("streak, finished on, shooting against the average, your MVPs", () => {
    expect(tilesFor(agg({}), agg({ shootingPct: 0.3 }))).toEqual([
      { id: "streak", label: "Best win streak", value: "3", icon: "streak" },
      { id: "ended", label: "Finished on", value: "2 wins" },
      { id: "shooting", label: "Shooting %", value: "40%", icon: "shooting", vs: { avg: "30%", dir: "up", points: 10 } },
      { id: "mvps", label: "MVPs", value: "×2", icon: "mvp" },
    ]);
  });

  test("a tile with nothing to show is left out, never a zero", () => {
    expect(tilesFor(agg({ bestWinStreak: 0, mvps: 0, shootingPct: null, endedOn: { result: "loss", length: 4 } }), none)).toEqual([{ id: "ended", label: "Finished on", value: "4 losses" }]);
    expect(tilesFor(agg({ endedOn: { result: "loss", length: 1 } }), none).find((t) => t.id === "ended")?.value).toBe("1 loss");
    expect(tilesFor(agg({ endedOn: { result: "win", length: 1 } }), none).find((t) => t.id === "ended")?.value).toBe("1 win");
    expect(tilesFor(none, none)).toEqual([]);
  });

  test("shooting without a baseline has no comparison; level with it is 'same'", () => {
    expect(tilesFor(agg({}), none).find((t) => t.id === "shooting")).toEqual({ id: "shooting", label: "Shooting %", value: "40%", icon: "shooting" });
    expect(tilesFor(agg({}), agg({ shootingPct: 0.401 })).find((t) => t.id === "shooting")?.vs).toEqual({ avg: "40%", dir: "same", points: 0 });
    expect(tilesFor(agg({}), agg({ shootingPct: 0.45 })).find((t) => t.id === "shooting")?.vs).toEqual({ avg: "45%", dir: "down", points: -5 });
  });
});

describe("scoreFor", () => {
  const m = (teamNum: number | null, s0: number | null, s1: number | null) => ({ scoreTeam0: s0, scoreTeam1: s1, me: teamNum === null ? null : { teamNum } }) as unknown as MyMatchWire;
  test("your team first", () => {
    expect(scoreFor(m(0, 3, 1))).toBe("3–1");
    expect(scoreFor(m(1, 3, 1))).toBe("1–3");
  });
  test("team 0 first when your team is unknown; nothing without a score", () => {
    expect(scoreFor(m(null, 2, 4))).toBe("2–4");
    expect(scoreFor(m(0, null, null))).toBeNull();
  });
});

test("match cards get dense above 24 matches", () => {
  expect(isDense(24)).toBe(false);
  expect(isDense(25)).toBe(true);
});

test("a session's path carries the filter only when it isn't the default", () => {
  expect(recapPath("ABC", "classic")).toBe("/recap/ABC?filter=classic");
  expect(recapPath("ABC", { playlist: 53 })).toBe("/recap/ABC?filter=53");
  expect(recapPath(null, "classic-ranked")).toBe("/recap?filter=classic-ranked");
});

test("the teammate filter rides along encoded, left out for anyone", () => {
  const sam = { friends: ["Epic|sam|0"] };
  expect(recapPath("ABC", "classic", "overview", sam)).toBe("/recap/ABC?filter=classic&with=Epic%7Csam%7C0");
  expect(recapPath("ABC", "classic-ranked", { match: "G" }, "solo")).toBe("/recap/ABC/match/G?filter=classic-ranked&with=solo");
  expect(recapPath(null, "classic-ranked", "overview", "anyone")).toBe("/recap?filter=classic-ranked");
});

test("a null filter leaves filter= out, so Recap opens on the Settings default", () => {
  expect(recapPath(null, null, "overview", { friends: ["Epic|sam|0"] })).toBe("/recap?with=Epic%7Csam%7C0");
  expect(recapPath(null, null)).toBe("/recap");
  expect(recapPath("ABC", null, "matches")).toBe("/recap/ABC/matches");
});

test("the friend line: matches with them in other modes, in this session or over all history", () => {
  expect(withElsewhereText("Classic (2v2, 3v3)", "Sammy", 2, true)).toBe("Showing Classic (2v2, 3v3): 2 more with Sammy this session in other modes");
  expect(withElsewhereText("Classic (2v2, 3v3)", "Sammy", 12, false)).toBe("Showing Classic (2v2, 3v3): 12 more with Sammy in other modes");
  expect(withElsewhereText("Duel", "Sammy and Alex", 1, true)).toBe("Showing Duel: 1 more with Sammy and Alex this session in other modes");
});

test("the matches page and a match's page, under the same filter", () => {
  expect(recapPath("ABC", "classic", "matches")).toBe("/recap/ABC/matches?filter=classic");
  expect(recapPath("ABC", "classic-ranked", { match: "G/1 2" })).toBe("/recap/ABC/match/G%2F1%202?filter=classic-ranked");
  expect(recapPath("ABC", "classic", "overview")).toBe("/recap/ABC?filter=classic");
});

describe("flagLines", () => {
  test("a leave says how it was counted: a loss with no winner, a win the score had decided", () => {
    expect(flagLines(["left"], "loss")).toEqual(["You left before the end — counted as a loss."]);
    expect(flagLines(["left", "winner_decided"], "win")).toEqual(["You left before the end — counted as a win, which the score had already decided."]);
  });

  test("a lost ending: counted by the result, or no result after a restart", () => {
    expect(flagLines(["lost_ending"], "loss")).toEqual(["The tracker lost this match's ending — counted as a loss."]);
    expect(flagLines(["lost_ending"], null)).toEqual(["The tracker lost this match's ending, so there's no result."]);
  });

  test("with no result, a leave can't say the score decided it, so the decided winner gets its own line", () => {
    expect(flagLines(["left", "winner_decided"], null)).toEqual([
      "You left before the end.",
      "The game didn't report a winner — it was taken from the score, which had already decided it.",
    ]);
  });

  test("a decided winner on its own gets its own line", () => {
    expect(flagLines(["winner_decided"], "win")).toEqual(["The game didn't report a winner — it was taken from the score, which had already decided it."]);
  });

  test("one line per other reason, in order", () => {
    expect(flagLines(["joined", "mvp_inferred", "check_failed"], "win")).toEqual([
      "You joined in progress — counted as a full game.",
      "MVP inferred: no MVP award fired, so it went to the top score on the winning team.",
      "A data check failed on this match, so some numbers may be off.",
    ]);
    expect(flagLines([], "win")).toEqual([]);
  });
});

test("flagShort: the reasons in a few words, null when not flagged", () => {
  expect(flagShort(["left", "winner_decided", "mvp_inferred"])).toBe("flagged: you left early, winner taken from the score, MVP inferred");
  expect(flagShort(["lost_ending", "joined", "check_failed"])).toBe("flagged: ending not recorded, joined in progress, a data check failed");
  expect(flagShort([])).toBeNull();
});

test("matchLabel: number, time, result, score, playlist, then MVP and flags when they apply", () => {
  const m = { startedAt: 1_700_000_000_000, result: "win", playlistId: 11, me: { playerKey: "me", teamNum: 1 }, mvpKey: "me", flags: ["mvp_inferred"], scoreTeam0: 1, scoreTeam1: 3 } as unknown as MyMatchWire;
  const t = clock(m.startedAt, "24h");
  expect(matchLabel(m, 2, "24h")).toBe(`Match 2, ${t}, win, 3–1, Ranked Doubles, MVP, flagged: MVP inferred`);
  expect(matchLabel({ ...m, mvpKey: "other", flags: [], result: null, scoreTeam0: null }, 1, "24h")).toBe(`Match 1, ${t}, no result, Ranked Doubles`);
  expect(matchLabel(m, 2, "12h")).toContain(clock(m.startedAt, "12h"));
  expect(matchLabel(m, 2, "24h", "came back from 1–4, overtime")).toBe(`Match 2, ${t}, win, 3–1, Ranked Doubles, came back from 1–4, overtime, MVP, flagged: MVP inferred`);
  expect(matchLabel(m, 2, "24h", "came back from 0–2", "late winner with 17 seconds left")).toBe(
    `Match 2, ${t}, win, 3–1, Ranked Doubles, came back from 0–2, late winner with 17 seconds left, MVP, flagged: MVP inferred`,
  );
  expect(matchLabel(m, 2, "24h", null, "late winner with 17 seconds left")).toContain("Ranked Doubles, late winner with 17 seconds left, MVP");
  expect(matchLabel({ ...m, playlistId: 65 }, null, "24h")).toBe(`Match not counted in stats, ${t}, win, 3–1, Haunted Heatseeker (3v3), MVP, flagged: MVP inferred`);
});

const c = (over: Partial<MatchClutch> = {}): MatchClutch => ({ oneGoal: false, ot: false, ff: false, swings: true, final: null, comebackFrom: null, blownFrom: null, order: null, lateWinner: null, ...over });

describe("lateWinnerMark", () => {
  test("your late winner: up, with the time left shown and read aloud", () => {
    expect(lateWinnerMark(c({ lateWinner: { mine: true, seconds: 17 } }))).toEqual({ title: "Late winner with 0:17 left", label: "late winner with 17 seconds left", tone: "up" });
  });

  test("theirs: a late loss, down; one second reads singular", () => {
    expect(lateWinnerMark(c({ lateWinner: { mine: false, seconds: 1 } }))).toEqual({ title: "Late loss with 0:01 left", label: "late loss with 1 second left", tone: "down" });
  });

  test("none: null", () => {
    expect(lateWinnerMark(c())).toBeNull();
    expect(lateWinnerMark(null)).toBeNull();
  });

  test("the story's text and tone don't change for a late winner", () => {
    expect(clutchStory(c({ blownFrom: "2–0", lateWinner: { mine: false, seconds: 5 } }))).toEqual({ text: "led 2–0", label: "led 2–0", tone: "down" });
    expect(clutchStory(c({ ot: false, lateWinner: { mine: true, seconds: 5 } }))).toBeNull();
  });
});

describe("clutchStory", () => {

  test("shown and read aloud: the swing, then OT and FF", () => {
    expect(clutchStory(c({ comebackFrom: "1–4", ot: true }))).toEqual({ text: "from 1–4, OT", label: "came back from 1–4, overtime", tone: "up" });
    expect(clutchStory(c({ blownFrom: "3–0" }))).toEqual({ text: "led 3–0", label: "led 3–0", tone: "down" });
    expect(clutchStory(c({ comebackFrom: "0–3", ff: true }))).toEqual({ text: "from 0–3, FF", label: "came back from 0–3, forfeit", tone: "up" });
    expect(clutchStory(c({ ff: true }))).toEqual({ text: "FF", label: "forfeit", tone: null });
  });

  test("nothing to tell, or a match Clutch doesn't count: null", () => {
    expect(clutchStory(c({ oneGoal: true }))).toBeNull();
    expect(clutchStory(null)).toBeNull();
  });
});

describe("scoreboardTeams", () => {
  type P = MatchDetail["players"][number];
  const p = (name: string, teamNum: number | null, score: number): P => ({ name, teamNum, score, isMe: false }) as P;
  test("your team first, then the opponents, each by score", () => {
    const teams = scoreboardTeams([p("a", 0, 100), p("b", 1, 300), p("c", 1, 500), p("d", 0, 400)], 1);
    expect(teams.map((t) => [t.side, t.players.map((x) => x.name)])).toEqual([
      ["yours", ["c", "b"]],
      ["opponents", ["d", "a"]],
    ]);
  });

  test("a player with no team is set apart; an empty team is left out", () => {
    const teams = scoreboardTeams([p("a", 0, 100), p("x", null, 50)], 0);
    expect(teams.map((t) => [t.side, t.players.map((x) => x.name)])).toEqual([
      ["yours", ["a"]],
      ["unknown", ["x"]],
    ]);
  });

  test("with no team for you, blue then orange", () => {
    const teams = scoreboardTeams([p("o", 1, 10), p("b", 0, 20)], null);
    expect(teams.map((t) => [t.side, t.teamNum])).toEqual([
      ["blue", 0],
      ["orange", 1],
    ]);
  });
});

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

describe("perGameCards", () => {
  const base = agg({ perGame: { goals: 0.8, assists: 0.25, saves: 1.5, shots: 2.5, demos: 0, score: 400 } });
  const plain = { lowerIsBetter: false, note: null };
  test("the six stats in order, per game and total, against the average", () => {
    expect(perGameCards(agg({}), base)).toEqual([
      { id: "score", label: "Score", icon: "score", perGame: 400, total: 1600, avg: 400, vs: { pct: 0, dir: "same" }, ...plain },
      { id: "goals", label: "Goals", icon: "goal", perGame: 1, total: 4, avg: 0.8, vs: { pct: 25, dir: "up" }, ...plain },
      { id: "assists", label: "Assists", icon: "assist", perGame: 0.25, total: 1, avg: 0.25, vs: { pct: 0, dir: "same" }, ...plain },
      { id: "saves", label: "Saves", icon: "save", perGame: 0.75, total: 3, avg: 1.5, vs: { pct: -50, dir: "down" }, ...plain },
      { id: "shots", label: "Shots", icon: "shot", perGame: 2.5, total: 10, avg: 2.5, vs: { pct: 0, dir: "same" }, ...plain },
      { id: "demos", label: "Demos", icon: "demo", perGame: 0, total: 0, avg: 0, vs: null, ...plain },
    ]);
  });
  test("no baseline: no comparison; a stat with no value is left out", () => {
    expect(perGameCards(agg({}), none).every((c) => c.vs === null)).toBe(true);
    const nulls = { goals: null, assists: null, saves: null, shots: null, demos: null, score: null };
    expect(perGameCards(agg({ perGame: nulls, totals: nulls }), base)).toEqual([]);
  });
  test("with demos taken: a seventh card where lower is better, and the Demos card notes the net", () => {
    const session = agg({ demosTaken: { matches: 4, total: 6, perGame: 1.5, netPerGame: -1.5 } });
    const cards = perGameCards(session, agg({ ...base, demosTaken: { matches: 20, total: 20, perGame: 1, netPerGame: 0.25 } }));
    expect(cards.map((c) => c.id)).toEqual(["score", "goals", "assists", "saves", "shots", "demos", "demosTaken"]);
    expect(cards.find((c) => c.id === "demos")?.note).toBe("−1.5 net");
    expect(cards.find((c) => c.id === "demosTaken")).toEqual({
      id: "demosTaken", label: "Demos taken", icon: "demo", perGame: 1.5, total: 6, avg: 1, vs: { pct: 50, dir: "up" }, lowerIsBetter: true, note: null,
    });
  });
  test("the net is signed, and a net that rounds to zero reads 0", () => {
    const net = (netPerGame: number) => perGameCards(agg({ demosTaken: { matches: 1, total: 1, perGame: 1, netPerGame } }), none).find((c) => c.id === "demos")?.note;
    expect(net(0.4)).toBe("+0.4 net");
    expect(net(0.001)).toBe("0 net");
  });
  test("a baseline without demos taken: the card shows with no comparison", () => {
    const card = perGameCards(agg({ demosTaken: { matches: 4, total: 6, perGame: 1.5, netPerGame: 0 } }), base).find((c) => c.id === "demosTaken");
    expect(card).toMatchObject({ avg: null, vs: null });
  });
});

describe("vsAvgText where lower is better", () => {
  test("the change carries the flipped colour; same has none to flip", () => {
    expect(vsAvgText("up", "50%", "1", true)).toEqual({ dir: "up", amount: "50%", rest: "vs 30-day avg (1)", tone: "down" });
    expect(vsAvgText("same", "1%", "1", true)).toEqual({ dir: "same", amount: null, rest: "30-day avg (1)" });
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

describe("stoodOut", () => {
  const base = agg({ perGame: { goals: 1, assists: 1, saves: 1, shots: 1, demos: 0, score: 400 } });
  const at = (over: Partial<AggregateWire["perGame"]>) => agg({ perGame: { goals: 1, assists: 1, saves: 1, shots: 1, demos: 2, score: 400, ...over } });
  test("no baseline: the panel is hidden", () => {
    expect(stoodOut(agg({}), none)).toBeNull();
  });
  test("10% either way on the shown percent; 9% is close to average", () => {
    expect(stoodOut(at({ goals: 1.096, saves: 0.904 }), base)?.map((s) => [s.id, s.vs.pct])).toEqual([["goals", 10], ["saves", -10]]);
    expect(stoodOut(at({ goals: 1.094, saves: 0.906 }), base)).toEqual([]);
  });
  test("biggest first, at most three; a zero average is skipped", () => {
    const out = stoodOut(at({ goals: 1.2, assists: 0.5, saves: 1.3, shots: 1.15, score: 500 }), base);
    expect(out?.map((s) => s.id)).toEqual(["assists", "saves", "score"]);
    expect(out?.[0]).toEqual({ id: "assists", label: "Assists", icon: "assist", perGame: 0.5, avg: 1, vs: { pct: -50, dir: "down" }, lowerIsBetter: false });
  });
  test("demos taken can stand out, marked lower-is-better", () => {
    const out = stoodOut(agg({ ...at({}), demosTaken: { matches: 4, total: 8, perGame: 2, netPerGame: 0 } }), agg({ ...base, demosTaken: { matches: 20, total: 20, perGame: 1, netPerGame: 0 } }));
    expect(out?.[0]).toMatchObject({ id: "demosTaken", vs: { pct: 100, dir: "up" }, lowerIsBetter: true });
  });
});

describe("stoodOutNote", () => {
  test("its rank by size, the change, and the rule", () => {
    expect(stoodOutNote(0, { pct: 79, dir: "up" })).toBe("Your biggest change from your 30-day average this session: up 79%. Up to 3 stats 10% or more off average are marked.");
    expect(stoodOutNote(1, { pct: -12, dir: "down" })).toBe("Your 2nd-biggest change from your 30-day average this session: down 12%. Up to 3 stats 10% or more off average are marked.");
    expect(stoodOutNote(2, { pct: 10, dir: "up" })).toMatch(/^Your 3rd-biggest change .*: up 10%\./);
  });
});

describe("playlistRows", () => {
  test("one row per playlist, named; win % null without a decided match", () => {
    expect(playlistRows([
      { playlistId: 11, aggregate: agg({ wins: 3, losses: 1, winPct: 0.75, perGame: { ...agg({}).perGame, goals: 1.25 } }) },
      { playlistId: null, aggregate: agg({ wins: 0, losses: 0, winPct: null }) },
    ])).toEqual([
      { playlistId: 11, name: "Ranked Doubles", wins: 3, losses: 1, winPct: 75 },
      { playlistId: null, name: "Unknown playlist", wins: 0, losses: 0, winPct: null },
    ]);
  });
  test("an empty aggregate's null record stays null, not a made-up 0–0", () => {
    expect(playlistRows([{ playlistId: 11, aggregate: agg({}) }, { playlistId: 13, aggregate: none }])?.[1]).toMatchObject({ wins: null, losses: null });
  });
  test("one playlist: nothing to break down", () => {
    expect(playlistRows([{ playlistId: 11, aggregate: agg({}) }])).toBeNull();
  });
});

describe("extrasCards", () => {
  const extras = { extrasMatches: 3, hardestShotKmh: 131.46, fastestGoalKmh: 98.7, woodworkHits: 0, aerialTouches: 12, boostAvg: 41.6, supersonicShare: 0.123, emptyBoostShare: 0.087 };
  type MeOver = Partial<NonNullable<MyMatchWire["me"]>>;
  const match = (me: MeOver | null, goals: MyMatchWire["goals"] = []) =>
    ({ me: me === null ? null : { woodworkHits: 0, hardestShotKmh: 80, ...me }, goals }) as unknown as MyMatchWire;
  const second = match({ hardestShotKmh: 131.46 }, [{ speedKmh: 98.7, ownGoal: false }]);
  const three = [match({}), second, match({ hardestShotKmh: 131.46 })];

  test("in the map's order; a measured zero is kept; 'match N' with more than one match", () => {
    expect(extrasCards(agg(extras), three, KMH)).toEqual([
      { id: "hardest", label: "Hardest shot", value: "131", unit: "km/h", sub: "match 2", icon: "hardest" },
      { id: "fastest", label: "Fastest goal", value: "98.7", unit: "km/h", sub: "match 2", icon: "fastest" },
      { id: "woodwork", label: "Crossbar hits", value: "0", unit: null, sub: null, icon: "crossbar" },
      { id: "boost", label: "Avg boost", value: "42", unit: null, sub: "your car", icon: "boost" },
      { id: "supersonic", label: "Supersonic", value: "12", unit: "%", sub: "of time played", icon: "supersonic" },
      { id: "empty", label: "Empty tank", value: "9", unit: "%", sub: "time on 0 boost", icon: "empty" },
      { id: "aerial", label: "Aerial touches", value: "12", unit: null, sub: "yours, in the air", icon: "aerial" },
    ]);
  });

  test("speeds in the speed setting's unit", () => {
    const [hardest, fastest] = extrasCards(agg(extras), three, { ...KMH, speed: "mph" });
    expect([hardest?.value, hardest?.unit, fastest?.value, fastest?.unit]).toEqual(["81.69", "mph", "61.33", "mph"]);
  });

  test("a null value is left out; no extras at all is []", () => {
    const ids = extrasCards(agg({ ...extras, fastestGoalKmh: null, boostAvg: null, supersonicShare: null, emptyBoostShare: null }), three, KMH).map((c) => c.id);
    expect(ids).toEqual(["hardest", "woodwork", "aerial"]);
    expect(extrasCards(agg({}), three, KMH)).toEqual([]);
  });

  test("no 'match N' for a single match", () => {
    expect(extrasCards(agg(extras), [second], KMH)[0]?.sub).toBeNull();
  });

  test("'match N' looks only at matches with extras; own goals don't count as fastest", () => {
    const ms = [match({ hardestShotKmh: 131.46, woodworkHits: null }, [{ speedKmh: 98.7, ownGoal: false }]), match({}, [{ speedKmh: 98.7, ownGoal: true }]), match({ hardestShotKmh: 131.46 }, [{ speedKmh: 98.7, ownGoal: false }])];
    const subs = extrasCards(agg(extras), ms, KMH).slice(0, 2).map((c) => c.sub);
    expect(subs).toEqual(["match 3", "match 3"]);
  });
});

describe("highlights", () => {
  test("in a fixed order, only those that happened; unknown events ignored", () => {
    expect(highlights({ LowFive: 1, HatTrick: 2, LongGoal: 1, Goal: 9, Savior: 0, Unheard: 4 })).toEqual([
      { event: "HatTrick", label: "Hat tricks", count: 2 },
      { event: "LongGoal", label: "Long goal awards", count: 1 },
      { event: "LowFive", label: "Low fives", count: 1 },
    ]);
    expect(highlights({})).toEqual([]);
    expect(highlights({ AerialGoal: 1 })).toEqual([{ event: "AerialGoal", label: "Aerial goal awards", count: 1 }]);
  });
});

describe("keepDetailWhileWithChanges", () => {
  // The session detail's query key: ["session", key, filter, with].
  test("keeps the shown detail when only the With filter changed", () => {
    expect(keepDetailWhileWithChanges(["session", "K1", "classic-ranked", "anyone"], ["session", "K1", "classic-ranked", "Epic|sam|0"])).toBe(true);
  });

  test("waits for the session when the session or the playlist changed, or nothing was shown", () => {
    expect(keepDetailWhileWithChanges(["session", "K1", "classic-ranked", "anyone"], ["session", "K2", "classic-ranked", "Epic|sam|0"])).toBe(false);
    expect(keepDetailWhileWithChanges(["session", "K1", "classic-ranked", "anyone"], ["session", "K1", "classic-casual", "anyone"])).toBe(false);
    expect(keepDetailWhileWithChanges(undefined, ["session", "K1", "classic-ranked", "anyone"])).toBe(false);
  });
});

describe("hidden rows", () => {
  const row = (guid: string, startedAt: number) => ({ guid, startedAt }) as unknown as MyMatchWire;

  test("sessionRows: counted and uncounted merged by start, counted ones numbered", () => {
    const rows = sessionRows({ matches: [row("A", 1), row("B", 3), row("C", 4)], uncounted: [row("H", 2), row("I", 5)] });
    expect(rows.map(({ m, n }) => [m.guid, n])).toEqual([["A", 1], ["H", null], ["B", 2], ["C", 3], ["I", null]]);
    expect(sessionRows({ matches: [], uncounted: [row("H", 2)] }).map(({ n }) => n)).toEqual([null]);
  });

  test("uncountedTag: tournament, limited-time mode, or just the note for an unmapped id", () => {
    expect(uncountedTag(34)).toBe("Tournament (not counted yet) · not counted in stats");
    expect(uncountedTag(65)).toBe("Limited-time mode · not counted in stats");
    expect(uncountedTag(81)).toBe("not counted in stats");
    expect(uncountedTag(null)).toBe("not counted in stats");
  });

  test("everyMatchTitle: counted matches and record, then the uncounted count", () => {
    expect(everyMatchTitle(5, { wins: 3, losses: 2 }, 1)).toBe("Every match · 5 matches · 3–2 · 1 not counted");
    expect(everyMatchTitle(5, { wins: 3, losses: 2 }, 0)).toBe("Every match · 5 matches · 3–2");
    expect(everyMatchTitle(2, { wins: null, losses: null }, 0)).toBe("Every match · 2 matches");
    expect(everyMatchTitle(0, { wins: null, losses: null }, 2)).toBe("Every match · 2 not counted");
  });

  test("uncountedLine: one match or many", () => {
    expect(uncountedLine(1)).toBe("1 more match not counted in stats");
    expect(uncountedLine(3)).toBe("3 more matches not counted in stats");
    expect(uncountedLine(2, false)).toBe("2 matches not counted in stats");
  });

  test("hiddenOnlyText: today or the day, one match or many", () => {
    const TODAY = "2026-12-06";
    expect(hiddenOnlyText({ day: TODAY, matches: 4 }, TODAY)).toBe("Today's 4 matches were all in modes that don't count toward stats");
    expect(hiddenOnlyText({ day: TODAY, matches: 1 }, TODAY)).toBe("Today's 1 match was in a mode that doesn't count toward stats");
    expect(hiddenOnlyText({ day: "2026-12-04", matches: 2 }, TODAY)).toBe(`The 2 matches on ${dayLabel("2026-12-04")} were all in modes that don't count toward stats`);
  });

  test("WHAT_COUNTS names the counted modes and what stays out", () => {
    expect(WHAT_COUNTS).toBe("Stats count Classic, Duel (1v1) and Extra modes. Limited-time modes, tournaments and unknown playlists stay in a session's match list, marked, and count toward nothing.");
  });
});

describe("newerSessionText", () => {
  const TODAY = "2026-11-29";
  const newer = (day: string, matches: number, filter: PlaylistFilter) => ({ day, matches, filter });

  test("today, or the day; one match or many", () => {
    expect(newerSessionText(newer(TODAY, 3, "duel"), TODAY)).toBe("A newer session (today, 3 matches) is under Duel (1v1)");
    expect(newerSessionText(newer("2026-11-27", 1, "duel"), TODAY)).toBe(`A newer session (${dayLabel("2026-11-27")}, 1 match) is under Duel (1v1)`);
  });

  test("names the pick as the dropdown will", () => {
    const under = (filter: PlaylistFilter) => newerSessionText(newer(TODAY, 2, filter), TODAY).split(" is under ")[1];
    expect(under("extra")).toBe("Extra modes");
    expect(under({ playlist: 27 })).toBe("Ranked Hoops");
    expect(under("private")).toBe("Private matches");
    expect(under("classic")).toBe("Classic (2v2, 3v3)");
  });
});

describe("Extra modes notes", () => {
  const shown = (...ids: (number | null)[]) => ids.map((playlistId) => ({ playlistId }));

  test("mixed modes: under extra with two or more modes, named in the shown order", () => {
    expect(mixedModesNote("extra", shown(17, 18))).toBe("Mixed modes: Hoops, Rumble");
    expect(mixedModesNote("extra", shown(4, 27, 17, 63))).toBe("Mixed modes: Casual Quads, Hoops, Heatseeker");
  });

  test("no mixed-modes note for one mode, ranked and casual of it included, or outside extra", () => {
    expect(mixedModesNote("extra", shown(27, 17))).toBeNull();
    expect(mixedModesNote("extra", shown(18))).toBeNull();
    expect(mixedModesNote("extra", shown())).toBeNull();
    expect(mixedModesNote("classic", shown(11, 13))).toBeNull();
    expect(mixedModesNote({ playlist: 17 }, shown(17))).toBeNull();
  });

  test("contribution: under extra when a shown mode other than Casual Quads has no team breakdown", () => {
    expect(contributionNote("extra", shown(4, 17))).toBe("Quads only (other modes have no team breakdown)");
    expect(contributionNote("extra", shown(4))).toBeNull();
    expect(contributionNote("classic", shown(11, 13))).toBeNull();
  });
});

describe("notInViewFix", () => {
  const SAM = "Epic|sam|0";
  const sam = { friends: [SAM] } as const;
  const DOUBLES = 11; // Ranked Doubles, a classic playlist
  const LTM = 38;
  const match = (playlistId: number | null, friends: string[] = [], played = true) => ({ playlistId, friends, played });

  test("a spectated match gets no link: the session's list never holds it", () => {
    expect(notInViewFix(match(DOUBLES, [], false), "duel", sam)).toBeNull();
  });

  test("a hidden match the teammate filter leaves out: drop the teammate filter, keep the playlist pick", () => {
    expect(notInViewFix(match(LTM), "classic", sam)).toEqual({ kind: "teammate", filter: "classic", teammate: "anyone", label: "Show it with no teammate filter" });
  });

  test("the playlist pick holds it, the teammate filter doesn't: drop the teammate filter", () => {
    expect(notInViewFix(match(DOUBLES), "classic", sam)).toEqual({ kind: "teammate", filter: "classic", teammate: "anyone", label: "Show it with no teammate filter" });
  });

  test("the teammate filter holds it, the playlist pick doesn't: open its own playlist, same teammate", () => {
    expect(notInViewFix(match(DOUBLES, [SAM]), "duel", sam)).toEqual({ kind: "filter", filter: { playlist: DOUBLES }, teammate: sam, label: "Show it under Ranked Doubles" });
    expect(notInViewFix(match(6), "classic", "anyone")).toEqual({ kind: "filter", filter: "private", teammate: "anyone", label: "Show it under Private matches" });
  });

  test("neither holds it: its own playlist with anyone", () => {
    expect(notInViewFix(match(DOUBLES), "duel", sam)).toEqual({ kind: "both", filter: { playlist: DOUBLES }, teammate: "anyone", label: "Show it with no filters" });
  });

  test("no link when both hold it, or a hidden match the teammate filter holds", () => {
    expect(notInViewFix(match(DOUBLES, [SAM]), "classic", sam)).toBeNull();
    expect(notInViewFix(match(LTM, [SAM]), "classic", sam)).toBeNull();
    expect(notInViewFix(match(LTM), "classic", "anyone")).toBeNull();
  });
});
