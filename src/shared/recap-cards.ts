// The season recap's fact cards over a ready season's counted matches: Teammates, Best night, Streaks,
// Comebacks, Close games and New records. Each card is a count with its n and a gate; a gated card is
// null (no filler) and listed with why. Pure: the server gathers the matches, goals, sessions and friends.
import { maxOrNull, streaks, sum, type Played } from "./aggregate";
import { clutchStats, type ClutchGoal, type ClutchStats } from "./clutch";
import { dayOf } from "./periods";
import { playedTime, RECAP_FLOOR } from "./recap";
import { withTeammate } from "./teammate-filter";

/** Matches with your top friend before the Teammates card shows. */
export const TOP_FRIEND_MIN = 10;
/** Counted matches on the busiest day before Best night shows. */
export const BUSIEST_DAY_MIN = 5;
/** Counted matches in the best session before its line shows. */
export const BEST_SESSION_MIN = 5;
/** The longest win run before Streaks shows. */
export const WIN_RUN_MIN = 3;
/** Comebacks before the Comebacks card shows. */
export const COMEBACK_MIN = 1;
/** Matches 2+ up before the leads-held line shows. */
export const LEADS_HELD_MIN = 10;
/** One-goal matches before Close games shows. */
export const CLOSE_MIN = 5;

export interface CardsInput {
  /** The season's counted matches, in start order. */
  counted: readonly Played[];
  goals: readonly ClutchGoal[];
  /** Every session cut over all recorded matches, oldest first. */
  sessions: readonly { guids: readonly string[] }[];
  friends: readonly { id: string; name: string }[];
  /** Counted matches before the season's start, in start order. */
  earlier: readonly Played[];
  /** Goals of the earlier matches; read only once New records gets past its previous-season floor. */
  earlierGoals: () => readonly ClutchGoal[];
  /** The season a time falls in; null before the first season. */
  seasonOf: (ms: number) => { id: number; name: string } | null;
}

export interface TeammateLine {
  id: string;
  name: string;
  matches: number;
  wins: number;
  losses: number;
}

export interface BusiestDay {
  day: string;
  matches: number;
  wins: number;
  losses: number;
  playedMs: number;
  /** Your goals. */
  goals: number;
}

export interface RecapCards {
  teammates: { top: TeammateLine; others: TeammateLine[]; solo: { matches: number; of: number } } | null;
  bestNight: { busiestDay: BusiestDay; bestSession: { startedAt: number; matches: number; wins: number; losses: number } | null } | null;
  streaks: { win: number; winEndedAt: number; loss: number } | null;
  comebacks: {
    n: number;
    of: number;
    leadsHeld: { n: number; of: number } | null;
    /** The biggest comeback: its deficit, the score at it and the final score, yours first. */
    biggest: { startedAt: number; by: number; at: string; score: string };
  } | null;
  /** One-goal matches (overtime ones included); overtime is the part of them that went to overtime. */
  closeGames: { matches: number; wins: number; losses: number; overtime: { wins: number; losses: number } } | null;
  newRecords: NewRecord[] | null;
}

export type RecordKind = "busiest_day" | "win_run" | "comeback";
type SeasonRef = { id: number; name: string } | null;
/** A season best above every earlier occasion. `at`: the day's first match, the run's last match, the comeback match. */
export interface NewRecord {
  kind: RecordKind;
  value: number;
  at: number;
  was: { value: number; at: number; season: SeasonRef };
}
interface Occasion {
  value: number;
  at: number;
}

export type CardName = keyof RecapCards;
/**
 * below_min: under the card's gate; no_clutch: no match counts for clutch (no result or no team in every one);
 * no_earlier_recap: no earlier season reached RECAP_FLOOR counted matches; none_beaten: no record was set.
 */
export type GateReason = "below_min" | "no_clutch" | "no_earlier_recap" | "none_beaten";
export interface GatedCard {
  /** A card, or a line inside a shown card that dropped out under its own minimum. */
  card: CardName | "bestNight.bestSession" | "comebacks.leadsHeld";
  reason: GateReason;
  value: number;
}

const tally = (ms: readonly Played[]) => ({
  matches: ms.length,
  wins: ms.filter((m) => m.result === "win").length,
  losses: ms.filter((m) => m.result === "loss").length,
});

