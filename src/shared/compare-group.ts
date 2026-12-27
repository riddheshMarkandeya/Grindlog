// Which matches a match may be compared with: the ones of its own kind at its own team size. 2v2 and 3v3 are played
// so differently that a session's mix of them moves every per-match number by itself.
import type { LobbyMatch } from "./lobby";
import { playlistInfo, TEAM_SIZE } from "./playlists";

const HONOR_DUEL = 53;
export const PRIVATE_PART = "private matches";

const even = (size: number) => `${String(size)}v${String(size)}`;

/**
 * A match's compare group, worded as the page shows it: "2v2" for casual and ranked alike, "Honor Duel" (its 3-minute
 * matches move every per-match number), "Extra 2v2", or "private 2v1" by the scoreboard, your side first. Null when it
 * can't be compared: a private match with no team of yours, or a playlist with no fixed size.
 */
export function compareGroup(playlistId: number | null, sizes: LobbyMatch["sizes"] | undefined): string | null {
  if (playlistId === null) return null;
  const { scope, name } = playlistInfo(playlistId);
  if (scope === "private") return sizes === undefined || sizes.mine === 0 ? null : `private ${String(sizes.mine)}v${String(sizes.other)}`;
  if (playlistId === HONOR_DUEL) return name;
  const size = TEAM_SIZE[playlistId];
  if (size === undefined) return null;
  return scope === "extra" ? `Extra ${even(size)}` : even(size);
}

/** Sorts the parts of a mix: the standard sizes with Honor Duel after 1v1, then extra modes by size, then private. */
function partRank(id: number): number {
  const { scope } = playlistInfo(id);
  if (scope === "private") return 20;
  return (TEAM_SIZE[id] ?? 0) + (scope === "extra" ? 10 : id === HONOR_DUEL ? 0.5 : 0);
}

/**
 * The kinds of match some playlists pool, worded for a note: their compare groups, with private matches as one, since
 * their size isn't in the playlist. One part is like with like, unless it's private.
 */
export function mixParts(playlistIds: readonly number[]): string[] {
  const parts = playlistIds
    .toSorted((a, b) => partRank(a) - partRank(b))
    .flatMap((id) => (playlistInfo(id).scope === "private" ? PRIVATE_PART : (compareGroup(id, undefined) ?? [])));
  return [...new Set(parts)];
}
