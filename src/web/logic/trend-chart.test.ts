import { describe, expect, test } from "vitest";
import { dayStart, shiftDay, type Season } from "../../shared/periods";
import type { PeriodView } from "../../shared/schemas/responses";
import type { TrendStats } from "../../shared/trends";
import { autoNote, bandGeometry, rangeText, rangeTitle, teamSizeNote, bucketHref, bucketLabel, chartMode, chartSummary, LINE_PAD, modeText, linePoints, lineGeometry, seasonMarks, tweenPoints, wlEnds, wlGeometry, wlLabel, wlRecord, type LinePoint } from "./trend-chart";
import type { TrendsState } from "./trends";

type ViewBucket = PeriodView["buckets"][number];

const stats = (matches: number, wins = matches, extra: Partial<TrendStats> = {}): TrendStats => ({
  matches,
  wins: matches ? wins : null,
  losses: matches ? matches - wins : null,
  winPct: matches ? wins / matches : null,
  shootingPct: null,
  perGame: { goals: null, assists: null, saves: null, shots: null, demos: null, demosTaken: null },
  demoNet: null,
  demosTakenMatches: 0,
  ...extra,
});

/** Day buckets from `from`, one per entry of `matches`. */
function days(from: string, matches: number[]): ViewBucket[] {
  return matches.map((n, i) => {
    const day = shiftDay(from, i);
    return { from: dayStart(day), to: dayStart(shiftDay(day, 1)), day, stats: stats(n), session: n ? `s-${day}` : null };
  });
}

function first(bs: ViewBucket[]): ViewBucket {
  const [b] = bs;
  if (!b) throw new Error("no bucket");
  return b;
}

const rolling = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i + 1, startedAt: dayStart("2026-10-05") + i, stats: stats(20, 10) }));

describe("the x axis", () => {
  test("auto picks By match under 6 buckets with matches, when the rolling line has 6 points", () => {
    const five = days("2026-10-01", [1, 1, 1, 1, 1, 0, 0]);
    expect(chartMode("auto", five, 6)).toEqual({ mode: "match", auto: true, withData: 5 });
    expect(chartMode("auto", five, 5)).toEqual({ mode: "date", auto: false, withData: 5 });
    expect(chartMode("auto", days("2026-10-01", [1, 1, 1, 1, 1, 1]), 40)).toEqual({ mode: "date", auto: false, withData: 6 });
  });

  test("an asked mode wins", () => {
    const five = days("2026-10-01", [1, 1, 1, 1, 1]);
    expect(chartMode("date", five, 40).mode).toBe("date");
    expect(chartMode("match", days("2026-10-01", [1, 1, 1, 1, 1, 1, 1]), 0)).toEqual({ mode: "match", auto: false, withData: 7 });
  });

  test("the auto note names the bucket kind", () => {
    expect(autoNote(2, "day", 20)).toBe("Only 2 days with matches here, so this shows a rolling average of 20 matches instead. Pick By date to see them.");
    expect(autoNote(1, "week", 20)).toMatch(/^Only 1 week with matches here/);
    expect(autoNote(1, "week", 10)).toContain("a rolling average of 10 matches");
  });
});

describe("labels", () => {
  test("the heading and the chart's summary", () => {
    expect(modeText("date", "week", 20)).toBe("per week");
    expect(modeText("match", "day", 20)).toBe("rolling 20 matches");
    expect(modeText("match", "day", 35)).toBe("rolling 35 matches");
    expect(chartSummary("Win %", "date", "day", 20, 30, "52%")).toBe("Win % per day over 30 days; period average 52%");
    expect(chartSummary("Win %", "match", "day", 20, 1, null)).toBe("Win % rolling 20 matches over 1 match");
    expect(chartSummary("Win %", "match", "day", 50, 400, "48%", { text: "23–74%", n: 422 })).toBe("Win % rolling 50 matches over 400 matches; period average 48%; chance range 23–74% over 422 matches");
  });

  test("the chance range in the metric's own units, one % for a rate", () => {
    expect(rangeText("win", { lo: 0.234, hi: 0.736, n: 422 })).toBe("23–74%");
    expect(rangeText("goals", { lo: 0.26, hi: 2.654, n: 422 })).toBe("0.26–2.65");
  });

  test("the chance range's title says what it is and what crossing it means", () => {
    expect(rangeTitle("win", { lo: 0.234, hi: 0.736, n: 422 })).toBe(
      "Chance range: if these 422 matches came in a random order, the line would stay between 23% and 74% 99 times in 100. A rise or dip inside it may be chance alone; one past it likely means something changed.",
    );
    expect(rangeTitle("saves", { lo: 0.5, hi: 1.25, n: 60 })).toContain("these 60 matches came in a random order, the line would stay between 0.5 and 1.25 99 times");
  });

  test("per kind", () => {
    expect(bucketLabel("2026-10-13", "day", "en-GB")).toBe("Tue 13 Oct");
    expect(bucketLabel("2026-10-12", "week", "en-GB")).toBe("Week of Mon 12 Oct");
    expect(bucketLabel("2026-10-01", "month", "en-GB")).toBe("October 2026");
  });

  test("a W/L column says its record and where it goes", () => {
    const b = first(days("2026-10-13", [5]));
    expect(wlLabel({ ...b, stats: stats(5, 3) }, "day", "en-GB")).toBe("Tue 13 Oct: 3 wins, 2 losses. Open its recap.");
    expect(wlLabel({ ...b, day: "2026-10-12", stats: stats(1) }, "week", "en-GB")).toBe("Week of Mon 12 Oct: 1 win, 0 losses. Open that week.");
    expect(wlRecord({ ...b, stats: stats(0) }, "day", "en-GB")).toBe("Tue 13 Oct: no matches");
  });
});

