import { describe, expect, test } from "vitest";
import { filterValue, NAMED_FILTERS } from "../../shared/playlist-filter";
import { filterLabel, filterOptions, offeredFriends, parseFilter, parseTeammate, friendChoices, pairsTogether, recapReset, teammateLabel, teammateMissing, toggleFriend, togetherInMatches } from "./filter-options";

const flat = (groups: ReturnType<typeof filterOptions>) => groups.map((g) => [g.label, g.options.map((o) => `${o.value}=${o.label}`)]);

describe("filterOptions", () => {
  const CLASSIC = [null, ["classic=Classic (2v2, 3v3)"]];

  test("Classic alone shows always, played or not", () => {
    expect(flat(filterOptions([], "classic"))).toEqual([CLASSIC]);
    expect(flat(filterOptions([13], "classic"))).toEqual([CLASSIC]);
  });

  test("every section, in order: singles ranked first, then by id", () => {
    expect(flat(filterOptions([3, 13, 2, 11, 12, 53, 1, 10, 23, 4, 27, 63, 15, 6, 26, 9, 8], "classic"))).toEqual([
      [null, ["classic=Classic (2v2, 3v3)", "duel=Duel (1v1)", "extra=Extra modes"]],
      ["Classic", ["classic-ranked=Classic ranked", "classic-casual=Classic casual", "11=Ranked Doubles", "12=Ranked Solo Standard", "13=Ranked Standard", "2=Doubles", "3=Standard"]],
      ["Duel", ["10=Ranked Duel", "1=Duel", "53=Honor Duel"]],
      ["Extra", ["27=Ranked Hoops", "63=Ranked Heatseeker", "4=Casual Quads", "15=Snow Day", "23=Dropshot"]],
      ["Private", ["private=Private matches"]],
      ["Offline", ["8=Exhibition", "9=Training"]],
    ]);
  });

  test("one classic playlist: no Classic section, its single would repeat Classic", () => {
    expect(flat(filterOptions([11], "classic"))).toEqual([CLASSIC]);
  });

  test("one side only: no ranked/casual entries, the singles stay", () => {
    expect(flat(filterOptions([11, 13], "classic"))).toEqual([CLASSIC, ["Classic", ["11=Ranked Doubles", "13=Ranked Standard"]]]);
  });

  test("a side with one playlist keeps both its entry and the single", () => {
    expect(flat(filterOptions([2, 11], "classic"))).toEqual([CLASSIC, ["Classic", ["classic-ranked=Classic ranked", "classic-casual=Classic casual", "11=Ranked Doubles", "2=Doubles"]]]);
  });

  test("one duel or extra playlist: the top entry, but no section", () => {
    expect(flat(filterOptions([10, 17], "classic"))).toEqual([[null, ["classic=Classic (2v2, 3v3)", "duel=Duel (1v1)", "extra=Extra modes"]]]);
  });

  test("a selected single shows in its section, even where the section would be dropped", () => {
    expect(flat(filterOptions([10], { playlist: 10 }))).toEqual([[null, ["classic=Classic (2v2, 3v3)", "duel=Duel (1v1)"]], ["Duel", ["10=Ranked Duel"]]]);
    expect(flat(filterOptions([], { playlist: 13 }))).toEqual([CLASSIC, ["Classic", ["13=Ranked Standard"]]]);
    expect(flat(filterOptions([17, 18], { playlist: 27 }))).toEqual([
      [null, ["classic=Classic (2v2, 3v3)", "extra=Extra modes"]],
      ["Extra", ["27=Ranked Hoops", "17=Hoops", "18=Rumble"]],
    ]);
  });

  test("a selected but unplayed entry shows in its own place", () => {
    expect(flat(filterOptions([], "classic-ranked"))).toEqual([CLASSIC, ["Classic", ["classic-ranked=Classic ranked"]]]);
    expect(flat(filterOptions([2], "duel"))).toEqual([[null, ["classic=Classic (2v2, 3v3)", "duel=Duel (1v1)"]]]);
    expect(flat(filterOptions([], "extra"))).toEqual([[null, ["classic=Classic (2v2, 3v3)", "extra=Extra modes"]]]);
    expect(flat(filterOptions([], "private"))).toEqual([CLASSIC, ["Private", ["private=Private matches"]]]);
  });

  test("private ids are one entry; a selected private id joins it", () => {
    expect(flat(filterOptions([6, 26], "classic"))).toEqual([CLASSIC, ["Private", ["private=Private matches"]]]);
    expect(flat(filterOptions([6, 26], { playlist: 26 }))).toEqual([CLASSIC, ["Private", ["private=Private matches", "26=External Match"]]]);
  });

  test("offline playlists by name, last, with no group entry", () => {
    expect(flat(filterOptions([6, 8], "classic"))).toEqual([CLASSIC, ["Private", ["private=Private matches"]], ["Offline", ["8=Exhibition"]]]);
  });

  test("any value a link can pick shows exactly once, in its own place, with nothing played", () => {
    const singles = [{ playlist: 11 }, { playlist: 10 }, { playlist: 17 }, { playlist: 26 }, { playlist: 8 }] as const;
    for (const f of [...NAMED_FILTERS, ...singles]) {
      const values = filterOptions([], f).flatMap((g) => g.options.map((o) => o.value));
      expect(values.filter((v) => v === filterValue(f)), filterValue(f)).toHaveLength(1);
    }
  });
});

