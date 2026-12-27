import { describe, expect, test } from "vitest";
import { picksFilter } from "../../shared/playlist-filter";
import { CLASSIC, CLASSIC_CASUAL, CLASSIC_RANKED } from "../../shared/testing";
import type { Season } from "../../shared/periods";
import type { TrendStats } from "../../shared/trends";
import { pillTone } from "./tiers";
import { agg } from "./test-aggregate";
import {
  comparedText,
  metricJudged,
  metricNote,
  metricValue,
  mixNote,
  parseTrends,
  patchTrends,
  periodTitle,
  quickPicks,
  rangeText,
  sparkPath,
  specEqual,
  stepTarget,
  stripYear,
  trendsPath,
  yearStrip,
  type TrendsState,
} from "./trends";

const seasons: Season[] = [
  { id: 1, name: "S22", startDate: "2026-03-11" },
  { id: 2, name: "S23", startDate: "2026-06-09" },
  { id: 3, name: "S24", startDate: "2026-09-23" },
];
const TODAY = "2026-10-27"; // a Tuesday

const parse = (q: string) => parseTrends(new URLSearchParams(q), CLASSIC_RANKED);

describe("the URL", () => {
  test("left out: last 30 days, the page default filter, win %, the strip on the period's year", () => {
    expect(parse("")).toEqual({ state: { spec: { kind: "last30" }, filter: CLASSIC_RANKED, teammate: "anyone", metric: "win", year: null, x: "auto" }, bad: [] });
  });

  test("a week is stored as its Monday and a month as its 1st", () => {
    expect(parse("kind=week&day=2026-10-29").state.spec).toEqual({ kind: "week", day: "2026-10-26" });
    expect(parse("kind=month&day=2026-10-29").state.spec).toEqual({ kind: "month", day: "2026-10-01" });
    expect(parse("kind=season&season=2").state.spec).toEqual({ kind: "season", id: 2 });
  });

  test("bad values fall back to the default, each named once", () => {
    const { state, bad } = parse("kind=year&day=2026-01-01&filter=nope&with=nobody&metric=boost&year=26&x=time");
    expect(state).toEqual({ spec: { kind: "last30" }, filter: CLASSIC_RANKED, teammate: "anyone", metric: "win", year: null, x: "auto" });
    expect(bad).toEqual(["kind", "filter", "with", "metric", "year", "x"]);
    expect(parse("kind=week&day=2026-02-30").bad).toEqual(["kind"]);
    expect(parse("x=auto").bad).toEqual([]);
  });

  test("a hidden playlist is a bad filter: the default stands in", () => {
    const { state, bad } = parse("filter=65");
    expect(state.filter).toBe(CLASSIC_RANKED);
    expect(bad).toEqual(["filter"]);
  });

  test("everything isn't a Trends filter: the default stands in, named as bad", () => {
    const { state, bad } = parse("filter=everything");
    expect(state.filter).toBe(CLASSIC_RANKED);
    expect(bad).toEqual(["filter"]);
  });

  test("round trip, defaults left out", () => {
    const state: TrendsState = { spec: { kind: "week", day: "2026-10-26" }, filter: picksFilter(["13"]), teammate: { friends: ["Epic|sam|0"] }, metric: "saves", year: 2025, x: "match" };
    expect(trendsPath(state)).toBe("/trends?kind=week&day=2026-10-26&filter=13&with=Epic%7Csam%7C0&metric=saves&year=2025&x=match");
    expect(parse(trendsPath(state).slice("/trends?".length)).state).toEqual(state);
    expect(parse("with=solo").state.teammate).toBe("solo");
    expect(trendsPath({ spec: { kind: "last30" }, filter: CLASSIC_RANKED, teammate: "anyone", metric: "win", year: null, x: "auto" })).toBe("/trends?filter=11%2C13");
    expect(trendsPath({ spec: { kind: "season", id: 3 }, filter: CLASSIC, teammate: "anyone", metric: "win", year: null, x: "date" })).toBe("/trends?kind=season&season=3&filter=2%2C11%2C3%2C13&x=date");
  });

  test("a teammate change puts the x axis back on auto too", () => {
    const state: TrendsState = { spec: { kind: "last30" }, filter: CLASSIC_RANKED, teammate: "anyone", metric: "win", year: 2025, x: "date" };
    expect(patchTrends(state, { teammate: "solo" })).toMatchObject({ teammate: "solo", x: "auto" });
  });

  test("a period or filter change puts the x axis back on auto; a metric or year change keeps it", () => {
    const state: TrendsState = { spec: { kind: "last30" }, filter: CLASSIC_RANKED, teammate: "anyone", metric: "win", year: 2025, x: "date" };
    expect(patchTrends(state, { spec: { kind: "all" }, year: null })).toMatchObject({ spec: { kind: "all" }, year: null, x: "auto" });
    expect(patchTrends(state, { filter: CLASSIC_CASUAL }).x).toBe("auto");
    expect(patchTrends(state, { metric: "saves" })).toEqual({ ...state, metric: "saves" });
    expect(patchTrends(state, { year: 2026 }).x).toBe("date");
    expect(patchTrends({ ...state, x: "auto" }, { x: "match" }).x).toBe("match");
  });
});

