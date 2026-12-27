import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { picksFilter, type PlaylistFilter } from "../../shared/playlist-filter";
import { CLASSIC, CLASSIC_CASUAL, CLASSIC_RANKED, DUELS, EXTRA_MODES, PRIVATE_MATCHES } from "../../shared/testing";
import { createQueryReader } from "../query/read";
import { createRecordWriter } from "../records/save";
import { openStorage, type Storage } from "../storage";
import { goal, ME, memoryLogger, player, record, THEM } from "../testing";
const W20 = 20;
import { createPages } from "./pages";

// Local days follow the process's zone; UTC keeps the expected instants readable.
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
  dir = mkdtempSync(join(tmpdir(), "grindlog-pages-"));
  storage = openStorage({ dir, logger: memoryLogger() });
  storage.tracker.run("INSERT INTO my_ids (primary_id, name, status, added_at) VALUES (?, 'me', 'confirmed', 1)", ME);
});
afterEach(() => {
  storage.close();
  rmSync(dir, { recursive: true, force: true });
});

const MIN = 60_000;
/** A UTC instant on 2026-mm-dd. */
const t = (mo: number, d: number, h: number, mi = 0) => Date.UTC(2026, mo - 1, d, h, mi);
const CASUAL = 2; // Doubles
const RANKED = 13; // Ranked Standard
const DUEL = 1;
const PRIVATE = 6;
const OFFLINE = 8; // Exhibition

function seed() {
  const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
  /** A match of yours, 5 minutes long. */
  const play = (guid: string, at: number, { playlistId = RANKED, won = true } = {}) => {
    writer.save(record(guid, at, {}, { endedAt: at + 5 * MIN, playlistId, winnerTeamNum: won ? 0 : 1 }));
  };
  const watch = (guid: string, at: number) => {
    writer.save(record(guid, at, { players: [player(THEM, 0), player("Epic|x|0", 1)], goals: [], statfeed: [] }, { endedAt: at + 5 * MIN }));
  };
  const pages = (now = t(12, 31, 12)) => createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger: memoryLogger(), now: () => now });
  return { play, watch, pages };
}

describe("session list", () => {
  test("spectating still cuts sessions but isn't listed; newest first, numbered within the day", () => {
    const { play, watch, pages } = seed();
    play("A", t(10, 10, 10, 0));
    watch("W", t(10, 10, 10, 25)); // bridges A and E: 50 min apart, each gap under 30
    play("E", t(10, 10, 10, 50), { won: false });
    watch("S", t(10, 10, 14)); // a session with nothing of yours
    play("D", t(10, 10, 18));
    const { sessions } = pages().sessionList(CLASSIC, "2026-10-10", "2026-10-10");
    expect(sessions.map((s) => [s.key, s.ordinal, s.ofDay, s.matches, s.wins, s.losses, s.results])).toEqual([
      ["D", 2, 2, 1, 1, 0, ["win"]],
      ["A", 1, 2, 2, 1, 1, ["win", "loss"]],
    ]);
    expect(sessions[1]).toMatchObject({ day: "2026-10-10", startedAt: t(10, 10, 10, 0), endedAt: t(10, 10, 10, 55) });
  });

  test("the numbering counts only the sessions under the filter", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10), { playlistId: CASUAL });
    play("B", t(10, 10, 14));
    play("C", t(10, 10, 18));
    const ranked = pages().sessionList(CLASSIC_RANKED, "2026-10-01", "2026-10-31").sessions;
    expect(ranked.map((s) => [s.key, s.ordinal, s.ofDay])).toEqual([
      ["C", 2, 2],
      ["B", 1, 2],
    ]);
  });

  test("the current session comes from the whole cut, even when its latest match was spectated", () => {
    const { play, watch, pages } = seed();
    play("A", t(10, 10, 18));
    watch("W", t(10, 10, 18, 20));
    const p = pages(t(10, 10, 18, 40));
    expect(p.sessionList(CLASSIC, "2026-10-10", "2026-10-10").currentKey).toBe("A");
    expect(p.current(CLASSIC)).toMatchObject({ running: true, session: { key: "A" } });
    expect(p.current(CLASSIC_CASUAL)).toEqual({ running: true, session: null });
    // Only a key the filtered list can hold.
    expect(p.sessionList(CLASSIC_CASUAL, "2026-10-10", "2026-10-10").currentKey).toBeNull();
    // Over the gap after the spectated match's end: no current session.
    expect(pages(t(10, 10, 19, 0)).current(CLASSIC)).toEqual({ running: false, session: null });
  });

  test("a current session with only spectating isn't running", () => {
    const { play, watch, pages } = seed();
    play("A", t(10, 10, 10));
    watch("W", t(10, 10, 18));
    expect(pages(t(10, 10, 18, 10)).current(CLASSIC)).toEqual({ running: false, session: null });
  });

  test("a private-only current session is running, and counts under Everything", () => {
    const { play } = seed();
    play("A", t(10, 10, 18), { playlistId: PRIVATE });
    const logger = memoryLogger();
    const p = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(10, 10, 18, 10) });
    expect(p.current(CLASSIC)).toEqual({ running: true, session: null });
    expect(p.current(PRIVATE_MATCHES)).toMatchObject({ running: true, session: { key: "A", matches: 1 } });
    expect(logger.lines.find((l) => l.event === "current")?.fields).toEqual({ filter: "2,11,3,13", running: true, matches: 0 });
  });
});

describe("latest's newer session", () => {
  test("none when the newest pickable session is the filter's own", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10), { playlistId: DUEL });
    play("B", t(10, 10, 14));
    expect(pages().latest(CLASSIC)).toMatchObject({ session: { key: "B" }, newer: null });
  });

  test("a newer session the picks don't hold, with all its matches that have a mode", () => {
    const { play } = seed();
    play("A", t(10, 10, 10));
    play("B", t(10, 10, 14), { playlistId: DUEL });
    play("C", t(10, 10, 14, 10), { playlistId: DUEL });
    play("D", t(10, 10, 14, 20), { playlistId: CASUAL });
    const logger = memoryLogger();
    const p = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    expect(p.latest(CLASSIC_RANKED)).toMatchObject({ session: { key: "A" }, newer: { key: "B", day: "2026-10-10", startedAt: t(10, 10, 14), matches: 3 } });
    expect(logger.lines.find((l) => l.event === "latest")?.fields).toEqual({ filter: "11,13", found: true, newer: "B", newerMatches: 3, hiddenOnly: null, hiddenOnlyMatches: 0 });
  });

  test("offered when nothing is under the filter", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10));
    expect(pages().latest(PRIVATE_MATCHES)).toMatchObject({ session: null, newer: { key: "A", matches: 1 } });
  });

  test("an offline-only newest session is skipped for an older pickable one", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10), { playlistId: PRIVATE });
    play("B", t(10, 10, 14), { playlistId: OFFLINE });
    expect(pages().latest(CLASSIC_RANKED)).toMatchObject({ session: null, newer: { key: "A", matches: 1 } });
    expect(pages().latest(PRIVATE_MATCHES).newer).toBeNull();
  });
});

describe("latest's most played mode", () => {
  test("over all history, whatever the filter; null with none", () => {
    const { play, pages } = seed();
    expect(pages().latest("everything").mostPlayed).toBeNull();
    play("A", t(10, 10, 10));
    play("B", t(10, 11, 10));
    play("C", t(10, 12, 10), { playlistId: DUEL });
    expect(pages().latest(DUELS).mostPlayed).toBe("13");
  });
});

