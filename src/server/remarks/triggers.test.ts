import { describe, expect, test } from "vitest";
import { aggregate, type Aggregate, type MyMatch, type MyRow } from "../../shared/aggregate";
import { TRIGGERS, type TriggerId } from "./copy";
import { demoZs, moodOf, triggersFor, type SessionFacts } from "./triggers";
import type { Demo } from "../../shared/demos";

const ME = "Epic|me|0";
const HOUR = 3_600_000;
const at = (h: number, m = 0) => new Date(2026, 9, 27, h, m).getTime();

const me = (over: Partial<MyRow> = {}): MyRow => ({
  playerKey: ME,
  teamNum: 0,
  score: 300,
  goals: 1,
  shots: 2,
  assists: 0,
  saves: 1,
  demos: 0,
  demosTaken: 0,
  touches: 20,
  hardestShotKmh: 100,
  woodworkHits: 0,
  aerialTouches: 0,
  carMs: 300_000,
  boostAvg: 40,
  supersonicMs: 0,
  emptyBoostMs: 0,
  ...over,
});

let seq = 0;
/** A 2-1 win for team 0 (you), with nothing remarkable in it. */
const match = (over: Partial<MyMatch> = {}, row: Partial<MyRow> = {}): MyMatch => {
  seq += 1;
  return {
    guid: `G${String(seq)}`,
    startedAt: at(20) + seq * 600_000,
    endedAt: at(20) + seq * 600_000 + 300_000,
    playlistId: 11,
    arena: null,
    endKind: "completed",
    closedVia: "destroyed",
    overtime: false,
    scoreTeam0: 2,
    scoreTeam1: 1,
    winnerTeamNum: 0,
    mvpKey: null,
    flags: [],
    friends: [],
    me: me(row),
    result: "win",
    goals: [],
    statfeed: {},
    ...over,
  };
};
const loss = (over: Partial<MyMatch> = {}, row: Partial<MyRow> = {}) => match({ result: "loss", winnerTeamNum: 1, scoreTeam0: 1, scoreTeam1: 2, ...over }, row);

/** A 1-hour evening session ending at 21:00 over these matches. */
const SAM = "Epic|sam|0";
const ALEX = "Epic|alex|0";
const SAMMY = { id: SAM, name: "Sammy" };
const ALEXA = { id: ALEX, name: "Alexa" };
/** A 1-hour evening session ending at 21:00 over these matches; a friend is present unless said otherwise, so soloqueue stays out of the way. */
const facts = (matches: MyMatch[], { baseline, ...over }: Partial<SessionFacts> & { baseline?: Aggregate } = {}): SessionFacts => ({
  startedAt: at(20),
  endedAt: at(21),
  matches,
  aggregate: aggregate(matches),
  comparison: baseline ? [{ group: "2v2", session: aggregate(matches), baseline }] : [],
  friendsPresent: [SAMMY],
  teammate: "anyone",
  goals: [],
  demos: [],
  ...over,
});
const fired = (f: SessionFacts) => triggersFor(f).map((t) => t.id);
const firedOne = (f: SessionFacts, id: TriggerId) => triggersFor(f).find((t) => t.id === id);

const wl = (w: number, l: number): MyMatch[] => [...Array.from({ length: w }, () => match()), ...Array.from({ length: l }, () => loss())];
const group = (session: readonly MyMatch[], before: readonly MyMatch[], name = "2v2") => ({ group: name, session: aggregate(session), baseline: aggregate(before) });
/** The mood with everything in one compare group. */
const mood = (session: readonly MyMatch[], before: readonly MyMatch[]) => moodOf(aggregate(session), [group(session, before)]);

