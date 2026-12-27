// The modes Recap and Trends pick between, and the scope predicates stats are built on. The counted set is
// the classic, duel and extra scopes. Hidden playlists (LTMs, unmapped ids), tournaments and offline ones go
// with no mode, so no filter holds them. Tilt's pool is every playlist but private (friends' lobbies) and
// offline (bot games), so neither reaches its baseline.
import { playlistInfo } from "./playlists";

/** The modes a filter picks from, in the order lists show them and queries write them. */
export const MODES = [
  { pick: "1", label: "Casual 1v1" },
  { pick: "53", label: "Honor Duel" },
  { pick: "10", label: "Ranked 1v1" },
  { pick: "2", label: "Casual 2v2" },
  { pick: "11", label: "Ranked 2v2" },
  { pick: "3", label: "Casual 3v3" },
  { pick: "13", label: "Ranked 3v3" },
  { pick: "extra", label: "Extra modes" },
  { pick: "private", label: "Private matches" },
] as const;
/** One mode: a playlist's id, or a scope picked as one. */
export type ModePick = (typeof MODES)[number]["pick"];
/** Every match with a mode, or the matches of any of the picks (at least one, in `MODES` order). */
export type PlaylistFilter = "everything" | { picks: ModePick[] };

const PICKS: readonly ModePick[] = MODES.map((m) => m.pick);
const isPick = (v: string): v is ModePick => (PICKS as readonly string[]).includes(v);

const scopeOf = (id: number | null) => playlistInfo(id).scope;

/** Whether a playlist counts toward stats: the classic, duel or extra scope. */
export const isCounted = (id: number | null): boolean => ["classic", "duel", "extra"].includes(scopeOf(id));

/** Whether a playlist is in Friends' set: the counted set plus private matches. */
export const inFriendsSet = (id: number | null): boolean => isCounted(id) || scopeOf(id) === "private";

/** Whether a playlist is in Tilt's pool: every playlist but private and offline, unmapped ones included. */
export const inTiltPool = (id: number | null): boolean => !["private", "offline"].includes(scopeOf(id));

/** Whether a playlist is hidden; a tournament reads as hidden until a real one is captured. */
export const isHidden = (id: number | null): boolean => ["hidden", "tournament"].includes(scopeOf(id));

const RETIRED_SOLO_STANDARD = 12;

/** The mode a playlist goes with; null for a hidden, tournament, offline or missing one. */
export function pickOf(id: number | null): ModePick | null {
  if (id === null) return null;
  const scope = scopeOf(id);
  if (scope === "extra" || scope === "private") return scope;
  const own = String(id === RETIRED_SOLO_STANDARD ? 13 : id);
  return isPick(own) ? own : null;
}

/** The filter for some picks, in list order without repeats; none is Everything. */
export function picksFilter(picks: readonly ModePick[]): PlaylistFilter {
  const ordered = PICKS.filter((p) => picks.includes(p));
  return ordered.length ? { picks: ordered } : "everything";
}

/** The filter's picks; none under Everything. */
export const picksOf = (f: PlaylistFilter): readonly ModePick[] => (f === "everything" ? [] : f.picks);

/** The filter's query-string value: its picks joined by commas, or "everything". */
export const filterValue = (f: PlaylistFilter): string => (f === "everything" ? f : f.picks.join(","));

/** Whether a match's playlist is in the filter; one with no mode is in none. */
export function inFilter(playlistId: number | null, f: PlaylistFilter): boolean {
  const pick = pickOf(playlistId);
  return pick !== null && (f === "everything" || f.picks.includes(pick));
}

/** What links written before the multiselect named. */
const OLD_VALUES: ReadonlyMap<string, readonly ModePick[]> = new Map([
  ["classic", ["2", "11", "3", "13"]],
  ["classic-ranked", ["11", "13"]],
  ["classic-casual", ["2", "3"]],
  ["duel", ["1", "53", "10"]],
]);

/**
 * The picks in a query value, in list order without repeats: modes joined by commas, or an old link's group name.
 * A playlist's id stands for its mode. Null when any part is neither.
 */
export function parsePicks(value: string): ModePick[] | null {
  const old = OLD_VALUES.get(value);
  if (old) return [...old];
  const picks = value.split(",").map((part) => (isPick(part) ? part : /^[1-9]\d{0,8}$/.test(part) ? pickOf(Number(part)) : null));
  return picks.includes(null) ? null : PICKS.filter((p) => picks.includes(p));
}

/** The filter a link to one match opens under: its own mode, or null when it has none. */
export function matchFilter(playlistId: number | null): PlaylistFilter | null {
  const pick = pickOf(playlistId);
  return pick === null ? null : { picks: [pick] };
}

/** The distinct playlists among some matches that go with a mode, by id. */
export function playlistsPresent(ids: readonly (number | null)[]): number[] {
  return [...new Set(ids.filter((id): id is number => pickOf(id) !== null))].sort((a, b) => a - b);
}

/** The mode with the most of some matches, given in start order; a tie goes to the one with the newer match. Null when none has a mode. */
export function mostPlayed(ids: readonly (number | null)[]): ModePick | null {
  const tally = new Map<ModePick, number>();
  for (const id of ids) {
    const pick = pickOf(id);
    if (pick === null) continue;
    const n = (tally.get(pick) ?? 0) + 1;
    // Re-inserted, so the map runs from the longest unplayed mode to the newest.
    tally.delete(pick);
    tally.set(pick, n);
  }
  let best: { pick: ModePick; n: number } | null = null;
  for (const [pick, n] of tally) if (best === null || n >= best.n) best = { pick, n };
  return best?.pick ?? null;
}
