import { describe, expect, test } from "vitest";
import { CLASSIC, CLASSIC_RANKED } from "../../shared/testing";
import type { ClutchView } from "../../shared/schemas/responses";
import { clutchTiles, rungLabel, swingLink } from "./clutch";

const wl = (w: number, l: number) => ({ w, l });
const view = (over: Partial<ClutchView> = {}): ClutchView => ({
  matches: 340,
  skippedOrder: 1,
  skippedClock: 0,
  clock: { matches: 339, lateScored: 47, lateConceded: 48, yourGoals: 630, theirGoals: 607, answeredByThem: 66, answeredByYou: 59, lateWinners: wl(10, 10) },
  oneGoal: wl(70, 84),
  oneGoalNoOt: wl(50, 49),
  overtime: wl(20, 35),
  scoredFirst: wl(116, 49),
  concededFirst: wl(40, 120),
  forfeits: wl(59, 19),
  comebacks: { n: 14, of: 134 },
  leadsHeld: { n: 123, of: 143 },
  ladder: { down: [wl(1, 1), wl(1, 1), wl(1, 1)], up: [wl(1, 1), wl(1, 1), wl(1, 1)] },
  best: { guid: "B", startedAt: 1, score: "5–4", at: "0–4", by: 4, sessionKey: "S1" },
  worst: { guid: "W", startedAt: 2, score: "3–4", at: "2–0", by: 2, sessionKey: "S2" },
  ...over,
});

describe("clutchTiles", () => {
  test("values and notes", () => {
    expect(clutchTiles(view()).map((t) => [t.label, t.value, t.note])).toEqual([
      ["1-goal games", "45%", "won 70–84 · 50–49 without OT"],
      ["Overtime", "36%", "won 20–35"],
      ["Late winners", "50%", "won 10–10 when decided in the last 30 s"],
      ["Late goals", "47–48", "for–against in the last 30 s"],
      ["Scored first", "70%", "won 116–49 when your team opened the scoring"],
      ["Conceded first", "25%", "won 40–120 when they opened it"],
      ["Scored right back", "10%", "within 15 s, after 59 of their 607 goals"],
      ["Conceded right back", "10%", "within 15 s, after 66 of your 630 goals"],
      ["Comeback wins", "10%", "won 14 of 134 after going 2+ down"],
      ["Leads held", "86%", "won 123 of 143 after going 2+ up"],
      ["Forfeits", "59–19", "matches a side quit early"],
    ]);
  });

  test("each tile's icon", () => {
    expect(clutchTiles(view()).map((t) => t.icon)).toEqual([
      "oneGoal", "overtime", "lateWinner", "time", "scoredFirst", "concededFirst", "fastest", "concededBack", "trendUp", "save", "flag",
    ]);
  });

  test("every note fits the tile's two lines", () => {
    for (const t of clutchTiles(view())) expect(t.note?.length ?? 0).toBeLessThanOrEqual(44);
  });

  test("the right-back shares are out of all goals, overtime ones too", () => {
    const tiles = clutchTiles(view({ clock: { ...view().clock, yourGoals: 4, theirGoals: 8, answeredByThem: 1, answeredByYou: 6 } }));
    const by = (label: string) => tiles.find((t) => t.label === label);
    expect(by("Scored right back")).toMatchObject({ value: "75%", note: "within 15 s, after 6 of their 8 goals" });
    expect(by("Conceded right back")).toMatchObject({ value: "25%", note: "within 15 s, after 1 of your 4 goals" });
  });

  test("no clocked match: the clock tiles show – with no note; clocked with no late goal shows 0–0", () => {
    const empty = { matches: 0, lateScored: 0, lateConceded: 0, yourGoals: 0, theirGoals: 0, answeredByThem: 0, answeredByYou: 0, lateWinners: wl(0, 0) };
    const tiles = clutchTiles(view({ clock: empty }));
    for (const label of ["Late winners", "Late goals", "Scored right back", "Conceded right back"]) {
      expect(tiles.find((t) => t.label === label)).toMatchObject({ value: "–", note: undefined });
    }
    const quiet = clutchTiles(view({ clock: { ...empty, matches: 3, yourGoals: 2 } }));
    expect(quiet.find((t) => t.label === "Late goals")).toMatchObject({ value: "0–0", note: "for–against in the last 30 s" });
    expect(quiet.find((t) => t.label === "Late winners")).toMatchObject({ value: "–", note: undefined });
    expect(quiet.find((t) => t.label === "Scored right back")).toMatchObject({ value: "–", note: undefined });
  });

  test("an empty stat shows – with no note", () => {
    const tiles = clutchTiles(view({ overtime: wl(0, 0), oneGoal: wl(0, 0), oneGoalNoOt: wl(0, 0), scoredFirst: wl(0, 0), comebacks: { n: 0, of: 0 } }));
    const by = (label: string) => tiles.find((t) => t.label === label);
    expect(by("Overtime")).toMatchObject({ value: "–", note: undefined });
    expect(by("1-goal games")).toMatchObject({ value: "–", note: undefined });
    expect(by("Scored first")).toMatchObject({ value: "–", note: undefined });
    expect(by("Comeback wins")).toMatchObject({ value: "–", note: undefined });
  });

  test("none out of some is 0%, not –", () => {
    expect(clutchTiles(view({ leadsHeld: { n: 0, of: 5 } })).find((t) => t.label === "Leads held")).toMatchObject({ value: "0%", note: "won 0 of 5 after going 2+ up" });
  });
});

