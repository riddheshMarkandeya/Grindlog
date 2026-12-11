// The settings rows in tracker.db: one JSON value per key, a missing key at its default. A row
// that no longer parses falls back to its default and is logged, so it can't break the dashboard.
import { DEFAULT_SETTINGS, settingFields, type SettingKey, type Settings, type SettingsPatch } from "../shared/schemas/settings";
import type { NamedFilter } from "../shared/playlist-filter";
import { isDbError, type Db } from "./db/sqlite";
import { createOnce, type Logger } from "./log";

const C = "settings";

const isKey = (key: string): key is SettingKey => Object.hasOwn(settingFields, key);

// Default filters saved before v0.1.8 under names the filters no longer have. Each is rewritten once, on
// the first read, so no other code keeps these aliases; `extra` and `private` kept their names.
const OLD_PAGE_FILTERS: Readonly<Record<string, NamedFilter>> = { everything: "classic", ranked: "classic-ranked", casual: "classic-casual" };
const FILTER_KEYS: readonly SettingKey[] = ["recapFilter", "trendsFilter"];

const oldFilter = (key: SettingKey, raw: unknown): NamedFilter | undefined =>
  FILTER_KEYS.includes(key) && typeof raw === "string" && Object.hasOwn(OLD_PAGE_FILTERS, raw) ? OLD_PAGE_FILTERS[raw] : undefined;

// Keys replaced by a new one that starts at its default. The window left the Settings page for the chart, where
// nobody had picked one yet (a reset there wrote 20), so an old value isn't carried over. Each row is deleted once.
const RETIRED: ReadonlyMap<string, SettingKey> = new Map([["rollingWindow", "trendsWindow"]]);

export function createSettings({ tracker, logger }: { tracker: Db; logger: Logger }) {
  // Read on every scoped query (for the account), so each bad row is logged once per run.
  const once = createOnce();
  const bad = (key: string, reason: "unknown_key" | "bad_json" | "rejected") => {
    once(`${key}|${reason}`, () => { logger.warn(C, "bad_stored", { key, reason }); });
  };

  /** Rewrites an old default filter's row; a failed write is retried on the next read, and logged once per run. */
  function convert(key: SettingKey, from: unknown, to: string): void {
    try {
      tracker.run("UPDATE settings SET value = ? WHERE key = ?", JSON.stringify(to), key);
    } catch (err) {
      if (!isDbError(err)) throw err;
      once(`${key}|convert_failed`, () => { logger.warn(C, "convert_failed", { key, from, to, err }); });
      return;
    }
    logger.info(C, "converted", { key, from, to });
  }

  /** Deletes a retired key's row; a failed delete is retried on the next read, and logged once per run. */
  function retire(key: string, value: string, as: SettingKey): void {
    let from: unknown = value;
    try {
      from = JSON.parse(value);
    } catch {
      // A row that no longer parses is deleted all the same; the log keeps its text.
    }
    try {
      tracker.run("DELETE FROM settings WHERE key = ?", key);
    } catch (err) {
      if (!isDbError(err)) throw err;
      once(`${key}|convert_failed`, () => { logger.warn(C, "convert_failed", { key, from, as, err }); });
      return;
    }
    logger.info(C, "converted", { key, from, to: DEFAULT_SETTINGS[as], as });
  }

  function get(): Settings {
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const { key, value } of tracker.all<{ key: string; value: string }>("SELECT key, value FROM settings ORDER BY key")) {
      const as = RETIRED.get(key);
      if (as !== undefined) {
        retire(key, value, as);
        continue;
      }
      if (!isKey(key)) {
        bad(key, "unknown_key");
        continue;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(value);
      } catch {
        bad(key, "bad_json");
        continue;
      }
      const to = oldFilter(key, raw);
      if (to !== undefined) {
        convert(key, raw, to);
        raw = to;
      }
      const parsed = settingFields[key].safeParse(raw);
      if (parsed.success) out[key] = parsed.data;
      else bad(key, "rejected");
    }
    // Every key starts at its default and only takes a value its own schema passed.
    return out as Settings;
  }

  function save(changes: SettingsPatch): Settings {
    tracker.transaction(() => {
      for (const [key, value] of Object.entries(changes)) {
        tracker.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, JSON.stringify(value));
      }
    });
    logger.info(C, "saved", { changes });
    return get();
  }

  return { get, save };
}

export type SettingsStore = ReturnType<typeof createSettings>;
