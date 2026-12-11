// A shown number judged against a baseline on the house noise tiers, and the words
// for it: the pill's tier, the average and n under the value, and the full sentence for hover and screen
// readers. Pure, so Recap, Trends and Friends share one wording.
import { BASELINE_MIN_N } from "../../shared/constants";
import { MIN_N, SESSION_MIN_N, tier, twoProportionZ, twoSampleZ, type Tier } from "../../shared/noise";
import type { AggregateWire } from "../../shared/schemas/responses";
import { decimal, plural } from "./format";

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

/** Why a number is "few": too few on its own side, too few in the baseline, or a baseline with no spread. */
export type Few = "n" | "baseline" | "steady";

/**
 * A number and its tier. `value` and `avg` are a share (0–1) when `rate`, else a per-match mean; `avg` is
 * null with no usable baseline. `n` counts `unit`s on the session side, and `need` is the floor it's held to.
 * `against` names the baseline ("30-day avg"). `lowerIsBetter` flips only the colour.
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
}

interface Opts { against: string; lowerIsBetter?: boolean }

/** A tier past the bar reads usual when the shown numbers don't move, so a pill never says higher beside an equal one. */
const settled = (t: Tier, shownSame: boolean): Tier => ((t === "higher" || t === "lower") && shownSame ? "usual" : t);

/**
 * Rate k1/n1 against k2/n2 by the two-proportion z; too few under MIN_N on either side. Callers pass n1 > 0. A side
 * past 100% (more goals than shots, as goals not counted as shots allow) is judged at 100%: the z needs k ≤ n. A gap
 * past the bar that rounds to 0 shown points reads usual, so the pill never says higher beside an equal average.
 */
export function rateJudged(k1: number, n1: number, k2: number, n2: number, o: Opts & { unit: "match" | "shot" }): Judged {
  const z = n1 < MIN_N || n2 < MIN_N ? null : twoProportionZ(Math.min(k1, n1), n1, Math.min(k2, n2), n2);
  const few: Few | null = n1 < MIN_N ? "n" : n2 < MIN_N ? "baseline" : z === null ? "steady" : null;
  const value = k1 / n1;
  const avg = n2 === 0 ? null : k2 / n2;
  return { tier: settled(tier(z), avg !== null && pct(value) === pct(avg)), z, few, n: n1, need: MIN_N, unit: o.unit, value, avg, rate: true, against: o.against, lowerIsBetter: o.lowerIsBetter ?? false };
}

/**
 * A per-match mean against the baseline's by the two-sample z; a null baseline is too thin to compare. A
 * very steady stat can pass the bar on a move that rounds under 3%; it reads usual, so the pill never says
 * higher beside "up 0%".
 */
export function meanJudged(s: { mean: number; n: number }, b: { mean: number; sd: number | null; n: number } | null, o: Opts): Judged {
  const z = b === null ? null : twoSampleZ(s, b);
  const few: Few | null = s.n < SESSION_MIN_N ? "n" : b === null ? "baseline" : z === null ? "steady" : null;
  return { tier: settled(tier(z), vsAverage(s.mean, b?.mean ?? null)?.dir === "same"), z, few, n: s.n, need: SESSION_MIN_N, unit: "match", value: s.mean, avg: b?.mean ?? null, rate: false, against: o.against, lowerIsBetter: o.lowerIsBetter ?? false };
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

/** "up 52 pts from 30-day avg (48%)" past the bar, else just the average. */
export function comparisonText(j: Judged): string | null {
  const avg = avgText(j);
  const d = dirOf(j.tier);
  return d === null || avg === null ? avg : `${d} ${amountText(j) ?? ""} from ${avg}`;
}

/** "9 matches", "32 shots", "12 goals", "7 demos". */
export const nText = (j: Judged): string => (j.unit === "match" ? plural(j.n, "match", "matches") : plural(j.n, j.unit));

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
      return `Too few to tell · too few in your ${j.against} · ${n}`;
    case "steady":
      // "your 30-day avg doesn't", "your other matches don't".
      return `Too few to tell · your ${j.against} ${j.against.endsWith("s") ? "don't" : "doesn't"} vary enough · ${n}`;
    case null:
      return [tierWord(j), comparisonText(j), n].filter((p) => p !== null).join(" · ");
  }
}

/** The pill's colour past the bar (flipped where lower is better); null for few and usual. */
export function pillTone(j: Judged): "up" | "down" | null {
  const d = dirOf(j.tier);
  if (d === null) return null;
  const tone = toneOf(d, j.lowerIsBetter);
  return tone === "same" ? null : tone;
}

/** The per-match stats Recap and Trends judge as means; Trends' per-game metrics are a subset. */
export type StatId = "score" | "goals" | "assists" | "saves" | "shots" | "demos" | "demosTaken";

interface Sample { mean: number; sd: number | null; n: number }

/** A stat's per-match mean, SD and match count; Demos taken over only the matches that have it. */
export function sampleOf(a: AggregateWire, id: StatId): Sample | null {
  if (id === "demosTaken") return a.demosTaken && { mean: a.demosTaken.perGame, sd: a.demosTaken.sd, n: a.demosTaken.matches };
  const mean = a.perGame[id];
  return mean === null ? null : { mean, sd: a.sd[id], n: a.matches };
}

/** The baseline side of a mean comparison: null under BASELINE_MIN_N of its own matches, so it reads too few in the baseline. */
export const comparedSample = (b: Sample | null): Sample | null => (b !== null && b.n >= BASELINE_MIN_N ? b : null);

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
