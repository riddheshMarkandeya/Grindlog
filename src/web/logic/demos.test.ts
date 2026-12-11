import { describe, expect, test } from "vitest";
import { demoTiles } from "./demos";
import { fewJudged, tierSentence } from "./tiers";

describe("demoTiles", () => {
  test("each share of the demos it's out of, with the counts and the window in the note", () => {
    expect(demoTiles({ yourDemos: 147, nearScored: 3, demoed: 207, nearConceded: 20 })).toEqual([
      { label: "Demo, then a goal", icon: "goal", value: "2%", note: "3 of your 147 demos", few: null },
      { label: "Demoed, then conceded", icon: "concededBack", value: "10%", note: "20 of 207 times demoed", few: null },
    ]);
  });

  test("a side with no demos shows – and no note; one demo reads in the singular", () => {
    expect(demoTiles({ yourDemos: 0, nearScored: 0, demoed: 1, nearConceded: 1 })).toEqual([
      { label: "Demo, then a goal", icon: "goal", value: "–", note: undefined, few: null },
      { label: "Demoed, then conceded", icon: "concededBack", value: "100%", note: "1 of 1 time demoed", few: fewJudged(1, "demo") },
    ]);
    expect(demoTiles({ yourDemos: 1, nearScored: 0, demoed: 0, nearConceded: 0 })[0]?.note).toBe("0 of your 1 demo");
  });
});

test("a side on 1–9 demos is too few to tell, by demos", () => {
  const [mine, theirs] = demoTiles({ yourDemos: 9, nearScored: 2, demoed: 10, nearConceded: 1 });
  expect(mine?.few && tierSentence(mine.few)).toBe("Too few to tell · 9 demos (10 needed)");
  expect(theirs?.few).toBeNull();
});
