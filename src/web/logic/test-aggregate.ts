// An aggregate for unit tests: 4 matches (3–1), 4 goals from 10 shots, with any field overridden.
import type { AggregateWire } from "../../shared/schemas/responses";

export const agg = (over: Partial<AggregateWire>): AggregateWire => ({
  matches: 4, wins: 3, losses: 1, noResult: 0, winPct: 0.75, leftEarly: 0, mvps: 2,
  totals: { goals: 4, assists: 1, saves: 3, shots: 10, demos: 0, score: 1600 },
  perGame: { goals: 1, assists: 0.25, saves: 0.75, shots: 2.5, demos: 0, score: 400 },
  sd: { goals: 1, assists: 0.5, saves: 1, shots: 1.5, demos: 0.5, score: 150 },
  shootingPct: 0.4, bestWinStreak: 3, bestLossStreak: 1, endedOn: { result: "win", length: 2 },
  extrasMatches: 0, hardestShotKmh: null, fastestGoalKmh: null, woodworkHits: null, aerialTouches: null, boostAvg: null, supersonicShare: null, emptyBoostShare: null, demosTaken: null,
  statfeed: {},
  ...over,
});

/** An aggregate with no matches. */
export const none = agg({ matches: 0, wins: null, losses: null, winPct: null, mvps: null, shootingPct: null, bestWinStreak: null, bestLossStreak: null, endedOn: null });
