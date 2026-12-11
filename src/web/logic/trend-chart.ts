// The Trends page's two charts as pure geometry: the big chart of the selected metric (By date per
// bucket, or By match as a rolling average) and the W/L bars with where each bucket opens. Both are
// laid out at the measured pixel width, so axis text keeps its size on a phone.
import { dayOf, dayStart, monthOf, type Season } from "../../shared/periods";
import { teamSizesOf } from "../../shared/playlists";
import type { PeriodView, RangeView } from "../../shared/schemas/responses";
import { isRateMetric, RANGE_COVERAGE, type BucketKind } from "../../shared/trends";
import { dayLabel, monthLabel, plural, shortDayLabel, shortMonthLabel } from "./format";
import { recapPath } from "./recap";
import { formatMetric, metricMatches, metricValue, patchTrends, polyline, rawValue, trendsPath, type MetricId, type TrendsState, type XAsk, type XMode } from "./trends";

/** Under this many matches a bucket's value swings on one game, so its chart dot is hollow. */
export const FEW = 3;

type ViewBucket = PeriodView["buckets"][number];
interface Box {
  width: number;
  height: number;
}

/** Under this many buckets with matches, auto shows By match… */
export const AUTO_BELOW = 6;
/** …if the rolling line has at least this many points. */
export const AUTO_MIN_POINTS = 6;
/** Past this many points the line stands alone, without dots. */
export const MAX_DOTS = 80;
/** The narrowest hover column, in px. */
const MIN_COLUMN = 4;

export interface ChartMode {
  mode: XMode;
  auto: boolean;
  withData: number;
}

export function chartMode(asked: XAsk, buckets: readonly ViewBucket[], rollingPoints: number): ChartMode {
  const withData = buckets.filter((b) => b.stats.matches > 0).length;
  if (asked !== "auto") return { mode: asked, auto: false, withData };
  const auto = withData < AUTO_BELOW && rollingPoints >= AUTO_MIN_POINTS;
  return { mode: auto ? "match" : "date", auto, withData };
}

export const autoNote = (withData: number, kind: BucketKind, window: number): string =>
  `Only ${plural(withData, kind)} with matches here, so this shows a rolling average of ${String(window)} matches instead. Pick By date to see them.`;

/** The big chart's heading after the metric: "per day", or "rolling 20 matches". */
export const modeText = (mode: XMode, kind: BucketKind, window: number): string => (mode === "match" ? `rolling ${String(window)} matches` : `per ${kind}`);

/** What the passive chart says to a screen reader: its numbers are the tiles', then the chance range's. */
export function chartSummary(metric: string, mode: XMode, kind: BucketKind, window: number, points: number, avg: string | null, range: { text: string; n: number } | null = null): string {
  const over = mode === "match" ? `over ${plural(points, "match", "matches")}` : `over ${plural(points, kind)}`;
  const chance = range === null ? "" : `; chance range ${range.text} over ${plural(range.n, "match", "matches")}`;
  return `${metric} ${modeText(mode, kind, window)} ${over}${avg === null ? "" : `; period average ${avg}`}${chance}`;
}

type Range = NonNullable<RangeView>;

/** The chance range in the metric's own format, a rate's % said once: "23–74%", "0.26–2.65". */
export function rangeText(metric: MetricId, { lo, hi }: Range): string {
  const unit = isRateMetric(metric) ? "%" : "";
  const bare = (v: number) => formatMetric(metric, v).replace(/%$/, "");
  return `${bare(lo)}–${bare(hi)}${unit}`;
}

/** The key entry's hover text: what the range is, and what a line inside or past it says. */
export function rangeTitle(metric: MetricId, { lo, hi, n }: Range): string {
  const times = Math.round(RANGE_COVERAGE * 100);
  return `Chance range: if these ${plural(n, "match", "matches")} came in a random order, the line would stay between ${formatMetric(metric, lo)} and ${formatMetric(metric, hi)} ${String(times)} times in 100. A rise or dip inside it may be chance alone; one past it likely means something changed.`;
}

export function bucketLabel(day: string, kind: BucketKind, locale?: string): string {
  if (kind === "month") return monthLabel(monthOf(day), locale);
  return kind === "week" ? `Week of ${dayLabel(day, locale)}` : dayLabel(day, locale);
}

/** The x axis's few labels, from a bucket's first day (a clipped week starts where the period does): "13 Oct", or "Oct 2026" for a month. */
function shortLabel(day: string, kind: BucketKind, locale?: string): string {
  return kind === "month" ? shortMonthLabel(monthOf(day), locale) : shortDayLabel(day, locale);
}

