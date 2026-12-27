import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { BASELINE_MIN_N } from "../../shared/constants";
import { CLASSIC, CLASSIC_CASUAL, CLASSIC_RANKED } from "../../shared/testing";
import { picksFilter } from "../../shared/playlist-filter";
import { createPages } from "../api/pages";
import { createQueryReader } from "../query/read";
import { createRecordWriter } from "../records/save";
import { openStorage, type Storage } from "../storage";
import { memoryLogger, ME, player, record, THEM } from "../testing";
import { createRemarks } from "./store";

// Late night reads the local hour; UTC keeps the instants readable and every session midday.
const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "UTC";
});
afterAll(() => {
  process.env.TZ = zone;
});

let dir: string;
let storage: Storage;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "grindlog-remarks-"));
  storage = openStorage({ dir, logger: memoryLogger() });
  storage.tracker.run("INSERT INTO my_ids (primary_id, name, status, added_at) VALUES (?, 'me', 'confirmed', 1)", ME);
});
afterEach(() => {
  storage.close();
  rmSync(dir, { recursive: true, force: true });
});

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T0 = Date.UTC(2026, 9, 10, 12);
/** The nth match of the session at T0, 10 minutes apart. */
const slot = (n: number) => T0 + n * 10 * MIN;

/** Cycles through fixed draws, so a re-pick would land on a different line than the last one. */
const cycling = () => {
  let i = 0;
  const draws = [0, 0.5, 0.99, 0.25, 0.75];
  return () => draws[i++ % draws.length] ?? 0;
};

function setup() {
  const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
  /** `mate`: a player on your team beside you. */
  const play = (guid: string, at: number, { won = true, events = {}, mate }: { won?: boolean; events?: Record<string, number>; mate?: string } = {}) => {
    const statfeed = Object.entries({ Goal: 1, ...events }).map(([eventName, count]) => ({ playerKey: ME, eventName, count }));
    const players = [player(ME, 0), player(THEM, 1), ...(mate === undefined ? [] : [player(mate, 0)])];
    writer.save(record(guid, at, { statfeed, players }, { endedAt: at + 5 * MIN, winnerTeamNum: won ? 0 : 1 }));
  };
  const logger = memoryLogger();
  const remarks = (now: number, rng = cycling(), account: () => string | null = () => null) => {
    const reader = createQueryReader({ tracker: storage.tracker, logger: memoryLogger(), account });
    return createRemarks({ tracker: storage.tracker, pages: createPages({ reader, logger, now: () => now }), logger, now: () => now, rng });
  };
  const logged = (event: string) => logger.lines.filter((l) => l.event === event).map((l) => l.fields);
  const picked = () => logged("remark_picked");
  /** BASELINE_MIN_N decided matches 5 days before T0, `wins` of them won: at 2, a 4–0 session is great (z ≈ 2.73). */
  const baseline = ({ wins = 2, mate, from = 0 }: { wins?: number; mate?: string; from?: number } = {}) => {
    for (let i = 0; i < BASELINE_MIN_N; i++) play(`B${String(from + i)}`, T0 - 5 * DAY + (from + i) * 10 * MIN, { won: i < wins, ...(mate !== undefined && { mate }) });
  };
  return { play, remarks, picked, logged, baseline };
}