describe("quick picks", () => {
  test("this week and last week from today; each pick pressed only on its own period", () => {
    const picks = quickPicks(TODAY);
    expect(picks.map((p) => p.label)).toEqual(["Last 7 days", "Last 30 days", "This week", "Last week", "This year", "All time"]);
    expect(picks[2]?.spec).toEqual({ kind: "week", day: "2026-10-26" });
    expect(picks[3]?.spec).toEqual({ kind: "week", day: "2026-10-19" });
    expect(picks.map((p) => specEqual(p.spec, { kind: "week", day: "2026-10-19" }))).toEqual([false, false, false, true, false, false]);
  });

  test("02:00 on a Monday is still the week before", () => {
    // dayOf(Monday 02:00) is the Sunday, so This week is the week before.
    expect(quickPicks("2026-10-25")[2]?.spec).toEqual({ kind: "week", day: "2026-10-19" });
  });
});

describe("stepping", () => {
  const bounds = { seasons, firstDay: "2026-08-14", today: TODAY };

  test("weeks and months step until the first played day and today", () => {
    expect(stepTarget({ kind: "week", day: "2026-10-26" }, 1, bounds)).toBeNull();
    expect(stepTarget({ kind: "week", day: "2026-10-19" }, 1, bounds)).toEqual({ kind: "week", day: "2026-10-26" });
    expect(stepTarget({ kind: "week", day: "2026-08-17" }, -1, bounds)).toEqual({ kind: "week", day: "2026-08-10" });
    expect(stepTarget({ kind: "week", day: "2026-08-10" }, -1, bounds)).toBeNull();
    expect(stepTarget({ kind: "month", day: "2026-08-01" }, -1, bounds)).toBeNull();
    expect(stepTarget({ kind: "month", day: "2026-10-01" }, 1, bounds)).toBeNull();
    expect(stepTarget({ kind: "month", day: "2026-09-01" }, 1, bounds)).toEqual({ kind: "month", day: "2026-10-01" });
  });

  test("seasons follow the table; other kinds don't step", () => {
    expect(stepTarget({ kind: "season", id: 1 }, -1, bounds)).toBeNull();
    expect(stepTarget({ kind: "season", id: 2 }, -1, bounds)).toEqual({ kind: "season", id: 1 });
    expect(stepTarget({ kind: "season", id: 3 }, 1, bounds)).toBeNull();
    expect(stepTarget({ kind: "last7" }, -1, bounds)).toBeNull();
  });

  test("without a played match nothing steps back", () => {
    expect(stepTarget({ kind: "month", day: "2026-10-01" }, -1, { ...bounds, firstDay: null })).toBeNull();
  });
});

