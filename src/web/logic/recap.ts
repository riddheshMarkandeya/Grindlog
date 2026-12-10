// What the recap's Overview shows from a session's aggregate and its 30-day baseline. A value
// with nothing behind it is left out rather than shown as a zero.
import type { PlaylistFilter } from "../../shared/playlist-filter";
import { isMapped, playlistInfo } from "../../shared/playlists";
import { aggregate } from "../../shared/aggregate";
import { BASELINE_DAYS, BASELINE_MIN_N } from "../../shared/constants";
import { SESSION_MIN_N, STOOD_OUT_MAX, tier, twoSampleZ } from "../../shared/noise";
import type { MatchClutch } from "../../shared/clutch";
import type { FlagReason } from "../../shared/flags";
import type { AggregateWire, MatchDetail, MyMatchWire, SessionDetail } from "../../shared/schemas/responses";
import { filterValue, inFilter, matchFilter } from "../../shared/playlist-filter";
import { teammateValue, withTeammate, type TeammateFilter } from "../../shared/teammate-filter";
import { clock, dayLabel, decimal, mmss, netText, ordinal, plural, SPEED_LABEL, speedIn, type Units, whole } from "./format";
import { filterLabel } from "./filter-options";
import type { IconKey } from "./icons";

/** A share as whole percent. */
export const pct = (share: number) => Math.round(share * 100);

/**
 * The baseline every comparison reads: itself, or an empty one when it has under BASELINE_MIN_N
 * matches. Substituting the empty aggregate (rather than checking `matches` at each comparison)
 * means no comparison can miss a field a thin baseline still has, like its win %.
 */
export const comparedBaseline = (base: AggregateWire): AggregateWire => (base.matches < BASELINE_MIN_N ? aggregate([]) : base);

/** The quiet line for a baseline with some matches but too few to compare with; null otherwise. */
export function thinBaselineNote(base: AggregateWire): string | null {
  if (base.matches === 0 || base.matches >= BASELINE_MIN_N) return null;
  return `${plural(base.matches, "match", "matches")} in the ${String(BASELINE_DAYS)} days before: too few to compare (${String(BASELINE_MIN_N)} needed)`;
}

/** Session win % minus the baseline's, and the baseline's, in whole points; null with nothing to compare. */
export function winPctDelta(session: AggregateWire, base: AggregateWire): { points: number; avg: number } | null {
  if (session.winPct === null || base.winPct === null) return null;
  return { points: pct(session.winPct) - pct(base.winPct), avg: pct(base.winPct) };
}

export type Dir = "up" | "down" | "same";
export interface VsAvg { dir: Dir; amount: string | null; rest: string; tone?: Dir }

/**
 * A comparison with the 30-day average, from text the caller already formatted: "▲ 5 pts" + "vs
 * 30-day avg (52%)", or with no amount "30-day avg (52%)", and VsText draws the "≈". Pass the amount unsigned; the arrow says which way.
 * Where lower is better, the change carries the flipped colour as `tone`.
 */
export function vsAvgText(dir: Dir, amount: string, avg: string, lowerIsBetter = false): VsAvg {
  if (dir === "same") return { dir, amount: null, rest: `30-day avg (${avg})` };
  return { dir, amount, rest: `vs 30-day avg (${avg})`, ...(lowerIsBetter && { tone: toneOf(dir, true) }) };
}

const pointsDir = (points: number): Dir => (points > 0 ? "up" : points < 0 ? "down" : "same");

/** The headline's win % against the 30-day average; null with nothing to compare. */
export function winPctVs(session: AggregateWire, base: AggregateWire): VsAvg | null {
  const d = winPctDelta(session, base);
  return d && vsAvgText(pointsDir(d.points), `${String(Math.abs(d.points))} pts`, `${String(d.avg)}%`);
}

export interface Tile {
  id: "streak" | "ended" | "shooting" | "mvps";
  label: string;
  value: string;
  icon?: IconKey;
  /** `points` is signed, the shown session % minus the shown average's. */
  vs?: { avg: string; dir: Dir; points: number };
}

export const letter = (r: "win" | "loss" | null) => (r === "win" ? "W" : r === "loss" ? "L" : "–");
export const resultWord = (r: "win" | "loss" | null) => r ?? "no result";

