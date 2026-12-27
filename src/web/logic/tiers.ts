// A shown number judged against a baseline on the house noise tiers, and the words
// for it: the pill's tier, the average and n under the value, and the full sentence for hover and screen
// readers. Pure, so Recap, Trends and Friends share one wording.
import { sampleOf, type StatId } from "../../shared/aggregate";
import { comparedMean, comparedRate, RATES, type Compared, type Few, type GroupComparison, type RateId } from "../../shared/comparison";
import { MIN_N, SESSION_MIN_N, tier, twoProportionZ, twoSampleZ, type Tier } from "../../shared/noise";
import type { AggregateWire } from "../../shared/schemas/responses";
import { decimal, plural, whole } from "./format";

/** A share as whole percent. */
export const pct = (share: number) => Math.round(share * 100);

export type Dir = "up" | "down" | "same";

/** The colour class of a change: its direction, or the opposite where lower is better. */
export const toneOf = (dir: Dir, lowerIsBetter: boolean): Dir => (!lowerIsBetter || dir === "same" ? dir : dir === "up" ? "down" : "up");

export interface Vs { pct: number; dir: Dir }

/** Whole-percent change against an average; null without one or at zero, where no ratio is fair. */
export function vsAverage(value: number, avg: number | null): Vs | null {
  if (avg === null || avg === 0) return null;
  const p = Math.round((100 * (value - avg)) / avg);
  return { pct: p, dir: Math.abs(p) < 3 ? "same" : p > 0 ? "up" : "down" };
}

/** What a judged number's n counts. */
export type Unit = "match" | "shot" | "goal" | "demo";

/**
 * A number and its tier. `value` and `avg` are a share (0–1) when `rate`, else a per-match mean; `avg` is
 * null with no usable baseline. `n` counts `unit`s on the session side, and `need` is the floor it's held to.
 * `against` names the baseline ("30-day avg"). `lowerIsBetter` flips only the colour. A comparison by compare group
 * also has `like`, what the sentence adds to `against` ("at the same size"), and, when it left some of the session
 * out, `of`: the n of the whole session, with `value` over the compared part only.
 */
export interface Judged {
  tier: Tier;
  z: number | null;
  few: Few | null;
  n: number;
  need: number;
  unit: Unit;
  value: number;
  avg: number | null;
  rate: boolean;
  against: string;
  lowerIsBetter: boolean;
  like?: string;
  of?: number;
}

interface Opts { against: string; lowerIsBetter?: boolean }

/**
 * A tier past the bar reads usual when the shown numbers don't move (0 points for a rate, under 3% for a mean), so a
 * pill never says higher beside an equal average, or beside "up 0%".
 */
function judgedAs(c: Compared, o: Opts & { rate: boolean; unit: Unit }): Judged {
  const { z, few, n, need, value, avg } = c;
  const t = tier(z);
  const shownSame = o.rate ? avg !== null && pct(value) === pct(avg) : vsAverage(value, avg)?.dir === "same";
  return { tier: shownSame && t !== "few" ? "usual" : t, z, few, n, need, unit: o.unit, value, avg, rate: o.rate, against: o.against, lowerIsBetter: o.lowerIsBetter ?? false };
}

/**
 * Rate k1/n1 against k2/n2 by the two-proportion z; too few under MIN_N on either side. Callers pass n1 > 0. A side
 * past 100% (more goals than shots, as goals not counted as shots allow) is judged at 100%: the z needs k ≤ n. A gap
 * past the bar that rounds to 0 shown points reads usual, so the pill never says higher beside an equal average.
 */
export function rateJudged(k1: number, n1: number, k2: number, n2: number, o: Opts & { unit: "match" | "shot" }): Judged {
  const z = n1 < MIN_N || n2 < MIN_N ? null : twoProportionZ(Math.min(k1, n1), n1, Math.min(k2, n2), n2);
  const few: Few | null = n1 < MIN_N ? "n" : n2 < MIN_N ? "baseline" : z === null ? "steady" : null;
  return judgedAs({ z, few, n: n1, need: MIN_N, value: k1 / n1, avg: n2 === 0 ? null : k2 / n2 }, { ...o, rate: true });
}

/**
 * A per-match mean against the baseline's by the two-sample z; a null baseline is too thin to compare. A
 * very steady stat can pass the bar on a move that rounds under 3%; it reads usual, so the pill never says
 * higher beside "up 0%".
 */
export function meanJudged(s: { mean: number; n: number }, b: { mean: number; sd: number | null; n: number } | null, o: Opts): Judged {
  const z = b === null ? null : twoSampleZ(s, b);
  const few: Few | null = s.n < SESSION_MIN_N ? "n" : b === null ? "baseline" : z === null ? "steady" : null;
  return judgedAs({ z, few, n: s.n, need: SESSION_MIN_N, value: s.mean, avg: b?.mean ?? null }, { ...o, rate: false, unit: "match" });
}

const LIKE = "at the same size";

/** A comparison by compare group as a judged number; `all` is the stat's n over the whole session. */
const groupsJudged = (c: Compared, all: number, o: Opts & { rate: boolean; unit: Unit }): Judged => ({ ...judgedAs(c, o), like: LIKE, ...(all > c.n && { of: all }) });

/** A per-match stat against your usual at the same size; null when the session has none of it or no group can be compared. */
export function meanCompared(a: AggregateWire, comparison: readonly GroupComparison[], id: StatId, o: Opts): Judged | null {
  const all = sampleOf(a, id);
  const c = all && comparedMean(comparison, id);
  return c && groupsJudged(c, all.n, { ...o, rate: false, unit: "match" });
}