describe("hidden rows in sessions", () => {
  const LTM = 65; // Haunted Heatseeker (3v3)
  const TOURNAMENT = 34;
  const UNMAPPED = 81;

  test("uncounted: the session's hidden matches, oldest first, beside the counted ones", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10));
    play("H1", t(10, 10, 10, 10), { playlistId: LTM });
    play("B", t(10, 10, 10, 20), { playlistId: CASUAL });
    play("H2", t(10, 10, 10, 30), { playlistId: TOURNAMENT });
    play("H3", t(10, 10, 10, 40), { playlistId: UNMAPPED });
    const d = pages().sessionDetail("A", CLASSIC);
    expect(d?.matches.map((m) => m.guid)).toEqual(["A", "B"]);
    expect(d?.uncounted.map((m) => m.guid)).toEqual(["H1", "H2", "H3"]);
    expect(d?.aggregate).toMatchObject({ matches: 2 });
    expect(pages().sessionDetail("A", DUELS)?.uncounted.map((m) => m.guid)).toEqual(["H1", "H2", "H3"]);
  });

  test("a hidden-only session has no summary but lists its uncounted matches", () => {
    const { play } = seed();
    play("H", t(10, 10, 10), { playlistId: LTM });
    play("I", t(10, 10, 10, 10), { playlistId: UNMAPPED });
    const logger = memoryLogger();
    const p = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    const d = p.sessionDetail("H", CLASSIC);
    expect(d?.summary).toBeNull();
    expect(d?.matches).toEqual([]);
    expect(d?.uncounted.map((m) => m.guid)).toEqual(["H", "I"]);
    expect(logger.lines.find((l) => l.event === "session_uncounted")?.fields).toEqual({ key: "H", filter: "2,11,3,13", uncounted: 2 });
  });

  test("no session_uncounted line when nothing is hidden", () => {
    const { play } = seed();
    play("A", t(10, 10, 10));
    const logger = memoryLogger();
    createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) }).sessionDetail("A", CLASSIC);
    expect(logger.lines.some((l) => l.event === "session_uncounted")).toBe(false);
  });

  test("latest's hiddenOnly: a newer session of only hidden matches", () => {
    const { play } = seed();
    play("A", t(10, 10, 10));
    play("H", t(10, 12, 10), { playlistId: LTM });
    play("I", t(10, 12, 10, 10), { playlistId: TOURNAMENT });
    const logger = memoryLogger();
    const p = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    expect(p.latest(CLASSIC)).toMatchObject({ session: { key: "A" }, newer: null, hiddenOnly: { key: "H", day: "2026-10-12", startedAt: t(10, 12, 10), matches: 2 } });
    expect(logger.lines.find((l) => l.event === "latest")?.fields).toEqual({ filter: "2,11,3,13", found: true, newer: null, newerMatches: 0, hiddenOnly: "H", hiddenOnlyMatches: 2 });
  });

  test("hiddenOnly is null when the newest such session can be picked, or is the one shown", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10));
    play("H", t(10, 12, 10), { playlistId: LTM });
    play("D", t(10, 14, 10), { playlistId: DUEL });
    expect(pages().latest(CLASSIC)).toMatchObject({ newer: { key: "D" }, hiddenOnly: null });
    play("M", t(10, 16, 10), { playlistId: LTM });
    play("C", t(10, 16, 10, 10));
    expect(pages().latest(CLASSIC)).toMatchObject({ session: { key: "M" }, hiddenOnly: null });
  });

  test("hiddenOnly skips offline-only sessions, and takes hidden plus offline", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10));
    play("H", t(10, 12, 10), { playlistId: LTM });
    play("O", t(10, 12, 10, 10), { playlistId: OFFLINE });
    play("X", t(10, 14, 10), { playlistId: OFFLINE });
    expect(pages().latest(CLASSIC).hiddenOnly).toMatchObject({ key: "H", matches: 1 });
  });

  test("hiddenOnly with no session under the filter", () => {
    const { play, pages } = seed();
    play("H", t(10, 12, 10), { playlistId: UNMAPPED });
    expect(pages().latest(CLASSIC)).toMatchObject({ session: null, newer: null, playlistsPresent: [], hiddenOnly: { key: "H", matches: 1 } });
  });
});

describe("a session starting before the 4am cutoff", () => {
  // Starts 03:40 on Nov 1, so its day is Oct 31; its second match starts after 04:00.
  function across() {
    const s = seed();
    s.play("A", t(11, 1, 3, 40));
    s.play("B", t(11, 1, 4, 10), { won: false });
    return s.pages();
  }

  test("is listed whole on the earlier day and folded whole into the earlier month", () => {
    const p = across();
    expect(p.sessionList(CLASSIC, "2026-10-31", "2026-10-31").sessions.map((s) => [s.key, s.day, s.matches])).toEqual([["A", "2026-10-31", 2]]);
    expect(p.sessionList(CLASSIC, "2026-11-01", "2026-11-01").sessions).toEqual([]);
    expect(p.monthFolds(CLASSIC, "2026-12-01").months).toEqual([{ month: "2026-10", sessions: 1, wins: 1, losses: 1 }]);
    expect(p.monthFolds(CLASSIC, "2026-10-31").months).toEqual([]);
  });

  test("counts in both periods it touches, each match in its own", () => {
    const p = across();
    for (const [spec, matches] of [
      [{ kind: "day", day: "2026-10-31" }, 1],
      [{ kind: "day", day: "2026-11-01" }, 1],
      [{ kind: "month", day: "2026-10-15" }, 1],
      [{ kind: "month", day: "2026-11-15" }, 1],
      [{ kind: "year", day: "2026-11-15" }, 2],
    ] as const) {
      const period = p.period(spec, CLASSIC, W20);
      expect([period?.aggregate.matches, period?.sessions], JSON.stringify(spec)).toEqual([matches, 1]);
    }
  });
});

describe("session detail", () => {
  test("your matches under the filter, every playlist played, goals, and the current flag", () => {
    const { play, watch, pages } = seed();
    play("A", t(10, 10, 10));
    play("B", t(10, 10, 10, 10), { playlistId: CASUAL, won: false });
    watch("W", t(10, 10, 10, 20));
    const d = pages(t(10, 10, 10, 30)).sessionDetail("A", CLASSIC_RANKED);
    expect(d?.current).toBe(true);
    expect(d?.matches.map((m) => m.guid)).toEqual(["A"]);
    expect(d?.aggregate).toMatchObject({ matches: 1, wins: 1 });
    expect(d?.byPlaylist.map((b) => b.playlistId)).toEqual([RANKED]);
    expect(d?.played.map((m) => m.playlistId)).toEqual([RANKED, CASUAL]);
    expect(d?.goals.map((g) => g.matchGuid)).toEqual(["A", "A"]);
    expect(d?.summary).toMatchObject({ key: "A", matches: 1 });
    expect([d?.key, d?.startedAt, d?.endedAt]).toEqual(["A", t(10, 10, 10), t(10, 10, 10, 25)]);
  });

  test("an unknown or stale key is null", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10));
    play("B", t(10, 10, 10, 10));
    expect(pages().sessionDetail("B", CLASSIC)).toBeNull();
    expect(pages().sessionDetail("nope", CLASSIC)).toBeNull();
  });

  test("prev and next skip sessions with nothing under the filter", () => {
    const { play, watch, pages } = seed();
    play("A", t(10, 10, 10));
    play("B", t(10, 10, 14), { playlistId: CASUAL });
    watch("W", t(10, 10, 16));
    play("C", t(10, 11, 18));
    play("D", t(10, 12, 18), { playlistId: CASUAL });
    const p = pages();
    expect([p.sessionDetail("C", CLASSIC_RANKED)?.prev, p.sessionDetail("C", CLASSIC_RANKED)?.next]).toEqual(["A", null]);
    expect([p.sessionDetail("C", CLASSIC)?.prev, p.sessionDetail("C", CLASSIC)?.next]).toEqual(["B", "D"]);
    // A session with nothing under the filter still finds its neighbours by time.
    expect(p.sessionDetail("B", CLASSIC_RANKED)).toMatchObject({ summary: null, matches: [], prev: "A", next: "C" });
  });

  test("month steps land on the nearest session in the month before or after, skipping empty months", () => {
    const { play, pages } = seed();
    play("JUL", t(7, 20, 18));
    play("SEP1", t(9, 3, 18));
    play("SEP2", t(9, 20, 18), { playlistId: CASUAL });
    play("SEP3", t(9, 28, 18));
    play("OCT1", t(10, 2, 18));
    play("OCT2", t(10, 9, 18));
    const p = pages();
    const months = (key: string, f: PlaylistFilter = CLASSIC) => {
      const d = p.sessionDetail(key, f);
      return [d?.prevMonth, d?.nextMonth];
    };
    // Back to the previous month's newest, on to the next month's first; August is empty.
    expect(months("OCT2")).toEqual(["SEP3", null]);
    expect(months("SEP2")).toEqual(["JUL", "OCT1"]);
    expect(months("JUL")).toEqual([null, "SEP1"]);
    // Under a filter, only its sessions count.
    expect(months("OCT1", CLASSIC_RANKED)).toEqual(["SEP3", null]);
  });

  test("each compare group's baseline is its own matches in the 30 days before the start, under the same filter", () => {
    const { play, pages } = seed();
    play("OLD", t(9, 1, 10)); // over 30 days before
    play("R", t(10, 1, 10));
    play("C", t(10, 2, 10), { playlistId: CASUAL, won: false });
    play("S", t(10, 20, 10));
    play("S2", t(10, 20, 10, 10), { playlistId: CASUAL });
    play("S3", t(10, 20, 10, 20));
    const p = pages();
    const groups = (filter: PlaylistFilter) => p.sessionDetail("S", filter)?.comparison.map((g) => [g.group, g.session.matches, g.baseline.matches, g.baseline.wins, g.baseline.losses]);
    expect(groups(CLASSIC_RANKED)).toEqual([["3v3", 2, 1, 1, 0]]);
    expect(groups(CLASSIC)).toEqual([["3v3", 2, 1, 1, 0], ["2v2", 1, 1, 0, 1]]);
    expect([p.sessionDetail("S", CLASSIC_RANKED)?.matchesBefore, p.sessionDetail("S", CLASSIC)?.matchesBefore]).toEqual([1, 2]);
  });

  test("private matches are compared by the scoreboard's sizes, your side first; the log names the uneven ones", () => {
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    const lobby = (guid: string, at: number, mine: number, other: number) => {
      const side = (n: number, team: 0 | 1) => Array.from({ length: n }, (_, i) => player(`Epic|p${String(team)}${String(i)}|0`, team));
      writer.save(record(guid, at, { players: [player(ME, 0), ...side(mine - 1, 0), ...side(other, 1)] }, { endedAt: at + 5 * MIN, playlistId: PRIVATE, winnerTeamNum: 0 }));
    };
    lobby("P22", t(10, 2, 10), 2, 2);
    lobby("P12", t(10, 3, 10), 1, 2);
    lobby("A", t(10, 20, 10), 2, 2);
    lobby("B", t(10, 20, 10, 10), 2, 1);
    lobby("C", t(10, 20, 10, 20), 1, 1);
    writer.save(record("D", t(10, 20, 10, 30), { players: [{ ...player(ME, 0), teamNum: null }, player(THEM, 1)] }, { endedAt: t(10, 20, 10, 35), playlistId: PRIVATE, winnerTeamNum: 0 }));
    const logger = memoryLogger();
    const p = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    expect(p.sessionDetail("A", PRIVATE_MATCHES)?.comparison.map((g) => [g.group, g.baseline.matches])).toEqual([["private 2v2", 1], ["private 2v1", 0], ["private 1v1", 0]]);
    expect(logger.lines.find((l) => l.event === "comparison")?.fields).toMatchObject({
      key: "A", teammate: null, matchesBefore: 2, noGroup: ["D"], uneven: [{ guid: "B", mine: 2, other: 1 }],
      groups: [{ group: "private 2v2", matches: 1, earlier: 1, compared: false }, { group: "private 2v1" }, { group: "private 1v1" }],
    });
  });
});

