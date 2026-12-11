import { describe, expect, test } from "vitest";
import { PLAYLISTS, TIMELINE_PLAYLISTS, isMapped, playlistInfo, teamSizesOf, type PlaylistScope } from "./playlists";

describe("playlistInfo", () => {
  test("known ids", () => {
    expect(playlistInfo(13)).toEqual({ name: "Ranked Standard", scope: "classic", ranked: true });
    expect(playlistInfo(2)).toEqual({ name: "Doubles", scope: "classic", ranked: false });
    expect(playlistInfo(6)).toEqual({ name: "Private Match", scope: "private", ranked: false });
    expect(playlistInfo(27)).toEqual({ name: "Ranked Hoops", scope: "extra", ranked: true });
    expect(playlistInfo(38)).toMatchObject({ scope: "hidden", ranked: false });
  });

  test("4 is Casual Quads, not Chaos: the id was reused (seen live)", () => {
    expect(playlistInfo(4)).toEqual({ name: "Casual Quads", scope: "extra", ranked: false });
  });

  test("53 is Honor Duel: a 1v1 seen live, named by the user", () => {
    expect(playlistInfo(53)).toEqual({ name: "Honor Duel", scope: "duel", ranked: false });
  });

  test("63 is Ranked Heatseeker: a 2v2 seen live, named by the user", () => {
    expect(playlistInfo(63)).toEqual({ name: "Ranked Heatseeker", scope: "extra", ranked: true });
  });

  test("an unknown id, or none, names itself, is hidden and has no ranked flag", () => {
    expect(playlistInfo(999)).toEqual({ name: "Unknown playlist (999)", scope: "hidden", ranked: null });
    expect(playlistInfo(null)).toEqual({ name: "Unknown playlist", scope: "hidden", ranked: null });
  });

  test("menu states are not playlists", () => {
    expect(isMapped(0)).toBe(false);
    expect(isMapped(-2)).toBe(false);
  });
});

describe("scope per id", () => {
  // The scope map's per-id table; every other mapped id is hidden, so a new id must be placed deliberately.
  const EXPECTED: Readonly<Record<Exclude<PlaylistScope, "hidden">, readonly number[]>> = {
    classic: [2, 3, 11, 12, 13],
    duel: [1, 10, 53],
    extra: [4, 15, 17, 18, 23, 27, 28, 29, 30, 63],
    tournament: [22, 34],
    private: [6, 26],
    offline: [7, 8, 9, 19, 20, 21, 24],
  };
  const expectedScope = (id: number): PlaylistScope =>
    (Object.entries(EXPECTED) as [PlaylistScope, readonly number[]][]).find(([, ids]) => ids.includes(id))?.[0] ?? "hidden";

  test.each(Object.keys(PLAYLISTS).map(Number))("%i", (id) => {
    expect(PLAYLISTS[id]?.scope).toBe(expectedScope(id));
  });

  test("every id in the table is mapped", () => {
    for (const id of Object.values(EXPECTED).flat()) expect(PLAYLISTS[id]).toBeDefined();
  });

  test("Rocket Labs 16 is hidden (retired)", () => {
    expect(playlistInfo(16)).toMatchObject({ name: "Rocket Labs", scope: "hidden" });
  });
});

test("isMapped: a known id, not an unmapped one or none", () => {
  expect(isMapped(65)).toBe(true);
  expect(isMapped(81)).toBe(false);
  expect(isMapped(null)).toBe(false);
});

describe("TIMELINE_PLAYLISTS", () => {
  test("the standard soccar playlists and Honor Duel, each a known playlist", () => {
    expect([...TIMELINE_PLAYLISTS].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 10, 11, 12, 13, 34, 53]);
    for (const id of TIMELINE_PLAYLISTS) expect(PLAYLISTS[id]).toBeDefined();
  });
});

describe("teamSizesOf", () => {
  test("the distinct team sizes, smallest first", () => {
    expect(teamSizesOf([11, 13, 11, 2])).toEqual([2, 3]);
    expect(teamSizesOf([11, 2])).toEqual([2]);
    expect(teamSizesOf([12])).toEqual([3]);
  });
  test("Extra mixes sizes too: Hoops and Heatseeker are 2v2, Snow Day 3v3, Quads 4v4", () => {
    expect(teamSizesOf([17, 63, 27])).toEqual([2]);
    expect(teamSizesOf([17, 15])).toEqual([2, 3]);
    expect(teamSizesOf([4, 18, 28, 23, 29, 30])).toEqual([3, 4]);
  });
  test("ids without a fixed size are left out", () => {
    expect(teamSizesOf([6, 999])).toEqual([]);
  });
  test("duels are one size", () => {
    expect(teamSizesOf([1, 10, 53])).toEqual([1]);
    expect(teamSizesOf([])).toEqual([]);
  });
});
