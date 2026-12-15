// Aggregates over your matches. An empty set gives nulls rather than zeros, so a page never shows
// a stat nothing was measured for.
import { BASELINE_DAYS, BASELINE_MIN_N } from "./constants";
import type { FlagReason } from "./flags";
import { daysBefore } from "./periods";
import type { Result, ResultInput } from "./result";

/** Your player row in a match. The extras are null until computed; the car stats also for a match without car state. */
export interface MyRow {
  playerKey: string;
  teamNum: number | null;
  score: number;
  goals: number;
  shots: number;
  assists: number;
  saves: number;
  demos: number;
  /** Null until computed, like the extras; also on a match computed before demos were recorded. */
  demosTaken: number | null;
  touches: number;
  hardestShotKmh: number | null;
  woodworkHits: number | null;
  aerialTouches: number | null;
  carMs: number | null;
  boostAvg: number | null;
  supersonicMs: number | null;
  emptyBoostMs: number | null;
}

/** A match as pages read it: you are `me`, null when spectated. */
export interface MyMatch {
  guid: string;
  startedAt: number;
  endedAt: number;
  playlistId: number | null;
  arena: string | null;
  endKind: ResultInput["endKind"];
  closedVia: ResultInput["closedVia"];
  overtime: boolean;
  scoreTeam0: number | null;
  scoreTeam1: number | null;
  winnerTeamNum: number | null;
  mvpKey: string | null;
  /** Why the match is flagged; [] when it isn't. */
  flags: FlagReason[];
  me: MyRow | null;
  result: Result | null;
  /** Your goals. */
  goals: { speedKmh: number | null; ownGoal: boolean }[];
  /** Your statfeed counts by event name. */
  statfeed: Record<string, number>;
  /** Your friends who were on your team at any point, by PrimaryId; [] with no team of yours. */
  friends: string[];
}

const COUNTED = ["goals", "assists", "saves", "shots", "demos", "score"] as const;
type Counted = (typeof COUNTED)[number];

export interface Aggregate {
  matches: number;
  wins: number | null;
  losses: number | null;
  noResult: number | null;
  /** Wins over decided matches. */
  winPct: number | null;
  leftEarly: number | null;
  mvps: number | null;
  totals: Record<Counted, number | null>;
  perGame: Record<Counted, number | null>;
  /** Sample SD (n − 1) of each stat per match, for noise tests against this aggregate; null under 2 matches. */
  sd: Record<Counted, number | null>;
  shootingPct: number | null;
  bestWinStreak: number | null;
  bestLossStreak: number | null;
  /** The streak at the latest decided match. */
  endedOn: { result: Result; length: number } | null;
  /** The matches with extras computed; the extras below are over these only. */
  extrasMatches: number;
  hardestShotKmh: number | null;
  /** Own goals don't count. */
  fastestGoalKmh: number | null;
  woodworkHits: number | null;
  aerialTouches: number | null;
  /** Weighted by car time. */
  boostAvg: number | null;
  supersonicShare: number | null;
  emptyBoostShare: number | null;
  /**
   * Demos you took, over the matches that have them; `netPerGame` is demos given minus taken per game over
   * those same matches, and `sd` is taken's sample SD over them (null under 2). Null when none has them.
   */
  demosTaken: { matches: number; total: number; perGame: number; netPerGame: number; sd: number | null } | null;
  statfeed: Record<string, number>;
}

export type Played = MyMatch & { me: MyRow };

/** The per-match stats Recap, Trends and the demo remarks judge as means; Trends' per-game metrics are a subset. */
export type StatId = "score" | "goals" | "assists" | "saves" | "shots" | "demos" | "demosTaken";

export interface Sample { mean: number; sd: number | null; n: number }

/** The fields a sample reads; structural, so the server's Aggregate and the page's wire copy both fit. */
type Sampled = Pick<Aggregate, "perGame" | "sd" | "matches" | "demosTaken">;

