// The season recap's cards as plain data ("beats"): every string, gate-dependent choice and claim line the
// Stage, the All cards grid and the share card show, so all of it is tested here without a DOM. A gated
// card (null from the server) is left out; the title card, Season in numbers and the summary always show.
import { LATE_SECONDS, SWING_MIN_GOALS } from "../../shared/clutch";
import { MIN_N } from "../../shared/noise";
import { dayOf, seasonsByStart, shiftDay, type Season } from "../../shared/periods";
import { playlistInfo } from "../../shared/playlists";
import type { CardName } from "../../shared/recap-cards";
import { confirmedIds } from "../../shared/accounts";
import type { IdRow, RecapResponse } from "../../shared/schemas/responses";
import { clock, dateLabel, dayLabel, durationText, shortDayLabel, plural, whole, type Units } from "./format";
import { winPctText } from "./friends";
import { fewJudged, pct, tierWord } from "./tiers";

type Ready = Extract<RecapResponse, { state: "ready" }>;
type Claim = Ready["claims"][number];

/** A piece of a line: text, or a W–L result chip (the only green and red in the recap). */
export type Seg = string | { result: { w: number; l: number } };

export type BeatId = "intro" | "numbers" | CardName | "summary";

export interface Beat {
  id: BeatId;
  /** The CSS custom property holding the card's hue. */
  hue: string;
  /** The card's name (thumbnail label). */
  title: string;
  kicker: string;
  /** The big number or text, in its final form. */
  hero: string;
  /** The hero as a number for a count-up; null when it isn't one. */
  heroValue: number | null;
  unit: string;
  after: Seg[];
  facts: { label: string; value: Seg[] }[];
  /** Claim lines hosted by this card, already worded (Season in numbers carries its own under each bar). */
  claims: string[];
  /** A small muted line after the facts. */
  note?: string;
  extra?: Extra;
}

/** A By playlist row on Season in numbers; `notes` are the claim lines under its bar. */
export interface BarRow { key: string; name: string; record: { w: number; l: number }; pct: string; notes: string[] }
export interface BarsBlock { kind: "bars"; rows: BarRow[]; tail: { label: string; matches: string } | null }
/** The win run as blocks (decorative), capped; `more` the blocks left out. */
export interface StreakBlock { kind: "streak"; blocks: number; more: number }
export interface ComebackBlock { kind: "comeback"; title: string; score: string; day: string }
export interface RecordsBlock { kind: "records"; rows: { value: string; what: string; was: string }[] }
/** The summary's Type wall: your name (null with none known), the season and its days, the stacked lines and their px sizes. */
export interface WallBlock { kind: "wall"; name: string | null; head: string; lines: { text: string; outlined: boolean }[]; sizes: number[] }
export type Extra = BarsBlock | StreakBlock | ComebackBlock | RecordsBlock | WallBlock;

export interface BeatOpts {
  locale?: string;
  clock?: Units["clock"];
  /** Your name for the summary's header. */
  name?: string | null;
  /** The season's first and last day; null when the season table doesn't place it. */
  span?: { from: string; last: string } | null;
  /** The wall says "WITH A FRIEND" instead of the teammate's name; the Teammates card keeps it. */
  hideFriends?: boolean;
}

const HUE: Record<BeatId, string> = {
  intro: "--recap-intro",
  numbers: "--recap-numbers",
  teammates: "--recap-teammates",
  bestNight: "--recap-best-night",
  streaks: "--recap-streaks",
  comebacks: "--recap-comebacks",
  closeGames: "--recap-close-games",
  newRecords: "--recap-records",
  summary: "--recap-intro",
};

function base(id: BeatId, title: string, kicker: string, hero: number | string, unit: string): Beat {
  return {
    id,
    hue: HUE[id],
    title,
    kicker,
    hero: typeof hero === "number" ? whole(hero) : hero,
    heroValue: typeof hero === "number" ? hero : null,
    unit,
    after: [],
    facts: [],
    claims: [],
  };
}

