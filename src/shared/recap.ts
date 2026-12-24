// The season recap's pure core: when a season's recap is available, whether it clears the floor, and
// the Season in numbers card. The server picks the counted matches (Trends' path, filters ignored);
// everything here works on what it is handed, so the rules hold the same for every caller.
import { aggregate, byPlaylist, type Played } from "./aggregate";
import { dayOf, dayStart, daysBetween, shiftDay, type PeriodRange } from "./periods";

/** Counted matches a finished season needs for a recap. */
export const RECAP_FLOOR = 30;
/** Local days after a season ends before its recap opens, so a late season-date fix can still move matches. */
export const RECAP_WAIT_DAYS = 3;

export type RecapStatus =
  | { state: "running" }
  | { state: "waiting"; availableAt: number }
  | { state: "below_floor"; availableAt: number; counted: number; floor: number }
  | { state: "ready"; availableAt: number; counted: number };

/**
 * A season's recap state at `now`. Only a range that has ended counts as finished: a running season,
 * the open-ended newest one and one not begun yet (its range ends after now) are all `running`.
 * The wait is counted in calendar days at the cutoff hour, so it stays DST-safe.
 */
export function recapStatus(range: PeriodRange, now: number, counted: number): RecapStatus {
  if (range.running || range.to > now) return { state: "running" };
  const availableAt = dayStart(shiftDay(dayOf(range.to), RECAP_WAIT_DAYS));
  if (now < availableAt) return { state: "waiting", availableAt };
  if (counted < RECAP_FLOOR) return { state: "below_floor", availableAt, counted, floor: RECAP_FLOOR };
  return { state: "ready", availableAt, counted };
}

export type Coverage = { partial: false; weeks: number; of: number } | { partial: true; weeks: number; of: number; from: string };

export interface SeasonNumbers {
  matches: number;
  wins: number;
  losses: number;
  noResult: number;
  goals: number;
  assists: number;
  saves: number;
  /** Summed match durations. */
  playedMs: number;
  /** Distinct local days with a counted match. */
  days: number;
  /** The playlist with most matches; a tie goes to the lower id. */
  mostPlayed: number | null;
  /** Every playlist played, most matches first. */
  byPlaylist: { playlistId: number | null; matches: number; wins: number; losses: number }[];
  coverage: Coverage;
}

/**
 * How much of a finished season tracking saw. Tracking started on `trackingStartDay`, the day of
 * your first counted match ever. Weeks round to whole, so a start a day late still reads as full.
 */
export function coverageOf(range: PeriodRange, trackingStartDay: string): Coverage {
  const startDay = dayOf(range.from ?? range.to);
  const endDay = dayOf(range.to);
  const of = Math.max(1, Math.round(daysBetween(startDay, endDay) / 7));
  // Tracking that began after the range ended saw none of it; inside the range, any part reads as at least a week.
  if (trackingStartDay > endDay) return { partial: true, weeks: 0, of, from: trackingStartDay };
  const weeks = trackingStartDay <= startDay ? of : Math.max(1, Math.round(daysBetween(trackingStartDay, endDay) / 7));
  return weeks < of ? { partial: true, weeks, of, from: trackingStartDay } : { partial: false, weeks: of, of };
}

/** Summed match durations; a match with no end time (`endedAt` 0, no events) adds none and is counted in `clamped`. */
export function playedTime(ms: readonly Played[]): { playedMs: number; clamped: number } {
  let playedMs = 0;
  let clamped = 0;
  for (const m of ms) {
    const d = m.endedAt - m.startedAt;
    if (d < 0) clamped++;
    else playedMs += d;
  }
  return { playedMs, clamped };
}

/** The accounts that played the counted matches, most matches first; `counted` is in start order, so a tie goes to the one played first. */
export function accountsPlayed(counted: readonly Played[]): { id: string; matches: number }[] {
  const matches = new Map<string, number>();
  // A human's player key is their PrimaryId.
  for (const { me } of counted) matches.set(me.playerKey, (matches.get(me.playerKey) ?? 0) + 1);
  return [...matches].map(([id, n]) => ({ id, matches: n })).sort((a, b) => b.matches - a.matches);
}

/**
 * The Season in numbers card over a finished season's counted matches. The counts come from the same
 * `aggregate` Trends uses, so they agree with it. `clampedDurations` is how many matches had no end
 * time (`endedAt` 0, a match with no events) and added nothing to `playedMs`.
 */
export function seasonNumbers(counted: readonly Played[], range: PeriodRange, trackingStartDay: string): { numbers: SeasonNumbers; clampedDurations: number } {
  const all = aggregate(counted);
  const { playedMs, clamped: clampedDurations } = playedTime(counted);
  // A stable sort keeps byPlaylist's id order within a tie, so the lower id leads.
  const rows = byPlaylist(counted)
    .map(({ playlistId, aggregate: a }) => ({ playlistId, matches: a.matches, wins: a.wins ?? 0, losses: a.losses ?? 0 }))
    .sort((a, b) => b.matches - a.matches);
  return {
    numbers: {
      matches: all.matches,
      wins: all.wins ?? 0,
      losses: all.losses ?? 0,
      noResult: all.noResult ?? 0,
      goals: all.totals.goals ?? 0,
      assists: all.totals.assists ?? 0,
      saves: all.totals.saves ?? 0,
      playedMs,
      days: new Set(counted.map((m) => dayOf(m.startedAt))).size,
      mostPlayed: rows[0]?.playlistId ?? null,
      byPlaylist: rows,
      coverage: coverageOf(range, trackingStartDay),
    },
    clampedDurations,
  };
}
