// What the Trends page plots: a period cut into buckets, and the period it is compared with.
// Buckets are cut on local days like the periods themselves, so their edges stay at the cutoff
// hour across a DST change.
import type { Aggregate, Played } from "./aggregate";
import { mixParts, PRIVATE_PART } from "./compare-group";
import { mulberry32, shuffleInPlace } from "./random";
import { dayOf, dayStart, monthStart, nextMonthStart, periodRange, rollingDays, seasonsByStart, shiftDay, weekStart, type PeriodRange, type PeriodSpec, type Season } from "./periods";

export type BucketKind = "day" | "week" | "month";

/** Half-open `[from, to)` in epoch ms. `day` names the whole bucket (its Monday, or the 1st) even when the period clips it. */
export interface Bucket {
  from: number;
  to: number;
  day: string;
}

/** The few numbers a bucket carries; null where nothing was measured, never a fake 0. */
export interface TrendStats {
  matches: number;
  wins: number | null;
  losses: number | null;
  winPct: number | null;
  shootingPct: number | null;
  /** Taken is over the matches that have it, as the aggregate's is. */
  perGame: { goals: number | null; assists: number | null; saves: number | null; shots: number | null; demos: number | null; demosTaken: number | null };
  /** Demos given minus taken per game, over the matches with taken. */
  demoNet: number | null;
  /** The matches taken and the net are over, which can be fewer than `matches`. */
  demosTakenMatches: number;
}

export function bucketKind(spec: PeriodSpec): BucketKind {
  switch (spec.kind) {
    case "season":
    case "this_year":
    case "year":
      return "week";
    case "all":
      return "month";
    default:
      return "day";
  }
}

const minDay = (a: string, b: string) => (a < b ? a : b);
const maxDay = (a: string, b: string) => (a > b ? a : b);

/**
 * The buckets a period's axis runs over. A running period runs at least to the end of today, so a
 * closed calendar period shows its rest as empty buckets. All time starts at the month of
 * `firstDay` (the first match under the filter); without one, or for a period that hasn't begun,
 * there are none.
 */
export function buckets(spec: PeriodSpec, range: PeriodRange, { now, firstDay }: { now: number; firstDay: string | null }): Bucket[] {
  const kind = bucketKind(spec);
  const startDay = range.from !== null ? dayOf(range.from) : firstDay !== null ? monthStart(firstDay) : null;
  if (startDay === null) return [];
  const to = range.running ? Math.max(range.to, dayStart(shiftDay(dayOf(now), 1))) : range.to;
  if (to <= dayStart(startDay)) return [];
  const endDay = dayOf(to);
  const out: Bucket[] = [];
  let whole = kind === "day" ? startDay : kind === "week" ? weekStart(startDay) : monthStart(startDay);
  while (whole < endDay) {
    const next = kind === "day" ? shiftDay(whole, 1) : kind === "week" ? shiftDay(whole, 7) : nextMonthStart(whole);
    out.push({ from: dayStart(maxDay(whole, startDay)), to: dayStart(minDay(next, endDay)), day: whole });
    whole = next;
  }
  return out;
}

/** The kinds ‹ › step through. */
export type StepSpec = { kind: "week" | "month"; day: string } | { kind: "season"; id: number };

function step(spec: PeriodSpec, seasons: readonly Season[], by: -1 | 1): StepSpec | null {
  switch (spec.kind) {
    case "week":
      return { kind: "week", day: shiftDay(weekStart(spec.day), 7 * by) };
    case "month":
      return { kind: "month", day: by === 1 ? nextMonthStart(spec.day) : monthStart(shiftDay(monthStart(spec.day), -1)) };
    case "season": {
      const ordered = seasonsByStart(seasons);
      const i = ordered.findIndex((s) => s.id === spec.id);
      const other = i === -1 ? undefined : ordered[i + by];
      return other ? { kind: "season", id: other.id } : null;
    }
    default:
      return null;
  }
}