export function tilesFor(a: AggregateWire, base: AggregateWire): Tile[] {
  const tiles: Tile[] = [];
  if (a.bestWinStreak) tiles.push({ id: "streak", label: "Best win streak", value: String(a.bestWinStreak), icon: "streak" });
  if (a.endedOn) {
    const { result, length } = a.endedOn;
    tiles.push({ id: "ended", label: "Finished on", value: result === "win" ? plural(length, "win") : plural(length, "loss", "losses") });
  }
  if (a.shootingPct !== null) {
    const tile: Tile = { id: "shooting", label: "Shooting %", value: `${String(pct(a.shootingPct))}%`, icon: "shooting" };
    if (base.shootingPct !== null) {
      // Compared as shown, so "40% ▲ vs 30-day avg (40%)" can't happen.
      const points = pct(a.shootingPct) - pct(base.shootingPct);
      tile.vs = { avg: `${String(pct(base.shootingPct))}%`, dir: pointsDir(points), points };
    }
    tiles.push(tile);
  }
  if (a.mvps) tiles.push({ id: "mvps", label: "MVPs", value: `×${String(a.mvps)}`, icon: "mvp" });
  return tiles;
}

export type StatId = "score" | "goals" | "assists" | "saves" | "shots" | "demos" | "demosTaken";

/** `lowerIsBetter` flips only the good/bad colour of a change; its arrow still says which way it went. */
export const PER_GAME: readonly { id: StatId; label: string; icon: IconKey; lowerIsBetter: boolean }[] = [
  { id: "score", label: "Score", icon: "score", lowerIsBetter: false },
  { id: "goals", label: "Goals", icon: "goal", lowerIsBetter: false },
  { id: "assists", label: "Assists", icon: "assist", lowerIsBetter: false },
  { id: "saves", label: "Saves", icon: "save", lowerIsBetter: false },
  { id: "shots", label: "Shots", icon: "shot", lowerIsBetter: false },
  { id: "demos", label: "Demos", icon: "demo", lowerIsBetter: false },
  { id: "demosTaken", label: "Demos taken", icon: "demo", lowerIsBetter: true },
];

/** The colour class of a change: its direction, or the opposite where lower is better. */
export const toneOf = (dir: Dir, lowerIsBetter: boolean): Dir => (!lowerIsBetter || dir === "same" ? dir : dir === "up" ? "down" : "up");

export interface Vs { pct: number; dir: Dir }

/** Whole-percent change against an average; null without one or at zero, where no ratio is fair. */
export function vsAverage(value: number, avg: number | null): Vs | null {
  if (avg === null || avg === 0) return null;
  const p = Math.round((100 * (value - avg)) / avg);
  return { pct: p, dir: Math.abs(p) < 3 ? "same" : p > 0 ? "up" : "down" };
}

/** A stat's per-game value and total; taken comes over only the matches that have it. */
function perGameOf(a: AggregateWire, id: StatId): { perGame: number; total: number } | null {
  if (id === "demosTaken") return a.demosTaken;
  const perGame = a.perGame[id];
  const total = a.totals[id];
  return perGame === null || total === null ? null : { perGame, total };
}

export interface PerGameCard { id: StatId; label: string; icon: IconKey; perGame: number; total: number; avg: number | null; vs: Vs | null; lowerIsBetter: boolean; note: string | null }

export function perGameCards(a: AggregateWire, base: AggregateWire): PerGameCard[] {
  return PER_GAME.flatMap(({ id, label, icon, lowerIsBetter }) => {
    const v = perGameOf(a, id);
    if (v === null) return [];
    const avg = base.matches === 0 ? null : (perGameOf(base, id)?.perGame ?? null);
    const note = id === "demos" && a.demosTaken !== null ? netText(a.demosTaken.netPerGame) : null;
    return [{ id, label, icon, perGame: v.perGame, total: v.total, avg, vs: avg === null ? null : vsAverage(v.perGame, avg), lowerIsBetter, note }];
  });
}

