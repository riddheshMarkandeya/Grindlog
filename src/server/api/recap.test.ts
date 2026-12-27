import { mkdtempSync, rmSync } from "node:fs";
import { CLASSIC, DUELS, EXTRA_MODES } from "../../shared/testing";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createQueryReader } from "../query/read";
import { dismissKey } from "../recap-meta";
import { createRecordWriter } from "../records/save";
import { createSeasons } from "../seasons";
import { openStorage, type Storage } from "../storage";
import { ALT, memoryLogger, player, record, THEM, ME } from "../testing";
import { recapResponse } from "../../shared/schemas/responses";
import { createPages } from "./pages";
import { createRecap } from "./recap";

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
  dir = mkdtempSync(join(tmpdir(), "grindlog-recap-"));
  storage = openStorage({ dir, logger: memoryLogger() });
  storage.tracker.run("INSERT INTO my_ids (primary_id, name, status, added_at) VALUES (?, 'me', 'confirmed', 1)", ME);
  storage.tracker.run("DELETE FROM seasons");
});
afterEach(() => {
  storage.close();
  rmSync(dir, { recursive: true, force: true });
});

const MIN = 60_000;
const t = (mo: number, d: number, h = 0, mi = 0) => Date.UTC(2026, mo - 1, d, h, mi);
const RANKED = 13;
const DUEL = 1;
const HOOPS = 17; // extra
const PRIVATE = 6;
const OFFLINE = 8;
const UNMAPPED = 999; // hidden

/** `account`: the one picked in the header, asked on every read; null is all accounts. */
function seed(seasons: [number, string][], account: () => string | null = () => null) {
  for (const [id, start] of seasons) storage.tracker.run("INSERT INTO seasons (id, name, start_date) VALUES (?, ?, ?)", id, `S${String(id)}`, start);
  const writer = createRecordWriter({ tracker: storage.tracker, logger: memoryLogger(), now: () => 1 });
  let k = 0;
  /** `count` matches of yours, 6 minutes long, an hour apart from `at`; every third a loss unless `lost` says otherwise; `over` says who played. */
  const play = (count: number, at: number, playlistId = RANKED, lost = (i: number) => i % 3 === 2, over: Parameters<typeof record>[2] = {}) => {
    for (let i = 0; i < count; i++) {
      const start = at + i * 60 * MIN;
      writer.save(record(`G${String(++k)}`, start, over, { endedAt: start + 6 * MIN, playlistId, winnerTeamNum: lost(i) ? 1 : 0 }));
    }
  };
  const watch = (at: number) => {
    writer.save(record(`W${String(++k)}`, at, { players: [player(THEM, 0), player("Epic|x|0", 1)], goals: [], statfeed: [] }, { endedAt: at + 5 * MIN }));
  };
  const real = createQueryReader({ tracker: storage.tracker, logger: memoryLogger(), account });
  // Counts goal reads, so a test can see which paths read them.
  const goalReads: number[] = [];
  const reader = { ...real, readGoals: (guids: readonly string[]) => (goalReads.push(guids.length), real.readGoals(guids)) };
  const logger = memoryLogger();
  const build = (at: number) => {
    const now = () => at;
    const pages = createPages({ reader, logger: memoryLogger(), now });
    return { recap: createRecap({ reader, tracker: storage.tracker, pages, logger, now }), pages };
  };
  const seasonStore = createSeasons({ tracker: storage.tracker, reader, logger: memoryLogger() });
  const lines = (event: string) => logger.lines.filter((l) => l.cat === "recap" && l.event === event).map((l) => l.fields);
  return { play, watch, build, seasonStore, lines, goalReads };
}

/** S1 from 1 Sep, S2 from 1 Oct, S3 from 1 Nov (open-ended). S1's recap opens 4 Oct 04:00, S2's 4 Nov 04:00. */
const THREE: [number, string][] = [
  [1, "2026-09-01"],
  [2, "2026-10-01"],
  [3, "2026-11-01"],
];