/** The week, month or season before; null for the other kinds and before the first season. */
export const previousSpec = (spec: PeriodSpec, seasons: readonly Season[]) => step(spec, seasons, -1);
/** The week, month or season after; null for the other kinds and after the last season. */
export const nextSpec = (spec: PeriodSpec, seasons: readonly Season[]) => step(spec, seasons, 1);

/** What a period is compared with: the period before, or for last 7/30 days the n days before them. */
export function previousRange(spec: PeriodSpec, range: PeriodRange, { now, seasons }: { now: number; seasons: readonly Season[] }): PeriodRange | null {
  if ((spec.kind === "last7" || spec.kind === "last30") && range.from !== null) {
    return { from: dayStart(shiftDay(dayOf(range.from), -rollingDays(spec.kind))), to: range.from, running: false };
  }
  const prev = previousSpec(spec, seasons);
  return prev ? periodRange(prev, { now, seasons }) : null;
}

export function trendStats(a: Aggregate): TrendStats {
  return {
    matches: a.matches,
    wins: a.wins,
    losses: a.losses,
    winPct: a.winPct,
    shootingPct: a.shootingPct,
    perGame: {
      goals: a.perGame.goals,
      assists: a.perGame.assists,
      saves: a.perGame.saves,
      shots: a.perGame.shots,
      demos: a.perGame.demos,
      demosTaken: a.demosTaken?.perGame ?? null,
    },
    demoNet: a.demosTaken?.netPerGame ?? null,
    demosTakenMatches: a.demosTaken?.matches ?? 0,
  };
}

/** The windows a By match point can average, smallest first: under 20 a window's value swings on a match or two. */
export const WINDOWS = [20, 30, 50, 100] as const;
export type Window = (typeof WINDOWS)[number];
/** The window setting: one of WINDOWS, or "auto" to fit it to the period. */
export type WindowChoice = "auto" | Window;
/** Auto takes a window only once the period's matches hold it this many times over, so the line has room to move. */
export const AUTO_FITS = 5;

/** The largest window `matches` hold AUTO_FITS times over, else the smallest. */
export const autoWindow = (matches: number): Window => WINDOWS.findLast((w) => matches >= AUTO_FITS * w) ?? WINDOWS[0];

/** The window a By match line uses: the picked one, or under auto the one the period's `matches` fit. */
export const resolveWindow = (choice: WindowChoice, matches: number): Window => (choice === "auto" ? autoWindow(matches) : choice);

/**
 * The full windows of `size` that end at each of the period's matches, in start order. `before`
 * is the history ahead of the period, oldest first, so the first points already count `size`
 * matches; only its last `size − 1` can reach a window. `n` numbers the period's match a window
 * ends at (`end`), from 1.
 */
export function rollingWindows<T>(before: readonly T[], inPeriod: readonly T[], size: number): { n: number; end: T; window: T[] }[] {
  const reach = before.slice(Math.max(0, before.length - (size - 1)));
  const all = [...reach, ...inPeriod];
  return inPeriod.flatMap((end, i) => {
    const to = reach.length + i + 1;
    return to >= size ? [{ n: i + 1, end, window: all.slice(to - size, to) }] : [];
  });
}

/** The stats Trends charts, shared so the server can validate a requested one. */
export const METRIC_IDS = ["win", "goals", "shots", "shooting", "assists", "saves", "demos", "demosTaken"] as const;
export type MetricId = (typeof METRIC_IDS)[number];
/** The two metrics that are rates, so their chance range stops at 100%. */
export const isRateMetric = (id: MetricId): boolean => id === "win" || id === "shooting";

/**
 * Whether a By match line gets its chance range: always on a rate, and on a per-game stat only over one known kind and
 * size of match. The 2v2/3v3 mix moved per-game lines past their ranges where one playlist never did, so a range there
 * would read the mix as form.
 */
export function rangeShown(metric: MetricId, playlistIds: readonly number[]): boolean {
  if (isRateMetric(metric)) return true;
  const [part, ...more] = mixParts(playlistIds);
  return part !== undefined && !more.length && part !== PRIVATE_PART;
}