function intro(r: Ready, o: BeatOpts): Beat {
  const { coverage: c, days } = r.numbers;
  const covers = c.partial
    ? `Covers ${whole(c.weeks)} of ${whole(c.of)} weeks, from ${shortDayLabel(c.from, o.locale)}.`
    : `Covers all ${whole(c.of)} weeks.`;
  return { ...base("intro", r.season.name, `${r.season.name} is over`, r.season.name, ""), after: [covers], facts: [{ label: "Played on", value: [plural(days, "day")] }] };
}

/** Whole hours past ten (a season's time), else hours and minutes. */
const hoursText = (ms: number): string => (ms >= 10 * 3_600_000 ? plural(ms / 3_600_000, "hour") : durationText(ms));

/** A claim side as a whole percent: "60% of 248" (`the` gives "60% of the 248"). */
const side = ({ k, n }: { k: number; n: number }, the = ""): string => `${String(pct(k / n))}% of ${the}${whole(n)}`;

/** A claim on a card other than Season in numbers, named by its playlist. Numbers first, never an arrow or colour. */
function cardClaim(c: Claim): string {
  const p = playlistInfo(c.playlistId).name;
  switch (c.kind) {
    case "teammates":
      return `${p}: won ${side(c.a)} with a friend, against ${side(c.b)} solo.`;
    case "overtime":
      return `${p}: won ${side(c.a)} in overtime, against ${side(c.b)} otherwise.`;
    case "late_goals":
      // B is every other goal of the matches, overtime goals among them.
      return `${p}: your team scored ${side(c.a, "the ")} goals in the last ${String(LATE_SECONDS)} seconds, against ${side(c.b)} at other times.`;
    case "previous_season":
    case "ranked_split":
      return barClaim(c, false);
  }
}

/** A claim under its playlist's bar (the playlist is the row's name); `note` adds a partial season's coverage. */
function barClaim(c: Claim, note: boolean): string {
  if (c.kind === "ranked_split") return `Won ${side(c.a)}, more than ${side(c.b)} in ${playlistInfo(c.otherPlaylistId).name}.`;
  if (c.kind !== "previous_season") return cardClaim(c);
  const { season, coverage } = c.previous;
  const cover = note && coverage ? ` (${season.name} tracked ${whole(coverage.weeks)} of ${whole(coverage.of)} weeks)` : "";
  return `Won ${side(c.a)}, up from ${side(c.b)} in ${season.name}${cover}.`;
}

/** The most By playlist rows shown; the rest fold into one tail. */
const MAX_ROWS = 4;

function playlistBars(r: Ready): BarsBlock {
  const all = [...r.numbers.byPlaylist].sort((a, b) => b.matches - a.matches);
  const hosted = r.claims.filter((c) => c.card === "numbers");
  const named = new Set(hosted.map((c) => c.playlistId));
  // Rows a claim names first, so its line always has a bar; then the most played with enough decided matches.
  const picked = new Set(all.filter((p) => p.playlistId !== null && named.has(p.playlistId)).map((p) => p.playlistId));
  for (const p of all) {
    if (picked.size >= MAX_ROWS) break;
    if (p.playlistId !== null && p.wins + p.losses >= MIN_N) picked.add(p.playlistId);
  }
  let noteLeft = true;
  const notesFor = (id: number) =>
    hosted.filter((c) => c.playlistId === id).map((c) => {
      const partial = c.kind === "previous_season" && c.previous.coverage !== null;
      const line = barClaim(c, partial && noteLeft);
      if (partial) noteLeft = false;
      return line;
    });
  const rows = all.flatMap((p): BarRow[] => {
    const id = p.playlistId;
    if (id === null || !picked.has(id)) return [];
    const record = { w: p.wins, l: p.losses };
    // Can't trigger for a shown row (each has MIN_N decided or a claim's 60), but stays the one path.
    const few = fewJudged(p.wins + p.losses, "match");
    return [{ key: String(id), name: playlistInfo(id).name, record, pct: few ? tierWord(few) : winPctText(record), notes: notesFor(id) }];
  });
  const rest = all.filter((p) => !picked.has(p.playlistId));
  const restMatches = rest.reduce((n, p) => n + p.matches, 0);
  return { kind: "bars", rows, tail: rest.length === 0 ? null : { label: plural(rest.length, "other playlist"), matches: plural(restMatches, "match", "matches") } };
}