describe("the counted set", () => {
  test("private, offline, hidden and spectated stay out, and the totals equal Trends' Classic + Duel + Extra", () => {
    const { play, watch, build } = seed(THREE);
    play(20, t(9, 5, 12));
    play(6, t(9, 10, 12), DUEL);
    play(4, t(9, 12, 12), HOOPS);
    play(3, t(9, 14, 12), PRIVATE);
    play(2, t(9, 15, 12), OFFLINE);
    play(2, t(9, 16, 12), UNMAPPED);
    watch(t(9, 17, 12));
    watch(t(9, 17, 14));
    const { recap, pages } = build(t(10, 10));
    const got = recap.get(1);
    if (got?.state !== "ready") throw new Error(`expected ready, got ${String(got?.state)}`);
    expect(got.counted).toBe(30);
    const trends = [CLASSIC, DUELS, EXTRA_MODES].map((f) => pages.period({ kind: "season", id: 1 }, f, "auto")?.aggregate);
    const total = (pick: (a: NonNullable<(typeof trends)[number]>) => number | null) => trends.reduce((s, a) => s + (a ? (pick(a) ?? 0) : 0), 0);
    expect(got.numbers).toMatchObject({
      matches: total((a) => a.matches),
      wins: total((a) => a.wins),
      losses: total((a) => a.losses),
      goals: total((a) => a.totals.goals),
      assists: total((a) => a.totals.assists),
      saves: total((a) => a.totals.saves),
    });
    expect(got.numbers).toMatchObject({ matches: 30, wins: 21, losses: 9, playedMs: 30 * 6 * MIN, days: 4, mostPlayed: RANKED });
    expect(got.numbers.byPlaylist.map((p) => [p.playlistId, p.matches])).toEqual([
      [RANKED, 20],
      [DUEL, 6],
      [HOOPS, 4],
    ]);
  });

  test("tracking start is your first counted match ever, so a season tracked from mid-way reads partial", () => {
    const { play, build } = seed(THREE);
    play(1, t(9, 20, 12), PRIVATE); // private doesn't start tracking
    play(30, t(10, 15, 12));
    const got = build(t(11, 10)).recap.get(2);
    if (got?.state !== "ready") throw new Error("expected ready");
    expect(got.numbers.coverage).toEqual({ partial: true, weeks: 2, of: 4, from: "2026-10-15" });
  });
});

describe("states", () => {
  test("editing the next season's start moves a match across and changes the count", () => {
    const { play, build, seasonStore } = seed(THREE);
    play(29, t(9, 5, 12));
    play(1, t(9, 30, 20));
    expect(build(t(10, 10)).recap.get(1)?.state).toBe("ready");
    seasonStore.edit(2, { name: "S2", start: "2026-09-30" });
    expect(build(t(10, 10)).recap.get(1)).toMatchObject({ state: "below_floor", counted: 29, floor: 30 });
  });

  test("deleting the next season makes the season open-ended again: running", () => {
    const { play, build, seasonStore } = seed([
      [1, "2026-09-01"],
      [2, "2026-10-01"],
    ]);
    play(30, t(9, 5, 12));
    seasonStore.remove(2);
    expect(build(t(10, 10)).recap.get(1)).toEqual({ state: "running", season: { id: 1, name: "S1" } });
  });

  test("waiting until three days after the next season starts", () => {
    const { play, build } = seed(THREE);
    play(30, t(9, 5, 12));
    expect(build(t(10, 4, 3, 59)).recap.get(1)).toEqual({ state: "waiting", season: { id: 1, name: "S1" }, availableAt: t(10, 4, 4) });
    expect(build(t(10, 4, 4)).recap.get(1)?.state).toBe("ready");
  });

  test("an unknown season is null and logged", () => {
    const { build, lines } = seed(THREE);
    expect(build(t(10, 10)).recap.get(9)).toBeNull();
    expect(lines("unknown_season")).toEqual([{ season: 9, route: "get" }]);
  });
});

