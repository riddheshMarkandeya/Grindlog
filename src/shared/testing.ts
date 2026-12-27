// Playlist filters the tests pick by, named for the modes they hold.
import { picksFilter } from "./playlist-filter";

export const CLASSIC = picksFilter(["2", "11", "3", "13"]);
export const CLASSIC_RANKED = picksFilter(["11", "13"]);
export const CLASSIC_CASUAL = picksFilter(["2", "3"]);
export const DUELS = picksFilter(["1", "53", "10"]);
export const EXTRA_MODES = picksFilter(["extra"]);
export const PRIVATE_MATCHES = picksFilter(["private"]);
