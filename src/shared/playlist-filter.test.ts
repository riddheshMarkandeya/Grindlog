import { describe, expect, test } from "vitest";
import { filterValue, inFilter, inFriendsSet, inTiltPool, isCounted, isHidden, matchFilter, MODES, mostPlayed, parsePicks, picksFilter, picksOf, pickOf, playlistsPresent } from "./playlist-filter";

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

const SOLO_STANDARD = 12;

describe("pickOf", () => {
  test.each([
    [DUEL, "1"], [HONOR_DUEL, "53"], [RANKED_DUEL, "10"], [2, "2"], [11, "11"], [CASUAL, "3"], [RANKED, "13"],
    // The retired ranked solo 3v3 goes with ranked 3v3.
    [SOLO_STANDARD, "13"],
    [EXTRA, "extra"], [RANKED_HOOPS, "extra"], [CASUAL_QUADS, "extra"], [63, "extra"],
    [PRIVATE, "private"], [EXTERNAL, "private"],
    [LTM, null], [ROCKET_LABS, null], [TOURNAMENT, null], [CUSTOM_TOURNAMENT, null], [OFFLINE, null], [UNKNOWN, null], [null, null],
  ] as const)("playlist %s goes with %s", (id, expected) => {
    expect(pickOf(id)).toBe(expected);
  });
});

describe("a filter", () => {
  test("the modes in list order", () => {
    expect(MODES.map((m) => m.pick)).toEqual(["1", "53", "10", "2", "11", "3", "13", "extra", "private"]);
  });

  test("Everything holds every match with a pick, private included, and nothing else", () => {
    for (const id of [RANKED, SOLO_STANDARD, HONOR_DUEL, EXTRA, PRIVATE]) expect(inFilter(id, "everything"), String(id)).toBe(true);
    for (const id of [LTM, TOURNAMENT, OFFLINE, UNKNOWN, null]) expect(inFilter(id, "everything"), String(id)).toBe(false);
  });

  test("picks hold a match of any of them", () => {
    const f = picksFilter(["13", "extra"]);
    for (const id of [RANKED, SOLO_STANDARD, EXTRA, RANKED_HOOPS]) expect(inFilter(id, f), String(id)).toBe(true);
    for (const id of [CASUAL, DUEL, PRIVATE, LTM, null]) expect(inFilter(id, f), String(id)).toBe(false);
  });

  test("picks go in list order without repeats; none is Everything", () => {
    expect(picksFilter(["private", "13", "2", "13", "53"])).toEqual({ picks: ["53", "2", "13", "private"] });
    expect(picksFilter([])).toBe("everything");
    expect(picksOf("everything")).toEqual([]);
    expect(picksOf(picksFilter(["11"]))).toEqual(["11"]);
  });

  test("the query value: the picks joined, or everything", () => {
    expect(filterValue(picksFilter(["13", "11"]))).toBe("11,13");
    expect(filterValue("everything")).toBe("everything");
  });
});

describe("parsePicks", () => {
  test("list order, no repeats", () => {
    expect(parsePicks("13,2")).toEqual(["2", "13"]);
    expect(parsePicks("private,extra,1,1")).toEqual(["1", "extra", "private"]);
  });

  test("old values: the groups, and a single playlist by its id", () => {
    expect(parsePicks("classic")).toEqual(["2", "11", "3", "13"]);
    expect(parsePicks("classic-ranked")).toEqual(["11", "13"]);
    expect(parsePicks("classic-casual")).toEqual(["2", "3"]);
    expect(parsePicks("duel")).toEqual(["1", "53", "10"]);
    expect(parsePicks("12")).toEqual(["13"]);
    expect(parsePicks("17")).toEqual(["extra"]);
    expect(parsePicks("26")).toEqual(["private"]);
  });

  test("null when any part is hidden, offline, unknown or not a pick", () => {
    for (const bad of ["", "everything", "38", "34", "8", "999", "13,38", "13,", "11,classic", "Extra", "-1", "1.5", "013", " 13", "constructor"]) expect(parsePicks(bad), bad).toBeNull();
  });
});

describe("mostPlayed", () => {
  test("the pick with the most matches; extra modes and private matches count as one pick each", () => {
    expect(mostPlayed([RANKED, CASUAL, RANKED])).toBe("13");
    expect(mostPlayed([RANKED, EXTRA, RANKED_HOOPS])).toBe("extra");
  });
  test("a tie goes to the tied pick with the newer match", () => {
    expect(mostPlayed([RANKED, CASUAL, CASUAL, RANKED, DUEL])).toBe("13");
    expect(mostPlayed([RANKED, CASUAL])).toBe("3");
  });
  test("null with nothing that can be picked", () => {
    expect(mostPlayed([LTM, OFFLINE, null])).toBeNull();
    expect(mostPlayed([])).toBeNull();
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

  test("without ids that can't be picked", () => {
    expect(playlistsPresent([13, LTM, TOURNAMENT, CUSTOM_TOURNAMENT, ROCKET_LABS, UNKNOWN, OFFLINE, 6])).toEqual([6, 13]);
  });
});

describe("matchFilter", () => {
  test("a match opens under its own pick", () => {
    expect(matchFilter(RANKED)).toEqual({ picks: ["13"] });
    expect(matchFilter(EXTRA)).toEqual({ picks: ["extra"] });
    expect(matchFilter(EXTERNAL)).toEqual({ picks: ["private"] });
  });

  test("hidden, tournament, offline, unmapped and missing ids have no pick", () => {
    for (const id of [LTM, TOURNAMENT, OFFLINE, UNKNOWN, null]) expect(matchFilter(id), String(id)).toBeNull();
  });
});