describe("filterLabel", () => {
  test("a filter's name for a reader, outside the dropdown", () => {
    expect(filterLabel("private")).toBe("Private matches");
    expect(filterLabel("extra")).toBe("Extra modes");
    expect(filterLabel("classic-casual")).toBe("Classic casual");
    expect(filterLabel({ playlist: 11 })).toBe("Ranked Doubles");
    expect(filterLabel({ playlist: 99 })).toBe("Unknown playlist (99)");
  });

  test("the scope filters have their own names, so a typed-in one never shows its raw value", () => {
    expect(filterLabel("classic")).toBe("Classic (2v2, 3v3)");
    expect(filterLabel("classic-ranked")).toBe("Classic ranked");
    expect(filterLabel("classic-casual")).toBe("Classic casual");
    expect(filterLabel("duel")).toBe("Duel (1v1)");
  });
});

describe("teammate in the URL", () => {
  test("left out is anyone; solo or an id; a bad value is anyone and bad", () => {
    expect(parseTeammate(null)).toEqual({ teammate: "anyone", bad: false });
    expect(parseTeammate("solo")).toEqual({ teammate: "solo", bad: false });
    expect(parseTeammate("Epic|sam|0")).toEqual({ teammate: { friends: ["Epic|sam|0"] }, bad: false });
    expect(parseTeammate("anyone")).toEqual({ teammate: "anyone", bad: true });
  });

  test("a pair: two distinct friend ids, sorted into one value; three, a repeat, an empty half or a malformed id are bad", () => {
    expect(parseTeammate("Epic|sam|0,Epic|alex|0")).toEqual({ teammate: { friends: ["Epic|alex|0", "Epic|sam|0"] }, bad: false });
    expect(parseTeammate("Epic|alex|0,Epic|sam|0")).toEqual({ teammate: { friends: ["Epic|alex|0", "Epic|sam|0"] }, bad: false });
    for (const v of ["Epic|a|0,Epic|b|0,Epic|c|0", "Epic|a|0,Epic|a|0", "Epic|a|0,", ",Epic|a|0", "Epic|a|0,nobars", "solo,Epic|a|0"])
      expect(parseTeammate(v), v).toEqual({ teammate: "anyone", bad: true });
    expect(parseTeammate(`${"x|".repeat(51)},Epic|a|0`).bad).toBe(true);
  });
});

