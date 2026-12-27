import { describe, expect, test } from "vitest";
import { MODES, picksFilter } from "../../shared/playlist-filter";
import { CLASSIC_RANKED } from "../../shared/testing";
import { filterLabel, friendChoices, holds, modeChoices, noSessionReset, offeredFriends, pairsTogether, parseFilter, parseTeammate, recapReset, teammateLabel, teammateMissing, toggleFriend, togglePick } from "./filter-options";

describe("togglePick", () => {
  test("Recap: a pick replaces Everything, more join it in list order, and the last untick restores it", () => {
    const one = togglePick("everything", "13", "recap");
    expect(one).toEqual({ picks: ["13"] });
    const two = togglePick(one, "2", "recap");
    expect(two).toEqual({ picks: ["2", "13"] });
    expect(togglePick(two, "13", "recap")).toEqual({ picks: ["2"] });
    expect(togglePick(one, "13", "recap")).toBe("everything");
  });

  test("Trends keeps its last mode: unticking it changes nothing", () => {
    const one = picksFilter(["13"]);
    expect(togglePick(one, "13", "trends")).toBe(one);
    expect(togglePick(one, "extra", "trends")).toEqual({ picks: ["13", "extra"] });
  });
});

describe("holds", () => {
  const SAM = "Epic|sam|0", ALEX = "Epic|alex|0";
  const played = [{ playlistId: 11, friends: [SAM] }, { playlistId: 13, friends: [ALEX] }, { playlistId: 38, friends: [SAM, ALEX] }];
  test("the mode and the friend must be in one match", () => {
    expect(holds(played, picksFilter(["11"]), { friends: [SAM] })).toBe(true);
    expect(holds(played, picksFilter(["13"]), { friends: [SAM] })).toBe(false);
    expect(holds(played, picksFilter(["2", "13"]), "anyone")).toBe(true);
    expect(holds(played, "everything", "solo")).toBe(false);
  });
  test("a limited-time match holds nothing, so a pair only together there isn't here", () => {
    expect(holds(played, "everything", { friends: [ALEX, SAM] })).toBe(false);
    expect(holds([], "everything", "anyone")).toBe(false);
  });
});

describe("modeChoices", () => {
  const row = (rows: ReturnType<typeof modeChoices>, pick: string) => rows.find((r) => r.pick === pick);
  const here = (pick: string) => pick === "13";
  test("every mode, in one order whatever was played", () => {
    expect(modeChoices("everything", [], here).map((c) => c.pick)).toEqual(MODES.map((m) => m.pick));
  });
  test("not here is dimmed; never played is dimmed and can't be ticked", () => {
    const rows = modeChoices("everything", [11, 13], here);
    expect(row(rows, "13")).toMatchObject({ dimmed: false, never: false });
    expect(row(rows, "11")).toMatchObject({ dimmed: true, never: false });
    expect(row(rows, "1")).toMatchObject({ dimmed: true, never: true });
  });
  test("a ticked mode can always be unticked, and nothing is ruled out while the history loads", () => {
    expect(row(modeChoices(picksFilter(["1"]), [13], here), "1")).toMatchObject({ never: false });
    expect(modeChoices("everything", undefined, here).some((c) => c.never)).toBe(false);
  });
  test("Hoops and the retired ranked 3v3 count for their modes", () => {
    const rows = modeChoices("everything", [17, 12, 26], here);
    for (const pick of ["extra", "13", "private"]) expect(row(rows, pick), pick).toMatchObject({ never: false });
  });
});

describe("noSessionReset", () => {
  const sam = { friends: ["Epic|sam|0"] };
  test("no session fits both: the control just used wins, the friend when neither was", () => {
    expect(noSessionReset(CLASSIC_RANKED, sam, "filter")).toEqual({ filter: CLASSIC_RANKED, teammate: "anyone", reset: "with" });
    expect(noSessionReset(CLASSIC_RANKED, sam, "with")).toEqual({ filter: "everything", teammate: sam, reset: "filter" });
    expect(noSessionReset(CLASSIC_RANKED, "solo", undefined)).toEqual({ filter: "everything", teammate: "solo", reset: "filter" });
  });
  test("under Everything only the friend can go; with neither set there's nothing to reset", () => {
    expect(noSessionReset("everything", sam, "with")).toEqual({ filter: "everything", teammate: "anyone", reset: "with" });
    expect(noSessionReset(CLASSIC_RANKED, "anyone", "filter")).toBeNull();
    expect(noSessionReset("everything", "anyone", undefined)).toBeNull();
  });
});

describe("filterLabel", () => {
  test("Everything, one mode, two, or the first and how many more", () => {
    expect(filterLabel("everything")).toBe("Everything");
    expect(filterLabel(picksFilter(["11"]))).toBe("Ranked 2v2");
    expect(filterLabel(CLASSIC_RANKED)).toBe("Ranked 2v2 + Ranked 3v3");
    expect(filterLabel(picksFilter(["2", "11", "extra", "private"]))).toBe("Casual 2v2 + 3 more");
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
    expect(row(friendChoices({ friends: [SAM] }, friends, together, "recap"), KIM)?.reason).toBe("Never on your team with Sam");
  });

  test("a friend whose tick would show nothing here is dimmed, never greyed", () => {
    const shows = (t: unknown) => JSON.stringify(t) !== JSON.stringify({ friends: [ALEX] });
    const rows = friendChoices("anyone", friends, together, "recap", shows);
    expect(row(rows, ALEX)).toMatchObject({ dimmed: true, disabled: false });
    expect(row(rows, SAM)).toMatchObject({ dimmed: false });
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
    const together = pairsTogether([[ALEX, SAM]]);
    expect(together(SAM, ALEX)).toBe(true);
    expect(together(ALEX, SAM)).toBe(true);
    expect(together(SAM, KIM)).toBe(false);
  });

  test("while the pairs load, nobody is ruled out", () => {
    expect(pairsTogether(undefined)(SAM, KIM)).toBe(true);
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
  test("left out is the page's own filter; a bad value is too, and says so", () => {
    expect(parseFilter(null, "everything")).toEqual({ filter: "everything", bad: false });
    expect(parseFilter("bogus", CLASSIC_RANKED)).toEqual({ filter: CLASSIC_RANKED, bad: true });
    expect(parseFilter("38", "everything")).toEqual({ filter: "everything", bad: true });
  });
  test("a real value wins, old links included", () => {
    expect(parseFilter("13,11", "everything")).toEqual({ filter: CLASSIC_RANKED, bad: false });
    expect(parseFilter("classic-ranked", "everything")).toEqual({ filter: CLASSIC_RANKED, bad: false });
    expect(parseFilter("everything", CLASSIC_RANKED)).toEqual({ filter: "everything", bad: false });
  });
});