describe("the header text", () => {
  const ctx = { today: TODAY, seasons, locale: "en-GB" };

  test("titles", () => {
    expect(periodTitle({ kind: "last7" }, ctx)).toBe("Last 7 days");
    expect(periodTitle({ kind: "week", day: "2026-10-26" }, ctx)).toBe("This week");
    expect(periodTitle({ kind: "week", day: "2026-10-19" }, ctx)).toBe("Last week");
    expect(periodTitle({ kind: "week", day: "2026-10-12" }, ctx)).toBe("Week of Mon 12 Oct");
    expect(periodTitle({ kind: "month", day: "2026-09-01" }, ctx)).toBe("September 2026");
    expect(periodTitle({ kind: "season", id: 3 }, ctx)).toBe("Season 24");
    expect(periodTitle({ kind: "season", id: 99 }, ctx)).toBe("Season");
    expect(periodTitle({ kind: "all" }, ctx)).toBe("All time");
  });

  test("a range's days, with the year only when it isn't this one", () => {
    expect(rangeText({ from: "2026-10-19", last: "2026-10-25" }, ctx)).toBe("Mon 19 Oct – Sun 25 Oct");
    expect(rangeText({ from: "2025-12-29", last: "2026-01-04" }, ctx)).toBe("Mon 29 Dec 2025 – Sun 4 Jan 2026");
    expect(rangeText({ from: "2025-03-03", last: "2025-03-09" }, ctx)).toBe("Mon 3 Mar – Sun 9 Mar 2025");
  });

  test("compared with, or nothing earlier, or an empty previous period", () => {
    expect(comparedText({ kind: "week", day: "2026-10-26" }, { hasPrevious: true, previousMatches: 3 }, ctx)).toBe("compared with last week");
    expect(comparedText({ kind: "week", day: "2026-10-19" }, { hasPrevious: true, previousMatches: 0 }, ctx)).toBe("the week before had no matches here");
    expect(comparedText({ kind: "last7" }, { hasPrevious: true, previousMatches: 1 }, ctx)).toBe("compared with the 7 days before");
    expect(comparedText({ kind: "month", day: "2026-10-01" }, { hasPrevious: true, previousMatches: 1 }, ctx)).toBe("compared with September 2026");
    expect(comparedText({ kind: "season", id: 3 }, { hasPrevious: true, previousMatches: 1 }, ctx)).toBe("compared with Season 23");
    expect(comparedText({ kind: "this_year" }, { hasPrevious: false, previousMatches: 0 }, ctx)).toBe("nothing earlier");
  });
});

const stats = (s: Partial<Omit<TrendStats, "perGame">> & { perGame?: Partial<TrendStats["perGame"]> }): TrendStats => ({
  matches: 5,
  wins: 3,
  losses: 2,
  winPct: 0.6,
  shootingPct: 0.25,
  demoNet: null,
  demosTakenMatches: 5,
  ...s,
  perGame: { goals: 1, assists: 0.5, saves: 2, shots: 4, demos: 1, demosTaken: 1, ...s.perGame },
});

