// The playlist filters pages offer, and the scope predicates stats are built on. The counted set is
// the classic, duel and extra scopes; hidden playlists (LTMs, unmapped ids, tournaments) can't be
// picked singly. Tilt's pool is every playlist but private (friends' lobbies) and offline (bot
// games), so neither reaches its baseline.
import { playlistInfo, type PlaylistGroup } from "./playlists";

// The named filters other than the scopes; "extra" sits here only because SCOPE_FILTERS doesn't hold it.
type GroupFilter = "ranked" | "casual" | "extra" | "private";
export const SCOPE_FILTERS = ["classic", "classic-ranked", "classic-casual", "duel"] as const;
export type ScopeFilter = (typeof SCOPE_FILTERS)[number];
export type PlaylistFilter = "everything" | GroupFilter | ScopeFilter | { playlist: number };

// "extra" is the Extra scope, not a group; Official Tournament has its own rank, so it isn't in "ranked".
const GROUPS: Readonly<Record<Exclude<GroupFilter, "extra">, readonly PlaylistGroup[]>> = {
  ranked: ["ranked"],
  casual: ["casual"],
  private: ["private"],
};

const scopeOf = (id: number | null) => playlistInfo(id).scope;

/** Whether a playlist counts toward stats: the classic, duel or extra scope. */
export const isCounted = (id: number | null): boolean => ["classic", "duel", "extra"].includes(scopeOf(id));

/** Whether a playlist is in Friends' set: the counted set plus private matches. */
export const inFriendsSet = (id: number | null): boolean => isCounted(id) || scopeOf(id) === "private";

/** Whether a playlist is in Tilt's pool: every playlist but private and offline, unmapped ones included. */
export const inTiltPool = (id: number | null): boolean => !["private", "offline"].includes(scopeOf(id));

/** Whether a playlist is hidden; a tournament reads as hidden until a real one is captured. */
export const isHidden = (id: number | null): boolean => ["hidden", "tournament"].includes(scopeOf(id));

/** The filter's query-string value: a group or scope name, or the playlist id. */
export const filterValue = (f: PlaylistFilter): string => (typeof f === "object" ? String(f.playlist) : f);

/** Whether a match's playlist is in the filter; an unmapped id counts only toward "everything". */
export function inFilter(playlistId: number | null, f: PlaylistFilter): boolean {
  if (typeof f === "object") return playlistId === f.playlist;
  if (f === "everything") return inTiltPool(playlistId);
  const { group, scope, ranked } = playlistInfo(playlistId);
  switch (f) {
    case "classic":
      return scope === "classic";
    case "classic-ranked":
      return scope === "classic" && ranked;
    case "classic-casual":
      return scope === "classic" && !ranked;
    case "duel":
      return scope === "duel";
    case "extra":
      return scope === "extra";
    default:
      return group !== null && GROUPS[f].includes(group);
  }
}

/**
 * The pick a link to one match opens under: its own playlist, or "private" for a friends' lobby (private
 * playlists are only picked as a group). Null for a hidden or tournament playlist, which can't be picked singly,
 * and for a missing id.
 */
export function matchFilter(playlistId: number | null): PlaylistFilter | null {
  if (playlistId === null || isHidden(playlistId)) return null;
  return scopeOf(playlistId) === "private" ? "private" : { playlist: playlistId };
}

/** The distinct playlists among some matches, for a dropdown; hidden ones can't be picked, so they're left out. */
export function playlistsPresent(ids: readonly (number | null)[]): number[] {
  return [...new Set(ids.filter((id): id is number => id !== null && !isHidden(id)))].sort((a, b) => a - b);
}

const PICK_SCOPES = ["classic", "duel", "extra", "private"] as const;
type PickScope = (typeof PICK_SCOPES)[number];
const isPickScope = (scope: string): scope is PickScope => (PICK_SCOPES as readonly string[]).includes(scope);

/**
 * The pick a link to another session should open, from its matches' playlist ids in start order: the scope
 * holding most of them (a tie goes to whichever tied scope has the newer match), with hidden, tournament and
 * offline left out, so a session of only those gets null. The link is that scope's filter, which holds every one
 * of its matches; `matches` counts them.
 */
export function linkPick(ids: readonly (number | null)[]): { filter: string; matches: number } | null {
  // Per scope: how many matches, and the position of its newest one.
  const tally = new Map<PickScope, { n: number; at: number }>();
  ids.forEach((id, at) => {
    const scope = scopeOf(id);
    if (!isPickScope(scope)) return;
    tally.set(scope, { n: (tally.get(scope)?.n ?? 0) + 1, at });
  });
  let best: [PickScope, { n: number; at: number }] | null = null;
  for (const entry of tally) {
    const [, t] = entry;
    if (best === null || t.n > best[1].n || (t.n === best[1].n && t.at > best[1].at)) best = entry;
  }
  return best === null ? null : { filter: best[0], matches: best[1].n };
}