describe("points", () => {
  const view = (buckets: ViewBucket[], n = 0) => ({ bucket: "day" as const, buckets, rolling: rolling(n) });

  test("by date: a value per bucket with matches, hollow under 3, a title per point", () => {
    const pts = linePoints("date", "win", view(days("2026-10-13", [2, 0, 4])), 20, "en-GB");
    expect(pts.map((p) => [p.value, p.hollow])).toEqual([
      [1, true],
      [null, false],
      [1, false],
    ]);
    expect(pts.map((p) => p.title)).toEqual(["Tue 13 Oct: 100% · 2 matches (under 3)", "Wed 14 Oct: no matches", "Thu 15 Oct: 100% · 4 matches"]);
  });

  test("by date, demos taken: hollow and counted by the matches it was measured in", () => {
    const b = first(days("2026-10-13", [10]));
    const pts = linePoints("date", "demosTaken", view([{ ...b, stats: stats(10, 5, { demosTakenMatches: 2, perGame: { ...stats(0).perGame, demosTaken: 1.5 } }) }]), 20, "en-GB");
    expect(pts.map((p) => [p.value, p.hollow, p.title])).toEqual([[1.5, true, "Tue 13 Oct: 1.5 · 2 matches (under 3)"]]);
    const unmeasured = linePoints("date", "demosTaken", view([b]), 20, "en-GB");
    expect(unmeasured.map((p) => [p.value, p.title])).toEqual([[null, "Tue 13 Oct: not measured in its 10 matches"]]);
  });

  test("by match: each point's window, and whether it reaches before the period", () => {
    const pts = linePoints("match", "win", view([], 21), 20, "en-GB");
    expect(pts).toHaveLength(21);
    expect(pts[0]?.title).toBe("Match 1 · 5 Oct: 50% · last 20 matches (reaches before this period)");
    expect(pts[20]?.title).toBe("Match 21 · 5 Oct: 50% · last 20 matches");
    expect(pts.every((p) => !p.hollow)).toBe(true);
    const ten = linePoints("match", "win", view([], 21), 10, "en-GB");
    expect([ten[8]?.title.endsWith("last 10 matches (reaches before this period)"), ten[9]?.title.endsWith("last 10 matches")]).toEqual([true, true]);
  });
});

const pt = (value: number | null, hollow = false): LinePoint => ({ value, hollow, title: "", short: "" });
const box = { width: 400, height: 200 };
const fmt = (v: number) => v.toFixed(2);