describe("moodOf", () => {
  const even = wl(500, 500);
  test("under 4 decided matches is the short set, unjudged", () => {
    expect(mood(wl(3, 0), even)).toEqual({ band: "short", z: null, n: 3 });
  });

  test("4 matches with one undecided is still short: z counts decided matches", () => {
    const ms = [match(), match(), match(), match({ result: null, winnerTeamNum: null })];
    expect(mood(ms, even).band).toBe("short");
  });

  // Two-proportion z against 500–500; 100 decided matches step it about 0.19 per win.
  test.each([
    [55, 0.95, "usual"],
    [56, 1.14, "good"],
    [63, 2.48, "good"],
    [64, 2.67, "great"],
    [45, -0.95, "usual"],
    [44, -1.14, "rough"],
    [37, -2.48, "rough"],
    [36, -2.67, "disaster"],
  ] as const)("%i of 100 is z %f: %s", (w, z, band) => {
    const m = mood(wl(w, 100 - w), even);
    expect(m.band).toBe(band);
    expect(m.z).toBeCloseTo(z, 2);
    expect(m.n).toBe(100);
  });

  test("every band is open from 4 matches: 4–0 against a 20% baseline is great (z ≈ 3.72)", () => {
    const m = mood(wl(4, 0), wl(20, 80));
    expect(m.band).toBe("great");
    expect(m.z).toBeCloseTo(3.72, 2);
  });

  test("a baseline under 10 decided matches is the fresh set (too little history), not short; 10 compares", () => {
    expect(mood(wl(8, 0), wl(5, 4))).toEqual({ band: "fresh", z: null, n: 8 });
    expect(mood(wl(8, 0), wl(5, 5)).band).toBe("good");
    expect(mood(wl(20, 0), [])).toEqual({ band: "fresh", z: null, n: 20 });
  });

  test("mixed sizes: judged on the ones that can be compared, from 75% of the session's decided matches", () => {
    const at = (compared: number) => moodOf(aggregate(wl(100, 0)), [group(wl(compared, 0), wl(10, 10))]).band;
    expect(at(74)).toBe("fresh");
    expect(at(75)).toBe("great");
  });

  test("4–0 at 2v2 with 0–6 at an uncompared 3v3 is fresh, not great", () => {
    const session = [...wl(4, 0), ...wl(0, 6)];
    expect(moodOf(aggregate(session), [group(wl(0, 6), wl(1, 3), "3v3"), group(wl(4, 0), wl(2, 18))])).toEqual({ band: "fresh", z: null, n: 10 });
  });

  test("under 4 compared decided matches is fresh, not short", () => {
    expect(moodOf(aggregate(wl(4, 0)), [group(wl(3, 0), wl(10, 10))])).toMatchObject({ band: "fresh", n: 4 });
  });

  test("a short session is short whatever its baseline", () => {
    expect(mood(wl(3, 0), [])).toEqual({ band: "short", z: null, n: 3 });
  });

  test("no spread on either side (all wins against all wins) is usual: the same as ever", () => {
    expect(mood(wl(4, 0), wl(10, 0))).toEqual({ band: "usual", z: null, n: 4 });
    expect(mood(wl(0, 4), wl(0, 10))).toEqual({ band: "usual", z: null, n: 4 });
  });
});

