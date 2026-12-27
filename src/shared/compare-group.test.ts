import { describe, expect, test } from "vitest";
import { compareGroup } from "./compare-group";

describe("compareGroup", () => {
  test("casual and ranked of one size are one group", () => {
    expect([1, 10].map((id) => compareGroup(id, undefined))).toEqual(["1v1", "1v1"]);
    expect([2, 11].map((id) => compareGroup(id, undefined))).toEqual(["2v2", "2v2"]);
    expect([3, 12, 13].map((id) => compareGroup(id, undefined))).toEqual(["3v3", "3v3", "3v3"]);
  });
  test("Honor Duel is never pooled with 1v1", () => {
    expect(compareGroup(53, undefined)).toBe("Honor Duel");
  });
  test("extra modes go by size, apart from the standard ones", () => {
    expect([17, 63, 18, 4].map((id) => compareGroup(id, undefined))).toEqual(["Extra 2v2", "Extra 2v2", "Extra 3v3", "Extra 4v4"]);
  });
  test("private matches go by the scoreboard, your side first", () => {
    expect(compareGroup(6, { mine: 1, other: 1 })).toBe("private 1v1");
    expect(compareGroup(6, { mine: 2, other: 2 })).toBe("private 2v2");
    expect(compareGroup(6, { mine: 2, other: 1 })).toBe("private 2v1");
    expect(compareGroup(6, { mine: 1, other: 2 })).toBe("private 1v2");
  });
  test("never compared: private with no team of yours or no sizes, and playlists with no fixed size", () => {
    expect(compareGroup(6, { mine: 0, other: 0 })).toBeNull();
    expect(compareGroup(6, undefined)).toBeNull();
    expect(compareGroup(8, undefined)).toBeNull();
    expect(compareGroup(null, undefined)).toBeNull();
  });
});
