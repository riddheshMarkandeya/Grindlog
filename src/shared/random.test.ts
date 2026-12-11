import { describe, expect, test } from "vitest";
import { mulberry32, shuffleInPlace } from "./random";

describe("mulberry32", () => {
  test("a seed gives the same draws, each in [0, 1)", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const draws = Array.from({ length: 100 }, () => a());
    expect(Array.from({ length: 100 }, () => b())).toEqual(draws);
    expect(draws.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(8)()).not.toBe(draws[0]);
  });
});

describe("shuffleInPlace", () => {
  test("a permutation of the same items, the same one for the same seed", () => {
    const xs = [1, 2, 3, 4, 5, 6, 7, 8];
    const once = shuffleInPlace([...xs], mulberry32(1));
    expect([...once].sort((a, b) => a - b)).toEqual(xs);
    expect(shuffleInPlace([...xs], mulberry32(1))).toEqual(once);
    expect(once).not.toEqual(xs);
  });
  test("every order turns up, about equally often", () => {
    const rand = mulberry32(3);
    const counts = new Map<string, number>();
    for (let i = 0; i < 6000; i++) {
      const k = shuffleInPlace(["a", "b", "c"], rand).join("");
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const n of counts.values()) expect(Math.abs(n - 1000)).toBeLessThan(120);
  });
});
