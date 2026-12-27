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
    put("trendsPicks", '["ltm"]');
    const s = settings();
    s.get();
    expect(s.get()).toEqual({ ...DEFAULT_SETTINGS, speed: "mph" });
    expect(logger.lines.filter((l) => l.event === "bad_stored").map((l) => [l.level, l.fields.key, l.fields.reason])).toEqual([
      ["warn", "colour", "unknown_key"],
      ["warn", "theme", "bad_json"],
      ["warn", "trendsPicks", "rejected"],
      ["warn", "trendsWindow", "rejected"],
    ]);
  });

  test("the Trends picks come back as saved", () => {
    settings().save({ trendsPicks: ["11", "13"] });
    expect(settings().get().trendsPicks).toEqual(["11", "13"]);
  });

  describe("the playlist default rows, gone with their Settings rows", () => {
    const put = (key: string, value: string) => storage.tracker.run("INSERT INTO settings (key, value) VALUES (?, ?)", key, value);
    const retired = () => logger.lines.filter((l) => l.event === "retired").map((l) => [l.level, l.fields]);

    test("are deleted on the first read, logged once each, and never as unknown keys", () => {
      put("recapFilter", '"classic-ranked"');
      put("trendsFilter", '"ranked"');
      expect(settings().get()).toEqual(DEFAULT_SETTINGS);
      expect(storage.tracker.all("SELECT key FROM settings")).toEqual([]);
      expect(retired()).toEqual([
        ["info", { key: "recapFilter", from: "classic-ranked" }],
        ["info", { key: "trendsFilter", from: "ranked" }],
      ]);
      settings().get();
      expect(retired()).toHaveLength(2);
      expect(logger.lines.filter((l) => l.event === "bad_stored" || l.event === "converted")).toEqual([]);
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
