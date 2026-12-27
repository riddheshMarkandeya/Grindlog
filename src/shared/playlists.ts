// Playlist ids as the Stats API reports them (Game.PlaylistId), from community lists checked
// against live play. Records store the raw id, so a correction here reaches past matches.
// Scope is the stats rule: which filters a playlist's matches count under.

export type PlaylistScope = "classic" | "duel" | "extra" | "hidden" | "tournament" | "private" | "offline";

export interface Playlist {
  name: string;
  scope: PlaylistScope;
  ranked: boolean;
}

const p = (name: string, scope: PlaylistScope, ranked = false): Playlist => ({ name, scope, ranked });

export const PLAYLISTS: Readonly<Record<number, Playlist>> = {
  1: p("Duel", "duel"),
  2: p("Doubles", "classic"),
  3: p("Standard", "classic"),
  // Was Chaos; the game reuses the id for Casual Quads.
  4: p("Casual Quads", "extra"),
  6: p("Private Match", "private"),
  7: p("Season", "offline"),
  8: p("Exhibition", "offline"),
  9: p("Training", "offline"),
  10: p("Ranked Duel", "duel", true),
  11: p("Ranked Doubles", "classic", true),
  12: p("Ranked Solo Standard", "classic", true),
  13: p("Ranked Standard", "classic", true),
  15: p("Snow Day", "extra"),
  16: p("Rocket Labs", "hidden"),
  17: p("Hoops", "extra"),
  18: p("Rumble", "extra"),
  19: p("Workshop", "offline"),
  20: p("Custom Training Editor", "offline"),
  21: p("Custom Training", "offline"),
  22: p("Custom Tournament", "tournament"),
  23: p("Dropshot", "extra"),
  24: p("LAN Match", "offline"),
  25: p("Anniversary", "hidden"),
  26: p("External Match", "private"),
  27: p("Ranked Hoops", "extra", true),
  28: p("Ranked Rumble", "extra", true),
  29: p("Ranked Dropshot", "extra", true),
  30: p("Ranked Snow Day", "extra", true),
  31: p("Ghost Hunt", "hidden"),
  32: p("Beach Ball", "hidden"),
  33: p("Spike Rush", "hidden"),
  // Ranked, but with its own tournament rank rather than a playlist MMR.
  34: p("Official Tournament", "tournament", true),
  35: p("Rocket Labs", "hidden"),
  37: p("Dropshot Rumble", "hidden"),
  38: p("Heatseeker", "hidden"),
  41: p("Boomer Ball", "hidden"),
  43: p("Heatseeker Doubles", "hidden"),
  44: p("Winter Breakaway", "hidden"),
  46: p("Gridiron", "hidden"),
  47: p("Super Cube", "hidden"),
  48: p("Tactical Rumble", "hidden"),
  49: p("Spring Loaded", "hidden"),
  50: p("Speed Demon", "hidden"),
  52: p("Gotham City Rumble", "hidden"),
  // Seen live as a 1v1 against a friend (not private, which is 6); the name is the user's.
  53: p("Honor Duel", "duel"),
  54: p("Knockout", "hidden"),
  62: p("Nike FC Showdown", "hidden"),
  // Seen live as a 2v2; the user played it as Competitive Heatseeker.
  63: p("Ranked Heatseeker", "extra", true),
  64: p("Haunted Heatseeker (2v2)", "hidden"),
  65: p("Haunted Heatseeker (3v3)", "hidden"),
  66: p("Heatseeker Ricochet", "hidden"),
  67: p("Spooky Cube", "hidden"),
  68: p("G-Force Frenzy", "hidden"),
  70: p("Dropshot Rumble (2v2)", "hidden"),
};

/**
 * Playlists the match page draws a goal timeline for: standard soccar, the tournament and Honor Duel.
 * Other modes have their own rules (Hoops, Rumble, Heatseeker...) and private matches their own lengths.
 * A drawing rule (soccar on a standard clock), apart from the stats scopes: Quads keeps its timeline though
 * it's Extra, and 34 draws one though it reads as hidden. Recheck 22 and 34 at the first real tournament match.
 */
export const TIMELINE_PLAYLISTS: ReadonlySet<number> = new Set([1, 2, 3, 4, 10, 11, 12, 13, 34, 53]);

// Not games: no match record is kept for these, and recompute removes one made before.
export const IGNORED_PLAYLISTS: Readonly<Record<number, string>> = { 73: "Online Freeplay" };

/** The name of an ignored playlist, or undefined for any other id. */
export const ignoredPlaylist = (id: number | null): string | undefined => (id === null ? undefined : IGNORED_PLAYLISTS[id]);

export type PlaylistInfo = Playlist | { name: string; scope: "hidden"; ranked: null };

/** Whether the id is in the list; an unmapped one is named "Unknown playlist (id)". */
export const isMapped = (id: number | null): boolean => id !== null && id in PLAYLISTS;

/** The playlist for an id; an unmapped one is named by its id and hidden, with no ranked flag. */
export function playlistInfo(id: number | null): PlaylistInfo {
  const known = id === null ? undefined : PLAYLISTS[id];
  return known ?? { name: id === null ? "Unknown playlist" : `Unknown playlist (${String(id)})`, scope: "hidden", ranked: null };
}

/**
 * Players a side in each pickable playlist with a fixed size, duels included: one size is what lets a per-game line
 * show its chance range. Heatseeker (63) was seen live as a 2v2.
 */
export const TEAM_SIZE: Readonly<Record<number, number>> = {
  1: 1, 10: 1, 53: 1,
  2: 2, 11: 2, 17: 2, 27: 2, 63: 2,
  3: 3, 12: 3, 13: 3, 15: 3, 30: 3, 18: 3, 28: 3, 23: 3, 29: 3,
  4: 4,
};

/** The distinct team sizes among the ids, smallest first; an id with no fixed size is left out. */
export function teamSizesOf(ids: readonly number[]): number[] {
  return [...new Set(ids.flatMap((id) => TEAM_SIZE[id] ?? []))].sort((a, b) => a - b);
}
