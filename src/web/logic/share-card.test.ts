import { describe, expect, test } from "vitest";
import { picksFilter } from "../../shared/playlist-filter";
import { CLASSIC, CLASSIC_RANKED, DUELS, EXTRA_MODES } from "../../shared/testing";
import { BASELINE_MIN_N } from "../../shared/constants";
import type { AggregateWire } from "../../shared/schemas/responses";
import { clock, dayLabel } from "./format";
import { formLine, seasonFilename, shareCard, shareFilename, shareTeammate, type ShareCardInput } from "./share-card";

const agg = (over: Partial<AggregateWire>): AggregateWire => ({
  matches: 4, wins: 3, losses: 1, noResult: 0, winPct: 0.75, leftEarly: 0, mvps: 2,
  totals: { goals: 4, assists: 1, saves: 3, shots: 10, demos: 2, score: 1600 },
  perGame: { goals: 1, assists: 0.25, saves: 0.75, shots: 2.5, demos: 0.5, score: 400 },
  sd: { goals: 1, assists: 0.5, saves: 1, shots: 1.5, demos: 0.5, score: 150 },
  shootingPct: 0.4, bestWinStreak: 3, bestLossStreak: 1, endedOn: { result: "win", length: 2 },
  extrasMatches: 0, hardestShotKmh: null, fastestGoalKmh: null, woodworkHits: null, aerialTouches: null, boostAvg: null, supersonicShare: null, emptyBoostShare: null, demosTaken: null,
  statfeed: {},
  ...over,
});
const noBaseline = agg({ matches: 0 });
const START = new Date(2026, 9, 27, 20, 10).getTime();
const input = (over: { aggregate?: Partial<AggregateWire>; baseline?: AggregateWire; comparison?: ShareCardInput["detail"]["comparison"]; current?: boolean } & Partial<Omit<ShareCardInput, "detail">> = {}): ShareCardInput => ({
  detail: { day: "2026-10-27", startedAt: START, endedAt: START + 155 * 60_000, current: over.current ?? false, aggregate: agg(over.aggregate ?? {}), comparison: over.comparison ?? [{ group: "2v2", session: agg(over.aggregate ?? {}), baseline: over.baseline ?? noBaseline }] },
  summary: over.summary ?? { wins: 3, losses: 1, results: ["win", "win", "loss", "win"] },
  filter: over.filter ?? CLASSIC,
  name: over.name === undefined ? "Ridd" : over.name,
  mood: over.mood === undefined ? "Tonight you were the ball's favorite." : over.mood,
  units: over.units ?? { clock: "24h", speed: "kmh" },
  teammate: over.teammate ?? "anyone",
});
const tiles = (i: ShareCardInput) => shareCard(i).tiles.map((t) => [t.label, t.value, t.sub]);

describe("formLine", () => {
  test("running wins minus losses from 0; no result keeps the level and is hollow", () => {
    // 100×50: x = 7 + 21.5i; levels 0,1,2,1,1 over −1..2, so y = 7 + (2 − level) × 12.
    const f = formLine(["win", "win", "loss", null], 100, 50);
    expect(f.points).toEqual([{ x: 7, y: 31 }, { x: 28.5, y: 19 }, { x: 50, y: 7 }, { x: 71.5, y: 19 }, { x: 93, y: 19 }]);
    expect(f.dots.map((d) => [d.x, d.y, d.kind])).toEqual([[28.5, 19, "win"], [50, 7, "win"], [71.5, 19, "loss"], [93, 19, "none"]]);
    expect(f.zeroY).toBe(31);
  });

  test("the range is at least −1..1, so one win sits a third of the way down, not on the edge", () => {
    // levels 0,1 over −1..1 in 50px: y = 7 + (1 − level) × 18.
    const f = formLine(["win"], 100, 50);
    expect(f.points.map((p) => p.y)).toEqual([25, 7]);
    expect(f.zeroY).toBe(25);
  });

  test("the dot radius follows the step between matches, held between 1.6 and 3.6", () => {
    const r = (n: number) => formLine(Array<"win">(n).fill("win"), 316, 48).dots[0]?.r;
    expect(r(1)).toBe(3.6);
    expect(r(10)).toBe(3.6);
    expect(r(48)).toBeCloseTo((302 / 48) * 0.35, 6);
    expect(r(200)).toBe(1.6);
  });
});