describe("toggleFriend", () => {
  const SAM = "Epic|sam|0", ALEX = "Epic|alex|0", KIM = "Epic|kim|0";
  test("a tick from Anyone or Soloqueue starts a one-friend filter", () => {
    expect(toggleFriend("anyone", SAM)).toEqual({ friends: [SAM] });
    expect(toggleFriend("solo", SAM)).toEqual({ friends: [SAM] });
  });

  test("a second tick makes the pair, in key order whichever was ticked first", () => {
    expect(toggleFriend({ friends: [SAM] }, ALEX)).toEqual({ friends: [ALEX, SAM] });
    expect(toggleFriend({ friends: [ALEX] }, SAM)).toEqual({ friends: [ALEX, SAM] });
  });

  test("unticking leaves the other friend, and the last one goes back to Anyone", () => {
    expect(toggleFriend({ friends: [ALEX, SAM] }, ALEX)).toEqual({ friends: [SAM] });
    expect(toggleFriend({ friends: [SAM] }, SAM)).toBe("anyone");
  });

  test("a third tick is ignored", () => {
    const pair = { friends: [ALEX, SAM] };
    expect(toggleFriend(pair, KIM)).toBe(pair);
  });
});

describe("friendChoices", () => {
  const SAM = "Epic|sam|0", ALEX = "Epic|alex|0", KIM = "Epic|kim|0";
  const friends = [{ id: SAM, name: "Sam" }, { id: ALEX, name: "Alex" }, { id: KIM, name: "Kim" }];
  // Sam has played with Alex, never with Kim.
  const together = (a: string, b: string) => [a, b].includes(SAM) && [a, b].includes(ALEX);
  const row = (rows: ReturnType<typeof friendChoices>, id: string) => rows.find((r) => r.id === id);

  test("nobody is greyed with no friend ticked", () => {
    for (const v of ["anyone", "solo"] as const) {
      expect(friendChoices(v, friends, together, "trends").map((r) => [r.name, r.disabled, r.reason])).toEqual([
        ["Sam", false, null], ["Alex", false, null], ["Kim", false, null],
      ]);
    }
  });

  test("one friend ticked greys those never alongside them, worded per page", () => {
    const trends = friendChoices({ friends: [SAM] }, friends, together, "trends");
    expect(row(trends, SAM)).toMatchObject({ disabled: false, reason: null });
    expect(row(trends, ALEX)).toMatchObject({ disabled: false, reason: null });
    expect(row(trends, KIM)).toMatchObject({ disabled: true, reason: "Not enough matches with Sam on your team" });
    expect(row(friendChoices({ friends: [SAM] }, friends, together, "recap"), KIM)?.reason).toBe("Not on your team with Sam this session");
  });

  test("two ticked grey every third friend, and a checked friend is never greyed", () => {
    const rows = friendChoices({ friends: [ALEX, KIM] }, friends, () => false, "trends");
    expect(row(rows, SAM)).toMatchObject({ disabled: true, reason: "Two friends at most" });
    expect(row(rows, ALEX)).toMatchObject({ disabled: false, reason: null });
    expect(row(rows, KIM)).toMatchObject({ disabled: false, reason: null });
  });
});

describe("pairsTogether", () => {
  const SAM = "Epic|sam|0", ALEX = "Epic|alex|0", KIM = "Epic|kim|0";
  test("a listed pair is together either way round; an unlisted one isn't", () => {
    const together = pairsTogether([{ pair: { ids: [ALEX, SAM] } }]);
    expect(together(SAM, ALEX)).toBe(true);
    expect(together(ALEX, SAM)).toBe(true);
    expect(together(SAM, KIM)).toBe(false);
  });

  test("while the pairs load, nobody is ruled out", () => {
    expect(pairsTogether(undefined)(SAM, KIM)).toBe(true);
  });
});

describe("togetherInMatches", () => {
  const SAM = "Epic|sam|0", ALEX = "Epic|alex|0", KIM = "Epic|kim|0";
  test("while the shown matches are the previous filter's (undefined), nobody is ruled out", () => {
    expect(togetherInMatches(undefined)("Epic|sam|0", "Epic|alex|0")).toBe(true);
  });

  test("together when one shown match had both on your team", () => {
    const together = togetherInMatches([{ friends: [SAM] }, { friends: [SAM, ALEX] }, { friends: [KIM] }]);
    expect(together(SAM, ALEX)).toBe(true);
    expect(together(ALEX, SAM)).toBe(true);
    expect(together(SAM, KIM)).toBe(false);
  });
});

