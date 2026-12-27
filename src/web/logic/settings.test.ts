import { describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS, settingsPatch } from "../../shared/schemas/settings";
import { atDefaults, patchQuery, sectionDefaults } from "./settings";

describe("settings page logic", () => {
  test("a section is at its defaults until one of its own keys changes", () => {
    const changed = { ...DEFAULT_SETTINGS, speed: "mph" } as const;
    expect(atDefaults(DEFAULT_SETTINGS, "appearance")).toBe(true);
    expect(atDefaults(changed, "appearance")).toBe(false);
    expect(atDefaults(changed, "defaults")).toBe(true);
  });

  test("a section's reset is its keys at their defaults, nothing else", () => {
    expect(sectionDefaults("remarks")).toEqual({ remarks: true, moodLine: true });
    expect(sectionDefaults("seasons")).toEqual({ autoSeasons: true });
  });

  test("a patch goes out as the query the server parses back to the same values", () => {
    const patch = { theme: "oled", trendsWindow: 50, remarks: false } as const;
    const q = patchQuery(patch);
    expect(q).toBe("theme=oled&trendsWindow=50&remarks=false");
    expect(settingsPatch.parse(Object.fromEntries(new URLSearchParams(q)))).toEqual(patch);
  });

  test("Trends' picks go out joined by commas", () => {
    const patch = { trendsPicks: ["11" as const, "13" as const] };
    const q = patchQuery(patch);
    expect(settingsPatch.parse(Object.fromEntries(new URLSearchParams(q)))).toEqual(patch);
  });
});
