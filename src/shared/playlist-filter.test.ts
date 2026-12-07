import { describe, expect, test } from "vitest";
import { inFilter, inFriendsSet, inTiltPool, isCounted, isHidden, linkPick, matchFilter, NAMED_FILTERS, playlistsPresent } from "./playlist-filter";

// One id per scope, plus the second private id and an unmapped one.
const RANKED = 13;
const CASUAL = 3;
const EXTRA = 17;
const LTM = 38;
const PRIVATE = 6;
const EXTERNAL = 26;
const TOURNAMENT = 34;
const OFFLINE = 8;
const UNKNOWN = 999;

const DUEL = 1;
const RANKED_DUEL = 10;
const HONOR_DUEL = 53;
const RANKED_HOOPS = 27;
const CASUAL_QUADS = 4;
const ROCKET_LABS = 16;
const CUSTOM_TOURNAMENT = 22;

const matching = (id: number | null) => NAMED_FILTERS.filter((f) => inFilter(id, f));

describe("inFilter", () => {
  test.each([
    [RANKED, ["classic", "classic-ranked"]],
    [CASUAL, ["classic", "classic-casual"]],
    [EXTRA, ["extra"]],
    [LTM, []],
    [PRIVATE, ["private"]],
    [EXTERNAL, ["private"]],
    [TOURNAMENT, []],
    [OFFLINE, []],
    [UNKNOWN, []],
    [null, []],
    [DUEL, ["duel"]],
    [RANKED_DUEL, ["duel"]],
    // "extra" is the Extra scope: Honor Duel is Duel, Rocket Labs 16 is hidden.
    [HONOR_DUEL, ["duel"]],
    [RANKED_HOOPS, ["extra"]],
    [CASUAL_QUADS, ["extra"]],
    [ROCKET_LABS, []],
  ] as const)("playlist %s is in %j", (id, expected) => {
    expect(matching(id)).toEqual(expected);
  });

  test("extra is the Extra scope: ranked and casual extra modes and Casual Quads, no LTMs", () => {
    for (const id of [27, 28, 29, 30, 63, 4, 15, 17, 18, 23]) expect(inFilter(id, "extra")).toBe(true);
    for (const id of [LTM, ROCKET_LABS, HONOR_DUEL, RANKED, PRIVATE, OFFLINE]) expect(inFilter(id, "extra")).toBe(false);
  });

  test("a single playlist matches only itself, in any scope", () => {
    expect(inFilter(OFFLINE, { playlist: OFFLINE })).toBe(true);
    expect(inFilter(PRIVATE, { playlist: PRIVATE })).toBe(true);
    expect(inFilter(RANKED, { playlist: OFFLINE })).toBe(false);
    expect(inFilter(null, { playlist: OFFLINE })).toBe(false);
  });
});

describe("scope predicates", () => {
  // [isCounted, inFriendsSet, inTiltPool, isHidden]: one row per scope, plus unmapped and null.
  test.each([
    ["classic", RANKED, [true, true, true, false]],
    ["duel", DUEL, [true, true, true, false]],
    ["extra", EXTRA, [true, true, true, false]],
    ["hidden", LTM, [false, false, true, true]],
    ["tournament", TOURNAMENT, [false, false, true, true]],
    ["private", PRIVATE, [false, true, false, false]],
    ["offline", OFFLINE, [false, false, false, false]],
    ["unmapped", UNKNOWN, [false, false, true, true]],
    ["null", null, [false, false, true, true]],
  ] as const)("%s (%s)", (_scope, id, expected) => {
    expect([isCounted(id), inFriendsSet(id), inTiltPool(id), isHidden(id)]).toEqual(expected);
  });

  test("the odd ids: Honor Duel, Ranked Hoops and Casual Quads are counted, Rocket Labs 16 is hidden", () => {
    for (const id of [HONOR_DUEL, RANKED_HOOPS, CASUAL_QUADS]) expect(isCounted(id)).toBe(true);
    expect(isHidden(ROCKET_LABS)).toBe(true);
    expect(isCounted(ROCKET_LABS)).toBe(false);
  });
});