/** A match's share of a window's value: the window reads Σnum/Σden, as `trendStats(aggregate(window))` does. */
export type RangePair = readonly [num: number, den: number];

/** One match as `chanceRange` counts it for `metric`; an undecided match, or one with nothing measured, weighs [0, 0]. */
export function rangePair(metric: MetricId, m: Played): RangePair {
  switch (metric) {
    case "win":
      return m.result === null ? [0, 0] : [m.result === "win" ? 1 : 0, 1];
    case "shooting":
      return [m.me.goals, m.me.shots];
    case "demosTaken":
      return m.me.demosTaken === null ? [0, 0] : [m.me.demosTaken, 1];
    default:
      return [m.me[metric], 1];
  }
}

/** Shuffles behind the chance range, the share of them its edges hold whole, and a fixed seed so a reload draws the same range. */
export const RANGE_SHUFFLES = 1000;
export const RANGE_COVERAGE = 0.99;
export const RANGE_SEED = 20261210;

/** Points land exactly on k/d, so an edge point must count as inside through float error. */
export const insideRange = (x: number, centre: number, halfWidth: number): boolean => Math.abs(x - centre) <= halfWidth + 1e-9;

/** The range around a rolling line: `centre` ± `halfWidth` (clamped at 0, and at 1 for a rate), over `n` matches that weigh in and `points` windows. */
export interface ChanceRange { centre: number; halfWidth: number; lo: number; hi: number; n: number; points: number }

/**
 * The chance range for a rolling line over the same sequence `rollingWindows` runs (the last `size − 1` of `before`,
 * then the period), one `rangePair` per match: the half-width that `coverage` of seeded shuffles of those matches
 * keep their whole rolling line inside, around the pooled Σnum/Σden. It depends only on the pairs, never their real
 * order: the shuffles start from the pairs sorted. Windows with Σden 0 are skipped, as the line skips them. Null with
 * no full window, nothing that weighs in, or every match that weighs in at one ratio (a range of zero width).
 */
export function chanceRange(before: readonly RangePair[], inPeriod: readonly RangePair[], size: number, { shuffles, coverage, seed, rate }: { shuffles: number; coverage: number; seed: number; rate: boolean }): ChanceRange | null {
  const reach = before.slice(Math.max(0, before.length - (size - 1)));
  const all = [...reach, ...inPeriod];
  const weighed = all.filter(([, d]) => d > 0);
  const [num0, den0] = weighed[0] ?? [0, 0];
  // Cross-multiplied, so integer pairs compare exactly.
  if (all.length < size || weighed.every(([n, d]) => n * den0 === num0 * d)) return null;
  const centre = sumOf(all, 0) / sumOf(all, 1);
  const canon = [...all].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const rand = mulberry32(seed);
  const maxima = Array.from({ length: shuffles }, () => maxStray(shuffleInPlace([...canon], rand), size, centre)).sort((a, b) => a - b);
  const halfWidth = maxima[Math.max(0, Math.ceil(coverage * shuffles) - 1)] ?? 0;
  const hi = centre + halfWidth;
  return { centre, halfWidth, lo: Math.max(0, centre - halfWidth), hi: rate ? Math.min(1, hi) : hi, n: weighed.length, points: all.length - size + 1 };
}

const sumOf = (pairs: readonly RangePair[], i: 0 | 1) => pairs.reduce((a, p) => a + p[i], 0);

/** How far a rolling Σnum/Σden line over `pairs` strays from `centre` at most, by sliding sums. */
function maxStray(pairs: readonly RangePair[], size: number, centre: number): number {
  let num = 0;
  let den = 0;
  let max = 0;
  for (let i = 0; i < pairs.length; i++) {
    const [n, d] = pairs[i] ?? [0, 0];
    num += n;
    den += d;
    if (i >= size) {
      const [dn, dd] = pairs[i - size] ?? [0, 0];
      num -= dn;
      den -= dd;
    }
    if (i >= size - 1 && den > 0) max = Math.max(max, Math.abs(num / den - centre));
  }
  return max;
}