function numbers(r: Ready): Beat {
  const n = r.numbers;
  const decided = n.wins + n.losses;
  const after: Seg[] = [{ result: { w: n.wins, l: n.losses } }];
  if (decided > 0) after.push(` · ${winPctText({ w: n.wins, l: n.losses })} won`);
  after.push(` · ${hoursText(n.playedMs)}`);
  if (n.noResult > 0) after.push(` · ${whole(n.noResult)} without a result`);
  return {
    ...base("numbers", "Season in numbers", "You played", n.matches, "matches"),
    after,
    facts: [
      { label: "Goals", value: [whole(n.goals)] },
      { label: "Assists", value: [whole(n.assists)] },
      { label: "Saves", value: [whole(n.saves)] },
    ],
    extra: playlistBars(r),
  };
}

/** The Type wall's text box inside its 360×640 card (padding, header and footer taken off), in px. */
export const WALL_TEXT = { width: 312, height: 470 };
/** The display face's line height on the wall. */
export const WALL_LINE_HEIGHT = 0.88;
/** A wide estimate of one character's width in em, for the condensed italic display face in capitals. */
export const WALL_CHAR_EM = 0.55;
const WALL_FIRST_MAX = 200;
const WALL_REST_MAX = 84;
/** How many times a later line's size the first (the number) is. */
const WALL_FIRST_WEIGHT = 2.4;

/**
 * Each wall line's px size: the height shared out (the first line weighted), capped, then each line shrunk to fit
 * the width, so a thin wall fills the card and a long name shrinks only its own line.
 */
export function wallSize(lines: readonly string[]): number[] {
  const rest = Math.min(WALL_REST_MAX, WALL_TEXT.height / (WALL_LINE_HEIGHT * (WALL_FIRST_WEIGHT + lines.length - 1)));
  return lines.map((l, i) => {
    const size = i === 0 ? Math.min(WALL_FIRST_MAX, rest * WALL_FIRST_WEIGHT) : rest;
    return Math.floor(Math.min(size, WALL_TEXT.width / (Math.max(1, l.length) * WALL_CHAR_EM)));
  });
}

/** The name on the wall: the first of `accounts` (the season's, most played first) that's a confirmed id with a name, else the first such id's. */
export function wallName(ids: readonly IdRow[], accounts: readonly string[]): string | null {
  const named = confirmedIds(ids).filter((i) => i.name !== null);
  const names = new Map(named.map((i) => [i.primaryId, i.name]));
  const top = accounts.find((id) => names.has(id));
  return (top === undefined ? named[0]?.name : names.get(top)) ?? null;
}

/** A season's first and last day from the table: up to the day before the next one starts; null for the newest or a missing one. */
export function seasonSpan(seasons: readonly Season[], id: number): { from: string; last: string } | null {
  const ordered = seasonsByStart(seasons);
  const i = ordered.findIndex((x) => x.id === id);
  const season = ordered[i];
  const next = ordered[i + 1];
  return season && next ? { from: season.startDate, last: shiftDay(next.startDate, -1) } : null;
}

function spanText({ from, last }: { from: string; last: string }, locale?: string): string {
  if (from.slice(0, 4) !== last.slice(0, 4)) return `${dateLabel(from, locale)} – ${dateLabel(last, locale)}`;
  return `${shortDayLabel(from, locale)} – ${dateLabel(last, locale)}`;
}