describe("shareCard tiles", () => {
  test("seven fixed tiles in order, shots with its scored share", () => {
    expect(tiles(input())).toEqual([
      ["Best win streak", "3", null],
      ["Goals", "4", null],
      ["Assists", "1", null],
      ["Saves", "3", null],
      ["Shots", "10", "40% scored"],
      ["MVPs", "2", null],
      ["Demos", "2", null],
    ]);
  });

  test("a winless night's best win streak is 0; no shooting share leaves the shots tile bare", () => {
    const t = tiles(input({ aggregate: { bestWinStreak: 0, shootingPct: null } }));
    expect(t[0]).toEqual(["Best win streak", "0", null]);
    expect(t[4]).toEqual(["Shots", "10", null]);
  });

  test("a fixed stat that is null shows a dash and is listed, so the grid holds", () => {
    const card = shareCard(input({ aggregate: { mvps: null, bestWinStreak: null, totals: { goals: 4, assists: 1, saves: 3, shots: 10, demos: null, score: 1600 } } }));
    expect(card.tiles.map((t) => t.value)).toEqual(["–", "4", "1", "3", "10", "–", "–"]);
    expect(card.nullStats).toEqual(["streak", "mvps", "demos"]);
    expect(shareCard(input()).nullStats).toEqual([]);
  });

  test("the 8th tile is the first of aerial goals, crossbar hits, aerial touches, epic saves that happened", () => {
    const eighth = (a: Partial<AggregateWire>) => tiles(input({ aggregate: a }))[7] ?? null;
    const all = { statfeed: { AerialGoal: 2, EpicSave: 1 }, woodworkHits: 3, aerialTouches: 9 };
    expect(eighth(all)).toEqual(["Aerial goal awards", "2", null]);
    expect(eighth({ ...all, statfeed: { EpicSave: 1 } })).toEqual(["Crossbar hits", "3", null]);
    expect(eighth({ ...all, statfeed: { AerialGoal: 0, EpicSave: 1 }, woodworkHits: 0 })).toEqual(["Aerial touches", "9", null]);
    expect(eighth({ ...all, statfeed: { EpicSave: 1 }, woodworkHits: null, aerialTouches: null })).toEqual(["Epic saves", "1", null]);
    expect(eighth({ statfeed: { EpicSave: 0 }, woodworkHits: 0, aerialTouches: 0 })).toBeNull();
    expect(tiles(input())).toHaveLength(7);
  });
});