describe("match detail, periods and seasons", () => {
  test("a match with its players, goals, result and session", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10));
    play("B", t(10, 10, 10, 10), { won: false });
    const m = pages().matchDetail("B");
    expect(m?.match.guid).toBe("B");
    expect(m?.players.map((x) => [x.playerKey, x.isMe])).toEqual([
      [ME, true],
      [THEM, false],
    ]);
    expect(m?.goals).toHaveLength(2);
    expect([m?.result, m?.sessionKey]).toEqual(["loss", "A"]);
    expect(pages().matchDetail("nope")).toBeNull();
    expect(pages().sessionKeyOf("B")).toBe("A");
  });

  test("a period: its range, your aggregate under the filter, playlists played", () => {
    const { play, watch, pages } = seed();
    play("A", t(10, 10, 10));
    play("B", t(10, 10, 10, 10), { playlistId: CASUAL });
    watch("W", t(10, 10, 12));
    const period = pages().period({ kind: "day", day: "2026-10-10" }, CLASSIC_CASUAL, W20);
    expect(period).toMatchObject({
      range: { from: t(10, 10, 4), to: t(10, 11, 4), running: false },
      aggregate: { matches: 1 },
      playlistsPresent: [CASUAL, RANKED],
      sessions: 1,
    });
    expect(pages().period({ kind: "day", day: "2026-10-10" }, PRIVATE_MATCHES, W20)?.sessions).toBe(0);
  });

  test("playlists shown: every playlist of the period's matches under the filter", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 10), { playlistId: CASUAL });
    play("B", t(10, 10, 12), { playlistId: RANKED });
    play("C", t(10, 11, 12), { playlistId: 11 });
    play("D", t(10, 12, 12), { playlistId: DUEL });
    const month = { kind: "month", day: "2026-10-01" } as const;
    expect(pages().period(month, CLASSIC, W20)?.playlistsShown).toEqual([CASUAL, 11, RANKED]);
    expect(pages().period(month, CLASSIC_RANKED, W20)?.playlistsShown).toEqual([11, RANKED]);
    expect(pages().period(month, picksFilter(["11"]), W20)?.playlistsShown).toEqual([11]);
  });

  test("a period's buckets: a 03:30 match counts toward the day before", () => {
    const { play, pages } = seed();
    play("A", t(10, 10, 3, 30));
    play("B", t(10, 10, 12), { won: false });
    const period = pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC, W20);
    expect(period?.bucket).toBe("day");
    expect(period?.buckets).toHaveLength(31);
    const on = (day: string) => period?.buckets.find((b) => b.day === day)?.stats;
    expect(on("2026-10-09")).toMatchObject({ matches: 1, wins: 1, losses: 0, winPct: 1 });
    expect(on("2026-10-10")).toMatchObject({ matches: 1, wins: 0, losses: 1, winPct: 0 });
    expect(on("2026-10-11")).toMatchObject({ matches: 0, winPct: null, perGame: { goals: null } });
  });

  test("a month is compared with the month before, under the same filter", () => {
    const { play, pages } = seed();
    play("S", t(9, 5, 12));
    play("C", t(9, 6, 12), { playlistId: CASUAL });
    play("O", t(10, 5, 12));
    const period = pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC_RANKED, W20);
    expect(period?.previous?.range).toEqual({ from: t(9, 1, 4), to: t(10, 1, 4), running: false });
    expect(period?.previous?.aggregate.matches).toBe(1);
    expect(pages().period({ kind: "all" }, CLASSIC_RANKED, W20)?.previous).toBeNull();
  });

  test("all time under a filter starts at the filter's first month", () => {
    const { play, pages } = seed();
    play("C", t(8, 20, 12), { playlistId: CASUAL });
    play("R", t(10, 5, 12));
    const days = (filter: PlaylistFilter) => pages().period({ kind: "all" }, filter, W20)?.buckets.map((b) => b.day);
    expect(days(CLASSIC_RANKED)).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
    expect(days(CLASSIC)?.[0]).toBe("2026-08-01");
    expect(pages().period({ kind: "all" }, CLASSIC_RANKED, W20)?.firstDay).toBe("2026-10-05");
    expect(pages().period({ kind: "all" }, CLASSIC_RANKED, W20)?.buckets.map((b) => b.stats.matches)).toEqual([1, 0, 0]);
    expect(pages().period({ kind: "all" }, CLASSIC_RANKED, W20)?.bucket).toBe("month");
  });

  describe("chance range", () => {
    const OCT = { kind: "month", day: "2026-10-01" } as const;
    function seeded() {
      const { play } = seed();
      // 10 in September (all reach back into a window of 20), then 20 in October, alternating.
      for (let i = 0; i < 10; i++) play(`S${String(i)}`, t(9, 10 + i, 12), { won: i % 2 === 0 });
      for (let i = 0; i < 20; i++) play(`O${String(i)}`, t(10, 5 + i, 12), { won: i % 2 === 0 });
      const logger = memoryLogger();
      return { logger, p: createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) }) };
    }

    test("win %: over the rolling windows' matches, reach-back included; logged with the read's time", () => {
      const { p, logger } = seeded();
      const r = p.range(OCT, CLASSIC, 20, "win");
      expect(r?.n).toBe(30);
      expect(r?.lo).toBeLessThan(0.5);
      expect(r?.hi).toBeGreaterThan(0.5);
      const line = logger.lines.find((l) => l.event === "range");
      expect(line?.fields).toMatchObject({ metric: "win", window: 20, matches: 30, points: 11 });
      expect(2 * Number(line?.fields.halfWidth)).toBeCloseTo((r?.hi ?? 0) - (r?.lo ?? 0), 9);
      expect(typeof line?.fields.ms).toBe("number");
      expect(typeof line?.fields.readMs).toBe("number");
    });

    test("a per-game stat counts each match's own value; every match the same gives none", () => {
      const { p } = seeded();
      // The fixture's row scores 1 goal from 2 shots every match: no spread in goals...
      expect(p.range(OCT, CLASSIC, 20, "goals")).toBeNull();
      // ...nor in shooting %, at 50% in every match.
      expect(p.range(OCT, CLASSIC, 20, "shooting")).toBeNull();
      const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
      for (let i = 0; i < 20; i++) writer.save(record(`G${String(i)}`, t(10, 5 + i, 18), { players: [player(ME, 0, { goals: i % 3 }), player(THEM, 1)] }, { endedAt: t(10, 5 + i, 18, 5) }));
      const g = p.range(OCT, CLASSIC, 20, "goals");
      expect(g?.n).toBe(50);
      expect(g?.hi).toBeGreaterThan(1);
    });

    test("none without a full window, and none for an unknown season", () => {
      const { p, logger } = seeded();
      expect(p.range({ kind: "month", day: "2026-09-01" }, CLASSIC, 20, "win")).toBeNull();
      expect(logger.lines.find((l) => l.event === "range")?.fields).toMatchObject({ points: 0, halfWidth: null });
      expect(p.range({ kind: "season", id: 99 }, CLASSIC, 20, "win")).toBeNull();
      expect(logger.lines.filter((l) => l.event === "range").at(-1)?.fields).toMatchObject({ skipped: "unknown_season" });
    });

    test("a per-game stat over mixed team sizes has none, as the page shows none; a rate still has one", () => {
      const { p, logger } = seeded();
      const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
      for (let i = 0; i < 20; i++) writer.save(record(`G${String(i)}`, t(10, 5 + i, 18), { players: [player(ME, 0, { goals: i % 3 }), player(THEM, 1)] }, { endedAt: t(10, 5 + i, 18, 5) }));
      expect(p.range(OCT, CLASSIC, 20, "goals")).not.toBeNull();
      play2v2(t(10, 26, 12));
      expect(p.range(OCT, CLASSIC, 20, "goals")).toBeNull();
      expect(logger.lines.filter((l) => l.event === "range").at(-1)?.fields).toMatchObject({ metric: "goals", skipped: "team_sizes" });
      expect(p.range(OCT, CLASSIC, 20, "win")).not.toBeNull();
      function play2v2(at: number) {
        writer.save(record("D", at, {}, { endedAt: at + 5 * MIN, playlistId: CASUAL }));
      }
    });

    test("over the same sequence as the line: the filter and the teammate apply to the reach-back too", () => {
      const { p } = seeded();
      expect(p.range(OCT, CLASSIC_CASUAL, 20, "win")).toBeNull();
      expect(p.period(OCT, CLASSIC, 20)?.rolling).toHaveLength(11);
    });
  });

  test("the window: auto fits the period's own matches under the filter, a picked one stands; served and logged", () => {
    const { play } = seed();
    // 150 Classic matches in October (5 a day for 30 days), one outside the filter, and 40 in September to reach back.
    for (let d = 1; d <= 30; d++) for (let h = 0; h < 5; h++) play(`O${String(d)}-${String(h)}`, t(10, d, 2 * h + 10));
    play("C", t(10, 31, 10), { playlistId: DUEL });
    for (let i = 0; i < 40; i++) play(`S${String(i)}`, t(9, 1 + Math.floor(i / 2), 2 * (i % 2) + 10));
    const logger = memoryLogger();
    const p = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    const october = { kind: "month", day: "2026-10-01" } as const;
    const auto = p.period(october, CLASSIC, "auto");
    expect(auto?.window).toBe(30);
    expect(auto?.rolling[0]?.stats.matches).toBe(30);
    expect(logger.lines.filter((l) => l.event === "window").map((l) => l.fields)).toEqual([{ asked: "auto", used: 30, matches: 150 }]);
    expect(p.period(october, CLASSIC, 100)?.window).toBe(100);
    // 40 in September: under 150, so the smallest.
    expect(p.period({ kind: "month", day: "2026-09-01" }, CLASSIC, "auto")?.window).toBe(20);
  });

  test("rolling points: the first window reaches back before the period, played and under the filter", () => {
    const { play, watch, pages } = seed();
    for (let d = 1; d <= 19; d++) play(`S${String(d)}`, t(9, d, 12));
    play("C", t(9, 25, 12), { playlistId: CASUAL, won: false }); // outside the filter: not counted
    watch("W", t(9, 26, 12)); // spectated: not counted
    play("O1", t(10, 5, 12), { won: false });
    play("O2", t(10, 6, 12), { won: false });
    const { rolling } = pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC_RANKED, W20) ?? { rolling: [] };
    expect(rolling.map((p) => [p.n, p.startedAt, p.stats.matches, p.stats.wins])).toEqual([
      [1, t(10, 5, 12), 20, 19],
      [2, t(10, 6, 12), 20, 18],
    ]);
    expect(pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC_CASUAL, W20)?.rolling).toEqual([]);
  });

  test("the rolling window size comes from the caller: with 20 and nothing before, the first point is match 20", () => {
    const { play, pages } = seed();
    for (let d = 1; d <= 21; d++) play(`M${String(d)}`, t(10, d, 12), { won: d % 2 === 0 || d === 21 });
    const { rolling } = pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC_RANKED, W20) ?? { rolling: [] };
    expect(rolling.map((p) => [p.n, p.stats.matches, p.stats.wins])).toEqual([
      [20, 20, 10],
      [21, 20, 11],
    ]);
  });

  test("a day bucket opens the day's first listed session under the filter, else the session holding its first match", () => {
    const { play, pages } = seed();
    play("X1", t(10, 10, 3, 30)); // starts on the 9th by the cutoff, runs past it
    play("X2", t(10, 10, 3, 55));
    play("X3", t(10, 10, 4, 20));
    play("K", t(10, 10, 8), { playlistId: CASUAL }); // filtered out
    play("Y", t(10, 10, 12));
    play("Z1", t(10, 20, 3, 40)); // only its tail falls on the 20th
    play("Z2", t(10, 20, 4, 5));
    const period = pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC_RANKED, W20);
    const session = (day: string) => period?.buckets.find((b) => b.day === day)?.session;
    expect([session("2026-10-09"), session("2026-10-10"), session("2026-10-19"), session("2026-10-20")]).toEqual(["X1", "Y", "Z1", "Z1"]);
    expect(session("2026-10-11")).toBeNull();
    expect(pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC_CASUAL, W20)?.buckets.find((b) => b.day === "2026-10-10")?.session).toBe("K");
    expect(pages().period({ kind: "this_year" }, CLASSIC_RANKED, W20)?.buckets.every((b) => b.session === null)).toBe(true);
  });

  test("played days: per local day under the filter; the first day and total ignore it", () => {
    const { play, watch, pages } = seed();
    play("C", t(3, 2, 12), { playlistId: CASUAL });
    play("A", t(10, 10, 3, 30));
    play("B", t(10, 10, 12));
    play("D", t(10, 9, 20));
    watch("W", t(10, 12, 12));
    play("Y", t(1, 1, 3)); // 2025-12-31 by the cutoff
    expect(pages().playedDays(2026, CLASSIC_RANKED)).toEqual({
      days: [
        { day: "2026-10-09", matches: 2 },
        { day: "2026-10-10", matches: 1 },
      ],
      firstDay: "2025-12-31",
      totalMatches: 5,
    });
    expect(pages().playedDays(2025, CLASSIC).days).toEqual([{ day: "2025-12-31", matches: 1 }]);
  });

  test("an unknown season is null; seasons are listed", () => {
    const { pages } = seed();
    expect(pages().period({ kind: "season", id: 99 }, CLASSIC, W20)).toBeNull();
    expect(pages().seasons().map((s) => s.name)).toEqual(["S22", "S23", "S24"]);
  });

  test("the goal list follows the filter", () => {
    const { pages } = seed();
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    writer.save(record("A", t(10, 10, 10), { goals: [goal(0, ME)] }, { endedAt: t(10, 10, 10, 5) }));
    writer.save(record("B", t(10, 10, 10, 10), { goals: [goal(1, THEM)] }, { endedAt: t(10, 10, 10, 15), playlistId: CASUAL }));
    expect(pages().sessionDetail("A", CLASSIC_CASUAL)?.goals.map((g) => g.matchGuid)).toEqual(["B"]);
  });
});