describe("the line chart's geometry", () => {
  test("the y range includes the average and stays at or above 0", () => {
    const g = lineGeometry([pt(0.2), pt(0.3)], 0.9, box, { fmt, rate: false });
    const ys = g?.yTicks.map((t) => Number(t.label)) ?? [];
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeGreaterThan(0.9);
  });

  test("a rate never runs past 100%; a flat series still gets a span", () => {
    const g = lineGeometry([pt(1), pt(1)], 1, box, { fmt, rate: true });
    expect(g?.yTicks.map((t) => t.label)).toEqual(["0.85", "0.90", "0.95", "1.00"]);
    const flat = lineGeometry([pt(0), pt(0)], 0, box, { fmt, rate: false });
    expect(flat?.yTicks.map((t) => t.label)).toEqual(["0.00", "0.05", "0.10", "0.15"]);
  });

  test("a rate past 100% (more goals than shots) raises the ceiling to its value", () => {
    const g = lineGeometry([pt(1.5)], 1.5, box, { fmt, rate: true });
    expect(g?.yTicks.map((t) => t.label)).toEqual(["1.20", "1.30", "1.40", "1.50"]);
  });

  test("y ticks fall on round steps (1, 2 or 5 × 10ⁿ), 3 to 5 of them, past the padded data", () => {
    const ticks = (values: number[], avg: number, rate: boolean) => lineGeometry(values.map((v) => pt(v)), avg, box, { fmt, rate })?.yTicks.map((t) => t.label);
    expect(ticks([0.48, 0.62], 0.55, true)).toEqual(["0.45", "0.50", "0.55", "0.60", "0.65"]);
    expect(ticks([0.2, 0.3], 0.9, false)).toEqual(["0.00", "0.50", "1.00", "1.50"]);
    expect(ticks([0.9, 1], 0.95, true)).toEqual(["0.85", "0.90", "0.95", "1.00"]);
    expect(ticks([312, 455], 380, false)).toEqual(["200.00", "300.00", "400.00", "500.00"]);
  });

  test("a single point is centred", () => {
    const g = lineGeometry([pt(0.5)], 0.5, box, { fmt, rate: true });
    const left = g?.columns[0];
    expect(g?.dots[0]?.x).toBeCloseTo((left?.x ?? 0) + (left?.w ?? 0) / 2);
  });

  test("the path skips empty points; nothing to plot gives null", () => {
    const g = lineGeometry([pt(0.5), pt(null), pt(0.7)], 0.6, box, { fmt, rate: true });
    expect(g?.path.match(/[ML]/g)).toEqual(["M", "L"]);
    expect(g?.dots).toHaveLength(2);
    expect(lineGeometry([pt(null)], null, box, { fmt, rate: true })).toBeNull();
  });

  test("hollow dots under 3 matches; no dots past 80 points", () => {
    expect(lineGeometry([pt(0.5, true), pt(0.6)], 0.5, box, { fmt, rate: true })?.dots.map((d) => d.hollow)).toEqual([true, false]);
    const many = Array.from({ length: 81 }, (_, i) => pt(i % 2));
    expect(lineGeometry(many, 0.5, box, { fmt, rate: true })?.dots).toEqual([]);
  });

  test("hover columns are capped at one per 4 px, each standing for its nearest point", () => {
    const many = Array.from({ length: 1000 }, (_, i) => pt(i % 2));
    const g = lineGeometry(many, 0.5, box, { fmt, rate: true });
    const cols = g?.columns ?? [];
    expect(cols.length).toBeLessThanOrEqual(400 / 4);
    expect(cols[0]?.i).toBe(0);
    expect(cols.at(-1)?.i).toBe(999);
    const few = lineGeometry([pt(1), pt(2), pt(3)], 2, box, { fmt, rate: false });
    expect(few?.columns.map((c) => c.i)).toEqual([0, 1, 2]);
  });

  test("each hover column holds the area nearest its point, the plot end to end", () => {
    const g = lineGeometry([pt(1), pt(2), pt(3)], 2, box, { fmt, rate: false });
    const left = LINE_PAD.l;
    const right = box.width - LINE_PAD.r;
    const midX = (left + right) / 2;
    expect(g?.columns.map((c) => [c.x, c.x + c.w])).toEqual([
      [left, (left + midX) / 2],
      [(left + midX) / 2, (midX + right) / 2],
      [(midX + right) / 2, right],
    ]);
    expect(g?.xOf(1)).toBe(midX);
  });

  test("x labels: first, middle and last; the ends at the plot's edges, as the W/L chart's", () => {
    const pts = ["a", "b", "c", "d", "e"].map((short) => ({ ...pt(1), short }));
    for (const centred of [false, true]) {
      const g = lineGeometry(pts, 1, box, { fmt, rate: false, centred });
      expect(g?.xLabels.map((l) => [l.text, l.anchor])).toEqual([
        ["a", "start"],
        ["c", "middle"],
        ["e", "end"],
      ]);
      expect([g?.xLabels[0]?.x, g?.xLabels[2]?.x]).toEqual([LINE_PAD.l, box.width - LINE_PAD.r]);
    }
  });

  test("By date, each point sits at its bucket's centre, where the W/L chart's bar is", () => {
    const bs = days("2026-10-01", [1, 2, 0, 3]);
    const pts = bs.map(() => pt(1));
    const line = lineGeometry(pts, 1, box, { fmt, rate: false, centred: true });
    const wl = wlGeometry(bs, box);
    expect(wl.plot.left).toBe(line?.plot.left);
    expect(wl.plot.right).toBe(line?.plot.right);
    bs.forEach((_, i) => {
      const c = wl.columns[i];
      expect(line?.xOf(i)).toBeCloseTo((c?.x ?? 0) + (c?.w ?? 0) / 2);
    });
    // By match the points still run end to end.
    const ends = lineGeometry(pts, 1, box, { fmt, rate: false, centred: false });
    expect([ends?.xOf(0), ends?.xOf(3)]).toEqual([LINE_PAD.l, box.width - LINE_PAD.r]);
  });
});