/** A stat's per-match mean, SD and match count; Demos taken over only the matches that have it. */
function sampleOf(a: AggregateWire, id: StatId): { mean: number; sd: number | null; n: number } | null {
  if (id === "demosTaken") return a.demosTaken && { mean: a.demosTaken.perGame, sd: a.demosTaken.sd, n: a.demosTaken.matches };
  const mean = a.perGame[id];
  return mean === null ? null : { mean, sd: a.sd[id], n: a.matches };
}

/** `n` is the session matches the stat is over (Demos taken: those that have it). */
export interface StoodOut { id: StatId; label: string; icon: IconKey; perGame: number; avg: number; vs: Vs; lowerIsBetter: boolean; z: number; n: number }

/**
 * Every per-game stat the noise test can judge against the average, with its z; null with no baseline. Each side's
 * own matches count: a baseline with plenty of matches can still hold only a few with demos taken, so that side
 * needs BASELINE_MIN_N of its own too.
 */
function tested(a: AggregateWire, base: AggregateWire): StoodOut[] | null {
  if (base.matches === 0) return null;
  return perGameCards(a, base).flatMap(({ id, label, icon, perGame, avg, vs, lowerIsBetter }) => {
    const s = sampleOf(a, id);
    const b = sampleOf(base, id);
    if (vs === null || avg === null || s === null || b === null || b.n < BASELINE_MIN_N) return [];
    const z = twoSampleZ(s, b);
    return z === null ? [] : [{ id, label, icon, perGame, avg, vs, lowerIsBetter, z, n: s.n }];
  });
}

/**
 * Up to STOOD_OUT_MAX stats past the noise bar against the average, clearest (largest |z|) first; null with no
 * baseline, [] when none is. A very steady stat can pass the bar on a move that rounds under 3%; it's left out, so
 * no mark sits beside "about the same" and the mark's direction always matches the shown %.
 */
export function stoodOut(a: AggregateWire, base: AggregateWire): StoodOut[] | null {
  const t = tested(a, base);
  return t && marksOf(t);
}

function marksOf(scored: StoodOut[]): StoodOut[] {
  return scored
    .filter((x) => tier(x.z) !== "usual" && x.vs.dir !== "same")
    .sort((x, y) => Math.abs(y.z) - Math.abs(x.z))
    .slice(0, STOOD_OUT_MAX);
}

/** What a stood-out card's mark explains: its place in `stoodOut()`'s order (0 to STOOD_OUT_MAX − 1), the change over n matches, and the rule. */
export function stoodOutNote(rank: number, vs: Vs, n: number): string {
  const down = vs.pct < 0;
  return `${down ? "Lower" : "Higher"} than usual over ${plural(n, "match", "matches")}: ${down ? "down" : "up"} ${String(Math.abs(vs.pct))}% on your ${String(BASELINE_DAYS)}-day average, more than the everyday swing. Up to ${String(STOOD_OUT_MAX)} stats past that bar are marked; this is the ${rank === 0 ? "clearest" : `${ordinal(rank + 1)}-clearest`}.`;
}

/**
 * The quiet line where nothing is marked against a compared baseline; null with a mark or no compared baseline.
 * "Nothing stood out" only when some stat was actually tested: a baseline without spread can't tell.
 */
export function stoodOutEmptyNote(a: AggregateWire, base: AggregateWire): string | null {
  const t = tested(a, base);
  if (t === null || marksOf(t).length) return null;
  if (a.matches < SESSION_MIN_N) return `Too few matches to tell what stood out (${String(SESSION_MIN_N)} needed)`;
  return t.length
    ? `Nothing stood out from your ${String(BASELINE_DAYS)}-day average this session.`
    : `Can't tell what stood out: your ${String(BASELINE_DAYS)}-day average doesn't vary enough to compare with.`;
}

export interface PlaylistRow { playlistId: number | null; name: string; wins: number | null; losses: number | null; winPct: number | null }

/** A row per playlist; null with fewer than two, where it would repeat the session. */
export function playlistRows(byPlaylist: SessionDetail["byPlaylist"]): PlaylistRow[] | null {
  if (byPlaylist.length < 2) return null;
  return byPlaylist.map(({ playlistId, aggregate: a }) => ({
    playlistId,
    name: playlistInfo(playlistId).name,
    wins: a.wins,
    losses: a.losses,
    winPct: a.winPct === null ? null : pct(a.winPct),
  }));
}

type Shown = readonly { playlistId: number | null }[];

