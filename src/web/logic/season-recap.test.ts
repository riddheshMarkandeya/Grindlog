import { describe, expect, test } from "vitest";
import type { RecapResponse } from "../../shared/schemas/responses";
import { countAt, kickerWords, recapBeats, seasonSpan, slideDir, stepTo, WALL_CHAR_EM, WALL_LINE_HEIGHT, WALL_TEXT, wallName, wallSize, type Beat, type Seg } from "./season-recap";

type Ready = Extract<RecapResponse, { state: "ready" }>;

// Playlist ids: 11 Ranked Doubles, 13 Ranked Standard, 2 Doubles (named via playlistInfo).
const ready = (over: Partial<Ready> = {}, cards: Partial<Ready["cards"]> = {}): Ready => ({
  state: "ready",
  season: { id: 24, name: "S24" },
  availableAt: 0,
  counted: 433,
  dismissed: false,
  numbers: {
    matches: 433,
    wins: 205,
    losses: 222,
    noResult: 6,
    goals: 612,
    assists: 301,
    saves: 950,
    playedMs: 182 * 3_600_000,
    days: 58,
    mostPlayed: 11,
    byPlaylist: [
      { playlistId: 11, matches: 250, wins: 120, losses: 128 },
      { playlistId: 13, matches: 120, wins: 60, losses: 58 },
      { playlistId: 2, matches: 50, wins: 20, losses: 28 },
      { playlistId: 10, matches: 13, wins: 5, losses: 8 },
    ],
    coverage: { partial: false, weeks: 13, of: 13 },
  },
  cards: {
    teammates: null,
    bestNight: null,
    streaks: null,
    comebacks: null,
    closeGames: null,
    newRecords: null,
    ...cards,
  },
  claims: [],
  accounts: [],
  ...over,
});

const ids = (bs: readonly Beat[]) => bs.map((b) => b.id);
/** A Seg list as plain text, a result chip as "W–L". */
const text = (segs: readonly Seg[]) => segs.map((s) => (typeof s === "string" ? s : `${String(s.result.w)}–${String(s.result.l)}`)).join("");
const beat = (r: Ready, id: Beat["id"], opts = {}) => {
  const b = recapBeats(r, opts).find((x) => x.id === id);
  if (!b) throw new Error(`no ${id} beat`);
  return b;
};

describe("recapBeats order and gating", () => {
  test("a thin recap is the title, Season in numbers and the summary", () => {
    expect(ids(recapBeats(ready()))).toEqual(["intro", "numbers", "summary"]);
  });

  test("every card in the fixed order when none is gated", () => {
    const r = ready({}, {
      teammates: { top: { id: "a", name: "Kai", matches: 254, wins: 130, losses: 120 }, others: [], solo: { matches: 100, of: 433 } },
      bestNight: { busiestDay: { day: "2026-11-15", matches: 46, wins: 25, losses: 21, playedMs: 5 * 3_600_000, goals: 70 }, bestSession: null },
      streaks: { win: 8, winEndedAt: Date.UTC(2026, 10, 2, 12), loss: 6 },
      comebacks: { n: 14, of: 134, leadsHeld: null, biggest: { startedAt: 0, by: 4, at: "0–4", score: "5–4" } },
      closeGames: { matches: 154, wins: 70, losses: 84, overtime: { wins: 20, losses: 35 } },
      newRecords: [{ kind: "win_run", value: 8, at: 0, was: { value: 6, at: 0, season: { id: 23, name: "S23" } } }],
    });
    expect(ids(recapBeats(r))).toEqual(["intro", "numbers", "teammates", "bestNight", "streaks", "comebacks", "closeGames", "newRecords", "summary"]);
  });

  test("each card has its own recap hue", () => {
    const hues = recapBeats(ready()).map((b) => b.hue);
    expect(hues).toEqual(["--recap-intro", "--recap-numbers", "--recap-intro"]);
  });
});

describe("title card", () => {
  test("a fully tracked season", () => {
    const b = beat(ready(), "intro");
    expect([b.kicker, b.hero, text(b.after)]).toEqual(["S24 is over", "S24", "Covers all 13 weeks."]);
    expect(b.facts.map((f) => [f.label, text(f.value)])).toEqual([["Played on", "58 days"]]);
  });

  test("a partly tracked season names its first day", () => {
    const r = ready();
    r.numbers.coverage = { partial: true, weeks: 8, of: 13, from: "2026-10-19" };
    expect(text(beat(r, "intro", { locale: "en-GB" }).after)).toBe("Covers 8 of 13 weeks, from 19 Oct.");
  });
});