/** Win % or Shooting % against your usual at the same size; null with no decided match or no shot, or no group to compare. */
export function rateCompared(a: AggregateWire, comparison: readonly GroupComparison[], id: RateId, o: Opts): Judged | null {
  const all = RATES[id](a).n;
  const c = all === 0 ? null : comparedRate(comparison, id);
  return c && groupsJudged(c, all, { ...o, rate: true, unit: id === "win" ? "match" : "shot" });
}

const shown = (j: Judged, v: number) => (j.rate ? `${String(pct(v))}%` : decimal(v));
const dirOf = (t: Tier): "up" | "down" | null => (t === "higher" ? "up" : t === "lower" ? "down" : null);

/** The change, unsigned: shown points for a rate ("52 pts"), relative % for a mean ("18%"); null without an average. */
export function amountText(j: Judged): string | null {
  if (j.avg === null) return null;
  if (j.rate) return `${String(Math.abs(pct(j.value) - pct(j.avg)))} pts`;
  const v = vsAverage(j.value, j.avg);
  return v && `${String(Math.abs(v.pct))}%`;
}

/** "30-day avg (48%)"; null without an average. */
export const avgText = (j: Judged): string | null => (j.avg === null ? null : `${j.against} (${shown(j, j.avg)})`);

/** The baseline's name in a sentence: "30-day avg at the same size" where it's compared by group. */
const fullAgainst = (j: Judged): string => (j.like === undefined ? j.against : `${j.against} ${j.like}`);

/** "up 52 pts from 30-day avg (48%)" past the bar, else just the average. */
export function comparisonText(j: Judged): string | null {
  const avg = j.avg === null ? null : `${fullAgainst(j)} (${shown(j, j.avg)})`;
  const d = dirOf(j.tier);
  return d === null || avg === null ? avg : `${d} ${amountText(j) ?? ""} from ${avg}`;
}

/** "9 matches", "32 shots", "12 goals", "7 demos"; "10 of 12 matches" when some of the session wasn't compared. */
export function nText(j: Judged): string {
  const all = j.of ?? j.n;
  const text = j.unit === "match" ? plural(all, "match", "matches") : plural(all, j.unit);
  return j.of === undefined ? text : `${whole(j.n)} of ${text}`;
}

/** n beside a tier. With some of the session left out the big number is the whole session's, so the compared one goes with it: "2.4 over 10 of 12 matches". */
export const overText = (j: Judged): string => (j.of === undefined || j.few !== null ? nText(j) : `${shown(j, j.value)} over ${nText(j)}`);

/**
 * The floor alone, for a rate shown with no baseline: too few when 0 < n < MIN_N, else null (at 0 the tile
 * shows "–", from MIN_N the rate stands). Only the tier and the sentence are read, so the value is a stand-in.
 */
export function fewJudged(n: number, unit: Unit): Judged | null {
  if (n <= 0 || n >= MIN_N) return null;
  return { tier: "few", z: null, few: "n", n, need: MIN_N, unit, value: 0, avg: null, rate: true, against: "", lowerIsBetter: false };
}

/** The tier in words, the first part of every sentence. */
export function tierWord(j: Judged): string {
  if (j.few !== null) return "Too few to tell";
  return j.tier === "higher" ? "Higher than usual" : j.tier === "lower" ? "Lower than usual" : "About your usual";
}

/** The full sentence for a pill's hover and screen readers, worded by why when it's too few. */
export function tierSentence(j: Judged): string {
  const n = nText(j);
  switch (j.few) {
    case "n":
      return `Too few to tell · ${n} (${String(j.need)} needed)`;
    case "baseline":
      return `Too few to tell · too few in your ${fullAgainst(j)} · ${n}`;
    case "steady":
      // "your 30-day avg doesn't", "your other matches don't".
      return `Too few to tell · your ${fullAgainst(j)} ${j.against.endsWith("s") ? "don't" : "doesn't"} vary enough · ${n}`;
    case null:
      return [tierWord(j), comparisonText(j), overText(j)].filter((p) => p !== null).join(" · ");
  }
}

/** The pill's colour past the bar (flipped where lower is better); null for few and usual. */
export function pillTone(j: Judged): "up" | "down" | null {
  const d = dirOf(j.tier);
  if (d === null) return null;
  const tone = toneOf(d, j.lowerIsBetter);
  return tone === "same" ? null : tone;
}

interface Results { wins: number | null; losses: number | null; matches: number }

/** Win % over decided matches on both sides; null when the baseline has no matches or this side no decided one. */
export function winJudged(a: Results, base: Results, against: string): Judged | null {
  const n = (a.wins ?? 0) + (a.losses ?? 0);
  if (base.matches === 0 || n === 0) return null;
  return rateJudged(a.wins ?? 0, n, base.wins ?? 0, (base.wins ?? 0) + (base.losses ?? 0), { unit: "match", against });
}

/** Your goals over your shots, n = shots; null when the baseline has no matches or this side no shots. */
export function shootingJudged(a: AggregateWire, base: AggregateWire, against: string): Judged | null {
  const shots = a.totals.shots ?? 0;
  if (base.matches === 0 || shots === 0) return null;
  return rateJudged(a.totals.goals ?? 0, shots, base.totals.goals ?? 0, base.totals.shots ?? 0, { unit: "shot", against });
}
