// The house noise method: whether a number differs from its baseline by more than chance would.
// Pure and shared, so the server's rules registry and the web read the same constants and maths.

/** Standard errors a difference needs before it's called higher or lower than usual. Scanning many
 *  stats at once, 2 would flag noise too often; at 2.5 one comparison on pure noise flags ~1.2%. */
export const NOISE_Z = 2.5;
/** Session matches a per-match comparison needs: under 5, one odd match moves the mean too far. */
export const SESSION_MIN_N = 5;
/** Highlights shown at most when many stats are scanned at once, clearest first. */
export const STOOD_OUT_MAX = 3;
/** Matches a rate needs before a firm "no sign": at 60 a ~18-point drop in a win % would show, at 30 only a
 *  ~24-point one. Also the fewest matches in all before any verdict past "too few". */
export const FIRM_N = 60;
/** Below this many matches a rate can't say anything, and is never coloured. */
export const MIN_N = 10;

/** Wilson 95% interval as [lo, hi]: sane for small counts and at 0% or 100%; the whole range with no matches. */
export function wilson(w: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = w / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}

/** z of rate k1/n1 against k2/n2 on the pooled rate; null with an empty side or no spread at all. */
export function twoProportionZ(k1: number, n1: number, k2: number, n2: number): number | null {
  if (n1 === 0 || n2 === 0) return null;
  const pooled = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  if (se === 0) return null;
  return (k1 / n1 - k2 / n2) / se;
}

/** A t statistic on `df` degrees of freedom mapped onto the normal scale (a closed-form approximation
 *  that errs on the cautious side), so a small baseline's shaky SD needs a bigger gap to reach the bar. */
export function tToZ(t: number, df: number): number {
  return (t * (1 - 1 / (4 * df))) / Math.sqrt(1 + (t * t) / (2 * df));
}

/**
 * z of a session's per-match mean against the baseline's, on the baseline's spread; null when the
 * session has under SESSION_MIN_N matches, or the baseline under 2 matches or no spread (can't tell).
 */
export function twoSampleZ(s: { mean: number; n: number }, b: { mean: number; sd: number | null; n: number }): number | null {
  if (s.n < SESSION_MIN_N || b.n < 2 || b.sd === null || b.sd === 0) return null;
  return tToZ((s.mean - b.mean) / (b.sd * Math.sqrt(1 / s.n + 1 / b.n)), b.n - 1);
}

export type Tier = "few" | "usual" | "higher" | "lower";

/** The wording tier of a z: raw direction only ("lower is better" is the caller's colour). "few" also
 *  covers a baseline with no spread, which a big baseline can hit: word "Too few" by n, not by tier. */
export function tier(z: number | null): Tier {
  if (z === null) return "few";
  if (Math.abs(z) < NOISE_Z) return "usual";
  return z > 0 ? "higher" : "lower";
}