describe("stepTo", () => {
  test("next and back move one, within the cards", () => {
    expect(stepTo(0, "next", 5)).toEqual({ index: 1 });
    expect(stepTo(3, "back", 5)).toEqual({ index: 2 });
    expect(stepTo(0, "back", 5)).toEqual({ index: 0 });
  });

  test("next on the last card is Done", () => {
    expect(stepTo(4, "next", 5)).toEqual({ index: 4, done: true });
  });

  test("an index past a shrunk recap is clamped to its new last card", () => {
    expect(stepTo(7, "stay", 3)).toEqual({ index: 2 });
    expect(stepTo(7, "next", 3)).toEqual({ index: 2, done: true });
    expect(stepTo(7, "back", 3)).toEqual({ index: 1 });
  });
});

type Claim = Ready["claims"][number];
const prev = (playlistId: number, a: [number, number], b: [number, number], coverage: { weeks: number; of: number } | null = null): Claim => ({
  kind: "previous_season",
  card: "numbers",
  playlistId,
  a: { k: a[0], n: a[1] },
  b: { k: b[0], n: b[1] },
  previous: { season: { id: 23, name: "S23" }, coverage: coverage && { partial: true, ...coverage, from: "2026-07-01" } },
});
const bars = (r: Ready) => {
  const x = beat(r, "numbers").extra;
  if (x?.kind !== "bars") throw new Error("no bars");
  return x;
};

describe("Season in numbers", () => {
  test("matches as the hero, the record, the win share of decided matches and the hours", () => {
    const b = beat(ready(), "numbers");
    expect([b.kicker, b.hero, b.heroValue, b.unit]).toEqual(["You played", "433", 433, "matches"]);
    // 205 / 427 decided = 48.0%.
    expect(text(b.after)).toBe("205–222 · 48% won · 182 hours · 6 without a result");
    expect(b.facts.map((f) => [f.label, text(f.value)])).toEqual([["Goals", "612"], ["Assists", "301"], ["Saves", "950"]]);
  });

  test("no 'without a result' part when every match has one", () => {
    const r = ready();
    r.numbers.noResult = 0;
    expect(text(beat(r, "numbers").after)).toBe("205–222 · 48% won · 182 hours");
  });

  test("rows by matches with at least MIN_N decided, up to 4, the rest folded into a set-apart tail", () => {
    const r = ready();
    r.numbers.byPlaylist = [
      { playlistId: 11, matches: 200, wins: 100, losses: 98 },
      { playlistId: 13, matches: 100, wins: 50, losses: 50 },
      { playlistId: 2, matches: 50, wins: 25, losses: 25 },
      { playlistId: 10, matches: 30, wins: 15, losses: 15 },
      { playlistId: 1, matches: 20, wins: 10, losses: 10 },
      { playlistId: 3, matches: 9, wins: 4, losses: 5 },
      { playlistId: null, matches: 3, wins: 1, losses: 1 },
    ];
    const x = bars(r);
    expect(x.rows.map((row) => [row.name, row.record, row.pct])).toEqual([
      ["Ranked Doubles", { w: 100, l: 98 }, "51%"],
      ["Ranked Standard", { w: 50, l: 50 }, "50%"],
      ["Doubles", { w: 25, l: 25 }, "50%"],
      ["Ranked Duel", { w: 15, l: 15 }, "50%"],
    ]);
    expect(x.tail).toEqual({ label: "3 other playlists", matches: "32 matches" });
  });

  test("a playlist under MIN_N decided matches is folded even with room left; one folded reads singular", () => {
    const r = ready();
    r.numbers.byPlaylist = [
      { playlistId: 11, matches: 200, wins: 100, losses: 98 },
      { playlistId: 13, matches: 12, wins: 4, losses: 5 },
    ];
    const x = bars(r);
    expect(x.rows.map((row) => row.name)).toEqual(["Ranked Doubles"]);
    expect(x.tail).toEqual({ label: "1 other playlist", matches: "12 matches" });
  });

  test("no tail when every playlist has a row", () => {
    const r = ready();
    r.numbers.byPlaylist = [{ playlistId: 11, matches: 200, wins: 100, losses: 98 }];
    expect(bars(r).tail).toBeNull();
  });

  test("playlists a claim names come first, even when five reach 60 decided", () => {
    const r = ready();
    r.numbers.byPlaylist = [
      { playlistId: 11, matches: 200, wins: 100, losses: 98 },
      { playlistId: 13, matches: 150, wins: 75, losses: 75 },
      { playlistId: 2, matches: 120, wins: 60, losses: 60 },
      { playlistId: 10, matches: 100, wins: 50, losses: 50 },
      { playlistId: 1, matches: 80, wins: 50, losses: 30 },
    ];
    r.claims = [prev(1, [50, 80], [20, 70])];
    const x = bars(r);
    expect(x.rows.map((row) => row.name)).toEqual(["Ranked Doubles", "Ranked Standard", "Doubles", "Duel"]);
    expect(x.rows[3]?.notes).toEqual(["Won 63% of 80, up from 29% of 70 in S23."]);
    expect(x.tail).toEqual({ label: "1 other playlist", matches: "100 matches" });
  });
});

