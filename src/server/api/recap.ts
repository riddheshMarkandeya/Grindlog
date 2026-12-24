// The season recap's server side: which season a recap is for, its state, the counted matches and
// the dismissed banner. Computed on every read, nothing snapshotted: a season-date edit or a
// recompute shows on the next request. Matches come from Trends' own period path with no filter,
// narrowed to the counted set, so the totals agree with Trends.
import type { Played } from "../../shared/aggregate";
import type { ClutchGoal } from "../../shared/clutch";
import { dayOf, periodRange, seasonsByStart, type PeriodRange, type Season } from "../../shared/periods";
import { isCounted } from "../../shared/playlist-filter";
import { accountsPlayed, coverageOf, RECAP_FLOOR, recapStatus, seasonNumbers, type RecapStatus } from "../../shared/recap";
import { previousSpec } from "../../shared/trends";
import { recapClaims, type ClaimLog, type ClaimsInput } from "../../shared/recap-claims";
import { recapCards, type CardName, type ClutchSkipped, type GatedCard, type NewRecord, type RecapCards } from "../../shared/recap-cards";
import type { RecapLatestResponse, RecapResponse } from "../../shared/schemas/responses";
import type { Db } from "../db/sqlite";
import type { Logger } from "../log";
import type { QueryReader } from "../query/read";
import { cutSessions } from "../query/sessions";
import { dismissKey } from "../recap-meta";
import { ruleVersions } from "../rules/registry";
import type { createPages } from "./pages";

const C = "recap";

/** The rules a recap rests on: its own, and the season range, counted set, local day, clutch, streaks, sessions and noise method its cards and claims build on. */
const RECAP_RULES = [
  "season_recap_floor",
  "season_recap_wait",
  "season_recap_numbers",
  "season_recap_teammates",
  "season_recap_best_night",
  "season_recap_streaks",
  "season_recap_comebacks",
  "season_recap_close_games",
  "season_recap_records",
  "season_recap_claims",
  "season_range",
  "playlist_filters",
  "local_day",
  "clutch_goal_order",
  "clutch_one_goal",
  "clutch_playlists",
  "streaks",
  "session_cut",
  "noise_tier",
  "stood_out",
] as const;

export type DismissResult = { ok: true; latest: RecapLatestResponse } | { ok: false; error: "not_found" } | { ok: false; error: "not_ready"; state: Exclude<RecapStatus["state"], "ready"> };

interface SeasonState {
  range: PeriodRange;
  counted: Played[];
  status: RecapStatus;
}

/** The recap's counted set: one filter for the season and for the earlier matches New records compares against. */
const countedOf = (rows: readonly Played[]) => rows.filter((m) => isCounted(m.playlistId));
/** What a record beat: enough to explain a surprising one from the log alone. */
const recordLog = (r: NewRecord) => ({ kind: r.kind, value: r.value, was: r.was.value, season: r.was.season?.id ?? null });
/** The recap log's card part; a recap that isn't ready logs it empty. */
interface RecapLog {
  clampedDurations: number | null;
  cards: { kept: string[]; gated: GatedCard[] };
  clutchSkipped: ClutchSkipped | null;
  /** Busiest-day matches left out of its time played; null when Best night is gated. */
  busiestDayClamped: number | null;
  earlier: number | null;
  records: ReturnType<typeof recordLog>[];
  /** Every claim test run, kept or not, and why not. */
  claims: ClaimLog[];
  /** The season before the claims compared against, with its decided matches per playlist; null when there's none. */
  previous: ReturnType<typeof previousLog> | null;
  /** Playlists past the claim gate, and how many fell under it. */
  claimPlaylists: { tested: number[]; under: number } | null;
  /** Each account's matches, most first: the split behind the wall's name, without the ids. */
  accounts: number[];
}
const NOT_READY_LOG: RecapLog = {
  clampedDurations: null,
  cards: { kept: [], gated: [] },
  clutchSkipped: null,
  busiestDayClamped: null,
  earlier: null,
  records: [],
  claims: [],
  previous: null,
  claimPlaylists: null,
  accounts: [],
};
function previousLog(p: NonNullable<ClaimsInput["previous"]>) {
  const decided: Record<number, number> = {};
  for (const m of p.matches) if (m.result !== null && m.playlistId !== null) decided[m.playlistId] = (decided[m.playlistId] ?? 0) + 1;
  return { season: p.season, decided, coverage: p.coverage };
}
const keptCards = (cards: RecapCards): CardName[] => (Object.keys(cards) as CardName[]).filter((k) => cards[k] !== null);