describe("the banner's season", () => {
  test("the newest ready recap; a waiting or below-floor newer season is passed over", () => {
    const { play, build, lines, goalReads } = seed(THREE);
    play(30, t(9, 5, 12));
    play(10, t(10, 5, 12));
    // S2 below the floor, S3 running.
    expect(build(t(11, 10)).recap.latest()).toEqual({ banner: { id: 1, name: "S1" } });
    // S2 still waiting.
    play(25, t(10, 20, 12));
    expect(build(t(11, 2)).recap.latest()).toEqual({ banner: { id: 1, name: "S1" } });
    expect(lines("recap_latest").at(-1)).toEqual({
      candidate: 1,
      dismissed: false,
      checked: [
        { season: 3, state: "running" },
        { season: 2, state: "waiting" },
        { season: 1, state: "ready" },
      ],
    });
    // S2 ready now, and it replaces S1 though S1 was never dismissed.
    expect(build(t(11, 10)).recap.latest()).toEqual({ banner: { id: 2, name: "S2" } });
    expect(lines("recap"), "latest builds no recap").toEqual([]);
    expect(goalReads, "latest reads no goals").toEqual([]);
  });

  test("dismissed is gone for good, with no falling back to an older recap", () => {
    const { play, build } = seed(THREE);
    play(30, t(9, 5, 12));
    play(30, t(10, 5, 12));
    const { recap } = build(t(11, 10));
    expect(recap.dismiss(2)).toEqual({ ok: true, latest: { banner: null } });
    expect(recap.latest()).toEqual({ banner: null });
    expect(recap.get(2)).toMatchObject({ state: "ready", dismissed: true });
    expect(recap.get(1)).toMatchObject({ state: "ready", dismissed: false });
  });

  test("no seasons at all is no banner", () => {
    const { build } = seed([]);
    expect(build(t(11, 10)).recap.latest()).toEqual({ banner: null });
  });
});

describe("dismiss", () => {
  const stored = (id: number) => storage.tracker.get<{ value: string }>("SELECT value FROM meta WHERE key = ?", dismissKey(id))?.value ?? null;

  test("writes when it was dismissed, and survives a date edit", () => {
    const { play, build, seasonStore, lines } = seed(THREE);
    play(30, t(9, 5, 12));
    expect(build(t(10, 10)).recap.dismiss(1)).toEqual({ ok: true, latest: { banner: null } });
    expect(stored(1)).toBe(String(t(10, 10)));
    expect(lines("recap_dismissed")).toEqual([{ season: 1 }]);
    seasonStore.edit(2, { name: "S2", start: "2026-10-02" });
    expect(build(t(10, 10)).recap.get(1)).toMatchObject({ state: "ready", dismissed: true });
  });

  test("a running, waiting or below-floor season can't be dismissed ahead", () => {
    const { play, build, lines } = seed(THREE);
    play(30, t(9, 5, 12));
    play(10, t(10, 5, 12));
    expect(build(t(10, 3)).recap.dismiss(1)).toEqual({ ok: false, error: "not_ready", state: "waiting" });
    expect(build(t(11, 10)).recap.dismiss(2)).toEqual({ ok: false, error: "not_ready", state: "below_floor" });
    expect(build(t(11, 10)).recap.dismiss(3)).toEqual({ ok: false, error: "not_ready", state: "running" });
    expect(build(t(11, 10)).recap.dismiss(9)).toEqual({ ok: false, error: "not_found" });
    expect([stored(1), stored(2), stored(3)]).toEqual([null, null, null]);
    expect(lines("dismiss_refused")).toEqual([
      { season: 1, state: "waiting" },
      { season: 2, state: "below_floor" },
      { season: 3, state: "running" },
    ]);
    expect(lines("unknown_season")).toEqual([{ season: 9, route: "dismiss" }]);
  });

  test("deleting a season drops its dismissed row, so a reused id starts fresh", () => {
    const { play, build, seasonStore } = seed(THREE);
    play(30, t(9, 5, 12));
    build(t(10, 10)).recap.dismiss(1);
    seasonStore.remove(1);
    expect(stored(1)).toBeNull();
  });
});

