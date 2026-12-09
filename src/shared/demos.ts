// Demos near goals and revenge demos: read-side only, from stored demos (match_demos) and goal clocks.
// Shared so the server's period stats and the remarks agree on what counts.
import { clockChecked, secondsBetween, type ClutchGoal, type ClutchMatch, type GoalClock } from "./clutch";

/** A demo is near a goal when it came this many seconds of game clock before it or fewer, in the same stretch. */
export const DEMO_NEAR_SECONDS = 5;

/** A revenge comes at least this long after the demo it pays back: respawn takes about 3 s, so a faster one is a mutual trade from one hit. */
export const REVENGE_MIN_SECONDS = 3;

/** And at most this long after it. */
export const REVENGE_MAX_SECONDS = 30;

/** One stored demo, in match order. */
export interface Demo {
  attackerKey: string;
  victimKey: string;
  /** Null with no clock reading. */
  clock: GoalClock | null;
  /** False between a goal and the next kickoff, and in the countdown. */
  inPlay: boolean;
  /** Settled goals before it: it falls in the stretch that ends with the goal of this idx. */
  goalsBefore: number;
}

/** A match's demos and what decides whether its near counts can be trusted. */
export interface MatchDemos {
  guid: string;
  /** Flagged goals_placed: a dropped goal merges its stretch with the next stored goal's. */
  goalsPlaced: boolean;
  /** Player keys seen on both teams. */
  switched: readonly string[];
  demos: readonly Demo[];
}

/** The match fields the near counts read; the server's `MyMatch` fits. */
export interface NearMatch extends ClutchMatch {
  me: { playerKey: string; teamNum: number | null } | null;
}

export interface NearCounts {
  yourDemos: number;
  /** Your demos near your team's goal. */
  nearScored: number;
  demoed: number;
  /** Times you were demoed near a goal against your team. */
  nearConceded: number;
}

export interface NearResult {
  counts: NearCounts;
  /** Matches left out whole, by reason. */
  skipped: { switched: string[]; goalsPlaced: string[]; clock: string[] };
}

/**
 * Your demos and the times you were demoed, and how many of each came in live play within
 * DEMO_NEAR_SECONDS before the goal ending their stretch, by your team or against it. Near, not
 * necessarily the cause. A match is left out when you switched teams (your team isn't one side
 * throughout), when it's flagged goals_placed, or when its goal clocks fail the Clutch clock check.
 */
export function nearGoalCounts(matches: readonly NearMatch[], demos: readonly MatchDemos[], goals: readonly ClutchGoal[]): NearResult {
  const demosOf = new Map(demos.map((d) => [d.guid, d]));
  const goalsOf = Map.groupBy(goals, (g) => g.matchGuid);
  const counts: NearCounts = { yourDemos: 0, nearScored: 0, demoed: 0, nearConceded: 0 };
  const skipped: NearResult["skipped"] = { switched: [], goalsPlaced: [], clock: [] };
  for (const m of matches) {
    const md = demosOf.get(m.guid);
    const me = m.me;
    if (!md || typeof me?.teamNum !== "number") continue;
    if (md.switched.includes(me.playerKey)) {
      skipped.switched.push(m.guid);
      continue;
    }
    if (md.goalsPlaced) {
      skipped.goalsPlaced.push(m.guid);
      continue;
    }
    // Readonly, so clockChecked's guard narrows it to clocked goals.
    const ordered: readonly ClutchGoal[] = (goalsOf.get(m.guid) ?? []).toSorted((a, b) => a.idx - b.idx);
    if (!clockChecked(m, ordered)) {
      skipped.clock.push(m.guid);
      continue;
    }
    for (const d of md.demos) {
      const yours = d.attackerKey === me.playerKey;
      if (!yours && d.victimKey !== me.playerKey) continue;
      if (yours) counts.yourDemos++;
      else counts.demoed++;
      const g = ordered.find((x) => x.idx === d.goalsBefore);
      if (!d.inPlay || !d.clock || !g) continue;
      const gap = gapBetween(d.clock, g.clock);
      if (gap === null || gap < 0 || gap > DEMO_NEAR_SECONDS) continue;
      const ourGoal = g.teamNum === me.teamNum;
      if (yours && ourGoal) counts.nearScored++;
      if (!yours && !ourGoal) counts.nearConceded++;
    }
  }
  return { counts, skipped };
}

/**
 * Your demos on a player between REVENGE_MIN_SECONDS and REVENGE_MAX_SECONDS of game clock after they
 * demoed you, in one match's demos. Each demo on you is paid back at most once: each of yours, in
 * order, pays the oldest unpaid one still in its window, which gives the most paybacks. It crosses goals
 * (the clock stops in replays); demos without a clock are skipped.
 */
export function revenges(demos: readonly Demo[], mine: string): number {
  const paid = new Set<Demo>();
  for (const [i, back] of demos.entries()) {
    const at = back.clock;
    if (back.attackerKey !== mine || !at) continue;
    const owed = demos
      .slice(0, i)
      .find((d) => d.attackerKey === back.victimKey && d.victimKey === mine && d.clock !== null && !paid.has(d) && inWindow(gapBetween(d.clock, at)));
    if (owed) paid.add(owed);
  }
  return paid.size;
}

/** Revenges over matches, each by your player key in it; a match with no demos row or no you has none. */
export function revengeCount(matches: readonly Pick<NearMatch, "guid" | "me">[], demos: readonly MatchDemos[]): number {
  const demosOf = new Map(demos.map((d) => [d.guid, d.demos]));
  return matches.reduce((n, m) => n + (m.me ? revenges(demosOf.get(m.guid) ?? [], m.me.playerKey) : 0), 0);
}

const inWindow = (gap: number | null) => gap !== null && gap >= REVENGE_MIN_SECONDS && gap <= REVENGE_MAX_SECONDS;

/** secondsBetween, or null when `a` reads overtime and the later `b` regulation: that order can't happen, so no gap is trusted. */
const gapBetween = (a: GoalClock, b: GoalClock): number | null => (a.overtime && !b.overtime ? null : secondsBetween(a, b));