describe("triggersFor", () => {
  test("a plain session fires nothing", () => {
    expect(fired(facts([match(), match()]))).toEqual([]);
  });

  test("statfeed legends and rares fire with their counts", () => {
    const f = facts([match({ statfeed: { HatTrick: 1, Savior: 1, EpicSave: 1 } }), match({ statfeed: { EpicSave: 1 } })]);
    expect(firedOne(f, "hat_trick")?.values).toEqual({ n: 1 });
    expect(firedOne(f, "savior")?.values).toEqual({ n: 1 });
    expect(firedOne(f, "epic_saves")?.values).toEqual({ n: 2 });
    expect(fired(facts([match({ statfeed: { EpicSave: 1 } })]))).toEqual([]);
  });

  test("aerial or long names the kinds that fired", () => {
    expect(firedOne(facts([match({ statfeed: { AerialGoal: 1 } })]), "aerial_or_long")?.kinds).toEqual(["aerial"]);
    expect(firedOne(facts([match({ statfeed: { LongGoal: 2 } })]), "aerial_or_long")?.kinds).toEqual(["long"]);
    expect(firedOne(facts([match({ statfeed: { AerialGoal: 1, LongGoal: 1 } })]), "aerial_or_long")?.kinds).toEqual(["aerial", "long"]);
  });

  test("overtime wins and losses count separately", () => {
    const f = facts([match({ overtime: true }), loss({ overtime: true }), loss({ overtime: true }), match()]);
    expect(firedOne(f, "ot_wins")?.values).toEqual({ n: 1 });
    expect(firedOne(f, "ot_losses")?.values).toEqual({ n: 2 });
  });

  test("overtime in a playlist Clutch doesn't count (an LTM, a private match) is no OT remark", () => {
    const f = facts([match({ overtime: true, playlistId: 33 }), loss({ overtime: true, playlistId: 6 })]);
    expect(fired(f)).not.toContain("ot_wins");
    expect(fired(f)).not.toContain("ot_losses");
  });

  test("an MVP haul needs 3 and 40 % of matches", () => {
    const mvp = () => match({ mvpKey: ME });
    expect(firedOne(facts([mvp(), mvp(), mvp(), match(), match(), match(), match()]), "mvp_haul")?.values).toEqual({ n: 3 });
    expect(fired(facts([mvp(), mvp(), mvp(), match(), match(), match(), match(), match()]))).not.toContain("mvp_haul");
    expect(fired(facts([mvp(), mvp()]))).not.toContain("mvp_haul");
  });

  test("a hard shot fires at 130 km/h, rounded", () => {
    expect(firedOne(facts([match({}, { hardestShotKmh: 130 })]), "hard_shot")?.values).toEqual({ speed: 130 });
    expect(firedOne(facts([match({}, { hardestShotKmh: 141.6 })]), "hard_shot")?.values).toEqual({ speed: 142 });
    expect(fired(facts([match({}, { hardestShotKmh: 129.9 })]))).not.toContain("hard_shot");
  });

  test("shut out counts matches where your team scored 0, skipping unknown team or score", () => {
    const f = facts([
      loss({ scoreTeam0: 0, scoreTeam1: 3 }),
      match({ scoreTeam0: 0, scoreTeam1: 2, winnerTeamNum: 1 }, { teamNum: 1 }),
      loss({ scoreTeam0: null, scoreTeam1: null }),
      loss({ scoreTeam0: 0, scoreTeam1: 1 }, { teamNum: null }),
    ]);
    expect(firedOne(f, "shut_out")?.values).toEqual({ n: 1 });
    expect(fired(facts([match()]))).not.toContain("shut_out");
  });

  test("streaks fire at 3", () => {
    expect(firedOne(facts([match(), match(), match()]), "win_streak")?.values).toEqual({ n: 3 });
    expect(fired(facts([match(), match(), loss()]))).not.toContain("win_streak");
    expect(firedOne(facts([loss(), loss(), loss()]), "loss_streak")?.values).toEqual({ n: 3 });
  });

  test("ended on a win needs an earlier loss", () => {
    expect(fired(facts([loss(), match()]))).toContain("ended_win");
    expect(fired(facts([match(), match()]))).not.toContain("ended_win");
  });

  test("ended on a loss, unless the end is itself a 3-loss streak", () => {
    expect(fired(facts([match(), loss(), loss()]))).toContain("ended_loss");
    expect(fired(facts([match(), loss(), loss(), loss()]))).not.toContain("ended_loss");
  });

  test("crossbars", () => {
    expect(firedOne(facts([match({}, { woodworkHits: 2 })]), "crossbar")?.values).toEqual({ n: 2 });
    expect(fired(facts([match({}, { woodworkHits: 1 })]))).not.toContain("crossbar");
  });

  test("a marathon is 3 hours of session, whatever the filter shows", () => {
    expect(firedOne(facts([match()], { startedAt: at(18), endedAt: at(21, 40) }), "marathon")?.values).toEqual({ hours: 4 });
    expect(fired(facts([match()], { startedAt: at(18), endedAt: at(20, 59) }))).not.toContain("marathon");
  });

  test("late night is a session ending from 01:00 up to 06:00", () => {
    const end = (h: number, m = 0) => facts([match()], { startedAt: at(h) - HOUR, endedAt: at(h, m) });
    expect(firedOne(end(1), "late_night")?.values).toEqual({ time: at(1) });
    expect(fired(end(5, 59))).toContain("late_night");
    expect(fired(end(0, 59))).not.toContain("late_night");
    expect(fired(end(6))).not.toContain("late_night");
  });

  test("inert triggers never fire, however much happened", () => {
    const wild = { HatTrick: 3, Savior: 3, EpicSave: 9, AerialGoal: 3, LongGoal: 3, BicycleHit: 9, BicycleGoal: 9, Demolish: 9 };
    const ms = [loss({ overtime: true, statfeed: wild }, { demos: 9, woodworkHits: 9 }), loss(), loss(), match({ overtime: true, mvpKey: ME }), match({ mvpKey: ME }), match({ mvpKey: ME })];
    const ids = fired(facts(ms, { startedAt: at(1) - 4 * HOUR, endedAt: at(2) }));
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(TRIGGERS[id].inert).toBeUndefined();
  });
});