describe("remarks store", () => {
  test("revisiting shows the same lines, with the quip's numbers filled from the session", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i), { events: i === 0 ? { HatTrick: 1 } : {} });
    const later = T0 + 2 * DAY;
    const first = remarks(later).get("M0", CLASSIC);
    expect(first?.quip).toMatchObject({ trigger: "hat_trick", values: { n: 1 } });
    expect(first?.mood.band).toBe("great");
    expect(remarks(later + DAY).get("M0", CLASSIC)).toEqual(first);
    expect(picked().map((f) => f.reason)).toEqual(["first"]);
  });

  test("each filter has its own pick; an unknown session or an empty filter has none", () => {
    const { play, remarks, picked } = setup();
    play("M0", slot(0));
    const r = remarks(T0 + DAY);
    expect(r.get("M0", CLASSIC)).not.toBeNull();
    expect(r.get("M0", picksFilter(["13"]))).not.toBeNull();
    expect(r.get("M0", CLASSIC_CASUAL)).toBeNull();
    expect(r.get("nope", CLASSIC)).toBeNull();
    expect(picked().map((f) => f.filter)).toEqual(["2,11,3,13", "13"]);
  });

  test("a teammate filter keys its own pick; anyone keeps the playlist filter's key, so older picks still match", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i));
    const r = remarks(T0 + DAY);
    storage.tracker.run("INSERT INTO remark_picks (session_key, filter, mood_band, mood_line, quip_trigger, quip_line, picked_at) VALUES ('M0', '2,11,3,13', 'great', 'great-1', NULL, NULL, ?)", T0 + DAY);
    expect(r.get("M0", CLASSIC, "anyone")?.mood.band).toBe("great");
    expect(r.get("M0", CLASSIC, "solo")).not.toBeNull();
    expect(r.get("M0", CLASSIC_RANKED, { friends: ["Epic|sam|0"] })).toBeNull();
    expect(picked().map((f) => f.filter)).toEqual(["2,11,3,13|solo"]);
  });

  test("a picked account keys its own pick, after the filters; all accounts keeps the old key", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i));
    storage.tracker.run("INSERT INTO remark_picks (session_key, filter, mood_band, mood_line, quip_trigger, quip_line, picked_at) VALUES ('M0', '2,11,3,13', 'great', 'great-1', NULL, NULL, ?)", T0 + DAY);
    const mine = remarks(T0 + DAY, cycling(), () => ME);
    expect(mine.get("M0", CLASSIC)).not.toBeNull();
    expect(mine.get("M0", CLASSIC, "solo")).not.toBeNull();
    expect(remarks(T0 + DAY).get("M0", CLASSIC)?.mood.band).toBe("great"); // the stored pick: no new one is logged
    expect(picked().map((f) => f.filter)).toEqual([`2,11,3,13|acct:${ME}`, `2,11,3,13|solo|acct:${ME}`]);
  });

  test("a soloqueue night fires its quip once you've played 4 with no friend on your team", () => {
    const { play, remarks, picked } = setup();
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i));
    remarks(T0 + DAY).get("M0", CLASSIC);
    expect(picked()[0]?.fired).toContain("soloqueue");
  });

  test("reroll changes both lines and the change sticks", () => {
    const { play, remarks, picked } = setup();
    play("M0", slot(0));
    play("M1", slot(1), { events: { HatTrick: 1 } });
    const r = remarks(T0 + DAY);
    const first = r.get("M0", CLASSIC);
    const rolled = r.reroll("M0", CLASSIC);
    expect(rolled?.mood.text).not.toBe(first?.mood.text);
    expect(rolled?.quip?.text).not.toBe(first?.quip?.text);
    expect(remarks(T0 + 2 * DAY).get("M0", CLASSIC)).toEqual(rolled);
    expect(picked().map((f) => f.reason)).toEqual(["first", "reroll"]);
    expect(r.reroll("nope", CLASSIC)).toBeNull();
  });

  test("lines shown in the last 10 sessions are avoided, older ones are fair game", () => {
    const { play, remarks, picked } = setup();
    const shown = (session: string, line: string, at: number) => storage.tracker.run("INSERT INTO remark_shown (line_id, session_key, shown_at) VALUES (?, ?, ?)", line, session, at);
    // 11 sessions before this one: S0 (outside the window) showed short-5, S1 short-4, the rest short-1..3.
    shown("S0", "short-5", 100);
    shown("S1", "short-4", 101);
    for (let s = 2; s <= 10; s++) shown(`S${String(s)}`, `short-${String((s % 3) + 1)}`, 100 + s);
    play("M0", slot(0));
    expect(remarks(T0 + DAY, () => 0).get("M0", CLASSIC)?.mood.text).toBe("Blink and you'd miss it.");
    expect(picked()[0]).toMatchObject({ moodLine: "short-5", poolExhausted: false, recentCount: 4 });
  });

  test("a live session re-picks only what stopped fitting, and logs only the new line as shown", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 3; i++) play(`M${String(i)}`, slot(i), { events: i === 0 ? { HatTrick: 1 } : {} });
    const live = (n: number) => slot(n) + 6 * MIN;
    const short = remarks(live(2)).get("M0", CLASSIC);
    expect(short?.mood.band).toBe("short");
    play("M3", slot(3));
    const full = remarks(live(3)).get("M0", CLASSIC);
    expect(full?.mood.band).toBe("great");
    expect(full?.quip).toEqual(short?.quip);
    const [, refit] = picked();
    expect(refit).toMatchObject({ reason: "refit", band: "great", trigger: "hat_trick" });
    expect(refit?.shown).toEqual([refit?.moodLine]);
  });

  test("a pick stored mid-session is re-fitted on the first view after the session, if matches came after it", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 2; i++) play(`M${String(i)}`, slot(i));
    expect(remarks(slot(1) + 6 * MIN).get("M0", CLASSIC)?.mood.band).toBe("short");
    for (let i = 2; i < 5; i++) play(`M${String(i)}`, slot(i)); // played with the recap closed
    expect(remarks(T0 + DAY).get("M0", CLASSIC)?.mood.band).toBe("great");
    expect(remarks(T0 + 2 * DAY).get("M0", CLASSIC)?.mood.band).toBe("great");
    expect(picked().map((f) => f.reason)).toEqual(["first", "refit"]);
  });

  test("a mid-session pick that still fits after the session is final from then on", () => {
    const { play, remarks, picked, logged, baseline } = setup();
    baseline();
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i));
    const live = remarks(slot(3) + 6 * MIN).get("M0", CLASSIC);
    expect(live?.mood.band).toBe("great");
    play("M4", slot(4)); // still great
    expect(remarks(T0 + DAY).get("M0", CLASSIC)?.mood).toEqual(live?.mood);
    expect(remarks(T0 + 2 * DAY).get("M0", CLASSIC)?.mood).toEqual(live?.mood);
    expect(picked().map((f) => [f.reason, f.groups])).toEqual([["first", [{ group: "3v3", matches: 4, decided: 4, earlier: BASELINE_MIN_N, earlierDecided: BASELINE_MIN_N, compared: true }]]]);
    expect(logged("remark_final")).toEqual([{ sessionKey: "M0", filter: "2,11,3,13", pickedAt: slot(3) + 6 * MIN, endedAt: slot(4) + 5 * MIN, at: T0 + DAY }]);
  });

  test("a finished session whose band moves on a late import re-picks the mood line and keeps the quip", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 3; i++) play(`M${String(i)}`, slot(i));
    const later = T0 + DAY;
    const before = remarks(later).get("M0", CLASSIC);
    expect(before?.mood.band).toBe("short");
    expect(before?.quip).toMatchObject({ trigger: "mvp_haul", values: { n: 3 } });
    play("M3", slot(3)); // a late import into the same session: 4–0 is great
    const after = remarks(later).get("M0", CLASSIC);
    expect(after?.mood.band).toBe("great");
    expect(after?.quip).toEqual({ ...before?.quip, values: { n: 4 } });
    expect(picked()[1]).toMatchObject({ reason: "band_changed", storedBand: "short", band: "great", computedBand: "great", n: 4 });
    expect(remarks(later + DAY).get("M0", CLASSIC)).toEqual(after);
    expect(picked()).toHaveLength(2);
  });

  test("a finished session whose band moves when its baseline grows re-picks the mood line", () => {
    const { play, remarks, picked, baseline } = setup();
    baseline();
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i));
    expect(remarks(T0 + DAY).get("M0", CLASSIC)?.mood.band).toBe("great");
    baseline({ wins: BASELINE_MIN_N, from: BASELINE_MIN_N }); // 12–8 in all: 4–0 is now only good (z ≈ 1.55)
    expect(remarks(T0 + 2 * DAY).get("M0", CLASSIC)?.mood.band).toBe("good");
    expect(picked().map((f) => [f.reason, f.storedBand, f.band])).toEqual([["first", undefined, "great"], ["band_changed", "great", "good"]]);
  });

  test("a finished session's stored quip yields to the duo under a With filter naming the friend, not under anyone", () => {
    const { play, remarks, picked, baseline } = setup();
    const SAM = "Epic|sam|0";
    storage.tracker.run("INSERT INTO friends (primary_id, nickname, added_at) VALUES (?, 'Sammy', 1)", SAM);
    baseline({ mate: SAM }); // under the With filter too, so the seeded great band still fits
    for (let i = 0; i < 4; i++) play(`M${String(i)}`, slot(i), { mate: SAM, events: i === 0 ? { Savior: 1 } : {} });
    const later = T0 + DAY;
    const seedSavior = (filter: string) =>
      storage.tracker.run("INSERT INTO remark_picks (session_key, filter, mood_band, mood_line, quip_trigger, quip_line, picked_at) VALUES ('M0', ?, 'great', 'great-1', 'savior', 'savior-2', ?)", filter, later);
    seedSavior(`2,11,3,13|with:${SAM}`);
    seedSavior("2,11,3,13");
    const r = remarks(later);
    expect(r.get("M0", CLASSIC, { friends: [SAM] })?.quip).toMatchObject({ trigger: "duo_good", values: { friend: "Sammy", w: 4, l: 0 } });
    expect(r.get("M0", CLASSIC)?.quip?.trigger).toBe("savior");
    expect(picked()).toHaveLength(1);
    expect(picked()[0]).toMatchObject({ filter: `2,11,3,13|with:${SAM}`, reason: "kept_changed", pinned: ["duo_good"], trigger: "duo_good" });
  });
});