describe("shareCard stood out", () => {
  // Saves are steady in the baseline (SD 0.1), so the session's 0.75 against 0.5 over 12 matches is past the bar.
  const steady = { ...agg({}).sd, saves: 0.1 };
  const base = agg({ matches: BASELINE_MIN_N, perGame: { goals: 1, assists: 0.25, saves: 0.5, shots: 2.5, demos: 0.5, score: 400 }, sd: steady });
  const session = { matches: 12 };

  test("the stat past the noise bar, in words", () => {
    expect(shareCard(input({ baseline: base, aggregate: session })).stood).toEqual({ label: "Saves", text: "0.75 per game, 50% above 30-day avg", dir: "up" });
    const low = agg({ matches: BASELINE_MIN_N, perGame: { goals: 1, assists: 0.25, saves: 1.5, shots: 2.5, demos: 0.5, score: 400 }, sd: { ...steady, saves: 0.3 } });
    expect(shareCard(input({ baseline: low, aggregate: session })).stood).toEqual({ label: "Saves", text: "0.75 per game, 50% below 30-day avg", dir: "down" });
  });

  test("a session partly compared still headlines what stood out from 75% of its matches compared; below that, the hardest shot", () => {
    // 12 matches at 2v2 are compared; the 3v3 ones have too few before them.
    const stood = (left: number) => {
      const comparison = [{ group: "2v2", session: agg(session), baseline: base }, { group: "3v3", session: agg({ matches: left }), baseline: agg({ matches: 4 }) }];
      return shareCard(input({ comparison, aggregate: { matches: 12 + left, hardestShotKmh: 134.24 } })).stood;
    };
    expect(stood(4)).toEqual({ label: "Saves", text: "0.75 per game, 50% above 30-day avg", dir: "up" });
    expect(stood(5)).toEqual({ label: "Hardest shot", text: "134 km/h", dir: null });
  });

  test("a big move within the everyday swing doesn't headline: the hardest shot does", () => {
    const noisy = { ...base, sd: { ...steady, saves: 1 } };
    expect(shareCard(input({ baseline: noisy, aggregate: { ...session, hardestShotKmh: 134.24 } })).stood).toEqual({ label: "Hardest shot", text: "134 km/h", dir: null });
  });

  test("a session under 5 matches headlines nothing that stood out", () => {
    expect(shareCard(input({ baseline: base, aggregate: { matches: 4, hardestShotKmh: 134.24 } })).stood).toEqual({ label: "Hardest shot", text: "134 km/h", dir: null });
  });

  test("demos taken never headlines the card, even as the clearest: the next stat that stood out does", () => {
    const taken = (matches: number, perGame: number) => ({ matches, total: matches * perGame, perGame, netPerGame: 0, sd: 0.2 });
    const stood = shareCard(input({ baseline: { ...base, demosTaken: taken(BASELINE_MIN_N, 1) }, aggregate: { ...session, demosTaken: taken(12, 2) } })).stood;
    expect(stood).toEqual({ label: "Saves", text: "0.75 per game, 50% above 30-day avg", dir: "up" });
  });

  test("a baseline under BASELINE_MIN_N matches compares nothing: the hardest shot, though saves would stand out", () => {
    const thin = { ...base, matches: BASELINE_MIN_N - 1 };
    expect(shareCard(input({ baseline: thin, aggregate: { hardestShotKmh: 134.24 } })).stood).toEqual({ label: "Hardest shot", text: "134 km/h", dir: null });
  });

  test("with nothing that stood out, or no baseline, the hardest shot; with neither, none", () => {
    expect(shareCard(input({ aggregate: { hardestShotKmh: 134.24 } })).stood).toEqual({ label: "Hardest shot", text: "134 km/h", dir: null });
    expect(shareCard(input({ baseline: agg({ matches: BASELINE_MIN_N }), aggregate: { hardestShotKmh: 98.46 } })).stood).toEqual({ label: "Hardest shot", text: "98.46 km/h", dir: null });
    expect(shareCard(input()).stood).toBeNull();
    expect(shareCard(input({ baseline: agg({ matches: BASELINE_MIN_N }), aggregate: { hardestShotKmh: 100 }, units: { clock: "24h", speed: "mph" } })).stood).toEqual({ label: "Hardest shot", text: "62.14 mph", dir: null });
  });
});