describe("claim lines", () => {
  test("previous season: numbers first, the coverage note once over several partial lines", () => {
    const r = ready();
    r.claims = [prev(11, [150, 248], [100, 230], { weeks: 8, of: 12 }), prev(13, [80, 118], [50, 120], { weeks: 8, of: 12 })];
    expect(bars(r).rows.map((row) => row.notes)).toEqual([
      ["Won 60% of 248, up from 43% of 230 in S23 (S23 tracked 8 of 12 weeks)."],
      ["Won 68% of 118, up from 42% of 120 in S23."],
      [],
      [],
    ]);
  });

  test("ranked split sits under the better bar and names the other playlist", () => {
    const r = ready();
    r.claims = [{ kind: "ranked_split", card: "numbers", playlistId: 13, otherPlaylistId: 11, a: { k: 75, n: 118 }, b: { k: 110, n: 248 } }];
    expect(bars(r).rows.map((row) => row.notes)).toEqual([[], ["Won 64% of 118, more than 44% of 248 in Ranked Doubles."], [], []]);
  });

  test("a claim whose shares round to the same percent still reads as worded", () => {
    const r = ready();
    r.claims = [{ kind: "ranked_split", card: "numbers", playlistId: 13, otherPlaylistId: 11, a: { k: 101, n: 200 }, b: { k: 100, n: 200 } }];
    expect(bars(r).rows[1]?.notes).toEqual(["Won 51% of 200, more than 50% of 200 in Ranked Doubles."]);
  });

  test("teammates, overtime and late goals go under their own cards, named by playlist", () => {
    const r = ready({}, {
      teammates: { top: { id: "a", name: "Kai", matches: 254, wins: 130, losses: 120 }, others: [], solo: { matches: 100, of: 433 } },
      closeGames: { matches: 154, wins: 70, losses: 84, overtime: { wins: 20, losses: 35 } },
    });
    r.claims = [
      { kind: "teammates", card: "teammates", playlistId: 11, a: { k: 90, n: 150 }, b: { k: 30, n: 98 } },
      { kind: "overtime", card: "closeGames", playlistId: 11, a: { k: 30, n: 45 }, b: { k: 90, n: 203 } },
      { kind: "late_goals", card: "closeGames", playlistId: 13, a: { k: 40, n: 60 }, b: { k: 300, n: 650 } },
    ];
    expect(beat(r, "teammates").claims).toEqual(["Ranked Doubles: won 60% of 150 with a friend, against 31% of 98 solo."]);
    expect(beat(r, "closeGames").claims).toEqual([
      "Ranked Doubles: won 67% of 45 in overtime, against 44% of 203 otherwise.",
      "Ranked Standard: your team scored 67% of the 60 goals in the last 30 seconds, against 46% of 650 at other times.",
    ]);
    expect(bars(r).rows.every((row) => row.notes.length === 0)).toBe(true);
  });
});

const mate = (name: string, matches: number, wins: number, losses: number) => ({ id: name, name, matches, wins, losses });
const facts = (b: Beat) => b.facts.map((f) => [f.label, text(f.value)]);
// Local times either side of the 04:00 day cutoff: 03:59 on Tue 3 Nov still counts as Mon 2 Nov.
const before4 = new Date(2026, 10, 3, 3, 59).getTime();
const at4 = new Date(2026, 10, 3, 4, 0).getTime();
const gb = { locale: "en-GB", clock: "24h" as const };