/** A stat's per-match mean, SD and match count; Demos taken over only the matches that have it. */
export function sampleOf(a: Sampled, id: StatId): Sample | null {
  if (id === "demosTaken") return a.demosTaken && { mean: a.demosTaken.perGame, sd: a.demosTaken.sd, n: a.demosTaken.matches };
  const mean = a.perGame[id];
  return mean === null ? null : { mean, sd: a.sd[id], n: a.matches };
}

/** The baseline side of a mean comparison: null under BASELINE_MIN_N of its own matches, so it reads too few in the baseline. */
export const comparedSample = (b: Sample | null): Sample | null => (b !== null && b.n >= BASELINE_MIN_N ? b : null);

const ratio = (num: number, den: number) => (den === 0 ? null : num / den);
export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
// A loop, not Math.max(...xs): a long history passes more values than a call takes as arguments.
export const maxOrNull = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => Math.max(a, b)) : null);
const nullCounts = () => Object.fromEntries(COUNTED.map((k) => [k, null])) as Record<Counted, null>;
/** Sample SD (n − 1); null under 2 values. */
export function sampleSd(xs: readonly number[]): number | null {
  if (xs.length < 2) return null;
  const mean = sum(xs) / xs.length;
  return Math.sqrt(sum(xs.map((x) => (x - mean) ** 2)) / (xs.length - 1));
}

/**
 * The run at the latest decided match, and the longest runs of wins and of losses. bestWinEndedAt is the start of
 * the longest win run's last match (the first run to reach that length); no-result matches neither break nor end a run.
 */
export function streaks(played: readonly { startedAt: number; result: Result | null }[]) {
  let bestWin = 0;
  let bestWinEndedAt: number | null = null;
  let bestLoss = 0;
  let run: Aggregate["endedOn"] = null;
  for (const { startedAt, result } of [...played].sort((a, b) => a.startedAt - b.startedAt)) {
    if (result === null) continue;
    const length: number = run !== null && run.result === result ? run.length + 1 : 1;
    run = { result, length };
    if (result === "loss") bestLoss = Math.max(bestLoss, length);
    else if (length > bestWin) {
      bestWin = length;
      bestWinEndedAt = startedAt;
    }
  }
  return { bestWinStreak: bestWin, bestWinEndedAt, bestLossStreak: bestLoss, endedOn: run };
}

// Picked, not spread: streaks() carries fields (bestWinEndedAt) no aggregate shows.
const pickStreaks = ({ bestWinStreak, bestLossStreak, endedOn }: ReturnType<typeof streaks>) => ({ bestWinStreak, bestLossStreak, endedOn });

const NO_EXTRAS = { extrasMatches: 0, hardestShotKmh: null, fastestGoalKmh: null, woodworkHits: null, aerialTouches: null, boostAvg: null, supersonicShare: null, emptyBoostShare: null };

function extras(played: readonly Played[]): Pick<Aggregate, keyof typeof NO_EXTRAS> {
  // woodwork_hits is null exactly when a match's extras weren't computed.
  const computed = played.filter((m): m is Played & { me: MyRow & { woodworkHits: number } } => m.me.woodworkHits !== null);
  if (!computed.length) return NO_EXTRAS;
  const rows = computed.map((m) => m.me);
  const withCar = rows.filter((r): r is (typeof rows)[number] & { carMs: number } => r.carMs !== null);
  const carMs = sum(withCar.map((r) => r.carMs));
  // With car_ms set, boost_avg is null only at car_ms 0, which weighs nothing, and the ms columns are never null.
  return {
    extrasMatches: computed.length,
    hardestShotKmh: maxOrNull(rows.flatMap((r) => (r.hardestShotKmh === null ? [] : [r.hardestShotKmh]))),
    fastestGoalKmh: maxOrNull(computed.flatMap((m) => m.goals.flatMap((g) => (g.ownGoal || g.speedKmh === null ? [] : [g.speedKmh])))),
    woodworkHits: sum(rows.map((r) => r.woodworkHits)),
    aerialTouches: sum(rows.map((r) => r.aerialTouches ?? 0)),
    boostAvg: ratio(sum(withCar.map((r) => (r.boostAvg ?? 0) * r.carMs)), carMs),
    supersonicShare: ratio(sum(withCar.map((r) => r.supersonicMs ?? 0)), carMs),
    emptyBoostShare: ratio(sum(withCar.map((r) => r.emptyBoostMs ?? 0)), carMs),
  };
}