describe("the recap log line", () => {
  test("says the state, the count against the floor, the cards and the rule versions", () => {
    const { play, build, lines } = seed(THREE);
    play(30, t(9, 5, 12));
    storage.tracker.run("UPDATE matches SET ended_at = 0 WHERE guid = 'G1'");
    build(t(10, 10)).recap.get(1);
    build(t(10, 10)).recap.get(3);
    expect(lines("recap")).toEqual([
      {
        season: 1,
        state: "ready",
        counted: 30,
        floor: 30,
        availableAt: t(10, 4, 4),
        clampedDurations: 1,
        cards: {
          kept: ["numbers", "bestNight"],
          gated: [
            { card: "teammates", reason: "below_min", value: 0 },
            { card: "bestNight.bestSession", reason: "below_min", value: 1 },
            { card: "streaks", reason: "below_min", value: 2 },
            { card: "comebacks", reason: "below_min", value: 0 },
            { card: "closeGames", reason: "below_min", value: 0 },
            { card: "newRecords", reason: "no_earlier_recap", value: 0 },
          ],
        },
        clutchSkipped: { season: 0, earlier: null },
        busiestDayClamped: 1,
        earlier: 0,
        records: [],
        claims: [],
        previous: null,
        claimPlaylists: { tested: [], under: 1 },
        accounts: [30],
        rules: {
          season_recap_floor: 1,
          season_recap_wait: 1,
          season_recap_numbers: 1,
          season_recap_teammates: 1,
          season_recap_best_night: 1,
          season_recap_streaks: 1,
          season_recap_comebacks: 1,
          season_recap_close_games: 1,
          season_recap_records: 1,
          season_recap_claims: 1,
          season_range: 1,
          playlist_filters: 6,
          local_day: 1,
          clutch_goal_order: 2,
          clutch_one_goal: 1,
          clutch_playlists: 2,
          streaks: 1,
          session_cut: 1,
          noise_tier: 2,
          stood_out: 3,
        },
      },
      expect.objectContaining({ season: 3, state: "running", counted: 0, availableAt: null, clampedDurations: null, cards: { kept: [], gated: [] }, earlier: null, accounts: [] }),
    ]);
  });
});

describe("several accounts", () => {
  let picked: string | null = null;
  beforeEach(() => {
    picked = null;
    storage.tracker.run("INSERT INTO my_ids (primary_id, name, status, added_at) VALUES (?, 'alt', 'confirmed', 2)", ALT);
  });
  const KAI = "Epic|kai|0";
  const team = (you: string) => ({ players: [player(you, 0), player(KAI, 0), player(THEM, 1)], goals: [], statfeed: [] });
  const none = () => false;

  test("two accounts under the floor alone make one recap together, its cards running across both", () => {
    const { play, build } = seed(THREE, () => picked);
    storage.tracker.run("INSERT INTO friends (primary_id, nickname, added_at) VALUES (?, 'Kai', 1)", KAI);
    const everyOther = (i: number) => i % 2 === 0;
    // 5 Sep from 05:00: ten wins on ME, then ten on ALT with no gap.
    play(10, t(9, 5, 5), RANKED, none, team(ME));
    play(10, t(9, 5, 15), RANKED, none, team(ALT));
    play(10, t(9, 10, 5), RANKED, everyOther, team(ME));
    play(15, t(9, 12, 5), RANKED, everyOther, team(ALT));
    const { recap } = build(t(10, 10));
    const got = recap.get(1);
    if (got?.state !== "ready") throw new Error(`expected ready, got ${String(got?.state)}`);
    // Won: 10 + 10, then 5 of ME's 10 and 7 of ALT's 15.
    expect(got.numbers).toMatchObject({ matches: 45, wins: 32, losses: 13 });
    expect(got.cards.teammates?.top).toMatchObject({ name: "Kai", matches: 45, wins: 32 });
    expect(got.cards.bestNight?.busiestDay).toMatchObject({ day: "2026-09-05", matches: 20 });
    expect(got.cards.streaks?.win).toBe(20);
    expect(recap.latest()).toEqual({ banner: { id: 1, name: "S1" } });
    for (const [id, counted] of [[ME, 20], [ALT, 25]] as const) {
      picked = id;
      expect(recap.get(1)).toMatchObject({ state: "below_floor", counted });
      expect(recap.latest()).toEqual({ banner: null });
    }
  });

  test("the accounts come most played first, one picked gives only it, and a dismiss under one is for all", () => {
    const { play, build, lines } = seed(THREE, () => picked);
    play(35, t(9, 5, 12), RANKED, none, team(ME));
    play(40, t(9, 10, 12), RANKED, none, team(ALT));
    const { recap } = build(t(10, 10));
    const got = recap.get(1);
    expect(got).toMatchObject({ state: "ready", counted: 75, accounts: [ALT, ME] });
    expect(recapResponse.parse(got), "the wire schema keeps the accounts").toEqual(got);
    expect(lines("recap").at(-1)).toMatchObject({ accounts: [40, 35] });
    for (const [id, counted] of [[ME, 35], [ALT, 40]] as const) {
      picked = id;
      expect(recap.get(1)).toMatchObject({ state: "ready", counted, accounts: [id] });
      expect(recap.latest()).toEqual({ banner: { id: 1, name: "S1" } });
    }
    expect(recap.dismiss(1)).toEqual({ ok: true, latest: { banner: null } });
    for (const id of [ME, null]) {
      picked = id;
      expect(recap.latest()).toEqual({ banner: null });
    }
  });
});

