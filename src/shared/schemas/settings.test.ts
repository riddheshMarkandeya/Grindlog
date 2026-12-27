import { describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS, OUTSIDE_SETTINGS, picksParam, SETTINGS_SECTIONS, settingsPatch, settingsSchema, windowParam } from "./settings";

describe("settings", () => {
  test("the defaults are a valid settings object, and every key is in one section or set outside the Settings page", () => {
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    const keys = [...Object.values(SETTINGS_SECTIONS).flat(), ...OUTSIDE_SETTINGS].sort();
    expect(keys).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  test("the defaults: carbon, 24h, km/h, recap, no saved Trends picks, Auto window, remarks and mood on, seasons automatic, all accounts", () => {
    expect(DEFAULT_SETTINGS).toEqual({
      theme: "carbon",
      clock: "24h",
      speed: "kmh",
      startPage: "recap",
      trendsPicks: null,
      trendsWindow: "auto",
      remarks: true,
      moodLine: true,
      autoSeasons: true,
      account: "all",
    });
  });
});

describe("settingsPatch", () => {
  test("an account id keeps its | as sent; an empty account is refused", () => {
    expect(settingsPatch.parse({ account: "Steam|765|0" })).toEqual({ account: "Steam|765|0" });
    expect(settingsPatch.safeParse({ account: "" }).success).toBe(false);
  });

  test("a one-key patch parses to exactly that key: the others are not filled with defaults", () => {
    expect(settingsPatch.parse({ speed: "mph" })).toEqual({ speed: "mph" });
  });

  test("query strings become typed values", () => {
    expect(settingsPatch.parse({ trendsWindow: "50", remarks: "false", moodLine: "true", autoSeasons: "false", trendsPicks: "13,11" })).toEqual({
      trendsWindow: 50,
      remarks: false,
      moodLine: true,
      autoSeasons: false,
      trendsPicks: ["11", "13"],
    });
  });

  test("bad values, an unknown key and an empty patch are refused", () => {
    const bad: Record<string, string>[] = [
      { trendsWindow: "40" },
      { trendsWindow: "10" },
      { trendsWindow: "Auto" },
      { trendsWindow: "020" },
      { trendsWindow: "" },
      { rollingWindow: "20" },
      { remarks: "yes" },
      { autoSeasons: "1" },
      { theme: "midnight" },
      { recapFilter: "classic" },
      { trendsFilter: "classic" },
      { trendsPicks: "everything" },
      { trendsPicks: "null" },
      { trendsPicks: "" },
      { trendsPicks: "13,38" },
      { clock: "24H" },
      { colour: "red" },
      {},
    ];
    for (const b of bad) expect(settingsPatch.safeParse(b).success, JSON.stringify(b)).toBe(false);
  });
});

describe("trendsPicks", () => {
  test("stored as a list of picks, or null before any save; an empty list and anything that isn't a pick are refused", () => {
    const field = settingsSchema.shape.trendsPicks;
    expect(field.parse(null)).toBeNull();
    expect(field.parse(["11", "extra"])).toEqual(["11", "extra"]);
    for (const bad of [[], ["12"], ["classic"], "11", [11]]) expect(field.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  test("the query value is the picks joined by commas, put in list order", () => {
    expect(picksParam.parse("private,2")).toEqual(["2", "private"]);
  });
});

describe("windowParam", () => {
  test("auto or one of the windows", () => {
    expect(["auto", "20", "30", "50", "100"].map((v) => windowParam.parse(v))).toEqual(["auto", 20, 30, 50, 100]);
    for (const bad of ["5", "35", "101", "Auto", "020", "1e2", " 20", ""]) expect(windowParam.safeParse(bad).success, bad).toBe(false);
  });
});
