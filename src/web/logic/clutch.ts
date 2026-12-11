// The Trends Clutch section's text: tile values and notes (the goal-clock tiles too), ladder rung labels, and the best comeback
// and worst collapse links. The numbers come from the server (shared/clutch.ts).
import { ANSWER_SECONDS, LADDER_TOP, LATE_SECONDS, SWING_MIN_GOALS, type WL } from "../../shared/clutch";
import type { PlaylistFilter } from "../../shared/playlist-filter";
import type { ClutchView } from "../../shared/schemas/responses";
import type { TeammateFilter } from "../../shared/teammate-filter";
import { whole } from "./format";
import { decided, recordText, winPctText } from "./friends";
import type { IconKey } from "./icons";
import { recapPath } from "./recap";
import { fewJudged, type Judged } from "./tiers";

export interface ClutchTile {
  label: string;
  icon: IconKey;
  value: string;
  note: string | undefined;
  /** "Too few to tell" for a rate on 1–9 decided matches (or goals); null for counts and records, which are facts. */
  few: Judged | null;
}

const EMPTY = "–";
const none = (r: WL) => decided(r) === 0;
export const swingText = `${String(SWING_MIN_GOALS)}+`;

/** The tile row; a stat with no match behind it shows – and no note. */
export function clutchTiles(c: ClutchView): ClutchTile[] {
  const record = (label: string, icon: IconKey, r: WL, note: string) => ({ label, icon, value: none(r) ? EMPTY : recordText(r), note: none(r) ? undefined : note, few: null });
  const share = (label: string, icon: IconKey, r: WL, note: string) => ({ label, icon, value: winPctText(r), note: none(r) ? undefined : note, few: fewJudged(decided(r), "match") });
  // The share of the matches that swung; the counts go in the note.
  const swing = (label: string, icon: IconKey, s: { n: number; of: number }, note: string) => ({
    label,
    icon,
    value: s.of === 0 ? EMPTY : winPctText({ w: s.n, l: s.of - s.n }),
    note: s.of === 0 ? undefined : note,
    few: fewJudged(s.of, "match"),
  });
  const k = c.clock;
  // Out of all of a side's goals, overtime ones too: any goal can be answered.
  const answered = (label: string, icon: IconKey, n: number, of: number, whose: string) => ({
    label,
    icon,
    value: of === 0 ? EMPTY : winPctText({ w: n, l: of - n }),
    note: of === 0 ? undefined : `within ${String(ANSWER_SECONDS)} s, after ${whole(n)} of ${whose} ${whole(of)} goals`,
    few: fewJudged(of, "goal"),
  });
  const lastSeconds = `the last ${String(LATE_SECONDS)} s`;
  return [
    share("1-goal games", "oneGoal", c.oneGoal, `won ${recordText(c.oneGoal)} · ${recordText(c.oneGoalNoOt)} without OT`),
    share("Overtime", "overtime", c.overtime, `won ${recordText(c.overtime)}`),
    share("Late winners", "lateWinner", k.lateWinners, `won ${recordText(k.lateWinners)} when decided in ${lastSeconds}`),
    { label: "Late goals", icon: "time", value: k.matches === 0 ? EMPTY : `${whole(k.lateScored)}–${whole(k.lateConceded)}`, note: k.matches === 0 ? undefined : `for–against in ${lastSeconds}`, few: null },
    share("Scored first", "scoredFirst", c.scoredFirst, `won ${recordText(c.scoredFirst)} when your team opened the scoring`),
    share("Conceded first", "concededFirst", c.concededFirst, `won ${recordText(c.concededFirst)} when they opened it`),
    answered("Scored right back", "fastest", k.answeredByYou, k.theirGoals, "their"),
    answered("Conceded right back", "concededBack", k.answeredByThem, k.yourGoals, "your"),
    swing("Comeback wins", "trendUp", c.comebacks, `won ${whole(c.comebacks.n)} of ${whole(c.comebacks.of)} after going ${swingText} down`),
    swing("Leads held", "save", c.leadsHeld, `won ${whole(c.leadsHeld.n)} of ${whole(c.leadsHeld.of)} after going ${swingText} up`),
    record("Forfeits", "flag", c.forfeits, "matches a side quit early"),
  ];
}

export type LadderSide = "down" | "up";

/** "1 down", "2 down", "3+ down" (or up) for rungs 0–2. */
export const rungLabel = (side: LadderSide, i: number): string => `${String(i + 1)}${i === LADDER_TOP - 1 ? "+" : ""} ${side}`;

/**
 * The best comeback (down side) or worst collapse (up side) as a link under the ladder; its text
 * names the score, so it needn't sit on a rung. Null with no swing, or with no session to open it in,
 * since a null key opens the latest recap instead.
 */
export function swingLink(c: ClutchView, side: LadderSide, filter: PlaylistFilter, teammate: TeammateFilter): { text: string; path: string } | null {
  const ref = side === "down" ? c.best : c.worst;
  if (!ref?.sessionKey) return null;
  return {
    text: side === "down" ? `Best: won ${ref.score} from ${ref.at}` : `Worst: lost ${ref.score} after leading ${ref.at}`,
    path: recapPath(ref.sessionKey, filter, { match: ref.guid }, teammate),
  };
}