/** Under Extra modes, the modes the session mixes (ranked and casual of one mode are one); null for one mode or another pick. */
export function mixedModesNote(filter: PlaylistFilter, byPlaylist: Shown): string | null {
  if (filter !== "extra") return null;
  const modes = [...new Set(byPlaylist.map(({ playlistId }) => playlistInfo(playlistId).name.replace(/^Ranked /, "")))];
  return modes.length < 2 ? null : `Mixed modes: ${modes.join(", ")}`;
}

const CASUAL_QUADS = 4;

/** Under Extra modes, why Contribution covers less than the session: only Casual Quads has a team breakdown. */
export function contributionNote(filter: PlaylistFilter, byPlaylist: Shown): string | null {
  if (filter !== "extra" || byPlaylist.every(({ playlistId }) => playlistId === CASUAL_QUADS)) return null;
  return "Quads only (other modes have no team breakdown)";
}

export interface ExtraCard {
  id: "hardest" | "fastest" | "woodwork" | "boost" | "supersonic" | "empty" | "aerial";
  label: string;
  value: string;
  unit: (typeof SPEED_LABEL)[Units["speed"]] | "%" | null;
  sub: string | null;
  icon: IconKey;
}

/** The extras tiles; [] when no match has its extras computed. */
export function extrasCards(a: AggregateWire, matches: readonly MyMatchWire[], units: Units): ExtraCard[] {
  if (a.extrasMatches === 0) return [];
  // The match a record came from, among those the aggregate counted; the first on a tie.
  const counted = (m: MyMatchWire) => m.me !== null && m.me.woodworkHits !== null;
  const matchOf = (has: (m: MyMatchWire) => boolean): string | null => {
    if (matches.length < 2) return null;
    const i = matches.findIndex((m) => counted(m) && has(m));
    return i < 0 ? null : `match ${String(i + 1)}`;
  };
  const speed = (kmh: number) => decimal(speedIn(kmh, units.speed));
  const unit = SPEED_LABEL[units.speed];
  const cards: (ExtraCard | null)[] = [
    a.hardestShotKmh === null ? null : { id: "hardest", label: "Hardest shot", value: speed(a.hardestShotKmh), unit, sub: matchOf((m) => m.me?.hardestShotKmh === a.hardestShotKmh), icon: "hardest" },
    a.fastestGoalKmh === null
      ? null
      : { id: "fastest", label: "Fastest goal", value: speed(a.fastestGoalKmh), unit, sub: matchOf((m) => m.goals.some((g) => !g.ownGoal && g.speedKmh === a.fastestGoalKmh)), icon: "fastest" },
    a.woodworkHits === null ? null : { id: "woodwork", label: "Crossbar hits", value: whole(a.woodworkHits), unit: null, sub: null, icon: "crossbar" },
    a.boostAvg === null ? null : { id: "boost", label: "Avg boost", value: String(Math.round(a.boostAvg)), unit: null, sub: "your car", icon: "boost" },
    a.supersonicShare === null ? null : { id: "supersonic", label: "Supersonic", value: String(pct(a.supersonicShare)), unit: "%", sub: "of time played", icon: "supersonic" },
    a.emptyBoostShare === null ? null : { id: "empty", label: "Empty tank", value: String(pct(a.emptyBoostShare)), unit: "%", sub: "time on 0 boost", icon: "empty" },
    a.aerialTouches === null ? null : { id: "aerial", label: "Aerial touches", value: whole(a.aerialTouches), unit: null, sub: "yours, in the air", icon: "aerial" },
  ];
  return cards.filter((c) => c !== null);
}

/** Statfeed events worth a tile, in display order. LongGoal is the game's award, which follows no simple distance rule. */
export const HIGHLIGHTS: readonly (readonly [event: string, label: string])[] = [
  ["HatTrick", "Hat tricks"],
  ["OvertimeGoal", "Overtime goals"],
  ["Savior", "Savior"],
  ["EpicSave", "Epic saves"],
  ["AerialGoal", "Aerial goal awards"],
  ["LongGoal", "Long goal awards"],
  ["BicycleHit", "Bicycle hits"],
  ["Playmaker", "Playmaker"],
  ["PoolShot", "Pool shots"],
  ["BackwardsGoal", "Backwards goals"],
  ["FlipReset", "Flip resets"],
  ["LowFive", "Low fives"],
];