describe("teammateLabel", () => {
  const friends = [{ id: "Epic|alex|0", name: "Alex" }, { id: "Epic|sam|0", name: "Sam" }];
  test("names the filter as the closed With button shows it", () => {
    expect(teammateLabel("anyone", friends)).toBe("Anyone");
    expect(teammateLabel("solo", friends)).toBe("Soloqueue");
    expect(teammateLabel({ friends: ["Epic|sam|0"] }, friends)).toBe("Sam");
    expect(teammateLabel({ friends: ["Epic|alex|0", "Epic|sam|0"] }, friends)).toBe("Alex + Sam");
  });
});

describe("recapReset", () => {
  const both = [{ id: "Epic|alex|0" }, { id: "Epic|sam|0" }];
  const pair = { friends: ["Epic|alex|0", "Epic|sam|0"] };
  test("a pair who both played in the session but never together resets, as one missing does", () => {
    expect(recapReset(pair, { friendsPresent: both, summary: null })).toBe("not_together");
    expect(recapReset(pair, { friendsPresent: both, summary: {} })).toBeNull();
    expect(recapReset(pair, { friendsPresent: both.slice(1), summary: null })).toBe("not_in_session");
  });

  test("a single friend or soloqueue resets only when missing", () => {
    expect(recapReset({ friends: ["Epic|sam|0"] }, { friendsPresent: both, summary: {} })).toBeNull();
    expect(recapReset({ friends: ["Epic|kim|0"] }, { friendsPresent: both, summary: null })).toBe("not_in_session");
    expect(recapReset("solo", { friendsPresent: [], summary: null })).toBeNull();
  });
});

describe("teammateMissing", () => {
  const sam = [{ id: "Epic|sam|0" }];
  test("anyone and soloqueue always fit; a friend must be offered", () => {
    expect(teammateMissing("anyone", [])).toBe(false);
    expect(teammateMissing("solo", [])).toBe(false);
    expect(teammateMissing("solo", sam)).toBe(false);
    expect(teammateMissing({ friends: ["Epic|sam|0"] }, sam)).toBe(false);
    expect(teammateMissing({ friends: ["Epic|alex|0"] }, sam)).toBe(true);
  });

  test("Trends offers only friends ever on your team, so an opponent-only friend resets to Anyone", () => {
    const card = (id: string, n: number) => ({ id, name: id, with: { w: 0, l: 0, n } });
    const offered = offeredFriends([card("Epic|sam|0", 3), card("Epic|alex|0", 0)]);
    expect(offered.map((f) => f.id)).toEqual(["Epic|sam|0"]);
    expect(teammateMissing({ friends: ["Epic|alex|0"] }, offered)).toBe(true);
  });
});

describe("filter in the URL", () => {
  test("a filter round-trips through its query value", () => {
    for (const f of [...NAMED_FILTERS, { playlist: 53 }, { playlist: 10 }]) {
      expect(parseFilter(filterValue(f))).toEqual({ filter: f, bad: false });
    }
  });

  test("a hidden or tournament playlist can't be picked singly: it falls back and says so", () => {
    for (const id of ["65", "81", "34", "22"]) expect(parseFilter(id, "classic")).toEqual({ filter: "classic", bad: true });
  });

  test("left out means classic; a bad value falls back to classic and says so", () => {
    expect(parseFilter(null)).toEqual({ filter: "classic", bad: false });
    expect(parseFilter("bogus")).toEqual({ filter: "classic", bad: true });
  });

  test("an old value from a link (everything, ranked, casual) is a bad value: the page default, flagged", () => {
    for (const old of ["everything", "ranked", "casual"]) expect(parseFilter(old, "extra")).toEqual({ filter: "extra", bad: true });
  });

  test("a page's default filter stands in for a missing or bad value, never for a real one", () => {
    expect(parseFilter(null, "classic-ranked")).toEqual({ filter: "classic-ranked", bad: false });
    expect(parseFilter("bogus", "classic-casual")).toEqual({ filter: "classic-casual", bad: true });
    expect(parseFilter("duel", "classic-ranked")).toEqual({ filter: "duel", bad: false });
  });
});
