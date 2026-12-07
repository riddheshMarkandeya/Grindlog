// Playlist ids as the Stats API reports them (Game.PlaylistId), from community lists checked
// against live play. Records store the raw id, so a correction here reaches past matches.
// Scope is the stats rule; group is the old one, kept until its readers move to scope.

export type PlaylistGroup = "ranked" | "casual" | "extra" | "ltm" | "private" | "tournament" | "offline";

export type PlaylistScope = "classic" | "duel" | "extra" | "hidden" | "tournament" | "private" | "offline";

export interface Playlist {
  name: string;
  group: PlaylistGroup;
  scope: PlaylistScope;
  ranked: boolean;
}

const p = (name: string, group: PlaylistGroup, scope: PlaylistScope, ranked = false): Playlist => ({ name, group, scope, ranked });

export const PLAYLISTS: Readonly<Record<number, Playlist>> = {
  1: p("Duel", "casual", "duel"),
  2: p("Doubles", "casual", "classic"),
  3: p("Standard", "casual", "classic"),
  // Was Chaos; the game reuses the id for Casual Quads.
  4: p("Casual Quads", "casual", "extra"),
  6: p("Private Match", "private", "private"),
  7: p("Season", "offline", "offline"),
  8: p("Exhibition", "offline", "offline"),
  9: p("Training", "offline", "offline"),
  10: p("Ranked Duel", "ranked", "duel", true),
  11: p("Ranked Doubles", "ranked", "classic", true),
  12: p("Ranked Solo Standard", "ranked", "classic", true),
  13: p("Ranked Standard", "ranked", "classic", true),
  15: p("Snow Day", "extra", "extra"),
  16: p("Rocket Labs", "extra", "hidden"),
  17: p("Hoops", "extra", "extra"),
  18: p("Rumble", "extra", "extra"),
  19: p("Workshop", "offline", "offline"),
  20: p("Custom Training Editor", "offline", "offline"),
  21: p("Custom Training", "offline", "offline"),
  22: p("Custom Tournament", "tournament", "tournament"),
  23: p("Dropshot", "extra", "extra"),
  24: p("LAN Match", "offline", "offline"),
  25: p("Anniversary", "ltm", "hidden"),
  26: p("External Match", "private", "private"),
  27: p("Ranked Hoops", "ranked", "extra", true),
  28: p("Ranked Rumble", "ranked", "extra", true),
  29: p("Ranked Dropshot", "ranked", "extra", true),
  30: p("Ranked Snow Day", "ranked", "extra", true),
  31: p("Ghost Hunt", "ltm", "hidden"),
  32: p("Beach Ball", "ltm", "hidden"),
  33: p("Spike Rush", "ltm", "hidden"),
  // Ranked, but with its own tournament rank rather than a playlist MMR.
  34: p("Official Tournament", "tournament", "tournament", true),
  35: p("Rocket Labs", "ltm", "hidden"),
  37: p("Dropshot Rumble", "ltm", "hidden"),
  38: p("Heatseeker", "ltm", "hidden"),
  41: p("Boomer Ball", "ltm", "hidden"),
  43: p("Heatseeker Doubles", "ltm", "hidden"),
  44: p("Winter Breakaway", "ltm", "hidden"),
  46: p("Gridiron", "ltm", "hidden"),
  47: p("Super Cube", "ltm", "hidden"),
  48: p("Tactical Rumble", "ltm", "hidden"),
  49: p("Spring Loaded", "ltm", "hidden"),
  50: p("Speed Demon", "ltm", "hidden"),
  52: p("Gotham City Rumble", "ltm", "hidden"),
  // Seen live as a 1v1 against a friend (not private, which is 6); the name is the user's.
  53: p("Honor Duel", "extra", "duel"),
  54: p("Knockout", "ltm", "hidden"),
  62: p("Nike FC Showdown", "ltm", "hidden"),
  // Seen live as a 2v2; the user played it as Competitive Heatseeker.
  63: p("Ranked Heatseeker", "ranked", "extra", true),
  64: p("Haunted Heatseeker (2v2)", "ltm", "hidden"),
  65: p("Haunted Heatseeker (3v3)", "ltm", "hidden"),
  66: p("Heatseeker Ricochet", "ltm", "hidden"),
  67: p("Spooky Cube", "ltm", "hidden"),
  68: p("G-Force Frenzy", "ltm", "hidden"),
  70: p("Dropshot Rumble (2v2)", "ltm", "hidden"),
};

/**
 * Playlists the match page draws a goal timeline for: standard soccar, the tournament and Honor Duel.
 * Other modes have their own rules (Hoops, Rumble, Heatseeker...) and private matches their own lengths.
 */
export const TIMELINE_PLAYLISTS: ReadonlySet<number> = new Set([1, 2, 3, 4, 10, 11, 12, 13, 34, 53]);

// Not games: no match record is kept for these, and recompute removes one made before.
export const IGNORED_PLAYLISTS: Readonly<Record<number, string>> = { 73: "Online Freeplay" };

/** The name of an ignored playlist, or undefined for any other id. */
export const ignoredPlaylist = (id: number | null): string | undefined => (id === null ? undefined : IGNORED_PLAYLISTS[id]);

export type PlaylistInfo = Playlist | { name: string; group: null; scope: "hidden"; ranked: null };

/** Whether the id is in the list; an unmapped one is named "Unknown playlist (id)". */
export const isMapped = (id: number | null): boolean => id !== null && id in PLAYLISTS;

/** The playlist for an id; an unmapped one is named by its id and hidden, with no group or ranked flag. */
export function playlistInfo(id: number | null): PlaylistInfo {
  const known = id === null ? undefined : PLAYLISTS[id];
  return known ?? { name: id === null ? "Unknown playlist" : `Unknown playlist (${String(id)})`, group: null, scope: "hidden", ranked: null };
}