describe("the fact cards", () => {
  test("a ready season sends every card, gated ones null", () => {
    const { play, build } = seed(THREE);
    // An hour apart from noon: 16 on 5 Sep (to 04:00), 14 on the 6th; every third a loss.
    play(30, t(9, 5, 12));
    const got = build(t(10, 10)).recap.get(1);
    if (got?.state !== "ready") throw new Error(`expected ready, got ${String(got?.state)}`);
    expect(got.cards).toMatchObject({
      teammates: null,
      bestNight: { busiestDay: { day: "2026-09-05", matches: 16 }, bestSession: null },
      streaks: null,
      comebacks: null,
      closeGames: null,
      newRecords: null,
    });
  });

  test("a previous season with a recap gives a record; private matches before the season aren't earlier data", () => {
    const { play, build, lines } = seed(THREE);
    play(30, t(9, 5, 12));
    play(5, t(9, 20, 12), PRIVATE);
    play(20, t(10, 5, 5));
    play(20, t(10, 8, 5));
    const got = build(t(11, 10)).recap.get(2);
    if (got?.state !== "ready") throw new Error(`expected ready, got ${String(got?.state)}`);
    const s1 = { id: 1, name: "S1" };
    // S1's best win run is 2 (W W L); S2's first block ends on a win and the second opens W W: a run of 4.
    expect(got.cards.newRecords).toEqual([
      { kind: "busiest_day", value: 20, at: t(10, 5, 5), was: { value: 16, at: t(9, 5, 12), season: s1 } },
      { kind: "win_run", value: 4, at: t(10, 8, 6), was: { value: 2, at: t(9, 5, 13), season: s1 } },
    ]);
    expect(lines("recap").at(-1)).toMatchObject({
      earlier: 30,
      records: [
        { kind: "busiest_day", value: 20, was: 16, season: 1 },
        { kind: "win_run", value: 4, was: 2, season: 1 },
      ],
    });
  });

  test("an earlier season under the recap floor, counting only counted matches, sets no record", () => {
    const { play, build } = seed(THREE);
    play(29, t(9, 5, 12));
    play(5, t(9, 20, 12), PRIVATE);
    play(30, t(10, 5, 5));
    const got = build(t(11, 10)).recap.get(2);
    if (got?.state !== "ready") throw new Error(`expected ready, got ${String(got?.state)}`);
    expect(got.cards.newRecords).toBeNull();
  });
});