// Its own subset, not the extras': a match computed before demos were recorded has extras but no taken, and
// counting it as 0 would deflate taken and inflate the net.
function demosTaken(played: readonly Played[]): Aggregate["demosTaken"] {
  const rows = played.flatMap((m) => (m.me.demosTaken === null ? [] : [{ given: m.me.demos, taken: m.me.demosTaken }]));
  if (!rows.length) return null;
  const total = sum(rows.map((r) => r.taken));
  return {
    matches: rows.length,
    total,
    perGame: total / rows.length,
    netPerGame: (sum(rows.map((r) => r.given)) - total) / rows.length,
    sd: sampleSd(rows.map((r) => r.taken)),
  };
}

/** Over the matches you played; spectated ones are skipped. */
export function aggregate(rows: readonly MyMatch[]): Aggregate {
  const played = rows.filter((m): m is Played => m.me !== null);
  const n = played.length;
  if (n === 0) {
    return {
      matches: 0,
      wins: null,
      losses: null,
      noResult: null,
      winPct: null,
      leftEarly: null,
      mvps: null,
      totals: nullCounts(),
      perGame: nullCounts(),
      sd: nullCounts(),
      shootingPct: null,
      bestWinStreak: null,
      bestLossStreak: null,
      endedOn: null,
      ...NO_EXTRAS,
      demosTaken: null,
      statfeed: {},
    };
  }
  const wins = played.filter((m) => m.result === "win").length;
  const losses = played.filter((m) => m.result === "loss").length;
  const totals = Object.fromEntries(COUNTED.map((k) => [k, sum(played.map((m) => m.me[k]))])) as Record<Counted, number>;
  const statfeed: Record<string, number> = {};
  for (const m of played) for (const [event, count] of Object.entries(m.statfeed)) statfeed[event] = (statfeed[event] ?? 0) + count;
  return {
    matches: n,
    wins,
    losses,
    noResult: n - wins - losses,
    winPct: ratio(wins, wins + losses),
    leftEarly: played.filter((m) => m.endKind === "left").length,
    mvps: played.filter((m) => m.mvpKey === m.me.playerKey).length,
    totals,
    perGame: Object.fromEntries(COUNTED.map((k) => [k, totals[k] / n])) as Record<Counted, number>,
    sd: Object.fromEntries(COUNTED.map((k) => [k, sampleSd(played.map((m) => m.me[k]))])) as Record<Counted, number | null>,
    shootingPct: ratio(totals.goals, totals.shots),
    ...pickStreaks(streaks(played)),
    ...extras(played),
    demosTaken: demosTaken(played),
    statfeed,
  };
}

/** One aggregate per playlist you played, by id, the unknown playlist last. */
export function byPlaylist(rows: readonly MyMatch[]): { playlistId: number | null; aggregate: Aggregate }[] {
  return [...Map.groupBy(rows.filter((m) => m.me !== null), (m) => m.playlistId).entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a - b))
    .map(([playlistId, ms]) => ({ playlistId, aggregate: aggregate(ms) }));
}

/**
 * A session's baseline: the matches from the same local clock time BASELINE_DAYS calendar days
 * earlier up to the session's start. The caller filters the rows first, so it follows the filters.
 */
export function baseline(rows: readonly MyMatch[], sessionStart: number): Aggregate {
  const from = daysBefore(sessionStart, BASELINE_DAYS);
  return aggregate(rows.filter((m) => m.startedAt >= from && m.startedAt < sessionStart));
}
