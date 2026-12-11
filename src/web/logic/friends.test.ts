import { describe, expect, test, vi } from "vitest";
import { carryRest, decided, diffJudged, evenShare, hiddenLine, modeSwitch, namedPairs, overtimeNote, pageOf, pickKind, pickMode, pickSize, recordText, scorebugLabel, shareTitle, sideCopy, winPctText, type PerMatchWire } from "./friends";

describe("pager", () => {
  test("ten a page, clamped to the pages there are", () => {
    const xs = Array.from({ length: 23 }, (_, i) => i);
    expect(pageOf(xs, 0)).toEqual({ rows: xs.slice(0, 10), page: 0, pages: 3 });
    expect(pageOf(xs, 2).rows).toEqual([20, 21, 22]);
    expect(pageOf(xs, 9).page).toBe(2);
    expect(pageOf(xs, -1).page).toBe(0);
    expect(pageOf([], 0)).toEqual({ rows: [], page: 0, pages: 1 });
  });
});

describe("mode switch", () => {
  const modes = ["2", "3", "p3"] as const;
  test("a picked mode the friend lacks falls back to the default", () => {
    expect(pickMode(modes, "3", "p2")).toBe("3");
    expect(pickMode(modes, "3", "p3")).toBe("p3");
    expect(pickMode(modes, "3", null)).toBe("3");
    expect(pickMode([], null, "2")).toBeNull();
  });

  test("sizes are every size played; a kind is enabled when played at the current size", () => {
    expect(modeSwitch(modes, "2")).toEqual({
      sizes: [{ size: "2", pressed: true }, { size: "3", pressed: false }],
      kinds: [{ kind: "online", pressed: true, enabled: true }, { kind: "private", pressed: false, enabled: false }],
    });
    expect(modeSwitch(modes, "p3").kinds).toEqual([{ kind: "online", pressed: false, enabled: true }, { kind: "private", pressed: true, enabled: true }]);
  });

  test("picking a size keeps the kind if played there, else takes the other; picking a kind keeps the size", () => {
    expect(pickSize(modes, "p3", "2")).toBe("2");
    expect(pickSize(["2", "p2", "p3"], "p3", "2")).toBe("p2");
    expect(pickKind(modes, "3", "private")).toBe("p3");
    expect(pickKind(modes, "2", "private")).toBe("2");
  });
});

describe("carry", () => {
  test("the even share for the team size", () => {
    expect([evenShare("3"), evenShare("p2"), evenShare("4")]).toEqual([100 / 3, 50, 25]);
  });

  test("the rest is named only when a teammate besides you and the friends can be in it", () => {
    expect(carryRest("2", 1, false)).toBeNull();
    expect(carryRest("3", 1, false)).toBe("Teammate");
    expect(carryRest("p3", 1, false)).toBe("Teammate");
    expect(carryRest("4", 1, false)).toBe("Teammates");
    expect(carryRest("3", 2, false)).toBeNull();
    expect(carryRest("4", 2, false)).toBe("Teammate");
    expect(carryRest("2", 0, false)).toBe("Teammate");
    expect(carryRest("3", 0, false)).toBe("Teammates");
    // A bar that draws a rest the mode can't hold still names it.
    expect(carryRest("2", 1, true)).toBe("Teammates");
    expect(carryRest("3", 1, true)).toBe("Teammate");
  });

  test("a segment's hover: who, its count of the team's total, and its share", () => {
    expect(shareTitle("You", 12, 31, 39)).toBe("You · 12 of 31 · 39%");
    expect(shareTitle("Teammates", 2400, 3000, 80)).toBe("Teammates · 2,400 of 3,000 · 80%");
  });
});

describe("copy", () => {
  test("one friend keeps the single-friend words", () => {
    const { compareNote, ...words } = sideCopy(["Sammy"]);
    expect(compareNote("3v3", 4, 9)).toBe("Your 3v3 matches with them (4) against your other 3v3 matches (9), including ones where they were an opponent.");
    expect(words).toEqual({
      who: "Sammy",
      withHeading: "On your team",
      againstHeading: "On the other team",
      againstLabel: "head-to-head",
      withNote: "together",
      againstNote: "against them",
      versus: "you – Sammy",
      withEmpty: "You haven't teamed up with Sammy yet.",
      againstEmpty: "You haven't played against Sammy yet.",
      withColumn: "With Sammy",
      together: "together",
      theirColumns: "Their column is their scoreboard only.",
    });
  });

  test("a pair is \"A and B\", both on a side, and three numbers against", () => {
    const { compareNote, ...words } = sideCopy(["Kim", "Lee"]);
    expect(compareNote("4v4", 3, 0)).toBe("Your 4v4 matches with both on your team (3) against your 4v4 matches where neither was (0).");
    expect(words).toEqual({
      who: "Kim and Lee",
      withHeading: "Both on your team",
      againstHeading: "Both on the other team",
      againstLabel: "against both",
      withNote: "all three",
      againstNote: "against both",
      versus: "you – Kim – Lee",
      withEmpty: "You haven't had Kim and Lee on your team together yet.",
      againstEmpty: "You haven't played against Kim and Lee on the same team yet.",
      withColumn: "With both",
      together: "with both",
      theirColumns: "Their columns are their scoreboard only.",
    });
  });
});

