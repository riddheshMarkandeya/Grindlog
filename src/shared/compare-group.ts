// Which matches a match may be compared with: the ones of its own kind at its own team size. 2v2 and 3v3 are played
// so differently that a session's mix of them moves every per-match number by itself.
import type { LobbyMatch } from "./lobby";
import { playlistInfo, TEAM_SIZE } from "./playlists";

const HONOR_DUEL = 53;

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
