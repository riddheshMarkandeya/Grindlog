import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS } from "../shared/schemas/settings";
import { createSettings } from "./settings";
import { openStorage, type Storage } from "./storage";
import { memoryLogger } from "./testing";

let dir: string;
let storage: Storage;
let logger: ReturnType<typeof memoryLogger>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "grindlog-settings-"));
  logger = memoryLogger();
  storage = openStorage({ dir, logger: memoryLogger() });
});
afterEach(() => {
  storage.close();
  rmSync(dir, { recursive: true, force: true });
});

const settings = () => createSettings({ tracker: storage.tracker, logger });

describe("settings store", () => {
  test("an empty table gives the defaults", () => {
    expect(settings().get()).toEqual(DEFAULT_SETTINGS);
    expect(logger.lines).toEqual([]);
  });

  test("a save comes back from get, and from a new store on the same db", () => {
    const saved = settings().save({ theme: "slate", trendsWindow: 50, remarks: false });
    expect(saved).toEqual({ ...DEFAULT_SETTINGS, theme: "slate", trendsWindow: 50, remarks: false });
    expect(settings().get()).toEqual(saved);
    expect(logger.lines.find((l) => l.event === "saved")?.fields).toEqual({ changes: { theme: "slate", trendsWindow: 50, remarks: false } });
  });

  test("saving one key leaves the others as they were", () => {
    const s = settings();
    s.save({ theme: "oled" });
    expect(s.save({ speed: "mph" })).toEqual({ ...DEFAULT_SETTINGS, theme: "oled", speed: "mph" });
  });

  test("a bad JSON value, a value the schema refuses and an unknown key fall back to the defaults and are logged once per run", () => {
    const put = (key: string, value: string) => storage.tracker.run("INSERT INTO settings (key, value) VALUES (?, ?)", key, value);
    put("theme", "{not json");
    put("trendsWindow", "35");
    put("colour", '"red"');
    put("speed", '"mph"');
    put("recapFilter", '"ltm"');
    const s = settings();
    s.get();
    expect(s.get()).toEqual({ ...DEFAULT_SETTINGS, speed: "mph" });
    expect(logger.lines.filter((l) => l.event === "bad_stored").map((l) => [l.level, l.fields.key, l.fields.reason])).toEqual([
      ["warn", "colour", "unknown_key"],
      ["warn", "recapFilter", "rejected"],
      ["warn", "theme", "bad_json"],
      ["warn", "trendsWindow", "rejected"],
    ]);
  });

  describe("a default filter saved before v0.1.8", () => {
    const put = (key: string, value: string) => storage.tracker.run("INSERT INTO settings (key, value) VALUES (?, ?)", key, value);
    const stored = (key: string) => storage.tracker.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value;
    const converted = () => logger.lines.filter((l) => l.event === "converted").map((l) => [l.level, l.fields]);

    test("is converted once: served and rewritten under its new name, logged, and quiet after", () => {
      put("recapFilter", '"ranked"');
      put("trendsFilter", '"everything"');
      expect(settings().get()).toMatchObject({ recapFilter: "classic-ranked", trendsFilter: "classic" });
      expect(stored("recapFilter")).toBe('"classic-ranked"');
      expect(stored("trendsFilter")).toBe('"classic"');
      expect(converted()).toEqual([
        ["info", { key: "recapFilter", from: "ranked", to: "classic-ranked" }],
        ["info", { key: "trendsFilter", from: "everything", to: "classic" }],
      ]);
      expect(settings().get()).toMatchObject({ recapFilter: "classic-ranked", trendsFilter: "classic" });
      expect(converted()).toHaveLength(2);
      expect(logger.lines.filter((l) => l.event === "bad_stored")).toEqual([]);
    });

    test("casual becomes Classic casual; extra and private are kept as they are", () => {
      put("recapFilter", '"casual"');
      put("trendsFilter", '"extra"');
      expect(settings().get()).toMatchObject({ recapFilter: "classic-casual", trendsFilter: "extra" });
      expect(converted()).toEqual([["info", { key: "recapFilter", from: "casual", to: "classic-casual" }]]);
      storage.tracker.run("DELETE FROM settings");
      put("recapFilter", '"private"');
      expect(settings().get().recapFilter).toBe("private");
      expect(converted()).toHaveLength(1);
    });

    test("only the filter rows convert, and only by their own names", () => {
      put("recapFilter", '"constructor"');
      put("startPage", '"ranked"');
      expect(settings().get()).toEqual(DEFAULT_SETTINGS);
      expect(converted()).toEqual([]);
      expect(logger.lines.filter((l) => l.event === "bad_stored").map((l) => l.fields.key)).toEqual(["recapFilter", "startPage"]);
    });

    test("a failed rewrite still serves the new value, logs once, and claims no conversion", () => {
      put("recapFilter", '"ranked"');
      storage.tracker.exec("CREATE TRIGGER no_update BEFORE UPDATE ON settings BEGIN SELECT RAISE(ABORT, 'nope'); END");
      const s = settings();
      expect(s.get().recapFilter).toBe("classic-ranked");
      expect(s.get().recapFilter).toBe("classic-ranked");
      expect(stored("recapFilter")).toBe('"ranked"');
      expect(converted()).toEqual([]);
      const failed = logger.lines.filter((l) => l.event === "convert_failed");
      expect(failed.map((l) => [l.level, l.fields.key, l.fields.from, l.fields.to])).toEqual([["warn", "recapFilter", "ranked", "classic-ranked"]]);
      expect(String(failed[0]?.fields.err)).toContain("nope");
    });
  });

  describe("the rollingWindow row saved before the window moved onto the chart", () => {
    const put = (key: string, value: string) => storage.tracker.run("INSERT INTO settings (key, value) VALUES (?, ?)", key, value);
    const keys = () => storage.tracker.all<{ key: string }>("SELECT key FROM settings ORDER BY key").map((r) => r.key);

    test("is deleted on the first read, its window served as Auto, logged once, and never as an unknown key", () => {
      put("rollingWindow", "20");
      put("theme", '"oled"');
      expect(settings().get()).toEqual({ ...DEFAULT_SETTINGS, theme: "oled", trendsWindow: "auto" });
      expect(keys()).toEqual(["theme"]);
      expect(logger.lines.filter((l) => l.event === "converted").map((l) => [l.level, l.fields])).toEqual([["info", { key: "rollingWindow", from: 20, to: "auto", as: "trendsWindow" }]]);
      settings().get();
      expect(logger.lines.filter((l) => l.event === "converted")).toHaveLength(1);
      expect(logger.lines.filter((l) => l.event === "bad_stored")).toEqual([]);
    });

    test("a failed delete still serves the defaults, logs once, and claims no conversion", () => {
      put("rollingWindow", "35");
      storage.tracker.exec("CREATE TRIGGER no_delete BEFORE DELETE ON settings BEGIN SELECT RAISE(ABORT, 'nope'); END");
      const s = settings();
      expect(s.get()).toEqual(DEFAULT_SETTINGS);
      s.get();
      expect(keys()).toEqual(["rollingWindow"]);
      expect(logger.lines.filter((l) => l.event === "converted")).toEqual([]);
      expect(logger.lines.filter((l) => l.event === "convert_failed").map((l) => [l.level, l.fields.key])).toEqual([["warn", "rollingWindow"]]);
      expect(logger.lines.filter((l) => l.event === "bad_stored")).toEqual([]);
    });
  });

  test("a save is one transaction: a failing write leaves nothing half-saved", () => {
    storage.tracker.exec("CREATE TRIGGER no_clock BEFORE INSERT ON settings WHEN NEW.key = 'clock' BEGIN SELECT RAISE(ABORT, 'nope'); END");
    expect(() => settings().save({ theme: "slate", clock: "12h" })).toThrow();
    expect(settings().get()).toEqual(DEFAULT_SETTINGS);
  });
});