export interface LinePoint {
  value: number | null;
  hollow: boolean;
  /** The hover text. */
  title: string;
  /** The x axis label. */
  short: string;
}

export function linePoints(mode: XMode, metric: MetricId, view: Pick<PeriodView, "bucket" | "buckets" | "rolling">, window: number, locale?: string): LinePoint[] {
  if (mode === "match") {
    return view.rolling.map((r) => {
      const short = shortDayLabel(dayOf(r.startedAt), locale);
      const reaches = r.n < window ? " (reaches before this period)" : "";
      return {
        value: rawValue(metric, r.stats),
        hollow: false,
        title: `Match ${String(r.n)} · ${short}: ${metricValue(metric, r.stats)} · last ${String(window)} matches${reaches}`,
        short,
      };
    });
  }
  return view.buckets.map((b) => {
    const n = metricMatches(metric, b.stats);
    const label = bucketLabel(b.day, view.bucket, locale);
    const few = n > 0 && n < FEW;
    const none = b.stats.matches > 0 ? `not measured in its ${plural(b.stats.matches, "match", "matches")}` : "no matches";
    return {
      value: n > 0 ? rawValue(metric, b.stats) : null,
      hollow: few,
      title: n > 0 ? `${label}: ${metricValue(metric, b.stats)} · ${plural(n, "match", "matches")}${few ? ` (under ${String(FEW)})` : ""}` : `${label}: ${none}`,
      short: shortLabel(dayOf(b.from), view.bucket, locale),
    };
  });
}

export interface LineGeometry {
  yTicks: { y: number; label: string }[];
  path: string;
  /** Every plotted point, as the path joins them; the chart moves these on a data change. */
  line: { x: number; y: number; hollow: boolean }[];
  dots: { x: number; y: number; hollow: boolean }[];
  avgY: number | null;
  xLabels: { x: number; text: string; anchor: "start" | "middle" | "end" }[];
  /** Hover areas across the plot; each stands for its nearest point `i`. */
  columns: { x: number; w: number; i: number }[];
  /** Point `i`'s x. */
  xOf: (i: number) => number;
  /** A value's y, on the line's scale. */
  yOf: (v: number) => number;
  plot: { left: number; right: number; top: number; bottom: number };
}

export const LINE_PAD = { l: 44, r: 10, t: 12, b: 22 };

/** The smallest 1, 2 or 5 × 10ⁿ step that covers lo–hi (hi > lo) in at most 5 ticks, snapped out to it. */
function roundTicks(lo: number, hi: number): number[] {
  let k = 10 ** Math.floor(Math.log10((hi - lo) / 10));
  for (;;) {
    for (const m of [1, 2, 5]) {
      const step = m * k;
      const a = Math.floor(lo / step);
      const b = Math.ceil(hi / step);
      // Multiples of the step, rounded, so 3 × 0.1 labels as 0.3.
      if (b - a <= 4) return Array.from({ length: b - a + 1 }, (_, i) => Number(((a + i) * step).toPrecision(12)));
    }
    k *= 10;
  }
}

/**
 * Fitted to the points and the average, padded by 15% and never below 0 (a rate never above 100%),
 * then out to round y ticks. `centred` puts each point at its bucket's centre, where the W/L chart's
 * bar is (By date); otherwise the points run end to end. Null when no point has a value.
 */
