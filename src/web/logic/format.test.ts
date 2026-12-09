import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { clock, clockOrDay, dateLabel, dayLabel, decimal, diffText, durationText, netText, monthLabel, ordinal, pctText, plural, SPEED_LABEL, speedIn, timeRange, whole, wholeShares } from "./format";

beforeAll(() => {
  vi.stubEnv("TZ", "UTC");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("wholeShares", () => {
  test("whole percents that add up to 100: the leftover points go to the largest remainders, ties to the earlier", () => {
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([1, 6, 1])).toEqual([13, 75, 12]);
    expect(wholeShares([1, 3, 4])).toEqual([13, 37, 50]);
    expect(wholeShares([2, 1, 1])).toEqual([50, 25, 25]);
    expect(wholeShares([5, 0, 0])).toEqual([100, 0, 0]);
    expect(wholeShares([400, 300, 200, 100])).toEqual([40, 30, 20, 10]);
  });

  test("null with nothing to share", () => {
    expect(wholeShares([0, 0])).toBeNull();
    expect(wholeShares([])).toBeNull();
  });
});

describe("pctText", () => {
  test("a whole percent, or a dash for none", () => {
    expect(pctText(40)).toBe("40%");
    expect(pctText(null)).toBe("–");
  });
});

describe("text", () => {
  test("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]);
  });

  test("a session's length in hours and minutes", () => {
    const MIN = 60_000;
    expect(durationText(45 * MIN)).toBe("45 min");
    expect(durationText(80 * MIN)).toBe("1 h 20 min");
    expect(durationText(120 * MIN)).toBe("2 h");
    expect(durationText(20_000)).toBe("1 min");
  });

  test("local time range and day label", () => {
    const at = Date.UTC(2026, 9, 19, 23, 4);
    expect(timeRange(at, at + 65 * 60_000, "24h", "en-GB")).toBe("23:04 – 00:09");
    expect(dayLabel("2026-10-19", "en-GB")).toBe("Mon 19 Oct");
    expect(dateLabel("2026-03-11", "en-GB")).toBe("11 Mar 2026");
  });

  test("a time today is just the clock; another day adds the date", () => {
    const now = Date.UTC(2026, 10, 18, 15, 0);
    expect(clockOrDay(Date.UTC(2026, 10, 18, 9, 4), now, "24h", "en-GB")).toBe("09:04");
    expect(clockOrDay(Date.UTC(2026, 10, 17, 23, 59), now, "24h", "en-GB")).toBe("17 Nov, 23:59");
  });

  test("the clock setting picks 12 or 24 hours, whatever the locale's own style", () => {
    const evening = Date.UTC(2026, 9, 19, 21, 4);
    const morning = Date.UTC(2026, 9, 19, 9, 4);
    expect(clock(evening, "24h", "en-US")).toBe("21:04");
    expect(clock(evening, "24h", "en-GB")).toBe("21:04");
    // The space before PM depends on the ICU version (a plain or a narrow no-break space).
    expect(clock(evening, "12h", "en-US")).toMatch(/^9:04\sPM$/);
    expect(clock(morning, "12h", "en-GB").toLowerCase()).toMatch(/^0?9:04\s?am$/);
    expect(clock(Date.UTC(2026, 9, 19, 0, 30), "24h", "en-US")).toBe("00:30");
  });

  test("speed in km/h or mph", () => {
    expect(speedIn(100, "kmh")).toBe(100);
    expect(speedIn(100, "mph")).toBeCloseTo(62.1371);
    expect([SPEED_LABEL.kmh, SPEED_LABEL.mph]).toEqual(["km/h", "mph"]);
  });

  test("a count with its noun", () => {
    expect([plural(1, "win"), plural(2, "win"), plural(0, "loss", "losses"), plural(1, "loss", "losses")]).toEqual(["1 win", "2 wins", "0 losses", "1 loss"]);
  });

  test("month label", () => {
    expect(monthLabel("2026-09", "en-GB")).toBe("September 2026");
  });
});

test("decimal: whole from 100, else up to 2 decimals without trailing zeros", () => {
  expect([decimal(412.6), decimal(100), decimal(1.04), decimal(1.5), decimal(2), decimal(0.333), decimal(0)]).toEqual(["413", "100", "1.04", "1.5", "2", "0.33", "0"]);
});

test("whole and decimal group thousands, so a session's score total doesn't read 12345", () => {
  expect([whole(12345), whole(999.4), whole(1000), whole(0), whole(-0.4), whole(-1234.6)]).toEqual(["12,345", "999", "1,000", "0", "0", "-1,235"]);
  expect([decimal(12345), decimal(100), decimal(999.4)]).toEqual(["12,345", "100", "999"]);
});

describe("diffText", () => {
  test("a difference takes its sign and direction from the text it prints", () => {
    expect(diffText(1.001, 1)).toEqual({ text: "0", dir: 0 });
    expect(diffText(1, 1.004)).toEqual({ text: "0", dir: 0 });
    expect(diffText(2, 2)).toEqual({ text: "0", dir: 0 });
    expect(diffText(2.256, 1)).toEqual({ text: "+1.26", dir: 1 });
    expect(diffText(1, 1.5)).toEqual({ text: "−0.5", dir: -1 });
    expect(diffText(1500, 266)).toEqual({ text: "+1,234", dir: 1 });
    expect(diffText(45, 52, true)).toEqual({ text: "−7", dir: -1 });
  });

  test("a difference is whole when either value is shown whole (100 or more), as its row is", () => {
    expect(diffText(512.4, 487.6)).toEqual({ text: "+25", dir: 1 });
    expect(diffText(99.5, 100.2)).toEqual({ text: "−1", dir: -1 });
    expect(diffText(100.2, 100)).toEqual({ text: "0", dir: 0 });
    expect(diffText(99.5, 98.25)).toEqual({ text: "+1.25", dir: 1 });
  });
});

test("netText signs the demo net, and a rounded-away net is a plain 0", () => {
  expect([netText(0.4), netText(-1.5), netText(0.001)]).toEqual(["+0.4 net", "−1.5 net", "0 net"]);
});