function summary(r: Ready, o: BeatOpts): Beat {
  const n = r.numbers;
  const c = r.cards;
  const texts = [
    whole(n.matches),
    "MATCHES",
    plural(n.wins, "WIN", "WINS"),
    c.bestNight && `${whole(c.bestNight.busiestDay.matches)} IN ONE NIGHT`,
    c.streaks && `${whole(c.streaks.win)} STRAIGHT WINS`,
    c.comebacks && plural(c.comebacks.n, "COMEBACK", "COMEBACKS"),
    c.teammates && `${whole(c.teammates.top.matches)} WITH ${o.hideFriends ? "A FRIEND" : c.teammates.top.name.toUpperCase()}`,
  ].filter((t): t is string => typeof t === "string");
  const head = o.span ? `${r.season.name} · ${spanText(o.span, o.locale)}` : r.season.name;
  return {
    ...base("summary", "Your season", "Your season", n.matches, "matches"),
    extra: { kind: "wall", name: o.name ?? null, head, lines: texts.map((text, i) => ({ text, outlined: i % 2 === 1 })), sizes: wallSize(texts) },
  };
}

type Cards = Ready["cards"];
const chip = (r: { wins: number; losses: number }): Seg => ({ result: { w: r.wins, l: r.losses } });
/** The day an instant counts toward (the 04:00 cutoff), labelled. */
const msDay = (ms: number, o: BeatOpts) => dayLabel(dayOf(ms), o.locale);

/** Friends listed under the top one; the rest are counted in the note. */
const OTHERS_SHOWN = 4;

function teammates(t: NonNullable<Cards["teammates"]>): Beat {
  const more = t.others.length - OTHERS_SHOWN;
  return {
    ...base("teammates", "Teammates", "Your most-played teammate", t.top.matches, "matches together"),
    after: [chip(t.top), ` with ${t.top.name}`],
    facts: [
      ...t.others.slice(0, OTHERS_SHOWN).map((m) => ({ label: m.name, value: [`${whole(m.matches)} · `, chip(m)] })),
      { label: "Solo", value: [`${whole(t.solo.matches)} of ${whole(t.solo.of)}`] },
    ],
    ...(more > 0 && { note: `and ${plural(more, "more friend")}` }),
  };
}

function bestNight(b: NonNullable<Cards["bestNight"]>, o: BeatOpts): Beat {
  const d = b.busiestDay;
  const s = b.bestSession;
  return {
    ...base("bestNight", "Best night", `Your busiest day, ${dayLabel(d.day, o.locale)}`, d.matches, "matches in one day"),
    after: [chip(d), ` · ${durationText(d.playedMs)} · ${plural(d.goals, "goal")}`],
    facts: s ? [{ label: "Best session", value: [`${plural(s.matches, "match", "matches")} from ${msDay(s.startedAt, o)} ${clock(s.startedAt, o.clock ?? "24h", o.locale)}, `, chip(s)] }] : [],
  };
}

/** The most blocks the win run draws. */
const STREAK_BLOCKS = 20;

function streaks(s: NonNullable<Cards["streaks"]>, o: BeatOpts): Beat {
  return {
    ...base("streaks", "Streaks", "Your best run", s.win, "wins in a row"),
    after: [`Ended ${msDay(s.winEndedAt, o)}`],
    note: `Longest losing run: ${whole(s.loss)}`,
    extra: { kind: "streak", blocks: Math.min(s.win, STREAK_BLOCKS), more: Math.max(0, s.win - STREAK_BLOCKS) },
  };
}