describe("Clutch on the period", () => {
  const MONTH = { kind: "month", day: "2026-10-01" } as const;
  /** A ranked 3–2 win from 0–2 down. */
  const comeback = (guid: string, at: number, playlistId = RANKED) =>
    record(guid, at, { goals: [goal(1, THEM), goal(1, THEM), goal(0, ME), goal(0, ME), goal(0, ME)] }, { endedAt: at + 5 * MIN, playlistId, scoreTeam0: 3, scoreTeam1: 2 });

  test("over the filtered matches, with the best comeback's session key and the skipped matches logged", () => {
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    const logger = memoryLogger();
    const pages = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    writer.save(record("A", t(10, 10, 10), {}, { endedAt: t(10, 10, 10, 5) })); // 1–1, scored first
    writer.save(comeback("B", t(10, 10, 10, 10)));
    writer.save(record("J", t(10, 10, 10, 20), {}, { endedAt: t(10, 10, 10, 25), scoreTeam0: 2 })); // joined: goals ≠ score
    writer.save(record("C", t(10, 12, 10), {}, { endedAt: t(10, 12, 10, 5), playlistId: CASUAL }));
    const clutch = pages.period(MONTH, CLASSIC, W20)?.clutch;
    expect(clutch).toMatchObject({ matches: 4, skippedOrder: 1, scoredFirst: { w: 2, l: 0 }, concededFirst: { w: 1, l: 0 }, comebacks: { n: 1, of: 1 } });
    expect(clutch?.best).toEqual({ guid: "B", startedAt: t(10, 10, 10, 10), score: "3–2", at: "0–2", by: 2, sessionKey: "A" });
    expect(clutch?.worst).toBeNull();
    expect(logger.lines.find((l) => l.event === "clutch")?.fields).toEqual({
      matches: 4,
      skippedOrder: 1,
      skipped: ["J"],
      clockMatches: 3,
      skippedClock: 0,
      skippedClockGuids: [],
      lateScored: 0,
      lateConceded: 0,
    });
    expect(pages.period(MONTH, CLASSIC_CASUAL, W20)?.clutch?.matches).toBe(1);
  });

  test("the goal-clock stats come with the period, and a match with an unclocked goal is logged as skipped", () => {
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    const logger = memoryLogger();
    const pages = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    const at = (seconds: number) => ({ clock: { seconds, overtime: false } });
    // 2–1: they score at 3:20, you answer 10 s later, then win it with 0:12 left.
    const goals = [goal(1, THEM, at(200)), goal(0, ME, at(190)), goal(0, ME, at(12))];
    writer.save(record("L", t(10, 10, 10), { goals }, { endedAt: t(10, 10, 10, 5), scoreTeam0: 2, scoreTeam1: 1 }));
    writer.save(record("U", t(10, 10, 10, 10), { goals: [goal(0, ME, { clock: null })] }, { endedAt: t(10, 10, 10, 15), scoreTeam0: 1, scoreTeam1: 0 }));
    const clutch = pages.period(MONTH, CLASSIC, W20)?.clutch;
    expect(clutch?.skippedClock).toBe(1);
    expect(clutch?.clock).toEqual({ matches: 1, lateScored: 1, lateConceded: 0, yourGoals: 2, theirGoals: 1, answeredByThem: 0, answeredByYou: 1, lateWinners: { w: 1, l: 0 } });
    expect(logger.lines.find((l) => l.event === "clutch")?.fields).toMatchObject({ clockMatches: 1, skippedClock: 1, skippedClockGuids: ["U"], lateScored: 1, lateConceded: 0 });
  });

  test("a period of only private matches has none", () => {
    const { pages } = seed();
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    writer.save(comeback("P", t(10, 10, 10), 6));
    const v = pages().period(MONTH, PRIVATE_MATCHES, W20);
    expect(v?.aggregate.matches).toBe(1);
    expect(v?.clutch).toBeNull();
  });
});

