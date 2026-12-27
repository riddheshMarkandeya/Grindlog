// A session against your usual, each match with its own compare group: the per-group aggregates, the gates that decide
// which groups can be compared, and the z over the ones left. Pure, so Recap and the remarks judge one way.
import { aggregate, baseline, comparedSample, sampleOf, sum, type Aggregate, type MyMatch, type Sample, type StatId } from "./aggregate";
import { BASELINE_MIN_N } from "./constants";
import { MIN_N, SESSION_MIN_N, stratifiedMeanZ, stratifiedRateZ } from "./noise";

/** The least share of a session a playful line about all of it (the mood, the share card's headline) may be judged on:
 * under it, 4–0 at 2v2 with 0–6 at a size with no history would read "great". */
export const COMPARED_MIN_SHARE = 0.75;

/** The aggregate fields a comparison reads; structural, so the server's Aggregate and the page's wire copy both fit. */
export type ComparedSide = Pick<Aggregate, "matches" | "wins" | "losses" | "totals" | "perGame" | "sd" | "demosTaken">;

export interface GroupComparison<A = ComparedSide> {
  /** The compare group's name: "2v2", "Honor Duel", "Extra 2v2", "private 2v1". */
  group: string;
  session: A;
  /** The group's matches in the BASELINE_DAYS before the session. */
  baseline: A;
}

/** One entry per compare group in the session, most matches first; a match with no group is in none. */
export function compareGroups<M extends MyMatch>(session: readonly M[], before: readonly M[], sessionStart: number, groupOf: (m: M) => string | null): GroupComparison<Aggregate>[] {
  const earlier = Map.groupBy(before, groupOf);
  return [...Map.groupBy(session, groupOf)]
    .flatMap(([group, rows]) => (group === null ? [] : [{ group, session: aggregate(rows), baseline: baseline(earlier.get(group) ?? [], sessionStart) }]))
    .sort((a, b) => b.session.matches - a.session.matches);
}

/** Whether a group has enough earlier matches to be compared at all. */
export const hasBaseline = (g: GroupComparison): boolean => g.baseline.matches >= BASELINE_MIN_N;

/** Matches with a result. */
export const decided = (a: Pick<ComparedSide, "wins" | "losses">): number => (a.wins ?? 0) + (a.losses ?? 0);

export interface GroupCount { group: string; matches: number; decided: number; earlier: number; earlierDecided: number; compared: boolean }

/** Each group's matches, and those with a result, in the session and before it, and whether it has enough to be compared. */
export const groupCounts = (comparison: readonly GroupComparison[]): GroupCount[] =>
  comparison.map((g) => ({ group: g.group, matches: g.session.matches, decided: decided(g.session), earlier: g.baseline.matches, earlierDecided: decided(g.baseline), compared: hasBaseline(g) }));

/** Why a number is "few": too few on its own side, too few in the baseline, or a baseline with no spread. */
export type Few = "n" | "baseline" | "steady";

/** A stat over the compared matches only: `value` and `avg` cover the same groups in the same shares, so the gap is like for like. */
export interface Compared {
  z: number | null;
  few: Few | null;
  /** The stat's own n over the compared groups: matches, matches with taken, decided matches or shots. */
  n: number;
  /** The session's floor that n is held to. */
  need: number;
  value: number;
  /** Null when no group's baseline has enough of the stat. */
  avg: number | null;
}

interface Weighed { n: number; value: number; avg: number | null }

function compared(z: number | null, few: Few | null, need: number, groups: readonly Weighed[]): Compared {
  const n = sum(groups.map((g) => g.n));
  const share = (of: (g: Weighed) => number) => (n === 0 ? 0 : sum(groups.map((g) => (g.n / n) * of(g))));
  const avg = groups.length === 0 || groups.some((g) => g.avg === null) ? null : share((g) => g.avg ?? 0);
  return { z: few === null ? z : null, few, n, need, value: share((g) => g.value), avg };
}

/**
 * A per-match stat, group by group. A group needs, in order: BASELINE_MIN_N baseline matches, a session match with the
 * stat (its weight divides by it), BASELINE_MIN_N baseline matches with the stat, and spread in them. SESSION_MIN_N
 * holds for what's left. When a gate takes the last group, the reason is that gate's. Null when no group passes the
 * first one: there's nothing to compare with.
 */
export function comparedMean(comparison: readonly GroupComparison[], id: StatId): Compared | null {
  const groups = comparison.filter(hasBaseline);
  if (!groups.length) return null;
  const measured = groups.flatMap((g) => {
    const s = sampleOf(g.session, id);
    return s !== null && s.n > 0 ? [{ s, b: comparedSample(sampleOf(g.baseline, id)) }] : [];
  });
  const enough = measured.filter((g): g is { s: Sample; b: Sample } => g.b !== null);
  const varied = enough.filter((g) => g.b.sd !== null && g.b.sd > 0);
  const left = varied.length ? varied : enough.length ? enough : measured;
  const n = sum(left.map((g) => g.s.n));
  const few: Few | null = n < SESSION_MIN_N ? "n" : !enough.length ? "baseline" : !varied.length ? "steady" : null;
  return compared(stratifiedMeanZ(varied), few, SESSION_MIN_N, left.map(({ s, b }) => ({ n: s.n, value: s.mean, avg: b?.mean ?? null })));
}

/** A rate's k and n on one side: wins over decided matches, or goals over shots. */
export const RATES = {
  win: (a: ComparedSide) => ({ k: a.wins ?? 0, n: decided(a) }),
  shooting: (a: ComparedSide) => ({ k: a.totals.goals ?? 0, n: a.totals.shots ?? 0 }),
};
export type RateId = keyof typeof RATES;

/** A rate, group by group, under the same gates as a mean but for the spread; `need` is the session's floor. */
export function comparedRate(comparison: readonly GroupComparison[], id: RateId, need: number = MIN_N): Compared | null {
  const groups = comparison.filter(hasBaseline);
  if (!groups.length) return null;
  const measured = groups.map((g) => ({ s: RATES[id](g.session), b: RATES[id](g.baseline) })).filter((g) => g.s.n > 0);
  const enough = measured.filter((g) => g.b.n >= BASELINE_MIN_N);
  const left = enough.length ? enough : measured;
  const z = stratifiedRateZ(enough.map(({ s, b }) => ({ k1: s.k, n1: s.n, k2: b.k, n2: b.n })));
  const n = sum(left.map((g) => g.s.n));
  const few: Few | null = n < need ? "n" : !enough.length ? "baseline" : z === null ? "steady" : null;
  return compared(z, few, need, left.map(({ s, b }) => ({ n: s.n, value: s.k / s.n, avg: enough.length ? b.k / b.n : null })));
}