function comebacks(c: NonNullable<Cards["comebacks"]>, o: BeatOpts): Beat {
  const g = String(SWING_MIN_GOALS);
  return {
    ...base("comebacks", "Comebacks", `Down ${g} or more, then won`, c.n, "comebacks"),
    after: [`from ${plural(c.of, "match", "matches")} where you trailed by ${g} or more goals`],
    facts: c.leadsHeld ? [{ label: `${g}+ goal leads held`, value: [`${whole(c.leadsHeld.n)} of ${whole(c.leadsHeld.of)}`] }] : [],
    extra: { kind: "comeback", title: `Biggest comeback: ${plural(c.biggest.by, "goal")} down`, score: `${c.biggest.at} → ${c.biggest.score}`, day: msDay(c.biggest.startedAt, o) },
  };
}

function closeGames(c: NonNullable<Cards["closeGames"]>): Beat {
  const ot = c.overtime.wins + c.overtime.losses;
  return {
    ...base("closeGames", "Close games", "Decided by one goal", c.matches, "matches"),
    after: [chip(c)],
    facts: ot > 0 ? [{ label: "Went to overtime", value: [`${whole(ot)} · `, chip(c.overtime)] }] : [],
  };
}

function recordRow(x: NonNullable<Cards["newRecords"]>[number], o: BeatOpts): RecordsBlock["rows"][number] {
  const season = x.was.season ? ` (${x.was.season.name})` : "";
  const was = whole(x.was.value);
  switch (x.kind) {
    case "busiest_day":
      return { value: whole(x.value), what: `matches in one day, ${msDay(x.at, o)}`, was: `was ${was}, ${msDay(x.was.at, o)}${season}` };
    case "win_run":
      return { value: whole(x.value), what: "wins in a row", was: `was ${was}${season}` };
    case "comeback":
      return { value: whole(x.value), what: `goals down, then won, ${msDay(x.at, o)}`, was: `was ${was} down${season}` };
  }
}

function newRecords(rs: NonNullable<Cards["newRecords"]>, o: BeatOpts): Beat {
  return {
    ...base("newRecords", "New records", "Beat every earlier tracked season", rs.length, rs.length === 1 ? "new record" : "new records"),
    extra: { kind: "records", rows: rs.map((x) => recordRow(x, o)) },
  };
}

/** The beats in their fixed order, gated cards left out. */
export function recapBeats(r: Ready, o: BeatOpts = {}): Beat[] {
  const c = r.cards;
  const cards: (Beat | null)[] = [
    c.teammates && teammates(c.teammates),
    c.bestNight && bestNight(c.bestNight, o),
    c.streaks && streaks(c.streaks, o),
    c.comebacks && comebacks(c.comebacks, o),
    c.closeGames && closeGames(c.closeGames),
    c.newRecords && newRecords(c.newRecords, o),
  ];
  const shown = cards.filter((b): b is Beat => b !== null).map((b) => ({ ...b, claims: r.claims.filter((x) => x.card === b.id).map(cardClaim) }));
  return [intro(r, o), numbers(r), ...shown, summary(r, o)];
}

export type Step = "next" | "back" | "stay";

/** Where a nav action lands among `n` cards; `done` when Next is pressed on the last one (it closes). */
export function stepTo(index: number, action: Step, n: number): { index: number; done?: true } {
  const last = Math.max(0, n - 1);
  const at = Math.min(index, last);
  if (action === "next") return at >= last ? { index: last, done: true } : { index: at + 1 };
  if (action === "back") return { index: Math.max(0, at - 1) };
  return { index: at };
}

/** A count-up's shown value at progress `p` (clamped to 0..1): ease-out quartic, rounded; exactly `to` at the end. */
export function countAt(to: number, p: number): number {
  const t = Math.min(1, Math.max(0, p));
  return Math.round(to * (1 - (1 - t) ** 4));
}

/** Which way a card change slides: Back mirrors Next; null when the card stays. */
export function slideDir(from: number, to: number): "next" | "back" | null {
  if (to === from) return null;
  return to > from ? "next" : "back";
}

/** A kicker's words for the word-by-word entrance; a doubled space leaves no blank word. */
export const kickerWords = (text: string): string[] => text.split(" ").filter((w) => w !== "");