export function highlights(statfeed: Record<string, number>): { event: string; label: string; count: number }[] {
  return HIGHLIGHTS.flatMap(([event, label]) => {
    const count = statfeed[event] ?? 0;
    return count > 0 ? [{ event, label, count }] : [];
  });
}

/** "3–1", your team first (team 0 first when your team is unknown); null without a score. */
export function scoreFor(m: Pick<MyMatchWire, "scoreTeam0" | "scoreTeam1" | "me">): string | null {
  if (m.scoreTeam0 === null || m.scoreTeam1 === null) return null;
  const [us, them] = m.me?.teamNum === 1 ? [m.scoreTeam1, m.scoreTeam0] : [m.scoreTeam0, m.scoreTeam1];
  return `${String(us)}–${String(them)}`;
}

/** Long sessions get smaller match cards, about 13 to a row. */
export const isDense = (matches: number): boolean => matches > 24;

/** Which of a session's pages: the Overview, Matches & numbers, or one match. */
export type RecapView = "overview" | "matches" | { match: string };

/**
 * A session's recap (or the latest one's, for a null key), normally with its filter: the default is a setting, so
 * a URL without one would change meaning when the setting does. A null filter leaves it out on purpose, for links
 * (from Friends) that should open on the Settings default.
 */
export function recapPath(key: string | null, filter: PlaylistFilter | null, view: RecapView = "overview", teammate: TeammateFilter = "anyone"): string {
  const session = key === null ? "/recap" : `/recap/${encodeURIComponent(key)}`;
  const path = key === null || view === "overview" ? session : view === "matches" ? `${session}/matches` : `${session}/match/${encodeURIComponent(view.match)}`;
  const t = teammateValue(teammate);
  // A PrimaryId has bars, so it's encoded.
  const query = [filter === null ? null : `filter=${filterValue(filter)}`, t === null ? null : `with=${encodeURIComponent(t)}`].filter((q) => q !== null);
  return query.length ? `${path}?${query.join("&")}` : path;
}

export interface NotInViewFix {
  /** Which filter the link changes: the teammate filter, the playlist pick, or both. */
  kind: "teammate" | "filter" | "both";
  filter: PlaylistFilter;
  teammate: TeammateFilter;
  label: string;
}

/**
 * The link for a match in this session that the filters leave out: change only the filter that leaves it out.
 * Null when no change would list it: spectated (the session's list never holds those), or both filters already
 * hold it, or it's hidden (no pick holds it alone) and only the playlist pick fails. A link there would loop back.
 */
export function notInViewFix(match: { playlistId: number | null; friends: readonly string[]; played: boolean }, filter: PlaylistFilter, teammate: TeammateFilter): NotInViewFix | null {
  if (!match.played) return null;
  const own = matchFilter(match.playlistId);
  // A hidden match has no pick of its own to move to, so the playlist pick is left as it is.
  const holdsFilter = own === null || inFilter(match.playlistId, filter);
  const holdsWith = withTeammate(match.friends, teammate);
  if (holdsWith) return holdsFilter ? null : { kind: "filter", filter: own, teammate, label: `Show it under ${filterLabel(own)}` };
  if (holdsFilter) return { kind: "teammate", filter, teammate: "anyone", label: "Show it with no teammate filter" };
  return { kind: "both", filter: own, teammate: "anyone", label: "Show it with no filters" };
}

/** What counts toward stats: Settings' help line under the playlist rows, and the hidden tag's tooltip. */
export const WHAT_COUNTS =
  "Stats count Classic, Duel (1v1) and Extra modes. Limited-time modes, tournaments and unknown playlists stay in a session's match list, marked, and count toward nothing.";

/** A session's counted and uncounted matches in start order; counted ones are numbered 1…k, uncounted ones get null. */
export function sessionRows({ matches, uncounted }: Pick<SessionDetail, "matches" | "uncounted">): { m: MyMatchWire; n: number | null }[] {
  const rows: { m: MyMatchWire; n: number | null }[] = [...matches.map((m, i) => ({ m, n: i + 1 })), ...uncounted.map((m) => ({ m, n: null }))];
  return rows.sort((a, b) => a.m.startedAt - b.m.startedAt);
}