describe("tiles", () => {
  test("values: rates in whole percent, per game to 2 decimals", () => {
    expect(metricValue("win", stats({}))).toBe("60%");
    expect(metricValue("shooting", stats({}))).toBe("25%");
    expect(metricValue("goals", stats({ perGame: { goals: 1.256 } }))).toBe("1.26");
    expect(metricValue("saves", stats({ matches: 0, perGame: { saves: null } }))).toBe("–");
  });

  test("demos taken not measured: no value", () => {
    expect(metricValue("demosTaken", stats({ perGame: { demosTaken: null } }))).toBe("–");
  });

  test("the demos tile's note is the signed net; no other tile has one", () => {
    expect(metricNote("demos", stats({ demoNet: 0.4 }))).toBe("+0.4 net");
    expect(metricNote("demos", stats({ demoNet: -1.25 }))).toBe("−1.25 net");
    expect(metricNote("demos", stats({ demoNet: null }))).toBeNull();
    expect(metricNote("goals", stats({ demoNet: 0.4 }))).toBeNull();
  });

  test("the sparkline skips empty buckets rather than plotting 0", () => {
    const empty = stats({ matches: 0, winPct: null });
    expect(sparkPath("win", [stats({ winPct: 0.5 }), empty, stats({ winPct: 1 })])).toBe("M0.0 22.0L100.0 2.0");
    expect(sparkPath("win", [stats({}), empty])).toBeNull();
  });

  test("the sparkline's scale spans at least 20 pts for a rate, ±20% of the mean per game, centred", () => {
    expect(sparkPath("win", [stats({ winPct: 0.5 }), stats({ winPct: 0.55 })])).toBe("M0.0 14.5L100.0 9.5");
    expect(sparkPath("goals", [stats({ perGame: { goals: 1 } }), stats({ perGame: { goals: 1.1 } })])).toBe("M0.0 14.4L100.0 9.6");
    // Wider than the minimum: fitted to the data, as before.
    expect(sparkPath("goals", [stats({ perGame: { goals: 1 } }), stats({ perGame: { goals: 2 } })])).toBe("M0.0 22.0L100.0 2.0");
  });

  test("a flat sparkline sits in the middle, all-zero too", () => {
    expect(sparkPath("win", [stats({ winPct: 0.5 }), stats({ winPct: 0.5 })])).toBe("M0.0 12.0L100.0 12.0");
    expect(sparkPath("goals", [stats({ perGame: { goals: 0 } }), stats({ perGame: { goals: 0 } })])).toBe("M0.0 12.0L100.0 12.0");
    expect(sparkPath("goals", [stats({ perGame: { goals: 1.5 } }), stats({ perGame: { goals: 1.5 } })])).toBe("M0.0 12.0L100.0 12.0");
  });
});

describe("the year strip", () => {
  test("its year: the one asked for, else the period's last day's, never past today's", () => {
    expect(stripYear(2024, "2026-10-31", "2026-10-27")).toBe(2024);
    expect(stripYear(null, "2026-09-30", "2026-10-27")).toBe(2026);
    expect(stripYear(null, "2027-01-03", "2026-12-29")).toBe(2026);
  });

  const strip = (over: Partial<Parameters<typeof yearStrip>[0]> = {}) =>
    yearStrip({ year: 2026, today: TODAY, seasons, spec: { kind: "month", day: "2026-09-01" }, selected: { from: "2026-09-01", to: "2026-10-01" }, days: [], locale: "en-GB", ...over });

  test("a disabled band before the first season, then each season clipped to the year", () => {
    const { seasons: bands } = strip();
    expect(bands.map((b) => [b.label, b.id, b.disabled])).toEqual([
      ["Before S22", null, true],
      ["S22", 1, false],
      ["S23", 2, false],
      ["S24", 3, false],
    ]);
    expect(bands[0]?.left).toBe(0);
    expect((bands.at(-1)?.left ?? 0) + (bands.at(-1)?.width ?? 0)).toBeCloseTo(100);
    // A year before the first season is one disabled band.
    expect(strip({ year: 2025 }).seasons.map((b) => b.label)).toEqual(["Before S22"]);
  });

  test("twelve months, the future ones disabled, the selected one pressed", () => {
    const { months } = strip();
    expect(months).toHaveLength(12);
    expect(months.filter((m) => m.disabled).map((m) => m.label)).toEqual(["Nov", "Dec"]);
    expect(months.filter((m) => m.pressed).map((m) => m.day)).toEqual(["2026-09-01"]);
    expect(months[0]?.left).toBe(0);
  });

  test("day ticks by match count, the selection shaded, today marked only in its year", () => {
    const s = strip({ days: [{ day: "2026-07-02", matches: 1 }, { day: "2026-07-03", matches: 20 }] });
    expect(s.ticks.map((t) => t.height)).toEqual([6, 22]);
    expect(s.selected?.left).toBeCloseTo((100 * 243) / 365);
    expect(s.selected?.width).toBeCloseTo((100 * 30) / 365);
    expect(s.today).toBeCloseTo((100 * 300) / 365);
    expect(strip({ year: 2025 }).today).toBeNull();
    expect(strip({ year: 2025 }).selected).toBeNull();
  });
});