/** Every friend you played with, most matches first, a tie to the name, then the id. */
function teammateLines(counted: readonly Played[], friends: CardsInput["friends"]): TeammateLine[] {
  return friends
    .map((f) => ({ id: f.id, name: f.name, ...tally(counted.filter((m) => m.friends.includes(f.id))) }))
    .filter((l) => l.matches > 0)
    .sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The group with most matches, a tie to the earlier group; [] with none. */
function longest(groups: Iterable<Played[]>): Played[] {
  let best: Played[] = [];
  for (const g of groups) if (g.length > best.length) best = g;
  return best;
}

/** The matches of the day with most, a tie to the earlier day. Matches come in start order. */
const busiestGroup = (ms: readonly Played[]) => longest(Map.groupBy(ms, (m) => dayOf(m.startedAt)).values());

/** The busiest day, and how many of its matches were left out of its time played (no usable end time). */
function busiestDay(ms: readonly Played[]): { day: BusiestDay; clamped: number } | null {
  const best = busiestGroup(ms);
  if (!best[0]) return null;
  const time = playedTime(best);
  return { day: { day: dayOf(best[0].startedAt), ...tally(best), playedMs: time.playedMs, goals: sum(best.map((m) => m.me.goals)) }, clamped: time.clamped };
}

/** The session's matches with most of these, a tie to the earlier; uncounted matches are left out. */
function bestSession(counted: readonly Played[], sessions: CardsInput["sessions"]): Played[] {
  const byGuid = new Map(counted.map((m) => [m.guid, m]));
  return longest(sessions.map((s) => s.guids.flatMap((g) => byGuid.get(g) ?? [])));
}

const closeOf = (s: ClutchStats): NonNullable<RecapCards["closeGames"]> => ({
  matches: s.oneGoal.w + s.oneGoal.l,
  wins: s.oneGoal.w,
  losses: s.oneGoal.l,
  overtime: { wins: s.oneGoal.w - s.oneGoalNoOt.w, losses: s.oneGoal.l - s.oneGoalNoOt.l },
});

const busiestOccasion = (ms: readonly Played[]): Occasion | null => {
  const g = busiestGroup(ms);
  return g[0] ? { value: g.length, at: g[0].startedAt } : null;
};
const runOccasion = (r: ReturnType<typeof streaks>): Occasion | null => (r.bestWinEndedAt === null ? null : { value: r.bestWinStreak, at: r.bestWinEndedAt });
const comebackOccasion = (s: ClutchStats | null): Occasion | null => (s?.best ? { value: s.best.by, at: s.best.startedAt } : null);

/** Earlier matches by season id, in time order; matches before the first season are grouped under null. */
const bySeason = (earlier: readonly Played[], seasonOf: CardsInput["seasonOf"]) => Map.groupBy(earlier, (m) => seasonOf(m.startedAt)?.id ?? null);

/** The longest earlier win run, cut at season boundaries so a run never spans two; the first to reach it. */
function earlierRun(seasons: ReturnType<typeof bySeason>): Occasion | null {
  let best: Occasion | null = null;
  for (const ms of seasons.values()) {
    const o = runOccasion(streaks(ms));
    if (o && (!best || o.value > best.value)) best = o;
  }
  return best;
}

/** The season's occasions for a record; each null when its card is gated, so a record is never under its card's minimum. */
type Shown = Record<RecordKind, Occasion | null>;

/**
 * New records against all earlier counted matches. They need a previous season with a recap, so a thin history can't
 * make filler records; earlier goals are read only past that gate (`earlierSkipped` null when they weren't).
 */
function newRecordsOf(input: CardsInput, shown: Shown): { records: NewRecord[]; gate: GatedCard | null; earlierSkipped: number | null } {
  const seasons = bySeason(input.earlier, input.seasonOf);
  const biggestSeason = maxOrNull([...seasons].flatMap(([id, ms]) => (id === null ? [] : [ms.length]))) ?? 0;
  if (biggestSeason < RECAP_FLOOR) return { records: [], gate: { card: "newRecords", reason: "no_earlier_recap", value: biggestSeason }, earlierSkipped: null };
  // With every card gated nothing can be a record; skip the earlier goals and their clutch pass.
  if (Object.values(shown).every((o) => o === null)) return { records: [], gate: { card: "newRecords", reason: "none_beaten", value: 0 }, earlierSkipped: null };
  const earlierClutch = clutchStats(input.earlier, input.earlierGoals())?.stats ?? null;
  const was: Shown = { busiest_day: busiestOccasion(input.earlier), win_run: earlierRun(seasons), comeback: comebackOccasion(earlierClutch) };
  // "Beats" needs something beaten: a measure with no earlier occasion sets no record.
  const records = (Object.keys(shown) as RecordKind[]).flatMap((kind) => {
    const now = shown[kind];
    const before = was[kind];
    return now && before && now.value > before.value ? [{ kind, value: now.value, at: now.at, was: { ...before, season: input.seasonOf(before.at) } }] : [];
  });
  return {
    records,
    gate: records.length ? null : { card: "newRecords", reason: "none_beaten", value: 0 },
    earlierSkipped: earlierClutch?.skippedOrder ?? 0,
  };
}

/** Matches clutch left out (goal order not adding up); earlier is null when the earlier goals weren't read. */
export interface ClutchSkipped {
  season: number;
  earlier: number | null;
}

export function recapCards(input: CardsInput): { cards: RecapCards; gated: GatedCard[]; clutchSkipped: ClutchSkipped; busiestDayClamped: number | null } {
  const gated: GatedCard[] = [];
  // build may return undefined only when value is under min; the gate never calls it then.
  const gate = <T>(card: GatedCard["card"], value: number, min: number, build: () => T | undefined): T | null => {
    if (value >= min) return build() ?? null;
    gated.push({ card, reason: "below_min", value });
    return null;
  };
  const noClutch = (card: CardName) => {
    gated.push({ card, reason: "no_clutch", value: 0 });
    return null;
  };
  const { counted } = input;

  const [top, ...others] = teammateLines(counted, input.friends);
  const teammates = gate("teammates", top?.matches ?? 0, TOP_FRIEND_MIN, () => top && {
    top,
    others,
    solo: { matches: counted.filter((m) => withTeammate(m.friends, "solo")).length, of: counted.length },
  });

  const busiest = busiestDay(counted);
  const day = busiest?.day;
  const bestNight = gate("bestNight", day?.matches ?? 0, BUSIEST_DAY_MIN, () => {
    const session = bestSession(counted, input.sessions);
    const first = session[0];
    // The session starts at its first counted match, not at a spectated or private one before it.
    const line = gate("bestNight.bestSession", session.length, BEST_SESSION_MIN, () => first && { startedAt: first.startedAt, ...tally(session) });
    return day && { busiestDay: day, bestSession: line };
  });

  const runs = streaks(counted);
  const streaksCard = gate("streaks", runs.bestWinStreak, WIN_RUN_MIN, () =>
    runs.bestWinEndedAt === null ? undefined : { win: runs.bestWinStreak, winEndedAt: runs.bestWinEndedAt, loss: runs.bestLossStreak },
  );

  const clutch = clutchStats(counted, input.goals)?.stats ?? null;
  const comebacks = clutch
    ? gate("comebacks", clutch.comebacks.n, COMEBACK_MIN, () => {
        const b = clutch.best;
        const leadsHeld = gate("comebacks.leadsHeld", clutch.leadsHeld.of, LEADS_HELD_MIN, () => clutch.leadsHeld);
        return b && { n: clutch.comebacks.n, of: clutch.comebacks.of, leadsHeld, biggest: { startedAt: b.startedAt, by: b.by, at: b.at, score: b.score } };
      })
    : noClutch("comebacks");
  const close = clutch && closeOf(clutch);
  const closeGames = close ? gate("closeGames", close.matches, CLOSE_MIN, () => close) : noClutch("closeGames");

  const shown: Shown = {
    busiest_day: bestNight && busiestOccasion(counted),
    win_run: streaksCard && runOccasion(runs),
    comeback: comebacks && comebackOccasion(clutch),
  };
  const records = newRecordsOf(input, shown);
  if (records.gate) gated.push(records.gate);

  return {
    cards: { teammates, bestNight, streaks: streaksCard, comebacks, closeGames, newRecords: records.records.length ? records.records : null },
    gated,
    clutchSkipped: { season: clutch?.skippedOrder ?? 0, earlier: records.earlierSkipped },
    busiestDayClamped: bestNight && busiest ? busiest.clamped : null,
  };
}