export function lineGeometry(
  points: readonly LinePoint[],
  avg: number | null,
  { width, height }: Box,
  { fmt, rate, centred = false }: { fmt: (v: number) => string; rate: boolean; centred?: boolean },
): LineGeometry | null {
  const have = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  if (!have.length) return null;
  // A loop, not Math.min(...xs): By match on All time can pass more values than a call takes.
  let a = avg ?? Infinity;
  let b = avg ?? -Infinity;
  for (const v of have) {
    a = Math.min(a, v);
    b = Math.max(b, v);
  }
  // A flat series gets a span from its own size, so the padding below never collapses to nothing.
  const span = b - a || Math.abs(b) || 1;
  // A rate stops at 100%, unless a value passes it (more goals than shots): never below the top
  // value, or the range would turn over.
  const ticks = roundTicks(Math.max(0, a - span * 0.15), rate ? Math.min(Math.max(1, b), b + span * 0.15) : b + span * 0.15);
  const lo = ticks[0] ?? 0;
  const hi = ticks.at(-1) ?? 1;
  const plot = { left: LINE_PAD.l, right: width - LINE_PAD.r, top: LINE_PAD.t, bottom: height - LINE_PAD.b };
  const iw = plot.right - plot.left;
  const ih = plot.bottom - plot.top;
  const n = points.length;
  const x = (i: number) => plot.left + (centred ? ((i + 0.5) * iw) / n : n < 2 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v: number) => plot.bottom - ((v - lo) / (hi - lo)) * ih;

  const at = points.flatMap((p, i) => (p.value === null ? [] : [{ x: x(i), y: y(p.value), hollow: p.hollow }]));
  const count = Math.max(1, Math.min(n, Math.floor(iw / MIN_COLUMN)));
  // The first and last points always have a column; each column runs halfway to its neighbours'
  // points, so it holds the area nearest its own, and the outer two reach the plot's edges.
  const picked = Array.from({ length: count }, (_, c) => (count < 2 ? 0 : Math.round((c * (n - 1)) / (count - 1))));
  const edge = (c: number) => (c <= 0 ? plot.left : c >= count ? plot.left + iw : (x(picked[c - 1] ?? 0) + x(picked[c] ?? 0)) / 2);
  const columns = picked.map((i, c) => ({ x: edge(c), w: edge(c + 1) - edge(c), i }));
  const labelAt = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  // The ends sit at the plot's edges, as the W/L chart's do, whichever way the points are spread.
  const labelX = (i: number, j: number) => (labelAt.length < 2 ? x(i) : j === 0 ? plot.left : j === labelAt.length - 1 ? plot.right : x(i));
  return {
    yTicks: ticks.map((v) => ({ y: y(v), label: fmt(v) })),
    path: polyline(at),
    line: at,
    dots: n <= MAX_DOTS ? at : [],
    avgY: avg === null ? null : y(avg),
    xLabels: labelAt.map((i, j) => ({
      x: labelX(i, j),
      text: points[i]?.short ?? "",
      anchor: labelAt.length < 2 ? "middle" : j === 0 ? "start" : j === labelAt.length - 1 ? "end" : "middle",
    })),
    columns,
    xOf: x,
    yOf: y,
    plot,
  };
}

/**
 * The chance range's band on the line's own scale, clipped to the plot: the scale stays fitted to the line, so a
 * range wider than the line's swings runs off the plot (the key states its ends). Null when none of it is on the plot.
 */
export function bandGeometry({ lo, hi }: { lo: number; hi: number }, g: Pick<LineGeometry, "yOf" | "plot">): { y: number; h: number } | null {
  const y = Math.max(g.plot.top, g.yOf(hi));
  const h = Math.min(g.plot.bottom, g.yOf(lo)) - y;
  return h > 0 ? { y, h } : null;
}

/**
 * The line `k` of the way (clamped to 0–1) from `from` to `to`, point by index, with `to`'s length
 * and its other fields. A point `from` doesn't have starts at `from`'s last point, or where it is
 * when `from` is empty.
 */
export function tweenPoints<T extends { x: number; y: number }>(from: readonly { x: number; y: number }[], to: readonly T[], k: number): T[] {
  const t = Math.min(1, Math.max(0, k));
  return to.map((p, i) => {
    const a = from[i] ?? from.at(-1) ?? p;
    return { ...p, x: a.x + (p.x - a.x) * t, y: a.y + (p.y - a.y) * t };
  });
}

/** A season that starts strictly inside the plotted buckets, at the bucket holding its start. */
export function seasonMarks(buckets: readonly ViewBucket[], seasons: readonly Season[]): { i: number; name: string }[] {
  const from = buckets[0]?.from;
  const to = buckets.at(-1)?.to;
  if (from === undefined || to === undefined) return [];
  return seasons.flatMap((s) => {
    const start = dayStart(s.startDate);
    const i = buckets.findIndex((b) => start >= b.from && start < b.to);
    return start > from && start < to && i >= 0 ? [{ i, name: s.name }] : [];
  });
}

export interface Bar {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rounded at the data end only, square at the baseline. */
  d: string;
}

/** Its sides match the line chart's, so the two stacked charts share an x scale By date. */
export const WL_PAD = { l: LINE_PAD.l, r: LINE_PAD.r, t: 6, b: 20 };
const MAX_BAR = 24;
const BAR_GAP = 2;
const BAR_ROUND = 4;

function bar(x: number, y: number, w: number, h: number, up: boolean): Bar {
  const r = Math.min(BAR_ROUND, w / 2, h);
  const f = (v: number) => v.toFixed(1);
  const d = up
    ? `M${f(x)} ${f(y + h)}V${f(y + r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}H${f(x + w - r)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + r)}V${f(y + h)}Z`
    : `M${f(x)} ${f(y)}V${f(y + h - r)}Q${f(x)} ${f(y + h)} ${f(x + r)} ${f(y + h)}H${f(x + w - r)}Q${f(x + w)} ${f(y + h)} ${f(x + w)} ${f(y + h - r)}V${f(y)}Z`;
  return { x, y, w, h, d };
}