/** The mark on a hidden match. An unmapped id gets only the note: its name already says "Unknown playlist". */
export function uncountedTag(playlistId: number | null): string {
  const note = "not counted in stats";
  if (!isMapped(playlistId)) return note;
  return `${playlistInfo(playlistId).scope === "tournament" ? "Tournament (not counted yet)" : "Limited-time mode"} · ${note}`;
}

/** The matches table's title: "Every match · 5 matches · 3–2 · 1 not counted", or "Every match · 2 not counted" with none counted. */
export function everyMatchTitle(counted: number, a: Pick<AggregateWire, "wins" | "losses">, uncounted: number): string {
  const wl = a.wins === null || a.losses === null ? [] : [`${String(a.wins)}–${String(a.losses)}`];
  const parts = counted ? [plural(counted, "match", "matches"), ...wl] : [];
  return ["Every match", ...parts, ...(uncounted ? [`${whole(uncounted)} not counted`] : [])].join(" · ");
}

/** The muted line pointing to the table: "more" under the overview's cards, not under the empty state with none counted. */
export const uncountedLine = (n: number, more = true): string => `${more ? plural(n, "more match", "more matches") : plural(n, "match", "matches")} not counted in stats`;

/** The line pointing to the newest session, when all its matches were hidden. */
export function hiddenOnlyText({ day, matches }: { day: string; matches: number }, todayDay: string): string {
  const what = day === todayDay ? `Today's ${plural(matches, "match", "matches")}` : `The ${plural(matches, "match", "matches")} on ${dayLabel(day)}`;
  return `${what} ${matches === 1 ? "was in a mode that doesn't" : "were all in modes that don't"} count toward stats`;
}

/** The line under the filter bar: matches with the teammate filter's friends that Friends counts but this pick doesn't. */
export function withElsewhereText(label: string, who: string, n: number, inSession: boolean): string {
  return `Showing ${label}: ${whole(n)} more with ${who}${inSession ? " this session" : ""} in other modes`;
}

/** The line pointing to a newer session under another pick, naming the pick as the dropdown will after the click. */
export function newerSessionText(newer: { day: string; matches: number; filter: PlaylistFilter }, todayDay: string): string {
  const when = newer.day === todayDay ? "today" : dayLabel(newer.day);
  return `A newer session (${when}, ${plural(newer.matches, "match", "matches")}) is under ${filterLabel(newer.filter)}`;
}

const counted = (r: "win" | "loss") => `counted as a ${r}`;
const DECIDED = ", which the score had already decided";

/** The match page's flag note, a line per reason, worded by how the match was actually counted. */
export function flagLines(flags: readonly FlagReason[], result: "win" | "loss" | null): string[] {
  const decided = flags.includes("winner_decided") ? DECIDED : "";
  // A decided winner is filled in when you left or the ending was lost, so those lines say it; with
  // no result they can't, and the decided winner gets its own line.
  const endLine = result !== null && (flags.includes("left") || flags.includes("lost_ending"));
  return flags.flatMap((f): string[] => {
    switch (f) {
      case "left":
        return [result === null ? "You left before the end." : `You left before the end — ${counted(result)}${decided}.`];
      case "lost_ending":
        return [result === null ? "The tracker lost this match's ending, so there's no result." : `The tracker lost this match's ending — ${counted(result)}${decided}.`];
      case "joined":
        return ["You joined in progress — counted as a full game."];
      case "winner_decided":
        return endLine ? [] : ["The game didn't report a winner — it was taken from the score, which had already decided it."];
      case "mvp_inferred":
        return ["MVP inferred: no MVP award fired, so it went to the top score on the winning team."];
      case "check_failed":
        return ["A data check failed on this match, so some numbers may be off."];
    }
  });
}

const SHORT: Record<FlagReason, string> = {
  left: "you left early",
  lost_ending: "ending not recorded",
  joined: "joined in progress",
  winner_decided: "winner taken from the score",
  mvp_inferred: "MVP inferred",
  check_failed: "a data check failed",
};

/** "flagged: …" for an aria-label or title; null when the match isn't flagged. */
export const flagShort = (flags: readonly FlagReason[]): string | null => (flags.length ? `flagged: ${flags.map((f) => SHORT[f]).join(", ")}` : null);