describe("the chance range's band", () => {
  // Ticks 0.45–0.65 over a 166 px plot: 0.05 is 41.5 px.
  const g = lineGeometry([pt(0.48), pt(0.62)], 0.55, box, { fmt, rate: true });
  const top = LINE_PAD.t;
  const bottom = box.height - LINE_PAD.b;

  const near = (b: { y: number; h: number } | null, y: number, h: number) => {
    expect(b?.y).toBeCloseTo(y);
    expect(b?.h).toBeCloseTo(h);
  };

  test("inside the plot, the band spans lo to hi on the line's own scale", () => {
    if (!g) throw new Error("no geometry");
    near(bandGeometry({ lo: 0.5, hi: 0.6 }, g), top + 41.5, 83);
  });

  test("a band wider than the plot is clipped to it; the scale stays the line's", () => {
    if (!g) throw new Error("no geometry");
    near(bandGeometry({ lo: 0.2, hi: 0.9 }, g), top, bottom - top);
    near(bandGeometry({ lo: 0.55, hi: 0.9 }, g), top, 83);
    expect(g.yTicks.map((t) => t.label)).toEqual(["0.45", "0.50", "0.55", "0.60", "0.65"]);
  });

  test("a band wholly off the plot draws nothing", () => {
    if (!g) throw new Error("no geometry");
    expect(bandGeometry({ lo: 0.7, hi: 0.9 }, g)).toBeNull();
    expect(bandGeometry({ lo: 0.1, hi: 0.45 }, g)).toBeNull();
  });
});

describe("season marks", () => {
  const seasons: Season[] = [
    { id: 1, name: "S22", startDate: "2026-03-11" },
    { id: 2, name: "S23", startDate: "2026-10-03" },
    { id: 3, name: "S24", startDate: "2026-10-01" },
  ];

  test("only a start strictly inside the plotted span, at the bucket holding it", () => {
    expect(seasonMarks(days("2026-10-01", [0, 0, 0, 0, 0]), seasons)).toEqual([{ i: 2, name: "S23" }]);
  });

  test("all time's month buckets, from the first one's edge", () => {
    const months = ["2026-02-01", "2026-03-01", "2026-04-01"].map((day, i, all) => ({
      from: dayStart(day),
      to: dayStart(all[i + 1] ?? "2026-05-01"),
      day,
      stats: stats(1),
      session: null,
    }));
    expect(seasonMarks(months, seasons)).toEqual([{ i: 1, name: "S22" }]);
  });
});

describe("the W/L chart", () => {
  test("the axis ends at the buckets' first days, a clipped week at the period's start", () => {
    const week = { ...first(days("2025-12-29", [1])), from: dayStart("2026-01-01"), day: "2025-12-29" };
    expect(wlEnds([week], "week", "en-GB")).toEqual({ first: "1 Jan", last: "1 Jan" });
  });

  test("heights scale to the largest count; a zero bar is left out", () => {
    const bs = days("2026-10-01", [4, 2, 0]).map((b, i) => (i === 1 ? { ...b, stats: stats(2, 0) } : b));
    const g = wlGeometry(bs, box);
    const [a, b, c] = g.columns;
    expect(a?.loss).toBeNull();
    expect(b?.win).toBeNull();
    expect(c?.win ?? c?.loss ?? null).toBeNull();
    expect((b?.loss?.h ?? 0) * 2).toBeCloseTo(a?.win?.h ?? 0);
  });

  test("bars stay at most 24 px wide, with a gap", () => {
    const g = wlGeometry(days("2026-10-01", [1, 1]), { width: 1000, height: 100 });
    expect(g.columns[0]?.win?.w).toBe(24);
    const narrow = wlGeometry(days("2026-10-01", Array.from({ length: 30 }, () => 1)), { width: 300, height: 100 });
    const [first, second] = narrow.columns;
    expect((second?.win?.x ?? 0) - ((first?.win?.x ?? 0) + (first?.win?.w ?? 0))).toBeCloseTo(2);
  });
});