export interface WlGeometry {
  mid: number;
  plot: { left: number; right: number; top: number; bottom: number };
  /** One per bucket: its full-height column, and its bars (null where the count is 0). */
  columns: { x: number; w: number; win: Bar | null; loss: Bar | null }[];
  xLabels: { x: number; text: string; anchor: "start" | "end" }[];
}

/** Wins up, losses down from a middle baseline, scaled to the largest count. */
export function wlGeometry(buckets: readonly ViewBucket[], { width, height }: Box, labels: { first: string; last: string } = { first: "", last: "" }): WlGeometry {
  const plot = { left: WL_PAD.l, right: width - WL_PAD.r, top: WL_PAD.t, bottom: height - WL_PAD.b };
  const iw = plot.right - plot.left;
  const mid = (plot.top + plot.bottom) / 2;
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.stats.wins ?? 0, b.stats.losses ?? 0)));
  const bw = buckets.length ? iw / buckets.length : iw;
  const w = Math.min(MAX_BAR, Math.max(1, bw - BAR_GAP));
  const scale = (v: number) => (v / max) * ((plot.bottom - plot.top) / 2 - 2);
  const columns = buckets.map((b, i) => {
    const cx = plot.left + i * bw;
    const bx = cx + (bw - w) / 2;
    const wins = b.stats.wins ?? 0;
    const losses = b.stats.losses ?? 0;
    return {
      x: cx,
      w: bw,
      win: wins > 0 ? bar(bx, mid - 1 - scale(wins), w, scale(wins), true) : null,
      loss: losses > 0 ? bar(bx, mid + 1, w, scale(losses), false) : null,
    };
  });
  return {
    mid,
    plot,
    columns,
    xLabels: [
      { x: plot.left, text: labels.first, anchor: "start" },
      { x: plot.right, text: labels.last, anchor: "end" },
    ],
  };
}

/** The W/L axis's first and last labels. */
export const wlEnds = (buckets: readonly ViewBucket[], kind: BucketKind, locale?: string) => {
  const label = (day: string | undefined) => (day === undefined ? "" : shortLabel(day, kind, locale));
  const last = buckets.at(-1);
  return { first: label(buckets[0] && dayOf(buckets[0].from)), last: label(last && dayOf(last.from)) };
};

/** Where a bucket's column goes: a day's recap under the filter, or that week or month on Trends; null for an empty bucket. */
export function bucketHref(b: ViewBucket, kind: BucketKind, state: TrendsState): string | null {
  if (b.stats.matches === 0) return null;
  if (kind === "day") return b.session === null ? null : recapPath(b.session, state.filter, "overview", state.teammate);
  return trendsPath(patchTrends(state, { spec: { kind, day: b.day }, year: null }));
}

/** "Tue 13 Oct: 3 wins, 2 losses", or "…: no matches". */
export function wlRecord(b: ViewBucket, kind: BucketKind, locale?: string): string {
  const record = b.stats.matches ? `${plural(b.stats.wins ?? 0, "win")}, ${plural(b.stats.losses ?? 0, "loss", "losses")}` : "no matches";
  return `${bucketLabel(b.day, kind, locale)}: ${record}`;
}

export function wlLabel(b: ViewBucket, kind: BucketKind, locale?: string): string {
  return `${wlRecord(b, kind, locale)}. ${kind === "day" ? "Open its recap." : `Open that ${kind}.`}`;
}

const AND = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * The per-game line's caveat when its matches mix team sizes (Doubles with Standard, or Quads with Snow Day under
 * Extra): those run different per-game numbers, so the mix moves the line as much as form does. None on a rate.
 * It sees only the period's matches: a By match window reaching back before the period into another size goes
 * unnoted, a rare gap on at most a window's tail.
 */
export function teamSizeNote(metric: MetricId, playlistIds: readonly number[], mode: XMode = "date"): string | null {
  if (isRateMetric(metric)) return null;
  const sizes = teamSizesOf(playlistIds);
  if (sizes.length < 2) return null;
  const mix = AND.format(sizes.map((s) => `${String(s)}v${String(s)}`));
  // By match is where the chance range would draw, and it doesn't on a mix (rangeShown), so the note says why.
  const pick = mode === "match" ? "Pick one playlist to compare like with like and to see the line's chance range." : "Pick one playlist to compare like with like.";
  return `These matches mix ${mix}, which run different per-game numbers, so the mix moves this line as well as your form. ${pick}`;
}