describe("shareCard header and record", () => {
  test("the record from the summary, win % whole, and a smaller record past four digits", () => {
    const c = shareCard(input());
    expect([c.wins, c.losses, c.winPct, c.smallRecord]).toEqual([3, 1, 75, false]);
    expect(shareCard(input({ summary: { wins: 26, losses: 22, results: [] } })).smallRecord).toBe(false);
    expect(shareCard(input({ summary: { wins: 126, losses: 22, results: [] } })).smallRecord).toBe(true);
    expect(shareCard(input({ aggregate: { winPct: null } })).winPct).toBeNull();
  });

  test("when it was and how long; a live session says so far", () => {
    expect(shareCard(input()).when).toBe(`${dayLabel("2026-10-27")} · ${clock(START, "24h")} · 2 h 35 min`);
    expect(shareCard(input({ units: { clock: "12h", speed: "kmh" } })).when).toBe(`${dayLabel("2026-10-27")} · ${clock(START, "12h")} · 2 h 35 min`);
    const live = shareCard(input({ current: true }));
    expect([live.when, live.live]).toEqual([`${dayLabel("2026-10-27")} · ${clock(START, "24h")} · 2 h 35 min so far`, true]);
  });

  test("the filter's label, the name and the mood pass through; a missing name or mood stays null", () => {
    const c = shareCard(input({ filter: picksFilter(["11"]) }));
    expect([c.label, c.name, c.mood]).toEqual(["Ranked 2v2", "Ridd", "Tonight you were the ball's favorite."]);
    expect(shareCard(input({ filter: CLASSIC_RANKED })).label).toBe("Ranked 2v2 + Ranked 3v3");
    const bare = shareCard(input({ name: null, mood: null }));
    expect([bare.label, bare.name, bare.mood]).toEqual(["Casual 2v2 + 3 more", null, null]);
  });

  test("the label adds the teammate filter after the playlist", () => {
    expect(shareCard(input({ filter: picksFilter(["11"]), teammate: { name: "Sam" } })).label).toBe("Ranked 2v2 · with Sam");
    expect(shareCard(input({ teammate: { name: "Sam" } })).label).toBe("Casual 2v2 + 3 more · with Sam");
    expect(shareCard(input({ filter: CLASSIC_RANKED, teammate: "solo" })).label).toBe("Ranked 2v2 + Ranked 3v3 · Soloqueue");
  });

  test("Classic, the pages' default, is named on the card and in the file like any slice", () => {
    expect(shareCard(input({ filter: CLASSIC })).label).toBe("Casual 2v2 + 3 more");
    expect(shareFilename({ startedAt: new Date(2026, 9, 7, 9, 5).getTime() }, CLASSIC)).toBe("rl-session-2026-10-07-0905-casual-2v2-3-more.png");
  });
});

describe("shareFilename", () => {
  test("local start time and the filter's value as a slug", () => {
    const at = { startedAt: new Date(2026, 9, 7, 9, 5).getTime() };
    expect(shareFilename(at, CLASSIC_RANKED)).toBe("rl-session-2026-10-07-0905-ranked-2v2-ranked-3v3.png");
    expect(shareFilename(at, EXTRA_MODES)).toBe("rl-session-2026-10-07-0905-extra-modes.png");
    expect(shareFilename({ startedAt: START }, picksFilter(["11"]))).toBe("rl-session-2026-10-27-2010-ranked-2v2.png");
  });

  test("the teammate filter adds -with-<name> or -solo; a name with no ASCII letters is -with-friend", () => {
    const at = { startedAt: new Date(2026, 9, 7, 9, 5).getTime() };
    expect(shareFilename(at, CLASSIC_RANKED, { name: "Sam the Man!" })).toBe("rl-session-2026-10-07-0905-ranked-2v2-ranked-3v3-with-sam-the-man.png");
    expect(shareFilename(at, CLASSIC, "solo")).toBe("rl-session-2026-10-07-0905-casual-2v2-3-more-solo.png");
    expect(shareFilename(at, DUELS, { name: "ゆき" })).toBe("rl-session-2026-10-07-0905-casual-1v1-2-more-with-friend.png");
  });
});

describe("seasonFilename", () => {
  test("the season's slug, or a plain name when it slugs to nothing", () => {
    expect(seasonFilename("S24")).toBe("rl-season-s24.png");
    expect(seasonFilename("Season 24!")).toBe("rl-season-season-24.png");
    expect(seasonFilename("シーズン")).toBe("rl-season-recap.png");
  });
});

describe("shareTeammate", () => {
  const present = [{ id: "Epic|alex|0", name: "Alex" }, { id: "Epic|kim|0", name: "Kim" }, { id: "Epic|sam|0", name: "Sam" }];
  test("names every filtered friend, in the filter's order, joined with +", () => {
    expect(shareTeammate(present, { friends: ["Epic|sam|0"] })).toEqual({ name: "Sam" });
    expect(shareTeammate(present, { friends: ["Epic|alex|0", "Epic|sam|0"] })).toEqual({ name: "Alex + Sam" });
    expect(shareTeammate(present, "solo")).toBe("solo");
    expect(shareTeammate(present, "anyone")).toBe("anyone");
  });
});