describe("where a bucket goes", () => {
  const state: TrendsState = { spec: { kind: "last30" }, filter: "classic-ranked", teammate: "anyone", metric: "saves", year: 2025, x: "date" };

  test("a day opens its session's recap under the filter; an empty one goes nowhere", () => {
    const bs = days("2026-10-12", [3, 0]);
    expect(bucketHref(first(bs), "day", state)).toBe("/recap/s-2026-10-12?filter=classic-ranked");
    expect(bucketHref(first(bs.slice(1)), "day", state)).toBeNull();
  });

  test("a day's recap keeps the teammate filter, encoded", () => {
    const bs = days("2026-10-12", [3]);
    expect(bucketHref(first(bs), "day", { ...state, teammate: { friends: ["Epic|sam|0"] } })).toBe("/recap/s-2026-10-12?filter=classic-ranked&with=Epic%7Csam%7C0");
  });

  test("a week or month opens that period on Trends, the year and x axis reset", () => {
    const b = first(days("2026-10-12", [3]));
    expect(bucketHref({ ...b, session: null }, "week", state)).toBe("/trends?kind=week&day=2026-10-12&filter=classic-ranked&metric=saves");
    expect(bucketHref({ ...b, day: "2026-10-01", session: null }, "month", state)).toBe("/trends?kind=month&day=2026-10-01&filter=classic-ranked&metric=saves");
  });
});

describe("tweenPoints", () => {
  const from = [{ x: 0, y: 0 }, { x: 10, y: 20 }];
  test("halfway between matched points, keeping the target's other fields", () => {
    expect(tweenPoints(from, [{ x: 10, y: 10, hollow: true }, { x: 20, y: 40, hollow: false }], 0.5)).toEqual([
      { x: 5, y: 5, hollow: true },
      { x: 15, y: 30, hollow: false },
    ]);
  });
  test("a growing line: new points start from the old last point", () => {
    expect(tweenPoints(from, [{ x: 0, y: 0 }, { x: 10, y: 20 }, { x: 30, y: 0 }], 0.5)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 20 }, { x: 20, y: 10 }]);
  });
  test("a shrinking line has the target's length", () => {
    expect(tweenPoints([...from, { x: 99, y: 99 }], [{ x: 0, y: 10 }], 1)).toEqual([{ x: 0, y: 10 }]);
  });
  test("from nothing, the target as it is", () => {
    expect(tweenPoints([], [{ x: 3, y: 4 }], 0)).toEqual([{ x: 3, y: 4 }]);
  });
  test("k is clamped: 0 is the start, 1 and past it the target", () => {
    const to = [{ x: 10, y: 10 }, { x: 20, y: 40 }];
    expect(tweenPoints(from, to, -1)).toEqual(from);
    expect(tweenPoints(from, to, 0)).toEqual(from);
    expect(tweenPoints(from, to, 1)).toEqual(to);
    expect(tweenPoints(from, to, 2)).toEqual(to);
  });
});

describe("teamSizeNote", () => {
  const note = "These matches mix 2v2 and 3v3, which run different per-game numbers, so the mix moves this line as well as your form. Pick one playlist to compare like with like.";
  test("on a per-game metric over matches that mix team sizes", () => {
    expect(teamSizeNote("goals", [11, 13])).toBe(note);
    expect(teamSizeNote("demosTaken", [2, 3, 12])).toBe(note);
    expect(teamSizeNote("saves", [4, 15])).toBe("These matches mix 3v3 and 4v4, which run different per-game numbers, so the mix moves this line as well as your form. Pick one playlist to compare like with like.");
    expect(teamSizeNote("shots", [17, 15, 4])).toMatch(/^These matches mix 2v2, 3v3 and 4v4, /);
  });
  test("none on a rate, or over one team size", () => {
    expect(teamSizeNote("win", [11, 13])).toBeNull();
    expect(teamSizeNote("shooting", [11, 13])).toBeNull();
    expect(teamSizeNote("goals", [11, 2])).toBeNull();
    expect(teamSizeNote("goals", [17, 63])).toBeNull();
    expect(teamSizeNote("goals", [])).toBeNull();
  });
  test("By match says why the line has no chance range", () => {
    expect(teamSizeNote("goals", [11, 13], "match")).toBe("These matches mix 2v2 and 3v3, which run different per-game numbers, so the mix moves this line as well as your form. Pick one playlist to compare like with like and to see the line's chance range.");
  });
});
