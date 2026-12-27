// The dashboard's settings: one value each, read when a page renders or a query runs. Stored in
// tracker.db's settings table, one JSON row per key; a key with no row has its default.
import { z } from "zod";
import { MODES, parsePicks } from "../playlist-filter";
import { WINDOWS } from "../trends";

export const THEMES = ["carbon", "slate", "oled"] as const;
/** One mode a playlist filter can pick. */
export const modePick = z.enum(MODES.map((m) => m.pick));
/** The `account` setting's value for every account together. */
export const ALL_ACCOUNTS = "all";
/** The Trends By match window: "auto", or one of WINDOWS. */
const trendsWindow = z.literal(["auto", ...WINDOWS]);

/** Each setting's stored and served shape, with no defaults: a patch must not fill in the keys it leaves out. */
export const settingFields = {
  theme: z.enum(THEMES),
  clock: z.enum(["24h", "12h"]),
  speed: z.enum(["kmh", "mph"]),
  startPage: z.enum(["recap", "trends"]),
  /** The modes last ticked on Trends; null before any. */
  trendsPicks: z.array(modePick).min(1).nullable(),
  trendsWindow,
  remarks: z.boolean(),
  moodLine: z.boolean(),
  /** Add new seasons from the repo's season file once a day. */
  autoSeasons: z.boolean(),
  /** The account the dashboard shows: "all", or one of your ids (ids contain "|", so they can't be "all"). */
  account: z.string().min(1).max(200),
};

export const settingsSchema = z.object(settingFields);
export type Settings = z.infer<typeof settingsSchema>;
export type SettingKey = keyof Settings;

export const DEFAULT_SETTINGS: Settings = {
  theme: "carbon",
  clock: "24h",
  speed: "kmh",
  startPage: "recap",
  trendsPicks: null,
  trendsWindow: "auto",
  remarks: true,
  moodLine: true,
  autoSeasons: true,
  account: ALL_ACCOUNTS,
};

export const SETTINGS_SECTIONS = {
  appearance: ["theme", "clock", "speed"],
  defaults: ["startPage"],
  remarks: ["remarks", "moodLine"],
  seasons: ["autoSeasons"],
} as const satisfies Record<string, readonly SettingKey[]>;
export type SectionId = keyof typeof SETTINGS_SECTIONS;
/** Settings changed outside the Settings page (the header's account, Trends' modes and window), so "reset to defaults" leaves them alone. */
export const OUTSIDE_SETTINGS = ["account", "trendsPicks", "trendsWindow"] as const satisfies readonly SettingKey[];

/** The window as a query value: "auto" or a window's digits, exactly. */
export const windowParam = z.enum(["auto", ...WINDOWS.map(String)] as [string, ...string[]]).transform((v) => (v === "auto" ? v : Number(v))).pipe(trendsWindow);
/** Modes as a query value, joined by commas, in list order without repeats; an old link's group name gives its modes. */
export const picksParam = z.string().max(100).transform((value, ctx) => {
  const picks = parsePicks(value);
  if (picks !== null) return picks;
  ctx.addIssue({ code: "custom", message: "not a list of modes" });
  return z.NEVER;
});
export const boolParam = z.stringbool({ truthy: ["true"], falsy: ["false"] });

/** A save as `POST /api/settings` takes it, in the query string: any of the keys, at least one, nothing else. */
export const settingsPatch = z
  .object({ ...settingFields, trendsPicks: picksParam, trendsWindow: windowParam, remarks: boolParam, moodLine: boolParam, autoSeasons: boolParam })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, "no settings to save");
export type SettingsPatch = Partial<Settings>;