describe("Demos near goals on the period", () => {
  const MONTH = { kind: "month", day: "2026-10-01" } as const;
  const at = (seconds: number) => ({ seconds, overtime: false });
  const demo = (attackerKey: string, victimKey: string, seconds: number, goalsBefore: number) => ({ attackerKey, victimKey, clock: at(seconds), inPlay: true, goalsBefore });

  test("the near counts and their denominators over the filtered matches; a switched match is left out and logged", () => {
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    const logger = memoryLogger();
    const pages = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) });
    const goals = [goal(0, ME, { clock: at(200) }), goal(1, THEM, { clock: at(100) })];
    // Yours 3 s before your goal; demoed 4 s before theirs; demoed again after the last goal.
    const demos = [demo(ME, THEM, 203, 0), demo(THEM, ME, 104, 1), demo(THEM, ME, 50, 2)];
    writer.save(record("A", t(10, 10, 10), { goals, demos }, { endedAt: t(10, 10, 10, 5) }));
    writer.save(record("S", t(10, 10, 10, 10), { goals, demos, players: [player(ME, 0, { teamsSeen: 3 }), player(THEM, 1)] }, { endedAt: t(10, 10, 10, 15) }));
    writer.save(record("C", t(10, 12, 10), { goals, demos: [demo(ME, THEM, 201, 0)] }, { endedAt: t(10, 12, 10, 5), playlistId: CASUAL }));
    expect(pages.period(MONTH, CLASSIC_RANKED, W20)?.demos).toEqual({ yourDemos: 1, nearScored: 1, demoed: 2, nearConceded: 1 });
    expect(logger.lines.find((l) => l.event === "demos")?.fields).toEqual({ yourDemos: 1, nearScored: 1, demoed: 2, nearConceded: 1, skippedSwitched: 1, skippedGoalsPlaced: 0, skippedClock: 0, skippedGuids: ["S"] });
    expect(pages.period(MONTH, CLASSIC, W20)?.demos).toEqual({ yourDemos: 2, nearScored: 2, demoed: 2, nearConceded: 1 });
  });

  test("a period with no demo of yours either way has none", () => {
    const { play, pages } = seed();
    play("P", t(10, 10, 10));
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    writer.save(record("O", t(10, 11, 10), { demos: [demo(THEM, "Epic|x|0", 120, 0)] }, { endedAt: t(10, 11, 10, 5) }));
    const v = pages().period(MONTH, CLASSIC_RANKED, W20);
    expect(v?.aggregate.matches).toBe(2);
    expect(v?.demos).toBeNull();
  });
});

const SAM = "Epic|sam|0";
let added = 0;
const addFriend = (id: string, nickname: string | null = null) =>
  storage.tracker.run("INSERT INTO friends (primary_id, nickname, added_at) VALUES (?, ?, ?)", id, nickname, (added += 1));