/** Whether this match's MVP is you. */
export const isMyMvp = (m: MyMatchWire): boolean => m.me !== null && m.mvpKey === m.me.playerKey;

/**
 * How a match link is announced: "Match 2, 21:04, win, 3–1, Ranked Doubles, came back from 0–2,
 * late winner with 17 seconds left, MVP, flagged: …". `story` and `late` are a recap card's Clutch story and
 * late-winner mark in words; other links pass none. A null `n` is a match in a hidden playlist.
 */
export function matchLabel(m: MyMatchWire, n: number | null, hours: Units["clock"], story: string | null = null, late: string | null = null): string {
  return [n === null ? "Match not counted in stats" : `Match ${String(n)}`, clock(m.startedAt, hours), resultWord(m.result), scoreFor(m), playlistInfo(m.playlistId).name, story, late, isMyMvp(m) && "MVP", flagShort(m.flags)]
    .filter(Boolean)
    .join(", ");
}

/**
 * A match card's Clutch line: "from 1–4" (the score at the biggest deficit of a comeback), "led
 * 3–0" (a blown lead), "OT", "FF", and the same in words for a screen reader, which would spell
 * out "FF". Null when there's nothing to tell or Clutch doesn't count the match.
 */
export function clutchStory(c: MatchClutch | null): { text: string; label: string; tone: "up" | "down" | null } | null {
  if (!c) return null;
  const parts: [string, string][] = [];
  if (c.comebackFrom) parts.push([`from ${c.comebackFrom}`, `came back from ${c.comebackFrom}`]);
  if (c.blownFrom) parts.push([`led ${c.blownFrom}`, `led ${c.blownFrom}`]);
  if (c.ot) parts.push(["OT", "overtime"]);
  if (c.ff) parts.push(["FF", "forfeit"]);
  if (parts.length === 0) return null;
  return {
    text: parts.map(([t]) => t).join(", "),
    label: parts.map(([, l]) => l).join(", "),
    tone: c.comebackFrom ? "up" : c.blownFrom ? "down" : null,
  };
}

/**
 * A match card's late-winner clock: its tooltip ("Late winner with 0:17 left"), the same in words for a
 * screen reader, and its tone (up for yours, down for theirs). Null with no late winner.
 */
export function lateWinnerMark(c: MatchClutch | null): { title: string; label: string; tone: "up" | "down" } | null {
  const lw = c?.lateWinner;
  if (!lw) return null;
  const [title, what] = lw.mine ? ["Late winner", "late winner"] : ["Late loss", "late loss"];
  return { title: `${title} with ${mmss(lw.seconds)} left`, label: `${what} with ${plural(lw.seconds, "second")} left`, tone: lw.mine ? "up" : "down" };
}

type MatchPlayer = MatchDetail["players"][number];
export interface ScoreTeam {
  side: "yours" | "opponents" | "blue" | "orange" | "unknown";
  teamNum: number | null;
  players: MatchPlayer[];
}

/** The scoreboard's teams: yours first (blue first when yours is unknown), each by score; empty ones left out. */
export function scoreboardTeams(players: readonly MatchPlayer[], myTeam: number | null): ScoreTeam[] {
  const order: [ScoreTeam["side"], number | null][] =
    myTeam === null ? [["blue", 0], ["orange", 1]] : [["yours", myTeam], ["opponents", 1 - myTeam]];
  const teams: ScoreTeam[] = [...order, ["unknown", null] as const].map(([side, teamNum]) => ({
    side,
    teamNum,
    players: players.filter((p) => p.teamNum === teamNum).sort((a, b) => b.score - a.score),
  }));
  return teams.filter((t) => t.players.length > 0);
}

/**
 * Whether Recap keeps showing the previous session detail while the next one loads: only when the With
 * filter alone changed (same session, same playlist), so the open With list survives a tick. Keys are
 * `["session", key, filter, with]`: With is last, and everything before it must match.
 */
export function keepDetailWhileWithChanges(prev: readonly unknown[] | undefined, next: readonly unknown[]): boolean {
  return prev?.length === next.length && next.slice(0, -1).every((part, i) => part === prev[i]);
}