/** `k` matches with this row each. */
const times = (k: number, row: Partial<MyRow>) => Array.from({ length: k }, () => match({}, row));
/** A baseline of `k` matches alternating 0 and 1 of a stat: mean 0.5, SD 0.527 at k = 10. */
const varied = (k: number, stat: "demos" | "demosTaken") => aggregate(Array.from({ length: k }, (_, i) => match({}, { [stat]: i % 2 })));

describe("demo quips: the per-match rate past the house bar against the baseline, never the count", () => {
  test("demos given fires on 2 a match over 5 against a 0.5 baseline (z ≈ 3.2), showing the count", () => {
    expect(firedOne(facts(times(5, { demos: 2 }), { baseline: varied(10, "demos") }), "demos_given")?.values).toEqual({ n: 10 });
  });

  test("demos given stays quiet on the same 10 spread over 20 matches at the usual rate", () => {
    const usual = Array.from({ length: 20 }, (_, i) => match({}, { demos: i % 2 }));
    expect(fired(facts(usual, { baseline: varied(10, "demos") }))).not.toContain("demos_given");
  });

  test("demos given stays quiet under 5 session matches, a baseline under 10, or a baseline with no spread", () => {
    expect(fired(facts(times(4, { demos: 3 }), { baseline: varied(10, "demos") }))).not.toContain("demos_given");
    expect(fired(facts(times(5, { demos: 2 }), { baseline: varied(9, "demos") }))).not.toContain("demos_given");
    expect(fired(facts(times(5, { demos: 2 }), { baseline: aggregate(times(10, { demos: 0 })) }))).not.toContain("demos_given");
    expect(fired(facts(times(5, { demos: 2 })))).not.toContain("demos_given");
  });

  test("demoed a lot fires the same way, its n over only the matches where taken was measured", () => {
    const session = [...times(5, { demosTaken: 2 }), match({}, { demosTaken: null })];
    const base = aggregate([...Array.from({ length: 10 }, (_, i) => match({}, { demosTaken: i % 2 })), match({}, { demosTaken: null })]);
    expect(firedOne(facts(session, { baseline: base }), "demoed_a_lot")?.values).toEqual({ n: 10 });
  });

  test("demoed a lot stays quiet at the usual rate, under 5 measured, under 10 measured in the baseline, or with no spread", () => {
    const base = varied(10, "demosTaken");
    const usual = Array.from({ length: 20 }, (_, i) => match({}, { demosTaken: i % 2 }));
    expect(fired(facts(usual, { baseline: base }))).not.toContain("demoed_a_lot");
    expect(fired(facts([...times(4, { demosTaken: 3 }), match({}, { demosTaken: null })], { baseline: base }))).not.toContain("demoed_a_lot");
    const nineMeasured = aggregate([...Array.from({ length: 9 }, (_, i) => match({}, { demosTaken: i % 2 })), ...times(3, { demosTaken: null })]);
    expect(fired(facts(times(5, { demosTaken: 2 }), { baseline: nineMeasured }))).not.toContain("demoed_a_lot");
    expect(fired(facts(times(5, { demosTaken: 2 }), { baseline: aggregate(times(10, { demosTaken: 0 })) }))).not.toContain("demoed_a_lot");
  });

  test("demoZs: z and n on each side; null z where taken was never measured", () => {
    const zs = demoZs([group(times(5, { demos: 2, demosTaken: null }), times(10, { demosTaken: null }))]);
    expect(zs.taken).toEqual({ z: null, n: 0 });
    expect(zs.given).toEqual({ z: null, n: 5 });
    const live = demoZs([{ group: "2v2", session: aggregate(times(5, { demos: 2 })), baseline: varied(10, "demos") }]);
    expect(live.given.z).toBeGreaterThan(3);
    expect(live.given.n).toBe(5);
  });
});

