import { describe, expect, test } from "vitest";
import { inFilter, inFriendsSet, inTiltPool, isCounted, isHidden, linkPick, playlistsPresent, type PlaylistFilter } from "./playlist-filter";

// One id per group, plus the second private id and an unmapped one.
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

const filters: PlaylistFilter[] = ["everything", "ranked", "casual", "extra", "private", "classic", "classic-ranked", "classic-casual", "duel"];
const matching = (id: number | null) => filters.filter((f) => inFilter(id, f));

describe("inFilter", () => {
  test.each([
    [RANKED, ["everything", "ranked", "classic", "classic-ranked"]],
    [CASUAL, ["everything", "casual", "classic", "classic-casual"]],
    [EXTRA, ["everything", "extra"]],
    [LTM, ["everything", "extra"]],
    [PRIVATE, ["private"]],
    [EXTERNAL, ["private"]],
    [TOURNAMENT, ["everything"]],
    [OFFLINE, []],
    [UNKNOWN, ["everything"]],
    [null, ["everything"]],
    [DUEL, ["everything", "casual", "duel"]],
    [RANKED_DUEL, ["everything", "ranked", "duel"]],
    // The old values keep their meaning until their readers move: Honor Duel is still extra,
    // Ranked Hoops still ranked and Casual Quads still casual, though none is Classic.
    [HONOR_DUEL, ["everything", "extra", "duel"]],
    [RANKED_HOOPS, ["everything", "ranked"]],
    [CASUAL_QUADS, ["everything", "casual"]],
    [ROCKET_LABS, ["everything", "extra"]],
  ] as const)("playlist %s is in %j", (id, expected) => {
    expect(matching(id)).toEqual(expected);
  });

  test("casual is the 1–4 player playlists only", () => {
    expect([1, 2, 3, 4].every((id) => inFilter(id, "casual"))).toBe(true);
  });

  test("a single playlist matches only itself, in any group", () => {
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

  test("everything is Tilt's pool", () => {
    for (const id of [...[1, 2, 3, 4, 6, 7, 8, 16, 22, 26, 27, 34, 38, 53, 65, 999], null]) {
      expect(inFilter(id, "everything")).toBe(inTiltPool(id));
    }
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

  test("extra modes the extra group holds link to it", () => {
    expect(linkPick([EXTRA, SNOW_DAY])).toEqual({ filter: "extra", matches: 2 });
  });

  test("an extra mode outside the extra group links to the newest such playlist", () => {
    expect(linkPick([RANKED_HOOPS, EXTRA])).toEqual({ filter: "17", matches: 1 });
    expect(linkPick([EXTRA, RANKED_HOOPS])).toEqual({ filter: "27", matches: 1 });
    expect(linkPick([CASUAL_QUADS, RANKED_DUEL, CASUAL_QUADS])).toEqual({ filter: "4", matches: 2 });
  });

  test("the extra group still wins when it opens more of the session than the newest playlist alone", () => {
    expect(linkPick([EXTRA, EXTRA, RANKED_HOOPS])).toEqual({ filter: "extra", matches: 2 });
  });
});