describe("Tilt on the period", () => {
  const PRIVATE = 6;
  const OFFLINE = 8;
  const DUEL = 1;
  const HOOPS = 17;
  const TOURNAMENT = 34;
  const wl = (w: number, l: number) => ({ w, l });
  const ZERO = wl(0, 0);
  function setup(now = t(12, 31, 12)) {
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    const logger = memoryLogger();
    const pages = createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => now });
    /** A 5-minute match of yours: won, lost, or no result (null); `others` play beside you and THEM. */
    const play = (guid: string, at: number, won: boolean | null, playlistId = RANKED, others: readonly string[] = []) => {
      const over = others.length ? { players: [player(ME, 0), player(THEM, 1), ...others.map((id) => player(id, 0, { name: id }))] } : {};
      writer.save(record(guid, at, over, { endedAt: at + 5 * MIN, playlistId, winnerTeamNum: won === null ? null : won ? 0 : 1 }));
    };
    const watch = (guid: string, at: number) => {
      writer.save(record(guid, at, { players: [player(THEM, 0), player("Epic|x|0", 1)], goals: [], statfeed: [] }, { endedAt: at + 5 * MIN }));
    };
    return { play, watch, pages, logger };
  }
  const DAY9 = { kind: "day", day: "2026-10-09" } as const;
  const DAY10 = { kind: "day", day: "2026-10-10" } as const;
  const MONTH = { kind: "month", day: "2026-10-01" } as const;

  test("a session across the period edge keeps its game numbers and is judged by its last match past the edge", () => {
    const { play, pages } = setup();
    // Day 9 ends at 04:00 on the 10th.
    play("A", t(10, 10, 3, 40), true);
    play("B", t(10, 10, 3, 50), true);
    play("C", t(10, 10, 4, 0), false);
    const day9 = pages.period(DAY9, CLASSIC, W20)?.tilt;
    expect(day9).toEqual({ games: [wl(2, 0), ZERO, ZERO, ZERO], streaks: [wl(1, 0), ZERO, ZERO, ZERO], sessions: 1, endedOnLoss: 1 });
    // C is game 3 and comes after a win, though A and B are outside the day.
    const day10 = pages.period(DAY10, CLASSIC, W20)?.tilt;
    expect(day10).toEqual({ games: [wl(0, 1), ZERO, ZERO, ZERO], streaks: [wl(0, 1), ZERO, ZERO, ZERO], sessions: 1, endedOnLoss: 1 });
  });

  test("a ranked view still numbers and streaks the casual match before it", () => {
    const { play, pages } = setup();
    play("A", t(10, 10, 10, 0), false, CASUAL);
    play("B", t(10, 10, 10, 10), false);
    play("C", t(10, 10, 10, 20), true);
    const tilt = pages.period(MONTH, CLASSIC_RANKED, W20)?.tilt;
    expect(tilt?.games).toEqual([wl(1, 1), ZERO, ZERO, ZERO]);
    expect(tilt?.streaks).toEqual([ZERO, wl(0, 1), wl(1, 0), ZERO]);
  });

  test("private, offline and spectated matches don't number or streak", () => {
    const { play, watch, pages } = setup();
    play("P", t(10, 10, 10, 0), false, PRIVATE);
    play("O", t(10, 10, 10, 10), false, OFFLINE);
    watch("W", t(10, 10, 10, 20));
    play("A", t(10, 10, 10, 30), false);
    play("B", t(10, 10, 10, 40), true);
    const tilt = pages.period(MONTH, CLASSIC, W20)?.tilt;
    expect(tilt?.games).toEqual([wl(1, 1), ZERO, ZERO, ZERO]);
    expect(tilt?.streaks).toEqual([ZERO, wl(1, 0), ZERO, ZERO]);
    expect(pages.period(MONTH, PRIVATE_MATCHES, W20)?.tilt).toBeNull();
  });

  test("ended on a loss counts only sessions with a match of the pick in the period", () => {
    const { play, pages } = setup();
    play("X", t(10, 10, 10, 0), false, HOOPS);
    play("Y", t(10, 12, 10, 0), true);
    const tilt = pages.period(MONTH, CLASSIC, W20)?.tilt;
    expect([tilt?.sessions, tilt?.endedOnLoss]).toEqual([1, 0]);
  });

  test("a session is judged by its last decided match in any mode, which lands in no bucket outside the pick", () => {
    const { play, pages } = setup();
    play("A", t(10, 10, 10, 0), true);
    play("B", t(10, 10, 10, 10), false, DUEL);
    const tilt = pages.period(MONTH, CLASSIC, W20)?.tilt;
    expect(tilt).toEqual({ games: [wl(1, 0), ZERO, ZERO, ZERO], streaks: [ZERO, ZERO, ZERO, ZERO], sessions: 1, endedOnLoss: 1 });
  });

  test("ended on a loss counts only sessions with a match passing the teammate filter", () => {
    const { play, pages } = setup();
    addFriend(SAM);
    play("A", t(10, 10, 10, 0), true, RANKED, [SAM]);
    play("B", t(10, 12, 10, 0), false);
    const tilt = pages.period(MONTH, CLASSIC, W20, { friends: [SAM] })?.tilt;
    expect([tilt?.sessions, tilt?.endedOnLoss]).toEqual([1, 0]);
  });

  test("a tournament numbers and streaks but lands in no bucket; casual Extra lands under Extra", () => {
    const { play, pages } = setup();
    play("T", t(10, 10, 10, 0), false, TOURNAMENT);
    play("A", t(10, 10, 10, 10), true);
    play("H", t(10, 10, 10, 20), true, HOOPS);
    const classic = pages.period(MONTH, CLASSIC, W20)?.tilt;
    expect(classic?.games).toEqual([wl(1, 0), ZERO, ZERO, ZERO]);
    expect(classic?.streaks).toEqual([ZERO, wl(1, 0), ZERO, ZERO]);
    const extra = pages.period(MONTH, EXTRA_MODES, W20)?.tilt;
    expect(extra?.games).toEqual([wl(1, 0), ZERO, ZERO, ZERO]);
    expect(extra?.streaks).toEqual([wl(1, 0), ZERO, ZERO, ZERO]);
  });

  test("the current session's matches land in buckets but it isn't counted as ended; the log line", () => {
    const { play, pages, logger } = setup(t(10, 12, 10, 30));
    play("A", t(10, 10, 10, 0), false);
    play("N", t(10, 12, 10, 0), null);
    play("B", t(10, 12, 10, 10), false);
    const tilt = pages.period(MONTH, CLASSIC, W20)?.tilt;
    expect(tilt?.games).toEqual([wl(0, 2), ZERO, ZERO, ZERO]);
    expect([tilt?.sessions, tilt?.endedOnLoss]).toEqual([1, 1]);
    expect(logger.lines.find((l) => l.event === "tilt")?.fields).toEqual({ matches: 2, sessions: 1, endedOnLoss: 1, noResult: 1 });
  });
});