describe("revenge", () => {
  const FOE = "Epic|foe|0";
  const demo = (attackerKey: string, victimKey: string, seconds: number): Demo => ({ attackerKey, victimKey, clock: { seconds, overtime: false }, inPlay: true, goalsBefore: 0 });
  const demosOf = (m: MyMatch, demos: Demo[]) => ({ guid: m.guid, goalsPlaced: false, switched: [], demos });

  test("fires with the session's revenges, counted per match by your key there", () => {
    const a = match();
    const b = match({}, { playerKey: "Steam|alt|0" });
    const demos = [demosOf(a, [demo(FOE, ME, 200), demo(ME, FOE, 190)]), demosOf(b, [demo(FOE, "Steam|alt|0", 100), demo("Steam|alt|0", FOE, 80)])];
    expect(firedOne(facts([a, b], { demos }), "revenge")?.values).toEqual({ n: 2 });
  });

  test("a same-instant trade, or a match not under the filters, doesn't fire it", () => {
    const a = match();
    const trade = [demosOf(a, [demo(FOE, ME, 200), demo(ME, FOE, 200)])];
    expect(fired(facts([a], { demos: trade }))).not.toContain("revenge");
    const elsewhere = { guid: "other", goalsPlaced: false, switched: [], demos: [demo(FOE, ME, 200), demo(ME, FOE, 190)] };
    expect(fired(facts([a], { demos: [elsewhere] }))).not.toContain("revenge");
  });
});

describe("clutch triggers", () => {
  /** Goals for `m` in scoring order, each the team that scored it (you're team 0). */
  // Clocked a goal every 20 s from 4:00 left, as every stored goal now has a clock.
  const goalsOf = (m: MyMatch, teams: number[]) => teams.map((teamNum, idx) => ({ matchGuid: m.guid, idx, teamNum, clock: { seconds: 240 - 20 * idx, overtime: false } }));

  test("a comeback: a win from 2+ down fires, from 1 down doesn't", () => {
    const two = match({ scoreTeam0: 3, scoreTeam1: 2 });
    const one = match({ scoreTeam0: 2, scoreTeam1: 1 });
    expect(firedOne(facts([two, one], { goals: [...goalsOf(two, [1, 1, 0, 0, 0]), ...goalsOf(one, [1, 0, 0])] }), "comeback")?.values).toEqual({ n: 1 });
    expect(fired(facts([one], { goals: goalsOf(one, [1, 0, 0]) }))).not.toContain("comeback");
  });

  test("a blown lead: a loss after 2+ up fires, after 1 up doesn't", () => {
    const two = loss({ scoreTeam0: 2, scoreTeam1: 3 });
    const one = loss({ scoreTeam0: 1, scoreTeam1: 2 });
    expect(firedOne(facts([two], { goals: goalsOf(two, [0, 0, 1, 1, 1]) }), "blown_lead")?.values).toEqual({ n: 1 });
    expect(fired(facts([one], { goals: goalsOf(one, [0, 1, 1]) }))).not.toContain("blown_lead");
  });

  test("goals that don't add up to the score, or an uncounted playlist: no swing remark", () => {
    const joined = match({ scoreTeam0: 3, scoreTeam1: 2 });
    expect(fired(facts([joined], { goals: goalsOf(joined, [1, 1, 0, 0]) }))).not.toContain("comeback");
    const ltm = match({ scoreTeam0: 3, scoreTeam1: 2, playlistId: 33 });
    expect(fired(facts([ltm], { goals: goalsOf(ltm, [1, 1, 0, 0, 0]) }))).not.toContain("comeback");
  });

  test("close losses: 3 one-goal losses without OT fire, 2 don't; OT and wider losses don't count", () => {
    expect(firedOne(facts([loss(), loss(), loss()]), "close_losses")?.values).toEqual({ n: 3 });
    expect(fired(facts([loss(), loss(), loss({ overtime: true }), loss({ scoreTeam1: 3 })]))).not.toContain("close_losses");
  });

  test("only matches played to the end are close losses: not one you left, forfeited or crashed out of at 0–1", () => {
    const left = loss({ endKind: "left", winnerTeamNum: null, scoreTeam0: 0, scoreTeam1: 1 });
    const forfeited = loss({ endKind: "early_end", scoreTeam0: 0, scoreTeam1: 1 });
    const crashed = loss({ endKind: "orphaned", winnerTeamNum: null, scoreTeam0: 0, scoreTeam1: 1 });
    for (const m of [left, forfeited, crashed]) expect(fired(facts([loss(), loss(), m]))).not.toContain("close_losses");
    expect(fired(facts([loss(), loss(), loss({ scoreTeam0: 0, scoreTeam1: 1 })]))).toContain("close_losses");
  });
});