describe("fact cards", () => {
  test("Teammates: the top friend, up to 4 others, how many more, and solo", () => {
    const r = ready({}, {
      teammates: {
        top: mate("Kai", 254, 130, 120),
        others: [mate("Ana", 80, 40, 38), mate("Bo", 60, 30, 30), mate("Cy", 40, 20, 19), mate("Di", 30, 15, 15), mate("Ed", 20, 10, 10), mate("Fi", 12, 6, 6)],
        solo: { matches: 100, of: 433 },
      },
    });
    const b = beat(r, "teammates", gb);
    expect([b.kicker, b.hero, b.unit, text(b.after)]).toEqual(["Your most-played teammate", "254", "matches together", "130–120 with Kai"]);
    expect(facts(b)).toEqual([["Ana", "80 · 40–38"], ["Bo", "60 · 30–30"], ["Cy", "40 · 20–19"], ["Di", "30 · 15–15"], ["Solo", "100 of 433"]]);
    expect(b.note).toBe("and 2 more friends");
  });

  test("Teammates: one more friend reads singular; none, no note", () => {
    const t = (others: ReturnType<typeof mate>[]) => beat(ready({}, { teammates: { top: mate("Kai", 254, 130, 120), others, solo: { matches: 1, of: 433 } } }), "teammates").note;
    expect(t([mate("A", 5, 1, 1), mate("B", 5, 1, 1), mate("C", 5, 1, 1), mate("D", 5, 1, 1), mate("E", 5, 1, 1)])).toBe("and 1 more friend");
    expect(t([mate("A", 5, 1, 1)])).toBeUndefined();
  });

  test("Best night: the busiest day and, when there is one, the best session", () => {
    const busiestDay = { day: "2026-11-15", matches: 46, wins: 25, losses: 21, playedMs: 5 * 3_600_000 + 12 * 60_000, goals: 70 };
    const b = beat(ready({}, { bestNight: { busiestDay, bestSession: { startedAt: before4, matches: 12, wins: 10, losses: 2 } } }), "bestNight", gb);
    expect([b.kicker, b.hero, b.unit, text(b.after)]).toEqual(["Your busiest day, Sun 15 Nov", "46", "matches in one day", "25–21 · 5 h 12 min · 70 goals"]);
    expect(facts(b)).toEqual([["Best session", "12 matches from Mon 2 Nov 03:59, 10–2"]]);
    expect(beat(ready({}, { bestNight: { busiestDay, bestSession: null } }), "bestNight", gb).facts).toEqual([]);
  });

  test("Streaks: the win run, its end day by the 04:00 cutoff, capped blocks and the losing run as a note", () => {
    const s = (win: number, winEndedAt: number) => beat(ready({}, { streaks: { win, winEndedAt, loss: 6 } }), "streaks", gb);
    const b = s(8, before4);
    expect([b.kicker, b.hero, b.unit, text(b.after), b.note]).toEqual(["Your best run", "8", "wins in a row", "Ended Mon 2 Nov", "Longest losing run: 6"]);
    expect(b.extra).toEqual({ kind: "streak", blocks: 8, more: 0 });
    expect(text(s(8, at4).after)).toBe("Ended Tue 3 Nov");
    expect(s(23, at4).extra).toEqual({ kind: "streak", blocks: 20, more: 3 });
  });

  test("Comebacks: the count, the trailed matches, leads held and the biggest with its score", () => {
    const comebacks = { n: 14, of: 134, leadsHeld: { n: 123, of: 143 }, biggest: { startedAt: before4, by: 4, at: "0–4", score: "5–4" } };
    const b = beat(ready({}, { comebacks }), "comebacks", gb);
    expect([b.kicker, b.hero, b.unit, text(b.after)]).toEqual(["Down 2 or more, then won", "14", "comebacks", "from 134 matches where you trailed by 2 or more goals"]);
    expect(facts(b)).toEqual([["2+ goal leads held", "123 of 143"]]);
    expect(b.extra).toEqual({ kind: "comeback", title: "Biggest comeback: 4 goals down", score: "0–4 → 5–4", day: "Mon 2 Nov" });
    expect(beat(ready({}, { comebacks: { ...comebacks, leadsHeld: null } }), "comebacks").facts).toEqual([]);
  });

  test("Close games: the record, and overtime only when one went there", () => {
    const c = (ot: { wins: number; losses: number }) => beat(ready({}, { closeGames: { matches: 154, wins: 70, losses: 84, overtime: ot } }), "closeGames");
    const b = c({ wins: 20, losses: 35 });
    expect([b.kicker, b.hero, b.unit, text(b.after)]).toEqual(["Decided by one goal", "154", "matches", "70–84"]);
    expect(facts(b)).toEqual([["Went to overtime", "55 · 20–35"]]);
    expect(c({ wins: 0, losses: 0 }).facts).toEqual([]);
  });

  test("New records: a board, 'new record' singular, and the season left out when unknown", () => {
    const r = ready({}, {
      newRecords: [
        { kind: "busiest_day", value: 46, at: before4, was: { value: 31, at: at4, season: { id: 23, name: "S23" } } },
        { kind: "win_run", value: 8, at: 0, was: { value: 6, at: 0, season: { id: 22, name: "S22" } } },
        { kind: "comeback", value: 4, at: at4, was: { value: 3, at: 0, season: null } },
      ],
    });
    const b = beat(r, "newRecords", gb);
    expect([b.kicker, b.hero, b.unit]).toEqual(["Beat every earlier tracked season", "3", "new records"]);
    expect(b.extra).toEqual({
      kind: "records",
      rows: [
        { value: "46", what: "matches in one day, Mon 2 Nov", was: "was 31, Tue 3 Nov (S23)" },
        { value: "8", what: "wins in a row", was: "was 6 (S22)" },
        { value: "4", what: "goals down, then won, Tue 3 Nov", was: "was 3 down" },
      ],
    });
    const one = ready({}, { newRecords: [{ kind: "win_run", value: 8, at: 0, was: { value: 6, at: 0, season: null } }] });
    expect(beat(one, "newRecords").unit).toBe("new record");
  });
});

