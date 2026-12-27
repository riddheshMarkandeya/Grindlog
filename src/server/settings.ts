// The settings rows in tracker.db: one JSON value per key, a missing key at its default. A row
// that no longer parses falls back to its default and is logged, so it can't break the dashboard.
import { DEFAULT_SETTINGS, settingFields, type SettingKey, type Settings, type SettingsPatch } from "../shared/schemas/settings";
import { isDbError, type Db } from "./db/sqlite";
import { createOnce, type Logger } from "./log";

const C = "settings";

const isKey = (key: string): key is SettingKey => Object.hasOwn(settingFields, key);

// Keys no longer read, with the key that replaced one, starting at its default (null: nothing did). The window left
// the Settings page for the chart, where nobody had picked one yet (a reset there wrote 20), so an old value isn't
// carried over; the pages' default playlists went when Recap began opening on Everything and Trends on its last
// picks. Each row is deleted once.
const RETIRED: ReadonlyMap<string, SettingKey | null> = new Map([
  ["rollingWindow", "trendsWindow"],
  ["recapFilter", null],
  ["trendsFilter", null],
]);

export function createSettings({ tracker, logger }: { tracker: Db; logger: Logger }) {
  // Read on every scoped query (for the account), so each bad row is logged once per run.
  const once = createOnce();
  const bad = (key: string, reason: "unknown_key" | "bad_json" | "rejected") => {
    once(`${key}|${reason}`, () => { logger.warn(C, "bad_stored", { key, reason }); });
  };

  /** Deletes a retired key's row; a failed delete is retried on the next read, and logged once per run. */
  function retire(key: string, value: string, as: SettingKey | null): void {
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
    if (as === null) logger.info(C, "retired", { key, from });
    else logger.info(C, "converted", { key, from, to: DEFAULT_SETTINGS[as], as });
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