export function createRecap({
  reader,
  tracker,
  pages,
  logger,
  now,
}: {
  reader: QueryReader;
  tracker: Db;
  pages: Pick<ReturnType<typeof createPages>, "periodRows" | "playedBetween">;
  logger: Logger;
  now: () => number;
}) {
  /** The one place a season's state is decided; `get` and `latest` both go through it. */
  function stateOf(season: Season, at: number, seasons: readonly Season[]): SeasonState | null {
    const sel = pages.periodRows({ kind: "season", id: season.id }, at, seasons);
    if (!sel) return null;
    const counted = countedOf(sel.rows);
    return { range: sel.range, counted, status: recapStatus(sel.range, at, counted.length) };
  }

  /** A season's state without its matches; only below_floor and ready depend on the count. */
  function stateOnly(season: Season, at: number, seasons: readonly Season[]): RecapStatus["state"] | null {
    const range = periodRange({ kind: "season", id: season.id }, { now: at, seasons });
    if (!range) return null;
    const early = recapStatus(range, at, 0).state;
    return early === "running" || early === "waiting" ? early : (stateOf(season, at, seasons)?.status.state ?? null);
  }

  const isDismissed = (id: number) => tracker.get("SELECT 1 FROM meta WHERE key = ?", dismissKey(id)) !== undefined;

  function find(id: number, route: "get" | "dismiss") {
    const at = now();
    const seasons = reader.readSeasons();
    const season = seasons.find((s) => s.id === id);
    const state = season ? stateOf(season, at, seasons) : null;
    if (!season || !state) {
      logger.info(C, "unknown_season", { season: id, route });
      return null;
    }
    return { season, state, seasons, at };
  }

  /** Your counted matches before the season, in start order: what New records compares against. */
  function earlierThan(range: PeriodRange): Played[] {
    const from = range.from;
    return from === null ? [] : countedOf(pages.playedBetween({ from: null, to: from }));
  }

  /** The season a time falls in, by the same ranges as everywhere else; null before the first season. */
  function seasonFinder(seasons: readonly Season[], at: number) {
    const ranges = seasons.flatMap((s) => {
      const r = periodRange({ kind: "season", id: s.id }, { now: at, seasons });
      return r ? [{ season: { id: s.id, name: s.name }, from: r.from, to: r.to }] : [];
    });
    return (ms: number) => ranges.find((r) => (r.from === null || r.from <= ms) && ms < r.to)?.season ?? null;
  }

  /** A ready season's fact cards, and what the log needs to say about them. */
  function cardsOf(counted: Played[], goals: readonly ClutchGoal[], seasons: readonly Season[], at: number, earlier: Played[]) {
    const results = reader.readResults();
    return recapCards({
      counted,
      goals,
      sessions: cutSessions(results, reader.readBreaks()),
      friends: reader.readFriends(),
      earlier,
      earlierGoals: () => reader.readGoals(earlier.map((m) => m.guid)),
      seasonOf: seasonFinder(seasons, at),
    });
  }

  /**
   * The season directly before by start date, with its counted matches on the same path as any season's and how
   * much of it tracking saw; null for the first season.
   */
  function previousOf(id: number, seasons: readonly Season[], at: number, trackingStartDay: string): ClaimsInput["previous"] {
    const spec = previousSpec({ kind: "season", id }, seasons);
    const prev = spec?.kind === "season" ? seasons.find((s) => s.id === spec.id) : undefined;
    const state = prev ? stateOf(prev, at, seasons) : null;
    if (!prev || !state) return null;
    return { season: { id: prev.id, name: prev.name }, matches: state.counted, coverage: coverageOf(state.range, trackingStartDay) };
  }

  /** A ready season's recap body, and what the log says about its numbers, cards and claims. */
  function readyRecap(
    status: Extract<RecapStatus, { state: "ready" }>,
    head: { id: number; name: string },
    { counted, range }: SeasonState,
    found: { seasons: readonly Season[]; at: number },
  ) {
    const earlier = earlierThan(range);
    // Tracking started at your first counted match ever: the earliest earlier one, else the season's first.
    const trackingStartDay = dayOf(earlier[0]?.startedAt ?? counted[0]?.startedAt ?? range.to);
    const built = seasonNumbers(counted, range, trackingStartDay);
    const goals = reader.readGoals(counted.map((m) => m.guid));
    const cards = cardsOf(counted, goals, found.seasons, found.at, earlier);
    const previous = previousOf(head.id, found.seasons, found.at, trackingStartDay);
    const shown = ["numbers" as const, ...keptCards(cards.cards)];
    const claims = recapClaims({ counted, goals, shownCards: new Set(shown), previous });
    const accounts = accountsPlayed(counted);
    const body: RecapResponse = {
      ...status,
      season: head,
      dismissed: isDismissed(head.id),
      accounts: accounts.map((a) => a.id),
      numbers: built.numbers,
      cards: cards.cards,
      claims: claims.claims,
    };
    const log: RecapLog = {
      clampedDurations: built.clampedDurations,
      cards: { kept: shown, gated: cards.gated },
      clutchSkipped: cards.clutchSkipped,
      busiestDayClamped: cards.busiestDayClamped,
      earlier: earlier.length,
      records: (cards.cards.newRecords ?? []).map(recordLog),
      claims: claims.tested,
      previous: previous && previousLog(previous),
      claimPlaylists: claims.playlists,
      accounts: accounts.map((a) => a.matches),
    };
    return { body, log };
  }

  /** A season's recap, or null for a season that doesn't exist. */
  function get(id: number): RecapResponse | null {
    const found = find(id, "get");
    if (!found) return null;
    const { season, state } = found;
    const { status, counted } = state;
    const head = { id: season.id, name: season.name };
    const { body, log } =
      status.state === "ready" ? readyRecap(status, head, state, found) : { body: { ...status, season: head }, log: NOT_READY_LOG };
    logger.info(C, "recap", {
      season: id,
      state: status.state,
      counted: counted.length,
      floor: RECAP_FLOOR,
      availableAt: "availableAt" in status ? status.availableAt : null,
      ...log,
      rules: ruleVersions(RECAP_RULES),
    });
    return body;
  }

  /**
   * The banner's season: the newest ready recap, newest first by start date, passing over running,
   * waiting and below-floor ones. Null once that one is dismissed: an older recap never comes back.
   */
  function latest(): RecapLatestResponse {
    const at = now();
    const seasons = reader.readSeasons();
    const checked: { season: number; state: RecapStatus["state"] }[] = [];
    let candidate: Season | null = null;
    for (const season of seasonsByStart(seasons).reverse()) {
      const state = stateOnly(season, at, seasons);
      if (!state) continue;
      checked.push({ season: season.id, state });
      if (state === "ready") {
        candidate = season;
        break;
      }
    }
    const dismissed = candidate !== null && isDismissed(candidate.id);
    logger.info(C, "recap_latest", { candidate: candidate?.id ?? null, dismissed, checked });
    return { banner: candidate && !dismissed ? { id: candidate.id, name: candidate.name } : null };
  }

  /** Dismisses a ready recap for good. Anything else is refused, so a recap can't be dismissed before it shows. */
  function dismiss(id: number): DismissResult {
    const found = find(id, "dismiss");
    if (!found) return { ok: false, error: "not_found" };
    const { state } = found.state.status;
    if (state !== "ready") {
      logger.info(C, "dismiss_refused", { season: id, state });
      return { ok: false, error: "not_ready", state };
    }
    tracker.run("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", dismissKey(id), String(now()));
    logger.info(C, "recap_dismissed", { season: id });
    return { ok: true, latest: latest() };
  }

  return { get, latest, dismiss };
}
