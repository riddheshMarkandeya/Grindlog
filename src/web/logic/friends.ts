// The Friends pages' display logic: the head-to-head pager, the team size × Online/Private switch
// over the modes a friend has, carry bars, records as text, the words that change between one
// friend's page and a pair's, and the line for matches together in modes that don't count. The
// Recap's Contribution panel uses the switch and the carry bars too. The scorebug's spoken label and the
// Contribution Diff's noise tier are here too.
import type { WL } from "../../shared/friend-stats";
import type { FriendDetail } from "../../shared/schemas/responses";
import { comparedSample } from "../../shared/aggregate";
import { pctText, plural, whole } from "./format";
import { pct } from "./recap";
import { fewJudged, meanJudged, pillTone, tierSentence, tierWord, winJudged } from "./tiers";

export type Mode = NonNullable<FriendDetail["view"]["with"]["defaultMode"]>;
type Size = "2" | "3" | "4";
type Kind = "online" | "private";

export const PAGE_SIZE = 10;

/** Stands in for the records when every match with them was in a hidden mode, on either team, so no side word. */
export const hiddenLine = (n: number): string => `${plural(n, "match", "matches")} in ${n === 1 ? "a mode that doesn't" : "modes that don't"} count`;

/** One page of rows, the page clamped to those there are (at least one, if empty). */
export function pageOf<T>(rows: readonly T[], page: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const p = Math.min(Math.max(page, 0), pages - 1);
  return { rows: rows.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE), page: p, pages };
}

export const MODE_LABEL: Record<Mode, string> = { "2": "2v2", "3": "3v3", "4": "4v4", p2: "Private 2v2", p3: "Private 3v3" };

export const sizeOf = (m: Mode): Size => (m.startsWith("p") ? m.slice(1) : m) as Size;
const kindOf = (m: Mode): Kind => (m.startsWith("p") ? "private" : "online");
const modeAt = (size: Size, kind: Kind): Mode => (kind === "private" ? `p${size}` : size) as Mode;

/** The picked mode if the friend has it, else their default. */
export function pickMode<D extends Mode | null>(modes: readonly Mode[], defaultMode: D, picked: Mode | null): Mode | D {
  return picked !== null && modes.includes(picked) ? picked : defaultMode;
}

/** Sizes are every size played, so none is a dead end; a kind is enabled only where played at the current size. */
export function modeSwitch(modes: readonly Mode[], current: Mode) {
  const sizes = [...new Set(modes.map(sizeOf))].sort();
  return {
    sizes: sizes.map((size) => ({ size, pressed: size === sizeOf(current) })),
    kinds: (["online", "private"] as const).map((kind) => ({ kind, pressed: kind === kindOf(current), enabled: modes.includes(modeAt(sizeOf(current), kind)) })),
  };
}

/** The size at the current kind if played, else at the other. */
export function pickSize(modes: readonly Mode[], current: Mode, size: Size): Mode {
  const same = modeAt(size, kindOf(current));
  return modes.includes(same) ? same : modeAt(size, kindOf(current) === "online" ? "private" : "online");
}

/** The kind at the current size; unchanged when not played there (its button is disabled). */
export function pickKind(modes: readonly Mode[], current: Mode, kind: Kind): Mode {
  const next = modeAt(sizeOf(current), kind);
  return modes.includes(next) ? next : current;
}

/** An even share of the team's total at the mode's team size, in percent (the bars' tick). */
export const evenShare = (mode: Mode): number => 100 / Number(sizeOf(mode));

/** The grey end's label for more than one teammate, or for one the data shows where the mode says none can be. */
export const OTHERS = "Teammates";

/**
 * The label for the grey end (the rest of your team) with `friends` friends on your team; null when
 * the mode leaves no one for it, unless the panel's data draws it anyway (`drawn`), as Teammates.
 */
export function carryRest(mode: Mode, friends: number, drawn: boolean): string | null {
  const others = Number(sizeOf(mode)) - friends - 1;
  if (others <= 0) return drawn ? OTHERS : null;
  return others > 1 ? OTHERS : "Teammate";
}

/** A carry segment's hover: "You · 12 of 31 · 39%", with the segment's own (summed-to-100) percent. */
export const shareTitle = (name: string, n: number, total: number, p: number): string => `${name} · ${whole(n)} of ${whole(total)} · ${pctText(p)}`;

