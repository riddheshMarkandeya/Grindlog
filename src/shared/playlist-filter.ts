// The playlist filters pages offer, and the scope predicates stats are built on. Tilt's pool
// ("Everything") leaves out private matches (friends' lobbies) and offline play (bot games), so
// neither reaches overall stats or the baseline. The counted set is the classic, duel and extra
// scopes; hidden playlists (LTMs, unmapped ids, tournaments) can't be picked singly.
import { playlistInfo, type PlaylistGroup } from "./playlists";

type GroupFilter = "ranked" | "casual" | "extra" | "private";
export const SCOPE_FILTERS = ["classic", "classic-ranked", "classic-casual", "duel"] as const;
export type ScopeFilter = (typeof SCOPE_FILTERS)[number];
export type PlaylistFilter = "everything" | GroupFilter | ScopeFilter | { playlist: number };

// LTMs sit with the extra modes; Official Tournament has its own rank, so it isn't in "ranked".
export const GROUPS: Readonly<Record<GroupFilter, readonly PlaylistGroup[]>> = {
  ranked: ["ranked"],
  casual: ["casual"],
  extra: ["extra", "ltm"],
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
    default:
      return group !== null && GROUPS[f].includes(group);
  }
}

/** The distinct playlists among some matches, for a dropdown; hidden ones can't be picked, so they're left out. */
export function playlistsPresent(ids: readonly (number | null)[]): number[] {
  return [...new Set(ids.filter((id): id is number => id !== null && !isHidden(id)))].sort((a, b) => a - b);
}
