// What each page shows, composed in one place. Every page starts from the same index: the sessions
// cut over every match, the current one, and per match whether you played and your result. A
// session belongs to the day of its first match, and its rows are always found by its guids: one
// starting at 03:30 counts toward the day before, but its later matches start after that day ends.
import { BASELINE_DAYS } from "../../shared/constants";
import { daysBefore, dayOf, monthOf, periodRange, type PeriodRange, type PeriodSpec, type Season } from "../../shared/periods";
import { filterValue, inFilter, inTiltPool, isCounted, inFriendsSet, isHidden, mostPlayed, pickOf, playlistsPresent, type PlaylistFilter } from "../../shared/playlist-filter";
import { pairKey, teammateValue, withTeammate, type TeammateFilter } from "../../shared/teammate-filter";
import type { CurrentSession, FriendCard, FriendDetail, FriendPair, FriendSuggestions, Goal, LatestSession, NeverSuggested, MatchDetail, MonthFolds, PairDetail, PeriodView, PlayedDays, RangeView, SessionDetail, SessionList, SessionSummary } from "../../shared/schemas/responses";
import { aggregate, byPlaylist, type Aggregate, type MyMatch, type Played } from "../../shared/aggregate";
import { clutchStats, type ClutchRef } from "../../shared/clutch";
import { compareGroup } from "../../shared/compare-group";
import { compareGroups, groupCounts, type GroupComparison } from "../../shared/comparison";
import { nearGoalCounts } from "../../shared/demos";
import { sessionContribution } from "../../shared/contribution";
import { friendCard, friendView, together } from "../../shared/friend-stats";
import { isPrivate } from "../../shared/lobby";
import type { Logger } from "../log";
import { tiltCounts } from "../../shared/tilt";
import { bucketKind, buckets, previousRange, rollingWindows, RANGE_COVERAGE, RANGE_SEED, RANGE_SHUFFLES, chanceRange, isRateMetric, rangePair, rangeShown, resolveWindow, trendStats, type MetricId, type Window, type WindowChoice } from "../../shared/trends";
import type { MatchResult, QueryReader } from "../query/read";
import { currentSession, cutSessions, type Session } from "../query/sessions";

const C = "query";

const yours =
  (filter: PlaylistFilter, teammate: TeammateFilter = "anyone") =>
  (m: { playlistId: number | null; friends: readonly string[] }) =>
    inFilter(m.playlistId, filter) && withTeammate(m.friends, teammate);

/** Suggested: a teammate in at least this many matches, across at least this many sessions. */
const SUGGEST_MATCHES = 3;
const SUGGEST_SESSIONS = 2;
const played = (m: MyMatch): m is Played => m.me !== null;