describe("friend triggers", () => {
  const withSam = (over: Partial<MyMatch> = {}) => match({ friends: [SAM], ...over });

  test("duo good: 3 decided matches with a friend, wins at least losses, named by display name", () => {
    const f = facts([withSam(), withSam(), loss({ friends: [SAM] }), match()]);
    expect(firedOne(f, "duo_good")?.values).toEqual({ w: 2, l: 1, friend: "Sammy" });
    expect(fired(f)).not.toContain("duo_bad");
    // A match with no result doesn't count towards the 3, so a 1–1 or 0–0 never fires.
    expect(fired(facts([withSam(), loss({ friends: [SAM] }), withSam({ result: null, winnerTeamNum: null })]))).not.toContain("duo_good");
    const undecided = withSam({ result: null, winnerTeamNum: null });
    expect(firedOne(facts([withSam(), loss({ friends: [SAM] }), withSam(), undecided]), "duo_good")?.values).toEqual({ w: 2, l: 1, friend: "Sammy" });
  });

  test("duo bad: fewer wins than losses over 3 matches together", () => {
    const f = facts([withSam(), loss({ friends: [SAM] }), loss({ friends: [SAM] })]);
    expect(firedOne(f, "duo_bad")?.values).toEqual({ w: 1, l: 2, friend: "Sammy" });
    expect(fired(f)).not.toContain("duo_good");
  });

  test("2 matches together is below the minimum, good or bad", () => {
    expect(fired(facts([withSam(), withSam(), match(), match()]))).not.toContain("duo_good");
    expect(fired(facts([loss({ friends: [SAM] }), loss({ friends: [SAM] })]))).not.toContain("duo_bad");
  });

  test("one duo per session: the friend with the most matches; a tie goes to the filtered friend, then the lower name", () => {
    const both = (over: Partial<MyMatch> = {}) => match({ friends: [SAM, ALEX], ...over });
    const present = { friendsPresent: [ALEXA, SAMMY] };
    const more = facts([both(), both(), both({ friends: [SAM] }), loss()], present);
    expect(triggersFor(more).filter((t) => t.id === "duo_good" || t.id === "duo_bad").map((t) => t.values.friend)).toEqual(["Sammy"]);
    const tie = [both(), both(), loss({ friends: [SAM, ALEX] })];
    expect(firedOne(facts(tie, present), "duo_good")?.values.friend).toBe("Alexa");
    expect(firedOne(facts(tie, { ...present, teammate: { friends: [SAM] } }), "duo_good")?.values.friend).toBe("Sammy");
  });

  test("the duo is pinned only when the teammate filter names its friend", () => {
    const three = [withSam(), withSam(), loss({ friends: [SAM] })];
    expect(firedOne(facts(three, { teammate: { friends: [SAM] } }), "duo_good")).toEqual({ id: "duo_good", values: { w: 2, l: 1, friend: "Sammy" }, pinned: true });
    expect(firedOne(facts(three), "duo_good")?.pinned).toBeUndefined();
    expect(firedOne(facts(three, { teammate: { friends: [ALEX] } }), "duo_good")?.pinned).toBeUndefined();
    for (const f of triggersFor(facts(three, { teammate: { friends: [SAM] } }))) if (f.id !== "duo_good") expect(f.pinned).toBeUndefined();
  });

  test("soloqueue night: no friend on your team all session and at least 4 matches", () => {
    const four = [match(), match(), loss(), match()];
    expect(fired(facts(four, { friendsPresent: [] }))).toContain("soloqueue");
    expect(fired(facts(four.slice(0, 3), { friendsPresent: [] }))).not.toContain("soloqueue");
    expect(fired(facts(four))).not.toContain("soloqueue");
  });
});
