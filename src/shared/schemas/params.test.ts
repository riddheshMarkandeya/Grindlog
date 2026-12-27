import { describe, expect, test } from "vitest";
import { dayParam, filterOnly, filterParam, monthsParams, periodParams, playedDaysParams, sessionsParams, teammateParam } from "./params";

describe("dayParam", () => {
  test("a real calendar day only", () => {
    expect(dayParam.safeParse("2028-02-29").success).toBe(true);
    for (const bad of ["2026-02-29", "2026-02-30", "2026-13-01", "2026-1-01", "26-01-01", "2026-01-01T00:00", ""]) {
      expect(dayParam.safeParse(bad).success, bad).toBe(false);
    }
  });

  test("a year before 1000 is refused: Date maps years 0-99 onto the 1900s", () => {
    expect(dayParam.safeParse("0050-01-01").success).toBe(false);
    expect(dayParam.safeParse("0999-12-31").success).toBe(false);
    expect(dayParam.safeParse("1000-01-01").success).toBe(true);
  });
});

describe("teammateParam", () => {
  test("anyone when left out, solo, or a PrimaryId as one friend", () => {
    expect(teammateParam.parse(undefined)).toBe("anyone");
    expect(teammateParam.parse("solo")).toBe("solo");
    expect(teammateParam.parse("Epic|sam|0")).toEqual({ friends: ["Epic|sam|0"] });
    expect(teammateParam.parse("Steam|76561198000000001|0")).toEqual({ friends: ["Steam|76561198000000001|0"] });
  });

  test("refuses what can't be a PrimaryId", () => {
    for (const bad of ["", "anyone", "Epic|sam", "nobars", `Epic|${"x".repeat(100)}|0`]) expect(teammateParam.safeParse(bad).success, bad).toBe(false);
  });

  test("rides along on the page params", () => {
    expect(filterOnly.parse({ with: "solo" })).toEqual({ filter: "everything", with: "solo" });
    expect(sessionsParams.parse({ from: "2026-01-01", to: "2026-01-02" }).with).toBe("anyone");
    expect(monthsParams.parse({ before: "2026-01-01", with: "Epic|sam|0" }).with).toEqual({ friends: ["Epic|sam|0"] });
    expect(periodParams.parse({ kind: "all", with: "solo" }).with).toBe("solo");
    expect(playedDaysParams.parse({ year: "2026", with: "solo" }).with).toBe("solo");
  });
});

describe("filterParam", () => {
  test("everything, by name or left out", () => {
    expect(filterParam.parse("everything")).toBe("everything");
    expect(filterParam.parse(undefined)).toBe("everything");
  });

  test("picks in any order, repeated or by an old name, come out in list order", () => {
    expect(filterParam.parse("13,2,13")).toEqual({ picks: ["2", "13"] });
    expect(filterParam.parse("classic")).toEqual({ picks: ["2", "11", "3", "13"] });
    expect(filterParam.parse("17")).toEqual({ picks: ["extra"] });
  });

  test("a hidden, offline or unknown part is refused", () => {
    for (const bad of ["ranked", "38", "8", "13,38", "everything,13", "", "99999999999", "13,".repeat(100) + "13"]) expect(filterParam.safeParse(bad).success, bad).toBe(false);
  });
});

describe("page params", () => {
  test("sessions: from and to are days, from no later than to", () => {
    expect(sessionsParams.parse({ from: "2026-10-01", to: "2026-10-14" })).toEqual({ filter: "everything", with: "anyone", from: "2026-10-01", to: "2026-10-14" });
    expect(sessionsParams.safeParse({ from: "2026-10-01", to: "2026-10-01" }).success).toBe(true);
    expect(sessionsParams.safeParse({ from: "2026-10-15", to: "2026-10-14" }).success).toBe(false);
    expect(sessionsParams.safeParse({ from: "2026-10-01" }).success).toBe(false);
  });

  test("months: a before day", () => {
    expect(monthsParams.parse({ before: "2026-10-01", filter: "classic-casual" })).toEqual({ before: "2026-10-01", filter: { picks: ["2", "3"] }, with: "anyone" });
    expect(monthsParams.safeParse({}).success).toBe(false);
  });

  test("period: one shape per kind, giving a PeriodSpec", () => {
    expect(periodParams.parse({ kind: "week", day: "2026-10-21" })).toEqual({ spec: { kind: "week", day: "2026-10-21" }, filter: "everything", with: "anyone", window: "auto" });
    expect(periodParams.parse({ kind: "season", season: "2", filter: "classic-ranked" })).toEqual({ spec: { kind: "season", id: 2 }, filter: { picks: ["11", "13"] }, with: "anyone", window: "auto" });
    expect(periodParams.parse({ kind: "last30" })).toEqual({ spec: { kind: "last30" }, filter: "everything", with: "anyone", window: "auto" });
    for (const bad of [{ kind: "week" }, { kind: "season" }, { kind: "season", season: "x" }, { kind: "season", season: "1.5" }, { kind: "decade" }, {}]) {
      expect(periodParams.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  test("period: the window in every kind, auto when left out", () => {
    expect(periodParams.parse({ kind: "month", day: "2026-10-01", window: "30" }).window).toBe(30);
    expect(periodParams.parse({ kind: "season", season: "2", window: "auto" }).window).toBe("auto");
    expect(periodParams.parse({ kind: "all", window: "100" }).window).toBe(100);
    expect(periodParams.parse({ kind: "all" }).window).toBe("auto");
    for (const window of ["5", "35", "101", "x"]) expect(periodParams.safeParse({ kind: "all", window }).success, window).toBe(false);
  });
});