const wall = (r: Ready, opts = {}) => {
  const x = beat(r, "summary", opts).extra;
  if (x?.kind !== "wall") throw new Error("no wall");
  return x;
};

describe("Type wall", () => {
  test("a thin recap's wall: matches, MATCHES, wins; filled and outlined in turn", () => {
    const w = wall(ready());
    expect(w.lines.map((l) => [l.text, l.outlined])).toEqual([["433", false], ["MATCHES", true], ["205 WINS", false]]);
  });

  test("each shown card adds its line, in order; a gated one doesn't", () => {
    const r = ready({}, {
      teammates: { top: mate("Kai", 254, 130, 120), others: [], solo: { matches: 1, of: 433 } },
      bestNight: { busiestDay: { day: "2026-11-15", matches: 46, wins: 25, losses: 21, playedMs: 1, goals: 70 }, bestSession: null },
      comebacks: { n: 1, of: 20, leadsHeld: null, biggest: { startedAt: 0, by: 2, at: "0–2", score: "3–2" } },
    });
    expect(wall(r).lines.map((l) => l.text)).toEqual(["433", "MATCHES", "205 WINS", "46 IN ONE NIGHT", "1 COMEBACK", "254 WITH KAI"]);
    r.cards.streaks = { win: 8, winEndedAt: 0, loss: 2 };
    expect(wall(r).lines.map((l) => l.text)).toContain("8 STRAIGHT WINS");
  });

  test("hiding friends' names changes only the wall's teammates line", () => {
    const r = ready({}, { teammates: { top: mate("Kai", 254, 130, 120), others: [], solo: { matches: 1, of: 433 } } });
    expect(wall(r).lines.at(-1)?.text).toBe("254 WITH KAI");
    const hidden = wall(r, { hideFriends: true });
    expect(hidden.lines.map((l) => l.text)).toEqual(["433", "MATCHES", "205 WINS", "254 WITH A FRIEND"]);
    expect(JSON.stringify(hidden)).not.toMatch(/kai/i);
    expect(hidden.sizes).toEqual(wallSize(["433", "MATCHES", "205 WINS", "254 WITH A FRIEND"]));
    expect(beat(r, "teammates", { hideFriends: true })).toEqual(beat(r, "teammates"));
  });

  test("no teammates card, no friend line, hidden or not", () => {
    for (const hideFriends of [false, true]) {
      expect(wall(ready(), { hideFriends }).lines.map((l) => l.text)).toEqual(["433", "MATCHES", "205 WINS"]);
    }
  });

  test("the header: your name, the season and its days", () => {
    const w = wall(ready(), { locale: "en-GB", name: "Riddle", span: { from: "2026-10-01", last: "2026-12-13" } });
    expect([w.name, w.head]).toEqual(["Riddle", "S24 · 1 Oct – 13 Dec 2026"]);
    const across = wall(ready(), { locale: "en-GB", name: null, span: { from: "2026-12-14", last: "2027-03-01" } });
    expect([across.name, across.head]).toEqual([null, "S24 · 14 Dec 2026 – 1 Mar 2027"]);
    expect(wall(ready(), { name: null, span: null }).head).toBe("S24");
  });

  test("the name is the most played account's, passing over ids not confirmed or not named, else the first confirmed one with a name", () => {
    const id = (primaryId: string, name: string | null, status: "confirmed" | "pending" | "rejected") => ({ primaryId, name, platform: "steam", status });
    const ids = [id("p|1", "Old", "rejected"), id("p|2", null, "confirmed"), id("p|3", "Main", "confirmed"), id("p|4", "Alt", "confirmed")];
    expect(wallName(ids, ["p|4", "p|3"])).toBe("Alt");
    expect(wallName(ids, ["p|3", "p|4"])).toBe("Main");
    expect(wallName([...ids, id("p|5", "Pend", "pending")], ["p|5", "p|1", "p|2", "p|4", "p|3"])).toBe("Alt");
    expect(wallName(ids, ["p|1"])).toBe("Main");
    expect(wallName(ids, [])).toBe("Main");
    expect(wallName([id("p|1", "Pend", "pending")], ["p|1"])).toBeNull();
  });
});