describe("the teammate filter", () => {
  const ALEX = "Epic|alex|0";
  /** A match of yours with these players beside you and THEM: [id, team, name]. */
  function seedWith() {
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    const play = (guid: string, at: number, others: [string, 0 | 1, string?][] = [], { playlistId = RANKED, won = true } = {}) => {
      const players = [player(ME, 0), player(THEM, 1), ...others.map(([id, team, name]) => player(id, team, { name: name ?? id }))];
      writer.save(record(guid, at, { players }, { endedAt: at + 5 * MIN, playlistId, winnerTeamNum: won ? 0 : 1 }));
    };
    const pages = (now = t(12, 31, 12)) => createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger: memoryLogger(), now: () => now });
    return { play, pages };
  }
  const sam = { friends: [SAM] } as const;

  test("list, months, current and latest count only the matches with the friend", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("B", t(10, 10, 10, 10));
    play("C", t(10, 12, 10));
    const p = pages(t(10, 12, 10, 10));
    expect(p.sessionList(CLASSIC, "2026-10-01", "2026-10-31", sam).sessions.map((s) => [s.key, s.matches])).toEqual([["A", 1]]);
    expect(p.sessionList(CLASSIC, "2026-10-01", "2026-10-31", "solo").sessions.map((s) => [s.key, s.matches])).toEqual([["C", 1], ["A", 1]]);
    expect(p.monthFolds(CLASSIC, "2026-11-01", sam).months).toEqual([{ month: "2026-10", sessions: 1, wins: 1, losses: 0 }]);
    // The chip ignores teammates.
    expect(p.current(CLASSIC)).toMatchObject({ running: true, session: { key: "C", matches: 1 } });
    expect(p.latest(CLASSIC, sam).session?.key).toBe("A");
  });

  test("latest's newer session counts only the matches with the friend", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("B", t(10, 12, 10), [[SAM, 0]], { playlistId: 1 });
    play("C", t(10, 12, 10, 10), [], { playlistId: 1 });
    play("D", t(10, 14, 10), [], { playlistId: 1 });
    expect(pages().latest(CLASSIC_RANKED, sam)).toMatchObject({ session: { key: "A" }, newer: { key: "B", matches: 1 } });
    expect(pages().latest(CLASSIC_RANKED).newer).toMatchObject({ key: "D", matches: 1 });
  });

  test("hidden matches: uncounted follows the teammate filter; hiddenOnly ignores it; friendsPresent leaves them out under a scope pick", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    addFriend(ALEX);
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("H1", t(10, 10, 10, 10), [[SAM, 0]], { playlistId: 65 });
    play("H2", t(10, 10, 10, 20), [[ALEX, 0, "Alex"]], { playlistId: 65 });
    play("L", t(10, 12, 10), [[ALEX, 0, "Alex"]], { playlistId: 65 });
    expect(pages().sessionDetail("A", CLASSIC, sam)?.uncounted.map((m) => m.guid)).toEqual(["H1"]);
    expect(pages().sessionDetail("A", CLASSIC)?.friendsPresent).toEqual([{ id: SAM, name: SAM }]);
    expect(pages().latest(CLASSIC, sam)).toMatchObject({ session: { key: "A" }, hiddenOnly: { key: "L", matches: 1 } });
  });

  test("match detail lists the friends on your team, not those against you", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    addFriend(ALEX);
    play("A", t(10, 10, 10), [[SAM, 0], [ALEX, 1, "Alex"]]);
    expect(pages().matchDetail("A")?.friends).toEqual([SAM]);
  });

  test("soloqueue: a friend on the other team doesn't count against it", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("A", t(10, 10, 10), [[SAM, 1]]);
    play("B", t(10, 10, 10, 10), [[SAM, 0]]);
    const d = pages().sessionDetail("A", CLASSIC, "solo");
    expect(d?.matches.map((m) => m.guid)).toEqual(["A"]);
  });

  test("detail: matches, baseline and steps follow it; friendsPresent follows only the playlist filter", () => {
    const { play, pages } = seedWith();
    addFriend(SAM, "Sammy");
    addFriend(ALEX);
    play("P", t(10, 1, 10), [[SAM, 0]], { won: false }); // the baseline with Sam
    play("Q", t(10, 1, 10, 10), [], { won: true });
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("B", t(10, 10, 10, 10), [[ALEX, 0, "Alex"]], { playlistId: CASUAL });
    play("C", t(10, 10, 10, 20));
    play("N", t(10, 12, 10));
    const d = pages().sessionDetail("A", CLASSIC, sam);
    expect(d?.matches.map((m) => m.guid)).toEqual(["A"]);
    expect(d?.comparison).toMatchObject([{ group: "3v3", baseline: { matches: 1, wins: 0 } }]);
    expect([d?.prev, d?.next]).toEqual(["P", null]);
    expect(d?.friendsPresent).toEqual([{ id: ALEX, name: "Alex" }, { id: SAM, name: "Sammy" }]);
    expect(pages().sessionDetail("A", CLASSIC_CASUAL, sam)?.friendsPresent).toEqual([{ id: ALEX, name: "Alex" }]);
    expect(pages().sessionDetail("A", CLASSIC_RANKED)?.friendsPresent).toEqual([{ id: SAM, name: "Sammy" }]);
    expect(pages().sessionDetail("N", CLASSIC)?.friendsPresent).toEqual([]);
  });

  test("detail: contribution covers the session's filtered matches, breaking out the filter's friends", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("P", t(10, 1, 10), [[SAM, 0]]); // another session
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("B", t(10, 10, 10, 10), [], { playlistId: CASUAL });
    const anyone = pages().sessionDetail("A", CLASSIC)?.contribution;
    expect(anyone?.modes.map((m) => [m.mode, m.matches])).toEqual([["2", 1], ["3", 1]]);
    // Sam is in the rest when nobody is filtered for.
    expect(anyone?.modes[1]?.carry.score).toEqual([100, 100]);
    const withSam = pages().sessionDetail("A", CLASSIC, sam)?.contribution;
    expect(withSam?.modes).toMatchObject([{ mode: "3", matches: 1, carry: { touchMatches: 1, score: [100, 100, 0], touches: [5, 5, 0] }, thirds: [[2, 2, 1], [2, 2, 1], [0, 0, 0], [2, 2, 1]] }]);
    expect(withSam?.defaultMode).toBe("3");
    expect(pages().sessionDetail("A", PRIVATE_MATCHES)?.contribution).toBeNull();
  });

  test("playlists shown: the period's playlists under the teammate filter, not just the playlist filter", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("A", t(10, 10, 10), [[SAM, 0]], { playlistId: CASUAL });
    play("B", t(10, 10, 12), [], { playlistId: RANKED });
    const month = { kind: "month", day: "2026-10-01" } as const;
    // Dropping the only 3v3 leaves one team size; the picker's list still has both.
    expect(pages().period(month, CLASSIC, W20, sam)).toMatchObject({ playlistsShown: [CASUAL], playlistsPresent: [CASUAL, RANKED] });
  });

  test("rolling windows hold only the matches with them", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    for (let d = 1; d <= 20; d++) play(`S${String(d)}`, t(10, d, 12), [[SAM, 0]]);
    play("X", t(10, 21, 12));
    const n = (who: typeof sam | "anyone") => pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC, W20, who)?.rolling.map((r) => r.n);
    expect(n(sam)).toEqual([20]);
    expect(n("anyone")).toEqual([20, 21]);
  });

  test("period and rolling follow it; played days' first day and total don't", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("B", t(10, 10, 12));
    play("C", t(10, 11, 12), [[SAM, 0]], { won: false });
    const v = pages().period({ kind: "month", day: "2026-10-01" }, CLASSIC, W20, sam);
    expect(v?.aggregate).toMatchObject({ matches: 2, wins: 1, losses: 1 });
    expect(v?.clutch?.matches).toBe(2);
    expect(v?.sessions).toBe(2);
    expect(pages().playedDays(2026, CLASSIC, sam)).toEqual({
      days: [
        { day: "2026-10-10", matches: 1 },
        { day: "2026-10-11", matches: 1 },
      ],
      firstDay: "2026-10-10",
      totalMatches: 3,
    });
  });

  test("suggestions: teammates in 3+ matches over 2+ sessions, not friends, not never-suggest, not bots", () => {
    const { play, pages } = seedWith();
    const KIM = "Epic|kim|0";
    const LEE = "Epic|lee|0";
    const BOT = "Bot|b|0";
    // Kim: 3 over two sessions. Lee: 3 in one session. Alex: 2. Sam: a friend. The opponent THEM is never a teammate.
    play("A1", t(10, 10, 10), [[KIM, 0, "kim1"], [LEE, 0], [ALEX, 0], [SAM, 0]]);
    play("A2", t(10, 10, 10, 10), [[KIM, 0], [LEE, 0], [ALEX, 0], [SAM, 0]]);
    play("A3", t(10, 10, 10, 20), [[LEE, 0], [SAM, 0]]);
    play("B1", t(10, 12, 10), [[KIM, 0, "kim2"], [SAM, 0]]);
    const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
    for (const [g, at] of [["X1", t(10, 13, 10)], ["X2", t(10, 13, 10, 10)], ["X3", t(10, 14, 10)]] as const)
      writer.save(record(g, at, { players: [player(ME, 0), player(BOT, 0, { isBot: true })] }, { endedAt: at + 5 * MIN }));
    addFriend(SAM);
    expect(pages().friendSuggestions().suggestions).toEqual([{ id: KIM, name: "kim2", matches: 3, sessions: 2 }]);
    storage.tracker.run("INSERT INTO never_suggest (primary_id, added_at) VALUES (?, 1)", KIM);
    expect(pages().friendSuggestions().suggestions).toEqual([]);
  });

  test("suggestions count only Friends' set; the name is still from their latest match, hidden or not", () => {
    const { play, pages } = seedWith();
    const KIM = "Epic|kim|0";
    const LEE = "Epic|lee|0";
    // Lee: 3 matches over two sessions, all in an LTM. Kim: 3 counted over two sessions, then an LTM as kim3.
    play("A1", t(10, 10, 10), [[KIM, 0, "kim1"], [LEE, 0]]);
    play("A2", t(10, 10, 10, 10), [[KIM, 0], [LEE, 0]], { playlistId: 65 });
    play("A3", t(10, 10, 10, 20), [[KIM, 0], [LEE, 0]], { playlistId: 65 });
    play("B1", t(10, 12, 10), [[KIM, 0], [LEE, 0]], { playlistId: 65 });
    play("B2", t(10, 12, 10, 10), [[KIM, 0, "kim2"]], { playlistId: PRIVATE });
    play("C1", t(10, 14, 10), [[KIM, 0], [LEE, 0]], { playlistId: 65 });
    play("C2", t(10, 14, 10, 10), [[KIM, 0, "kim3"]], { playlistId: 65 });
    expect(pages().friendSuggestions().suggestions).toEqual([]);
    play("D1", t(10, 16, 10), [[KIM, 0, "kim4"]], { playlistId: DUEL });
    play("D2", t(10, 16, 10, 10), [[KIM, 0, "kim5"]], { playlistId: 65 });
    expect(pages().friendSuggestions().suggestions).toEqual([{ id: KIM, name: "kim5", matches: 3, sessions: 3 }]);
  });

  test("played: every match of yours in the session with the friends on your team, whatever the filters", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("B", t(10, 10, 10, 10), [], { playlistId: PRIVATE });
    play("H", t(10, 10, 10, 20), [[SAM, 0]], { playlistId: 65 });
    expect(pages().sessionDetail("A", DUELS, "solo")?.played).toEqual([
      { playlistId: RANKED, friends: [SAM] },
      { playlistId: PRIVATE, friends: [] },
      { playlistId: 65, friends: [SAM] },
    ]);
  });

  test("friendPairs: every two friends ever on your team together in a match with a mode, once is enough", () => {
    const { play, pages } = seedWith();
    const KIM = "Epic|kim|0";
    for (const id of [SAM, ALEX, KIM]) addFriend(id);
    play("A", t(10, 10, 10), [[SAM, 0], [ALEX, 0]]);
    play("B", t(10, 10, 10, 10), [[ALEX, 0], [SAM, 0]], { playlistId: PRIVATE });
    play("C", t(10, 10, 10, 20), [[SAM, 0], [KIM, 1]]); // against you
    play("H", t(10, 10, 10, 30), [[SAM, 0], [KIM, 0]], { playlistId: 65 }); // no filter shows it
    expect(pages().latest(DUELS).friendPairs).toEqual([[SAM, ALEX].sort()]);
  });

  test("withElsewhere: matches with the friend in Friends' set outside the pick, in the session", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    addFriend(ALEX);
    play("A", t(10, 10, 10), [[SAM, 0]]);
    play("A2", t(10, 10, 10, 10), [[SAM, 0]], { playlistId: DUEL });
    play("A3", t(10, 10, 10, 20), [[SAM, 0], [ALEX, 0]], { playlistId: PRIVATE });
    play("A4", t(10, 10, 10, 30), [[SAM, 0]], { playlistId: 65 }); // hidden: not in Friends' set
    play("A5", t(10, 10, 10, 40), [[SAM, 1]], { playlistId: DUEL }); // against you: not "with"
    play("A6", t(10, 10, 10, 50), [[SAM, 0]], { playlistId: OFFLINE });
    play("B", t(10, 12, 10), [[SAM, 0]], { playlistId: CASUAL });
    play("B2", t(10, 12, 10, 10), [[SAM, 0], [ALEX, 0]], { playlistId: PRIVATE });
    const p = pages();
    const sam = { friends: [SAM] };
    expect(p.sessionDetail("A", CLASSIC, sam)?.withElsewhere).toBe(2); // A2, A3
    expect(p.sessionDetail("A", CLASSIC, "solo")?.withElsewhere).toBe(0);
    expect(p.sessionDetail("A", CLASSIC, { friends: [SAM, ALEX] })?.withElsewhere).toBe(1);
    expect(p.sessionDetail("B", CLASSIC, sam)?.withElsewhere).toBe(1);
    expect(p.sessionDetail("A", CLASSIC)?.withElsewhere).toBe(0);
    const logger = memoryLogger();
    createPages({ reader: createQueryReader({ tracker: storage.tracker, logger: memoryLogger() }), logger, now: () => t(12, 31, 12) }).sessionDetail("A", CLASSIC, sam);
    expect(logger.lines.find((l) => l.event === "session_with_elsewhere")?.fields).toEqual({ key: "A", filter: "2,11,3,13", withElsewhere: 2 });
  });

  test("friends: each with both records and when you last played them; named by nickname, seen as the last name", () => {
    const { play, pages } = seedWith();
    addFriend(SAM, "Sammy");
    addFriend(ALEX);
    play("A", t(10, 10, 10), [[SAM, 0, "sam1"]]);
    play("B", t(10, 10, 10, 10), [[SAM, 1, "sam2"]], { won: false });
    play("C", t(10, 10, 10, 20), [[SAM, 1]], { playlistId: 8 }); // offline play doesn't count
    play("H", t(10, 10, 10, 30), [[SAM, 0]], { playlistId: 65 }); // hidden: only the uncounted count
    expect(pages().friends().friends).toEqual([
      { id: ALEX, nickname: null, name: ALEX, lastSeenName: null, with: { w: 0, l: 0, n: 0 }, against: { w: 0, l: 0, n: 0 }, lastPlayed: null, uncounted: 0 },
      { id: SAM, nickname: "Sammy", name: "Sammy", lastSeenName: SAM, with: { w: 1, l: 0, n: 1 }, against: { w: 0, l: 1, n: 1 }, lastPlayed: t(10, 10, 10, 10), uncounted: 1 },
    ]);
  });

  test("friend detail: null for someone not a friend; both sides, with the session of each match against them", () => {
    const { play, pages } = seedWith();
    play("A", t(10, 10, 10), [[SAM, 0]]);
    expect(pages().friendDetail(SAM)).toBeNull();
    addFriend(SAM, "Sammy");
    play("B", t(10, 12, 10), [[SAM, 1, "Sam"]], { won: false });
    const d = pages().friendDetail(SAM);
    expect(d?.friend).toEqual({ id: SAM, nickname: "Sammy", name: "Sammy", lastSeenName: "Sam" });
    expect(d?.view.with.record).toEqual({ w: 1, l: 0, n: 1 });
    expect(d?.view.against.matches.map((m) => [m.guid, m.sessionKey])).toEqual([["B", "B"]]);
  });

  test("pairs: both on one side in 3+ matches over 2+ sessions; a split lobby and offline play don't count", () => {
    const { play, pages } = seedWith();
    addFriend(SAM);
    addFriend(ALEX);
    play("A", t(10, 10, 10), [[SAM, 0], [ALEX, 0]]);
    play("B", t(10, 12, 10), [[SAM, 1], [ALEX, 1]], { won: false });
    play("C", t(10, 14, 10), [[SAM, 0], [ALEX, 1]]);
    play("D", t(10, 16, 10), [[SAM, 0], [ALEX, 0]], { playlistId: 8 });
    play("H", t(10, 17, 10), [[SAM, 0], [ALEX, 0]], { playlistId: 65 });
    expect(pages().friends().pairs).toEqual([]);
    play("E", t(10, 18, 10), [[SAM, 0], [ALEX, 0]]);
    expect(pages().friends().pairs).toEqual([{ ids: [ALEX, SAM], with: { w: 2, l: 0, n: 2 }, against: { w: 0, l: 1, n: 1 }, lastPlayed: t(10, 18, 10) }]);
  });

  test("pairs: not from one session; newest last played first", () => {
    const { play, pages } = seedWith();
    const KIM = "Epic|kim|0";
    for (const id of [SAM, ALEX, KIM]) addFriend(id);
    play("A1", t(10, 10, 10), [[SAM, 0], [ALEX, 0]]);
    play("A2", t(10, 10, 10, 10), [[SAM, 0], [ALEX, 0]]);
    play("A3", t(10, 10, 10, 20), [[SAM, 0], [ALEX, 0]]);
    expect(pages().friends().pairs).toEqual([]);
    play("B", t(10, 11, 10), [[SAM, 0], [KIM, 0]]);
    play("C1", t(10, 12, 10), [[SAM, 0], [KIM, 0]]);
    play("C2", t(10, 12, 10, 10), [[SAM, 0], [KIM, 0]]);
    play("D", t(10, 13, 10), [[SAM, 0], [ALEX, 0]]);
    expect(pages().friends().pairs.map((p) => p.ids)).toEqual([[ALEX, SAM], [KIM, SAM]]);
  });

  test("pair detail: null unless two different friends; the friends and view in key order", () => {
    const { play, pages } = seedWith();
    addFriend(SAM, "Sammy");
    play("A", t(10, 10, 10), [[SAM, 0], [ALEX, 0, "Alex"]]);
    expect(pages().pairDetail(SAM, ALEX)).toBeNull();
    addFriend(ALEX);
    expect(pages().pairDetail(SAM, SAM)).toBeNull();
    const d = pages().pairDetail(SAM, ALEX);
    expect(d?.friends.map((f) => [f.id, f.name, f.lastSeenName])).toEqual([[ALEX, "Alex", "Alex"], [SAM, "Sammy", SAM]]);
    expect(d?.view.with.record).toEqual({ w: 1, l: 0, n: 1 });
  });

  test("never suggested: by last name seen, then id", () => {
    const { play, pages } = seedWith();
    play("A", t(10, 10, 10), [[ALEX, 0, "zed"], [SAM, 0, "amy"]]);
    for (const id of [ALEX, SAM, "Epic|gone|0"]) storage.tracker.run("INSERT INTO never_suggest (primary_id, added_at) VALUES (?, 1)", id);
    expect(pages().neverSuggested().players).toEqual([
      { id: SAM, name: "amy" },
      { id: "Epic|gone|0", name: "Epic|gone|0" },
      { id: ALEX, name: "zed" },
    ]);
  });
});