describe("records", () => {
  test("w–l, and the win % over decided matches", () => {
    expect(recordText({ w: 12, l: 9 })).toBe("12–9");
    expect(winPctText({ w: 2, l: 1 })).toBe("67%");
    expect(winPctText({ w: 0, l: 0 })).toBe("–");
  });
  test("a match count is the record's total: a match with no result (n counts it) isn't one", () => {
    // A record as the server sends it, n and all.
    const records = [{ w: 18, l: 14, n: 33 }, { w: 0, l: 0, n: 1 }];
    expect(records.map(decided)).toEqual([32, 0]);
  });
});

describe("pairs", () => {
  test("each pair gets both names; a pair naming someone not in the list is warned about and skipped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const friends = [{ id: "k", name: "Kim" }, { id: "l", name: "Lee" }];
    const kl = { ids: ["k", "l"] as const, n: 3 };
    const kx = { ids: ["k", "x"] as const, n: 4 };
    expect(namedPairs({ friends, pairs: [kl, kx] })).toEqual([{ pair: kl, a: "Kim", b: "Lee" }]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("[grindlog] friends/pair_unnamed", { ids: ["k", "x"] });
    warn.mockRestore();
  });
});

describe("overtime and compare text", () => {
  test("the overtime note counts decided matches, so a no-result doesn't dilute it", () => {
    const withNoResult = { w: 2, l: 2, n: 5 };
    expect(overtimeNote(withNoResult)).toBe("50% of 4");
    expect(overtimeNote({ w: 1, l: 0 })).toBe("100% of 1");
  });
});

describe("hidden matches line", () => {
  test("the line names the count, worded for one friend or a pair", () => {
    // Side-neutral: the count holds hidden matches with the friend on your team or the other.
    expect(hiddenLine(5)).toBe("5 matches in modes that don't count");
    expect(hiddenLine(1)).toBe("1 match in a mode that doesn't count");
  });
});

describe("diffJudged", () => {
  const sd = { score: 50, goals: 0.5, assists: 0.5, saves: 0.5, shots: 1 };
  const pm = (over: Partial<PerMatchWire>): PerMatchWire => ({ matches: 30, wins: 15, losses: 15, winPct: 0.5, score: 300, goals: 1, assists: 1, saves: 1, shots: 3, sd, ...over });
  const others = pm({ matches: 100, wins: 40, losses: 60, winPct: 0.4 });

  test("a big gap on many matches is coloured, with the tier word for screen readers", () => {
    expect(diffJudged(pm({ wins: 24, losses: 6 }), others, "win")).toEqual({ cls: "up", sentence: "Higher than usual · up 40 pts from other matches (40%) · 30 matches", srWord: "Higher than usual" });
    expect(diffJudged(pm({ score: 200 }), others, "score")).toMatchObject({ cls: "down", srWord: "Lower than usual" });
  });

  test("the same gap on 4 matches is too few, and muted", () => {
    expect(diffJudged(pm({ matches: 4, wins: 3, losses: 1 }), others, "win")).toEqual({ cls: "muted", sentence: "Too few to tell · 4 matches (10 needed)", srWord: "Too few to tell" });
    expect(diffJudged(pm({ matches: 4, score: 400 }), others, "score")).toMatchObject({ cls: "muted", sentence: "Too few to tell · 4 matches (5 needed)" });
  });

  test("an equal mean is usual, and muted", () => {
    expect(diffJudged(pm({}), others, "score")).toMatchObject({ cls: "muted", sentence: "About your usual · other matches (300) · 30 matches", srWord: "About your usual" });
  });

  test("no other matches, or no decided match with them, gives nothing to judge", () => {
    expect(diffJudged(pm({}), null, "score")).toBeNull();
    expect(diffJudged(pm({ wins: 0, losses: 0 }), others, "win")).toBeNull();
  });

  test("a thin or steady baseline reads 'your other matches' once", () => {
    expect(diffJudged(pm({}), pm({ matches: 6 }), "score")?.sentence).toBe("Too few to tell · too few in your other matches · 30 matches");
    expect(diffJudged(pm({}), pm({ matches: 6, wins: 3, losses: 3 }), "win")?.sentence).toBe("Too few to tell · too few in your other matches · 30 matches");
    expect(diffJudged(pm({ assists: 1.2 }), pm({ matches: 100, sd: { ...sd, assists: 0 } }), "assists")?.sentence).toBe("Too few to tell · your other matches don't vary enough · 30 matches");
  });
});

describe("scorebugLabel", () => {
  test("each side's record and win %, with too few to tell under 10 decided", () => {
    expect(scorebugLabel({ w: 20, l: 10, n: 30 }, { w: 2, l: 1, n: 3 }, "Against Sam")).toBe(
      "Together 20 won, 10 lost, 67% won; Against Sam 2 won, 1 lost, 67% won, too few to tell · 3 matches (10 needed)",
    );
    expect(scorebugLabel({ w: 0, l: 0, n: 0 }, { w: 0, l: 0, n: 0 }, "Against Sam")).toBe("Together 0 won, 0 lost; Against Sam 0 won, 0 lost");
  });
});