/** The words a friend page uses, for one friend or for a pair ("A and B", "all three"). */
export function sideCopy(names: readonly string[]) {
  const one = names.length === 1;
  const who = names.join(" and ");
  return {
    who,
    withHeading: one ? "On your team" : "Both on your team",
    againstHeading: one ? "On the other team" : "Both on the other team",
    againstLabel: one ? "head-to-head" : "against both",
    withNote: one ? "together" : "all three",
    againstNote: one ? "against them" : "against both",
    versus: ["you", ...names].join(" – "),
    withEmpty: one ? `You haven't teamed up with ${who} yet.` : `You haven't had ${who} on your team together yet.`,
    againstEmpty: one ? `You haven't played against ${who} yet.` : `You haven't played against ${who} on the same team yet.`,
    withColumn: one ? `With ${who}` : "With both",
    together: one ? "together" : "with both",
    theirColumns: one ? "Their column is their scoreboard only." : "Their columns are their scoreboard only.",
    /** What the Compare table weighs, for `label` matches (e.g. "3v3"): `w` with, `wo` without. */
    compareNote: (label: string, w: number, wo: number) =>
      one
        ? `Your ${label} matches with them (${whole(w)}) against your other ${label} matches (${whole(wo)}), including ones where they were an opponent.`
        : `Your ${label} matches with both on your team (${whole(w)}) against your ${label} matches where neither was (${whole(wo)}).`,
  };
}
export type SideCopy = ReturnType<typeof sideCopy>;

export const recordText = ({ w, l }: { w: number; l: number }): string => `${whole(w)}–${whole(l)}`;
/** The record as read aloud, beside `recordText` shown with aria-hidden. */
export const recordLabel = ({ w, l }: { w: number; l: number }): string => `${whole(w)} won, ${whole(l)} lost`;

export const winPctText = ({ w, l }: { w: number; l: number }): string => pctText(w + l === 0 ? null : pct(w / (w + l)));

/** The matches a page counts: the record's total, so a count beside "18–14" says 32, not the 33 played (n). */
export const decided = ({ w, l }: { w: number; l: number }): number => w + l;

/** "50% of 4": the count is the decided matches the % is taken over, not every overtime match. */
export const overtimeNote = (ot: { w: number; l: number }): string => `${winPctText(ot)} of ${whole(decided(ot))}`;

/**
 * Each pair with both friends' names. Pairs and friends come in one answer, so a missing name is a
 * server bug: logged, and the pair skipped. Used as a query `select`, so it runs once per answer.
 */
export function namedPairs<P extends { ids: readonly string[] }>(data: { friends: readonly { id: string; name: string }[]; pairs: readonly P[] }) {
  const names = new Map(data.friends.map((f) => [f.id, f.name]));
  return data.pairs.flatMap((pair) => {
    const [a, b] = pair.ids.map((id) => names.get(id));
    if (a !== undefined && b !== undefined) return [{ pair, a, b }];
    console.warn("[grindlog] friends/pair_unnamed", { ids: pair.ids });
    return [];
  });
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * The scorebug's spoken label: each side's record and win %, with "too few to tell" under 10 decided
 * matches (the pill inside the scorebug isn't read, since the scorebug is one image).
 */
export function scorebugLabel(w: WL, a: WL, againstLabel: string): string {
  const spoken = (r: WL) => {
    if (decided(r) === 0) return recordLabel(r);
    const few = fewJudged(decided(r), "match");
    return `${recordLabel(r)}, ${winPctText(r)} won${few ? `, ${lowerFirst(tierSentence(few))}` : ""}`;
  };
  return `Together ${spoken(w)}; ${againstLabel} ${spoken(a)}`;
}

export type PerMatchWire = FriendDetail["view"]["with"]["modes"][number]["compare"]["with"];
export type CompareRow = "win" | keyof PerMatchWire["sd"];

/** A Diff cell's colour class (toned only past the bar), its hover sentence, and the tier word screen readers hear. */
interface DiffJudged { cls: "up" | "down" | "muted"; sentence: string; srWord: string }

/**
 * A Contribution row's with-vs-other gap on the noise tiers: Win % by the two-proportion z over decided matches,
 * a per-match stat by the two-sample z. Coloured only past the bar. Null with no other matches at the mode, or
 * no decided match with them (Win %).
 */
export function diffJudged(w: PerMatchWire, wo: PerMatchWire | null, row: CompareRow): DiffJudged | null {
  if (wo === null) return null;
  const against = "other matches";
  const j = row === "win"
    ? winJudged(w, wo, against)
    : meanJudged({ mean: w[row], n: w.matches }, comparedSample({ mean: wo[row], sd: wo.sd[row], n: wo.matches }), { against });
  return j && { cls: pillTone(j) ?? "muted", sentence: tierSentence(j), srWord: tierWord(j) };
}