describe("clutchTiles few", () => {
  const few = (tiles: ReturnType<typeof clutchTiles>) => Object.fromEntries(tiles.map((t) => [t.label, t.few && `${String(t.few.n)} ${t.few.unit}`]));

  test("no FEW pill from 10 on, or on a count or record", () => {
    expect(Object.values(few(clutchTiles(view()))).every((f) => f === null)).toBe(true);
  });

  test("a rate under 10 gets FEW, by decided matches or by goals; – at 0 gets none; counts never do", () => {
    const thin = view({
      oneGoal: wl(1, 0),
      overtime: wl(0, 0),
      scoredFirst: wl(5, 5),
      concededFirst: wl(4, 5),
      forfeits: wl(1, 0),
      comebacks: { n: 1, of: 3 },
      leadsHeld: { n: 9, of: 9 },
      clock: { matches: 2, lateScored: 1, lateConceded: 0, yourGoals: 7, theirGoals: 12, answeredByThem: 1, answeredByYou: 2, lateWinners: wl(1, 0) },
    });
    expect(few(clutchTiles(thin))).toEqual({
      "1-goal games": "1 match",
      Overtime: null,
      "Late winners": "1 match",
      "Late goals": null,
      "Scored first": null,
      "Conceded first": "9 match",
      "Scored right back": null,
      "Conceded right back": "7 goal",
      "Comeback wins": "3 match",
      "Leads held": "9 match",
      Forfeits: null,
    });
  });
});

test("rung labels in words", () => {
  expect([0, 1, 2].map((i) => rungLabel("down", i))).toEqual(["1 down", "2 down", "3+ down"]);
  expect(rungLabel("up", 2)).toBe("3+ up");
});

describe("swingLink", () => {
  test("the best comeback opens its match", () => {
    expect(swingLink(view(), "down", CLASSIC_RANKED, "anyone")).toEqual({ text: "Best: won 5–4 from 0–4", path: "/recap/S1/match/B?filter=11,13" });
  });

  test("the worst collapse keeps the With filter", () => {
    expect(swingLink(view(), "up", CLASSIC, { friends: ["Epic|sam|0"] })).toEqual({
      text: "Worst: lost 3–4 after leading 2–0",
      path: "/recap/S2/match/W?filter=2,11,3,13&with=Epic%7Csam%7C0",
    });
  });

  test("no link with no swing, or no session to open it in (it would open the latest recap)", () => {
    expect(swingLink(view({ best: null }), "down", CLASSIC_RANKED, "anyone")).toBeNull();
    const orphan = view().worst;
    expect(swingLink(view({ worst: orphan && { ...orphan, sessionKey: null } }), "up", CLASSIC_RANKED, "anyone")).toBeNull();
  });
});