describe("metricJudged: each tile against the previous period on the noise tiers", () => {
  const prev = agg({ matches: 40, wins: 20, losses: 20, winPct: 0.5, totals: { goals: 30, assists: 10, saves: 40, shots: 100, demos: 20, score: 16000 }, perGame: { goals: 0.75, assists: 0.25, saves: 1, shots: 2.5, demos: 0.5, score: 400 } });

  test("win %: decided matches, the two-proportion z, named against the previous period", () => {
    expect(metricJudged("win", agg({ matches: 12, wins: 12, losses: 0, winPct: 1 }), prev)).toMatchObject({ tier: "higher", n: 12, avg: 0.5, against: "previous period" });
    expect(metricJudged("win", agg({ matches: 12, wins: 7, losses: 5 }), prev)).toMatchObject({ tier: "usual" });
  });

  test("2–1 against 1–2 is too few, not ▲ 33 pts", () => {
    expect(metricJudged("win", agg({ matches: 3, wins: 2, losses: 1 }), agg({ matches: 3, wins: 1, losses: 2 }))).toMatchObject({ tier: "few", few: "n", n: 3 });
  });

  test("shooting %: n = shots", () => {
    expect(metricJudged("shooting", agg({ matches: 10, totals: { goals: 3, assists: 0, saves: 0, shots: 12, demos: 0, score: 0 } }), prev)).toMatchObject({ tier: "usual", unit: "shot", n: 12 });
  });

  test("per game: the two-sample z, with 5 in the period and 10 in the previous period", () => {
    const busy = agg({ matches: 20, perGame: { goals: 2, assists: 0.25, saves: 1, shots: 2.5, demos: 0.5, score: 400 } });
    expect(metricJudged("goals", busy, prev)).toMatchObject({ tier: "higher", n: 20, rate: false, against: "previous period" });
    expect(metricJudged("goals", agg({ matches: 4 }), prev)).toMatchObject({ tier: "few", few: "n", n: 4 });
    expect(metricJudged("goals", busy, agg({ matches: 9 }))).toMatchObject({ tier: "few", few: "baseline" });
  });

  test("demos taken: over its own matches, and a rise colours as bad", () => {
    const taken = (matches: number, perGame: number) => ({ matches, total: matches * perGame, perGame, netPerGame: 0, sd: 0.5 });
    expect(metricJudged("demosTaken", agg({ matches: 20, demosTaken: taken(3, 2) }), agg({ matches: 40, demosTaken: taken(40, 1) }))).toMatchObject({ tier: "few", few: "n", n: 3 });
    expect(metricJudged("demosTaken", agg({ matches: 20, demosTaken: taken(20, 2) }), agg({ matches: 40, demosTaken: taken(9, 1) }))).toMatchObject({ tier: "few", few: "baseline" });
    const up = metricJudged("demosTaken", agg({ matches: 20, demosTaken: taken(20, 2) }), agg({ matches: 40, demosTaken: taken(40, 1) }));
    expect(up).toMatchObject({ tier: "higher", lowerIsBetter: true });
    expect(up && pillTone(up)).toBe("down");
  });

  test("no tier with nothing earlier, an empty previous period, or nothing measured now", () => {
    const cur = agg({ matches: 12, wins: 12, losses: 0 });
    expect(metricJudged("win", cur, null)).toBeNull();
    expect(metricJudged("win", cur, agg({ matches: 0, wins: null, losses: null }))).toBeNull();
    expect(metricJudged("goals", agg({ matches: 0, perGame: { goals: null, assists: null, saves: null, shots: null, demos: null, score: null } }), prev)).toBeNull();
    expect(metricJudged("demosTaken", agg({ matches: 12 }), prev)).toBeNull();
  });
});

describe("mixNote", () => {
  test("names what's mixed; none for one kind and size", () => {
    expect(mixNote([13, 11])).toBe("Mixing 2v2 and 3v3: per-game numbers move with how much of each you played, so trends are less accurate.");
    expect(mixNote([6, 11, 13])).toMatch(/^Mixing 2v2, 3v3 and private matches: /);
    expect(mixNote([2, 11])).toBeNull();
    expect(mixNote([])).toBeNull();
  });
});