describe("claim lines", () => {
  /** Every third a win: 20 of 60. */
  const mostlyLost = (i: number) => i % 3 !== 2;

  test("this season against the season directly before by start order, not by id; full coverage isn't sent", () => {
    // Ids out of start order: S2 starts first, so S1's season before is S2.
    const { play, build, lines } = seed([
      [2, "2026-09-01"],
      [1, "2026-10-01"],
      [3, "2026-11-01"],
    ]);
    play(60, t(9, 5, 12), RANKED, mostlyLost);
    play(60, t(10, 5, 12));
    const got = build(t(11, 10)).recap.get(1);
    if (got?.state !== "ready") throw new Error(`expected ready, got ${String(got?.state)}`);
    expect(got.claims).toEqual([
      { kind: "previous_season", card: "numbers", playlistId: RANKED, a: { k: 40, n: 60 }, b: { k: 20, n: 60 }, previous: { season: { id: 2, name: "S2" }, coverage: null } },
    ]);
    expect(recapResponse.parse(got), "the wire schema keeps the claim whole").toEqual(got);
    const log = lines("recap").at(-1);
    expect(log).toMatchObject({
      previous: { season: { id: 2, name: "S2" }, decided: { [RANKED]: 60 }, coverage: { partial: false } },
      claimPlaylists: { tested: [RANKED], under: 0 },
    });
    expect(log?.claims).toEqual([
      { kind: "teammates", playlistId: RANKED, a: { k: 0, n: 0 }, b: { k: 40, n: 60 }, z: null, kept: false, reason: "group_min" },
      { kind: "overtime", playlistId: RANKED, a: { k: 0, n: 0 }, b: { k: 40, n: 60 }, z: null, kept: false, reason: "group_min" },
      // The fixture's matches each have one goal a side, none late.
      { kind: "late_goals", playlistId: RANKED, a: { k: 0, n: 0 }, b: { k: 60, n: 120 }, z: null, kept: false, reason: "group_min" },
      { kind: "previous_season", playlistId: RANKED, a: { k: 40, n: 60 }, b: { k: 20, n: 60 }, z: expect.closeTo(3.65, 2) as number, kept: true, reason: null },
    ]);
  });

  test("a season before tracked from part-way is a fair baseline, sent with its coverage", () => {
    const { play, build } = seed(THREE);
    play(60, t(9, 20, 12), RANKED, mostlyLost);
    play(60, t(10, 5, 12));
    const got = build(t(11, 10)).recap.get(2);
    if (got?.state !== "ready") throw new Error("expected ready");
    expect(got.claims[0]).toMatchObject({ kind: "previous_season", previous: { season: { id: 1, name: "S1" }, coverage: { partial: true, weeks: 2, of: 4, from: "2026-09-20" } } });
    expect(recapResponse.parse(got)).toEqual(got);
  });

  test("a season before with no matches gives no previous-season test; the season's goals are read once", () => {
    const empty = seed(THREE);
    empty.play(60, t(10, 5, 12));
    const got = empty.build(t(11, 10)).recap.get(2);
    if (got?.state !== "ready") throw new Error("expected ready");
    expect(got.claims).toEqual([]);
    expect(empty.lines("recap").at(-1)?.previous).toMatchObject({ season: { id: 1 }, decided: {}, coverage: { partial: true, weeks: 0 } });
    expect(empty.goalReads).toEqual([60]);
  });

  test("59 decided in the playlist the season before: no previous-season test", () => {
    const { play, build, lines } = seed(THREE);
    play(59, t(9, 5, 12), RANKED, mostlyLost);
    play(60, t(10, 5, 12));
    build(t(11, 10)).recap.get(2);
    const claims = lines("recap").at(-1)?.claims as { kind: string }[];
    expect(claims.map((c) => c.kind)).toEqual(["teammates", "overtime", "late_goals"]);
  });

  test("the first season has no season before", () => {
    const { play, build, lines } = seed(THREE);
    play(60, t(9, 5, 12));
    build(t(10, 10)).recap.get(1);
    expect(lines("recap").at(-1)).toMatchObject({ previous: null });
  });
});
