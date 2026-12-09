import { describe, expect, test } from "vitest";
import { demoTiles } from "./demos";

describe("demoTiles", () => {
  test("each share of the demos it's out of, with the counts and the window in the note", () => {
    expect(demoTiles({ yourDemos: 147, nearScored: 3, demoed: 207, nearConceded: 20 })).toEqual([
      { label: "Demo, then a goal", icon: "goal", value: "2%", note: "3 of your 147 demos" },
      { label: "Demoed, then conceded", icon: "concededBack", value: "10%", note: "20 of 207 times demoed" },
    ]);
  });

  test("a side with no demos shows – and no note; one demo reads in the singular", () => {
    expect(demoTiles({ yourDemos: 0, nearScored: 0, demoed: 1, nearConceded: 1 })).toEqual([
      { label: "Demo, then a goal", icon: "goal", value: "–", note: undefined },
      { label: "Demoed, then conceded", icon: "concededBack", value: "100%", note: "1 of 1 time demoed" },
    ]);
    expect(demoTiles({ yourDemos: 1, nearScored: 0, demoed: 0, nearConceded: 0 })[0]?.note).toBe("0 of your 1 demo");
  });
});