describe("wallSize", () => {
  const height = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0) * WALL_LINE_HEIGHT;
  const lines = (n: number) => ["433", "MATCHES", "205 WINS", "46 IN ONE NIGHT", "8 STRAIGHT WINS", "14 COMEBACKS", "254 WITH KAI"].slice(0, n);

  test("every wall fits the card's height and each line its width", () => {
    for (let n = 3; n <= 7; n++) {
      const sizes = wallSize(lines(n));
      expect(height(sizes)).toBeLessThanOrEqual(WALL_TEXT.height);
      lines(n).forEach((l, i) => { expect(l.length * WALL_CHAR_EM * (sizes[i] ?? 0)).toBeLessThanOrEqual(WALL_TEXT.width); });
    }
  });

  test("a thin wall's lines are bigger, so it fills the card", () => {
    const thin = wallSize(lines(3));
    const full = wallSize(lines(7));
    expect(thin[1]).toBeGreaterThan(full[1] ?? 0);
    expect(thin[0]).toBeGreaterThan(thin[1] ?? 0);
  });

  test("a long name shrinks only its own line", () => {
    const sizes = wallSize([...lines(6), "254 WITH SOMEONE WITH A LONG NAME"]);
    expect(sizes[6]).toBeLessThan(sizes[5] ?? 0);
  });
});

describe("seasonSpan", () => {
  const seasons = [
    { id: 25, name: "S25", startDate: "2026-12-14" },
    { id: 23, name: "S23", startDate: "2026-06-01" },
    { id: 24, name: "S24", startDate: "2026-09-08" },
  ];
  test("from its start to the day before the next season's", () => {
    expect(seasonSpan(seasons, 24)).toEqual({ from: "2026-09-08", last: "2026-12-13" });
    expect(seasonSpan(seasons, 23)).toEqual({ from: "2026-06-01", last: "2026-09-07" });
  });
  test("null for the newest season (no end yet) or one not in the table", () => {
    expect(seasonSpan(seasons, 25)).toBeNull();
    expect(seasonSpan(seasons, 99)).toBeNull();
  });
});

describe("motion helpers", () => {
  test("countAt eases out from 0 to exactly the value, clamped, never over it", () => {
    expect(countAt(433, 0)).toBe(0);
    expect(countAt(433, 1)).toBe(433);
    expect(countAt(433, -0.5)).toBe(0);
    expect(countAt(433, 2)).toBe(433);
    // 1 − 0.5^4 = 0.9375: ease-out quartic is most of the way there by half time.
    expect(countAt(400, 0.5)).toBe(375);
    expect(countAt(0, 0.5)).toBe(0);
    for (let p = 0; p <= 1; p += 0.05) expect(countAt(7, p)).toBeLessThanOrEqual(7);
  });

  test("slideDir is the step's sign, null when the card doesn't change", () => {
    expect(slideDir(2, 3)).toBe("next");
    expect(slideDir(3, 2)).toBe("back");
    expect(slideDir(0, 5)).toBe("next");
    expect(slideDir(4, 4)).toBeNull();
  });

  test("kickerWords splits on spaces and drops empty parts", () => {
    expect(kickerWords("Your best run")).toEqual(["Your", "best", "run"]);
    expect(kickerWords(" You  played ")).toEqual(["You", "played"]);
    expect(kickerWords("")).toEqual([]);
  });
});