describe("playlistsPresent", () => {
  test("distinct, sorted, without nulls", () => {
    expect(playlistsPresent([13, null, 3, 13, 26, 3])).toEqual([3, 13, 26]);
    expect(playlistsPresent([])).toEqual([]);
  });

  test("without hidden or tournament ids", () => {
    expect(playlistsPresent([13, LTM, TOURNAMENT, CUSTOM_TOURNAMENT, ROCKET_LABS, UNKNOWN, 6])).toEqual([6, 13]);
  });
});

describe("linkPick", () => {
  const SNOW_DAY = 15;

  test("the scope with the most matches, counting what the link opens", () => {
    expect(linkPick([CASUAL, DUEL, RANKED, DUEL, DUEL])).toEqual({ filter: "duel", matches: 3 });
  });

  test("a tie goes to the newest counted match's scope", () => {
    expect(linkPick([DUEL, CASUAL, RANKED, DUEL])).toEqual({ filter: "duel", matches: 2 });
    expect(linkPick([DUEL, CASUAL, DUEL, RANKED, LTM])).toEqual({ filter: "classic", matches: 2 });
  });

  test("a tie among the leaders goes to the leader with the newest match, not the newest match overall", () => {
    expect(linkPick([CASUAL, DUEL, CASUAL, DUEL, PRIVATE])).toEqual({ filter: "duel", matches: 2 });
  });

  test("Honor Duel counts as Duel", () => {
    expect(linkPick([HONOR_DUEL, SNOW_DAY, HONOR_DUEL])).toEqual({ filter: "duel", matches: 2 });
  });

  test("hidden matches never sway the pick", () => {
    expect(linkPick([LTM, LTM, DUEL])).toEqual({ filter: "duel", matches: 1 });
  });

  test("no line for a session with nothing pickable", () => {
    expect(linkPick([LTM, ROCKET_LABS])).toBeNull();
    expect(linkPick([OFFLINE, OFFLINE])).toBeNull();
    expect(linkPick([UNKNOWN, null])).toBeNull();
    expect(linkPick([TOURNAMENT, CUSTOM_TOURNAMENT])).toBeNull();
    expect(linkPick([])).toBeNull();
  });

  test("private matches", () => {
    expect(linkPick([PRIVATE, EXTERNAL])).toEqual({ filter: "private", matches: 2 });
  });

  test("extra links to the Extra scope, ranked extra modes and Casual Quads included", () => {
    expect(linkPick([EXTRA, SNOW_DAY])).toEqual({ filter: "extra", matches: 2 });
    expect(linkPick([RANKED_HOOPS, EXTRA])).toEqual({ filter: "extra", matches: 2 });
    expect(linkPick([CASUAL_QUADS, RANKED_DUEL, CASUAL_QUADS])).toEqual({ filter: "extra", matches: 2 });
  });
});

describe("matchFilter", () => {
  test("a classic, duel or extra playlist opens under its own id", () => {
    expect(matchFilter(RANKED)).toEqual({ playlist: RANKED });
    expect(matchFilter(DUEL)).toEqual({ playlist: DUEL });
    expect(matchFilter(EXTRA)).toEqual({ playlist: EXTRA });
  });

  test("private playlists open under the private filter", () => {
    expect(matchFilter(PRIVATE)).toBe("private");
    expect(matchFilter(EXTERNAL)).toBe("private");
  });

  test("offline opens under its id, as it can be picked singly", () => {
    expect(matchFilter(OFFLINE)).toEqual({ playlist: OFFLINE });
  });

  test("hidden, tournament, unmapped and missing ids have no pick", () => {
    expect(matchFilter(LTM)).toBeNull();
    expect(matchFilter(TOURNAMENT)).toBeNull();
    expect(matchFilter(UNKNOWN)).toBeNull();
    expect(matchFilter(null)).toBeNull();
  });
});