export function createPages({ reader, logger, now }: { reader: QueryReader; logger: Logger; now: () => number }) {
  function index() {
    const breaks = reader.readBreaks();
    const results = reader.readResults();
    const all = cutSessions(results, breaks);
    const byGuid = new Map(results.map((r) => [r.guid, r]));
    const rowsOf = (s: Session, filter: PlaylistFilter, teammate: TeammateFilter): MatchResult[] => {
      const wanted = yours(filter, teammate);
      return s.guids.flatMap((g) => {
        const r = byGuid.get(g);
        return r?.played && wanted(r) ? [r] : [];
      });
    };
    return { all, current: currentSession(all, breaks, now()), byGuid, rowsOf, results };
  }
  type Index = ReturnType<typeof index>;

  /** The sessions with a match you played under the filters, oldest first, numbered within their day. */
  function summaries({ all, rowsOf }: Index, filter: PlaylistFilter, teammate: TeammateFilter): SessionSummary[] {
    const listed = all.flatMap((s) => {
      const rows = rowsOf(s, filter, teammate);
      return rows.length ? [{ s, rows, day: dayOf(s.startedAt) }] : [];
    });
    const perDay = Map.groupBy(listed, (l) => l.day);
    return listed.map(({ s, rows, day }) => {
      const sameDay = perDay.get(day) ?? [];
      return {
        key: s.key,
        day,
        ordinal: sameDay.findIndex((l) => l.s === s) + 1,
        ofDay: sameDay.length,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        matches: rows.length,
        wins: rows.filter((r) => r.result === "win").length,
        losses: rows.filter((r) => r.result === "loss").length,
        results: rows.map((r) => r.result),
      };
    });
  }

  function sessionList(filter: PlaylistFilter, fromDay: string, toDay: string, teammate: TeammateFilter = "anyone"): SessionList {
    const idx = index();
    const listed = summaries(idx, filter, teammate);
    const sessions = listed.filter((s) => fromDay <= s.day && s.day <= toDay);
    // Only a session the filter lists, so the key never names one missing from the list.
    const currentKey = listed.find((s) => s.key === idx.current?.key)?.key ?? null;
    return { sessions: sessions.reverse(), currentKey };
  }

  function monthFolds(filter: PlaylistFilter, beforeDay: string, teammate: TeammateFilter = "anyone"): MonthFolds {
    const before = summaries(index(), filter, teammate).filter((s) => s.day < beforeDay);
    const months = [...Map.groupBy(before, (s) => monthOf(s.day)).entries()].map(([month, ss]) => ({
      month,
      sessions: ss.length,
      wins: ss.reduce((n, s) => n + s.wins, 0),
      losses: ss.reduce((n, s) => n + s.losses, 0),
    }));
    return { months: months.reverse() };
  }

  /** Whether the current session has a match you played in any playlist, and its summary under the
   *  filter with no teammate filter (null when nothing in it is under the filter). */
  function current(filter: PlaylistFilter): CurrentSession {
    const idx = index();
    const key = idx.current?.key;
    const running = idx.current?.guids.some((g) => idx.byGuid.get(g)?.played) ?? false;
    const session = key === undefined ? null : (summaries(idx, filter, "anyone").find((s) => s.key === key) ?? null);
    logger.info(C, "current", { filter: filterValue(filter), running, matches: session?.matches ?? 0 });
    return { running, session };
  }

  /** The newest session with a match you played under the filters, however old (null when there's
   *  none). `newer` is the newest session Everything lists, when it starts after that one; `hiddenOnly`
   *  the newest session of only hidden (and offline) matches, when no newer one is listed. The rest covers
   *  every match you played, whatever the filters. */
  function latest(filter: PlaylistFilter, teammate: TeammateFilter = "anyone"): LatestSession {
    const idx = index();
    const all = idx.results.filter((r) => r.played);
    const ids = all.map((r) => r.playlistId);
    const session = summaries(idx, filter, teammate).at(-1) ?? null;
    const newer = newestListed(idx, teammate);
    const after = (s: { startedAt: number } | null) => s !== null && (session === null || s.startedAt > session.startedAt);
    const offered = after(newer) ? newer : null;
    const hidden = newestHiddenOnly(idx);
    const hiddenOnly = after(hidden) ? hidden : null;
    logger.info(C, "latest", {
      filter: filterValue(filter),
      found: session !== null,
      newer: offered?.key ?? null,
      newerMatches: offered?.matches ?? 0,
      hiddenOnly: hiddenOnly?.key ?? null,
      hiddenOnlyMatches: hiddenOnly?.matches ?? 0,
    });
    return {
      session,
      playlistsPresent: playlistsPresent(ids),
      mostPlayed: mostPlayed(ids),
      friendPairs: friendPairs(all),
      newer: offered,
      hiddenOnly,
    };
  }

  /** The playlist ids of a session's played matches, in start order. */
  const playedIds = ({ byGuid }: Index, s: Session) =>
    s.guids.flatMap((g) => {
      const r = byGuid.get(g);
      return r?.played ? [r.playlistId] : [];
    });

  /** Every two friends who were on your team together in a match some filter holds, each pair in key order. */
  function friendPairs(played: readonly { playlistId: number | null; friends: readonly string[] }[]): [string, string][] {
    const pairs = new Map<string, [string, string]>();
    for (const { playlistId, friends } of played) {
      if (pickOf(playlistId) === null) continue;
      friends.forEach((a, i) => {
        for (const b of friends.slice(i + 1)) {
          const pair = pairKey(a, b);
          pairs.set(pair.join(","), pair);
        }
      });
    }
    return [...pairs.values()];
  }

  /** The newest session with a match Everything holds under the teammate filter; `matches` counts them. */
  function newestListed(idx: Index, teammate: TeammateFilter): LatestSession["newer"] {
    const s = idx.all.findLast((s) => idx.rowsOf(s, "everything", teammate).length > 0);
    return s === undefined ? null : { key: s.key, day: dayOf(s.startedAt), startedAt: s.startedAt, matches: idx.rowsOf(s, "everything", teammate).length };
  }

  /**
   * The newest session with a listed or a hidden match (offline-only ones are skipped), when none in it is listed.
   * Over every teammate: no filter lists a match there, so no friend could be picked in it.
   */
  function newestHiddenOnly(idx: Index): LatestSession["hiddenOnly"] {
    for (const s of idx.all.toReversed()) {
      const ids = playedIds(idx, s);
      if (ids.some((id) => pickOf(id) !== null)) return null;
      const matches = ids.filter(isHidden).length;
      if (matches) return { key: s.key, day: dayOf(s.startedAt), startedAt: s.startedAt, matches };
    }
    return null;
  }

  /** The session's matches under the filters against the same filters' matches in the 30 days before, by compare group. */
  function comparisonOf(session: Session, matches: readonly Played[], filter: PlaylistFilter, teammate: TeammateFilter): Pick<SessionDetail, "matchesBefore"> & { comparison: GroupComparison<Aggregate>[] } {
    // Only the window before this session, not all history.
    const before = reader.readMyMatches({ from: daysBefore(session.startedAt, BASELINE_DAYS), to: session.startedAt }).filter(played).filter(yours(filter, teammate));
    // Only a private match's size has to come off its scoreboard.
    const guids = [...before, ...matches].filter(isPrivate).map((m) => m.guid);
    const sizes = new Map(guids.length ? reader.readLobbies([], { guids }).map((l) => [l.guid, l.sizes]) : []);
    const groupOf = (m: Played) => compareGroup(m.playlistId, sizes.get(m.guid));
    const comparison = compareGroups(matches, before, session.startedAt, groupOf);
    logger.info(C, "comparison", {
      key: session.key,
      filter: filterValue(filter),
      teammate: teammateValue(teammate),
      matchesBefore: before.length,
      groups: groupCounts(comparison),
      noGroup: matches.filter((m) => groupOf(m) === null).map((m) => m.guid),
      uneven: matches.flatMap(({ guid }) => {
        const s = sizes.get(guid);
        return s && s.mine !== s.other ? [{ guid, ...s }] : [];
      }),
    });
    return { comparison, matchesBefore: before.length };
  }

  /** Null for a key no session has, such as one a break has since re-cut. */
  function sessionDetail(key: string, filter: PlaylistFilter, teammate: TeammateFilter = "anyone"): SessionDetail | null {
    const idx = index();
    const session = idx.all.find((s) => s.key === key);
    if (!session) return null;
    const listed = summaries(idx, filter, teammate);
    const day = dayOf(session.startedAt);
    const month = monthOf(day);
    const rows = reader.readMyMatches({ guids: session.guids }).filter(played);
    const matches = rows.filter(yours(filter, teammate));
    // No filter holds a hidden match: it goes with no mode.
    const uncounted = rows.filter((r) => isHidden(r.playlistId) && withTeammate(r.friends, teammate));
    // With the teammate filter's friends, matches Friends counts but the pick leaves out.
    const withElsewhere = typeof teammate === "object" ? rows.filter((r) => withTeammate(r.friends, teammate) && inFriendsSet(r.playlistId) && !inFilter(r.playlistId, filter)).length : 0;
    if (uncounted.length) logger.info(C, "session_uncounted", { key, filter: filterValue(filter), uncounted: uncounted.length });
    if (withElsewhere) logger.info(C, "session_with_elsewhere", { key, filter: filterValue(filter), withElsewhere });
    // Under the playlist filter only, so they don't change as friends are ticked.
    const present = new Set(rows.filter(yours(filter)).flatMap((m) => m.friends));
    // The teammate filter's friends are broken out in Contribution; anyone and solo break out nobody.
    const ids = typeof teammate === "object" ? teammate.friends : [];
    const friendsPresent = reader
      .readFriends()
      .filter((f) => present.has(f.id))
      .map(({ id, name }) => ({ id, name }));
    return {
      key,
      day,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      current: idx.current?.key === key,
      summary: listed.find((s) => s.key === key) ?? null,
      matches,
      uncounted,
      withElsewhere,
      aggregate: aggregate(matches),
      byPlaylist: byPlaylist(matches),
      played: rows.map(({ playlistId, friends }) => ({ playlistId, friends: [...friends] })),
      friendsPresent,
      ...comparisonOf(session, matches, filter, teammate),
      goals: reader.readGoals(matches.map((m) => m.guid)),
      contribution: sessionContribution(reader.readLobbies(ids, { guids: matches.map((m) => m.guid) }), ids),
      // By time, so a session with nothing under the filter still has neighbours.
      prev: listed.findLast((s) => s.startedAt < session.startedAt)?.key ?? null,
      next: listed.find((s) => s.startedAt > session.startedAt)?.key ?? null,
      // The nearest session in the nearest month with one: the previous month's newest, the next
      // month's first. Once set, neither moves as sessions are added; nextMonth starts null.
      prevMonth: listed.findLast((s) => monthOf(s.day) < month)?.key ?? null,
      nextMonth: listed.find((s) => monthOf(s.day) > month)?.key ?? null,
    };
  }

  const keyOf = ({ all }: Index, guid: string) => all.find((s) => s.guids.includes(guid))?.key ?? null;

  function matchDetail(guid: string): MatchDetail | null {
    const m = reader.readMatch(guid);
    if (!m) return null;
    // Who was on your team by the rule the session rows are filtered by, so the match page agrees with them.
    const idx = index();
    const friends = idx.byGuid.get(guid)?.friends ?? [];
    return { ...m, goals: reader.readGoals([guid]), moments: reader.readMoments(guid), sessionKey: keyOf(idx, guid), friends };
  }

  /**
   * Each match counts in the period it started in; a session across an edge counts in both. Null
   * for an unknown season. Buckets and the previous period follow the filter like the aggregate.
   */
  const mine = (r: Pick<PeriodRange, "from" | "to">) => reader.readMyMatches({ from: r.from ?? undefined, to: r.to }).filter(played);

  /** A period's range and played matches, in start order, before any filter. Null for an unknown season. */
  function periodRows(spec: PeriodSpec, at: number, seasons: readonly Season[]): { range: PeriodRange; rows: Played[] } | null {
    const range = periodRange(spec, { now: at, seasons });
    return range ? { range, rows: mine(range) } : null;
  }

  /**
   * The period's played matches (`rows`) and those under the filters (`matches`), in start order, with the filter
   * test the rest of the period reuses. Null for an unknown season. The line and its chance range both start here,
   * so they run over the same matches.
   */
  function periodMatches(spec: PeriodSpec, filter: PlaylistFilter, teammate: TeammateFilter, at: number, seasons: readonly Season[]) {
    const sel = periodRows(spec, at, seasons);
    if (!sel) return null;
    const wanted = yours(filter, teammate);
    return { ...sel, wanted, matches: sel.rows.filter(wanted) };
  }

  /** The last `size` − 1 matches before the period under the filters: all its first windows reach back to, read alone. */
  function reachBack(results: readonly MatchResult[], range: PeriodRange, wanted: ReturnType<typeof yours>, size: number): Played[] {
    const from = range.from;
    const prior = from === null ? [] : results.filter((r) => r.played && r.startedAt < from && wanted(r));
    const reach = prior.slice(Math.max(0, prior.length - (size - 1)));
    return reach.length ? reader.readMyMatches({ guids: reach.map((r) => r.guid) }).filter(played) : [];
  }

  function period(spec: PeriodSpec, filter: PlaylistFilter, asked: WindowChoice, teammate: TeammateFilter = "anyone"): PeriodView | null {
    const at = now();
    const seasons = reader.readSeasons();
    const sel = periodMatches(spec, filter, teammate, at, seasons);
    if (!sel) return null;
    const { range, rows, wanted, matches } = sel;
    const idx = index();
    const inRange = (r: MatchResult) => (range.from === null || r.startedAt >= range.from) && r.startedAt < range.to;
    // In start order, as the reader returns them; the buckets ascend without overlap, so they take
    // the matches in one pass.
    const firstDay = matches[0] ? dayOf(matches[0].startedAt) : null;
    const prevRange = previousRange(spec, range, { now: at, seasons });
    const kind = bucketKind(spec);
    const sessionOf = kind === "day" ? daySessions(idx, filter, teammate) : () => null;
    // By the period's own matches under the filters; the reach-back doesn't count toward the fit.
    const window = resolveWindow(asked, matches.length);
    logger.info(C, "window", { asked, used: window, matches: matches.length });
    let next = 0;
    return {
      range,
      window,
      aggregate: aggregate(matches),
      playlistsPresent: playlistsPresent(rows.map((m) => m.playlistId)),
      playlistsShown: playlistsPresent(matches.map((m) => m.playlistId)),
      sessions: idx.all.filter((s) => idx.rowsOf(s, filter, teammate).some(inRange)).length,
      previous: prevRange && { range: prevRange, aggregate: aggregate(mine(prevRange).filter(wanted)) },
      firstDay,
      bucket: kind,
      buckets: buckets(spec, range, { now: at, firstDay }).map((b) => {
        const startsBefore = (t: number) => (matches[next]?.startedAt ?? Infinity) < t;
        while (startsBefore(b.from)) next++;
        const start = next;
        while (startsBefore(b.to)) next++;
        const first = matches[start];
        return { ...b, stats: trendStats(aggregate(matches.slice(start, next))), session: next > start && first ? sessionOf(b.day, first.guid) : null };
      }),
      rolling: rollingWindows(reachBack(idx.results, range, wanted, window), matches, window).map(({ n, end, window: w }) => ({ n, startedAt: end.startedAt, stats: trendStats(aggregate(w)) })),
      ...goalStats(idx, matches),
      tilt: tilt(idx, inRange, wanted),
    };
  }

  /** Clutch and demos near goals, from one read of the period's goals. */
  function goalStats(idx: Index, matches: readonly MyMatch[]): Pick<PeriodView, "clutch" | "demos"> {
    const goals = reader.readGoals(matches.map((m) => m.guid));
    return { clutch: clutch(idx, matches, goals), demos: nearDemos(matches, goals) };
  }

  /** Demos near goals over a period's matches; null when you have no demo either way in them. */
  function nearDemos(matches: readonly MyMatch[], goals: readonly Goal[]): PeriodView["demos"] {
    const { counts, skipped } = nearGoalCounts(matches, reader.readDemos(matches.map((m) => m.guid)), goals);
    logger.info(C, "demos", {
      ...counts,
      skippedSwitched: skipped.switched.length,
      skippedGoalsPlaced: skipped.goalsPlaced.length,
      skippedClock: skipped.clock.length,
      skippedGuids: [...skipped.switched, ...skipped.goalsPlaced, ...skipped.clock].slice(0, 5),
    });
    return counts.yourDemos + counts.demoed === 0 ? null : counts;
  }

  /**
   * Tilt over the sessions with a kept match: one in the period, in the pick, counted (Classic, Duel,
   * Extra) and passing the teammate filter. Game number, streak and how a session ended run over every
   * match you played in it (private and offline left out), even outside the period or the filters; only
   * kept matches land in buckets. The current session isn't counted as ended. Null when no decided match lands.
   */
  function tilt(idx: Index, inRange: (r: MatchResult) => boolean, wanted: ReturnType<typeof yours>): PeriodView["tilt"] {
    const kept = (r: MatchResult) => inRange(r) && wanted(r) && isCounted(r.playlistId);
    const sessions = idx.all.flatMap((s) => {
      const matches = s.guids.flatMap((g) => {
        const r = idx.byGuid.get(g);
        return r?.played && inTiltPool(r.playlistId) ? [r] : [];
      });
      return matches.some(kept) ? [{ matches, ended: s !== idx.current }] : [];
    });
    const { counts, noResult } = tiltCounts(sessions, kept);
    const matches = counts.games.reduce((n, r) => n + r.w + r.l, 0);
    logger.info(C, "tilt", { matches, sessions: counts.sessions, endedOnLoss: counts.endedOnLoss, noResult });
    return matches ? counts : null;
  }

  /** Clutch over a period's matches, each biggest swing with the session that opens its match page. */
  function clutch(idx: Index, matches: readonly MyMatch[], goals: readonly Goal[]): PeriodView["clutch"] {
    const c = clutchStats(matches, goals);
    logger.info(C, "clutch", {
      matches: c?.stats.matches ?? 0,
      skippedOrder: c?.stats.skippedOrder ?? 0,
      skipped: c?.skipped.slice(0, 5) ?? [],
      clockMatches: c?.stats.clock.matches ?? 0,
      skippedClock: c?.stats.skippedClock ?? 0,
      skippedClockGuids: c?.skippedClock.slice(0, 5) ?? [],
      lateScored: c?.stats.clock.lateScored ?? 0,
      lateConceded: c?.stats.clock.lateConceded ?? 0,
    });
    if (!c) return null;
    const keyed = (r: ClutchRef | null) => r && { ...r, sessionKey: keyOf(idx, r.guid) };
    return { ...c.stats, best: keyed(c.stats.best), worst: keyed(c.stats.worst) };
  }

  /**
   * Where a day's recap opens: the day's first listed session, or, for a day holding only the tail
   * of a session that began before the cutoff, the session of the day's first match.
   */
  function daySessions(idx: Index, filter: PlaylistFilter, teammate: TeammateFilter) {
    const firstOfDay = new Map<string, string>();
    for (const s of summaries(idx, filter, teammate)) if (!firstOfDay.has(s.day)) firstOfDay.set(s.day, s.key);
    // The fallback is rare, so its map over every session is built on first use.
    let keyByGuid: Map<string, string> | undefined;
    const byGuid = (g: string) => (keyByGuid ??= new Map(idx.all.flatMap((s) => s.guids.map((guid) => [guid, s.key] as const)))).get(g);
    return (day: string, firstGuid: string) => firstOfDay.get(day) ?? byGuid(firstGuid) ?? null;
  }

  /**
   * The chance range of one metric's By match line, over the windows the period's line runs (`window` is the one it
   * used). Asked for on its own: only the charted line needs one, and eight on every period request cost too much.
   * Null for an unknown season too, and for a per-game stat over mixed team sizes (the page asks for none there, but
   * the rule holds here, beside the range it gates).
   */
  function range(spec: PeriodSpec, filter: PlaylistFilter, window: Window, metric: MetricId, teammate: TeammateFilter = "anyone"): RangeView {
    const started = performance.now();
    const skip = (why: string, more: object = {}): null => {
      logger.info(C, "range", { metric, window, ...more, skipped: why });
      return null;
    };
    const sel = periodMatches(spec, filter, teammate, now(), reader.readSeasons());
    if (!sel) return skip("unknown_season");
    if (!rangeShown(metric, sel.matches.flatMap((m) => m.playlistId ?? []))) return skip("team_sizes", { matches: sel.matches.length });
    // Only the results reach back: the range needs no sessions.
    const before = reachBack(reader.readResults(), sel.range, sel.wanted, window);
    const readMs = Math.round(performance.now() - started);
    const pair = (m: Played) => rangePair(metric, m);
    const r = chanceRange(before.map(pair), sel.matches.map(pair), window, { shuffles: RANGE_SHUFFLES, coverage: RANGE_COVERAGE, seed: RANGE_SEED, rate: isRateMetric(metric) });
    logger.info(C, "range", { metric, window, matches: before.length + sel.matches.length, points: r?.points ?? 0, halfWidth: r?.halfWidth ?? null, ms: Math.round(performance.now() - started), readMs });
    return r && { lo: r.lo, hi: r.hi, n: r.n };
  }

  /** Read from the results alone (in start order): a day's count needs no sessions. */
  function playedDays(year: number, filter: PlaylistFilter, teammate: TeammateFilter = "anyone"): PlayedDays {
    const mine = reader.readResults().filter((r) => r.played);
    const prefix = `${String(year)}-`;
    const days = mine.filter(yours(filter, teammate)).map((r) => dayOf(r.startedAt)).filter((d) => d.startsWith(prefix));
    return {
      days: [...Map.groupBy(days, (d) => d).entries()].map(([day, ds]) => ({ day, matches: ds.length })),
      firstDay: mine[0] ? dayOf(mine[0].startedAt) : null,
      totalMatches: mine.length,
    };
  }

  const sessionsByGuid = ({ all }: Index) => new Map(all.flatMap((s) => s.guids.map((g) => [g, s.key] as const)));
  const sessionLookup = () => {
    const byGuid = sessionsByGuid(index());
    return (guid: string) => byGuid.get(guid) ?? null;
  };

  /**
   * Every friend with both records; a friend's side and records come from friendCard. Pairs of
   * friends appear by the suggestion rule, counting matches with both on one side together.
   */
  function friends(): { friends: FriendCard[]; pairs: FriendPair[] } {
    const list = reader.readFriends();
    if (!list.length) return { friends: [], pairs: [] };
    const ids = list.map((f) => f.id);
    const lobbies = reader.readLobbies(ids);
    const seen = reader.readLastNames(ids);
    // Sessions need the whole index, so it's read only once some pair has enough matches.
    let sessionOf: ((guid: string) => string | null) | undefined;
    const pairs = ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b): FriendPair[] => {
      const pair = pairKey(a, b);
      const ms = together(lobbies, pair);
      if (ms.length < SUGGEST_MATCHES) return [];
      const of = (sessionOf ??= sessionLookup());
      const sessions = new Set(ms.map((m) => of(m.guid))).size;
      // together() holds no hidden match, so a pair's uncounted is always 0 and isn't shown.
      const card = friendCard(ms, pair);
      return sessions >= SUGGEST_SESSIONS ? [{ ids: pair, with: card.with, against: card.against, lastPlayed: card.lastPlayed }] : [];
    }));
    pairs.sort((x, y) => (y.lastPlayed ?? 0) - (x.lastPlayed ?? 0));
    logger.info(C, "friend_pairs", { friends: ids.length, pairs: pairs.length });
    return { friends: list.map((f) => ({ ...f, lastSeenName: seen.get(f.id) ?? null, ...friendCard(lobbies, [f.id]) })), pairs };
  }

  /** Null when the id isn't a friend. */
  function friendDetail(id: string): FriendDetail | null {
    const friend = reader.readFriends().find((f) => f.id === id);
    if (!friend) return null;
    const view = friendView(reader.readLobbies([id]), [id], sessionLookup());
    logger.info(C, "friend_detail", { id, with: view.with.record.n, against: view.against.record.n, uncounted: view.uncounted, bestWorst: view.with.bestWorst, modes: view.with.modes.map((m) => m.mode) });
    return { friend: { ...friend, lastSeenName: reader.readLastNames([id]).get(id) ?? null }, view };
  }

  /** Null unless both are friends and differ; the friends and the view's arrays are in key order. */
  function pairDetail(a: string, b: string): PairDetail | null {
    if (a === b) return null;
    const ids = pairKey(a, b);
    const all = reader.readFriends();
    const [x, y] = ids.map((id) => all.find((f) => f.id === id));
    if (!x || !y) return null;
    const view = friendView(reader.readLobbies(ids), ids, sessionLookup());
    const seen = reader.readLastNames(ids);
    const row = (f: typeof x) => ({ ...f, lastSeenName: seen.get(f.id) ?? null });
    logger.info(C, "pair_detail", { ids, with: view.with.record.n, against: view.against.record.n, uncounted: view.uncounted, bestWorst: view.with.bestWorst, modes: view.with.modes.map((m) => m.mode) });
    return { friends: [row(x), row(y)], view };
  }

  /** By the name they last used, else their id. */
  function neverSuggested(): NeverSuggested {
    const ids = reader.readNeverSuggest();
    const seen = reader.readLastNames(ids);
    return { players: ids.map((id) => ({ id, name: seen.get(id) ?? id })).sort((a, b) => a.name.localeCompare(b.name)) };
  }

  /** Humans often on your team in Friends' set who aren't friends or never-suggest; named by their latest match. */
  function friendSuggestions(): FriendSuggestions {
    const sessionOf = sessionsByGuid(index());
    const skip = new Set([...reader.readFriends().map((f) => f.id), ...reader.readNeverSuggest()]);
    const teammates = reader.readTeammates().filter((t) => !skip.has(t.primaryId));
    // In start order, so each id's last row has the name they used most recently.
    const byId = Map.groupBy(teammates, (t) => t.primaryId);
    let inSet = 0;
    const suggestions = [...byId.entries()].flatMap(([id, rows]) => {
      // Only matches Friends counts make a suggestion, so nobody is suggested from LTMs alone; the name is from any.
      const setRows = rows.filter((r) => inFriendsSet(r.playlistId));
      inSet += setRows.length;
      const matches = new Set(setRows.map((r) => r.guid)).size;
      const sessions = new Set(setRows.map((r) => sessionOf.get(r.guid))).size;
      const name = rows.at(-1)?.name ?? id;
      return matches >= SUGGEST_MATCHES && sessions >= SUGGEST_SESSIONS ? [{ id, name, matches, sessions }] : [];
    });
    logger.info(C, "friend_suggestions", { rows: teammates.length, inSet, suggestions: suggestions.length });
    return { suggestions: suggestions.sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name)) };
  }

  return {
    /** The account the reader is scoped to, or null for every account. */
    account: reader.account,
    sessionList,
    friendSuggestions,
    friends,
    friendDetail,
    pairDetail,
    neverSuggested,
    monthFolds,
    current,
    latest,
    sessionDetail,
    matchDetail,
    period,
    periodRows,
    /** Your played matches from `from` (null: from the start) up to `to`, in start order. */
    playedBetween: mine,
    range,
    playedDays,
    seasons: (): Season[] => reader.readSeasons(),
    /** For the remarks' revenge trigger, which the session page doesn't need sent. */
    demos: (guids: readonly string[]) => reader.readDemos(guids),
    sessionKeyOf: (guid: string) => keyOf(index(), guid),
  };
}

export type Pages = ReturnType<typeof createPages>;
