// The season recap's server side: which season a recap is for, its state, the counted matches and
// the dismissed banner. Computed on every read, nothing snapshotted: a season-date edit or a
// recompute shows on the next request. Matches come from Trends' own period path with no filter,
// narrowed to the counted set, so the totals agree with Trends.
import type { Played } from "../../shared/aggregate";
import { dayOf, periodRange, seasonsByStart, type PeriodRange, type Season } from "../../shared/periods";
import { isCounted } from "../../shared/playlist-filter";
import { RECAP_FLOOR, recapStatus, seasonNumbers, type RecapStatus } from "../../shared/recap";
import type { RecapLatestResponse, RecapResponse } from "../../shared/schemas/responses";
import type { Db } from "../db/sqlite";
import type { Logger } from "../log";
import type { QueryReader } from "../query/read";
import { dismissKey } from "../recap-meta";
import { ruleVersions } from "../rules/registry";
import type { createPages } from "./pages";

const C = "recap";

/** The rules a recap rests on: its own three, and the season range, counted set and local day they build on. */
const RECAP_RULES = ["season_recap_floor", "season_recap_wait", "season_recap_numbers", "season_range", "playlist_filters", "local_day"] as const;

export type DismissResult = { ok: true; latest: RecapLatestResponse } | { ok: false; error: "not_found" } | { ok: false; error: "not_ready"; state: Exclude<RecapStatus["state"], "ready"> };

interface SeasonState {
  range: PeriodRange;
  counted: Played[];
  status: RecapStatus;
}

export function createRecap({
  reader,
  tracker,
  pages,
  logger,
  now,
}: {
  reader: QueryReader;
  tracker: Db;
  pages: Pick<ReturnType<typeof createPages>, "periodRows">;
  logger: Logger;
  now: () => number;
}) {
  /** The one place a season's state is decided; `get` and `latest` both go through it. */
  function stateOf(season: Season, at: number, seasons: readonly Season[]): SeasonState | null {
    const sel = pages.periodRows({ kind: "season", id: season.id }, at, seasons);
    if (!sel) return null;
    const counted = sel.rows.filter((m) => isCounted(m.playlistId));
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
    return { season, state };
  }

  /** The day of your first counted match ever, seeded with the season's first so a ready season always has one. */
  function trackingStartDay(seasonFirst: number): string {
    let first = seasonFirst;
    for (const r of reader.readResults()) if (r.played && isCounted(r.playlistId) && r.startedAt < first) first = r.startedAt;
    return dayOf(first);
  }

  /** A season's recap, or null for a season that doesn't exist. */
  function get(id: number): RecapResponse | null {
    const found = find(id, "get");
    if (!found) return null;
    const { season, state } = found;
    const { status, counted, range } = state;
    const head = { id: season.id, name: season.name };
    let body: RecapResponse;
    let clampedDurations: number | null = null;
    if (status.state === "ready") {
      const built = seasonNumbers(counted, range, trackingStartDay(counted[0]?.startedAt ?? range.to));
      clampedDurations = built.clampedDurations;
      body = { ...status, season: head, dismissed: isDismissed(id), numbers: built.numbers };
    } else {
      body = { ...status, season: head };
    }
    logger.info(C, "recap", {
      season: id,
      state: status.state,
      counted: counted.length,
      floor: RECAP_FLOOR,
      availableAt: "availableAt" in status ? status.availableAt : null,
      clampedDurations,
      cards: { kept: status.state === "ready" ? ["numbers"] : [], gated: [] },
      claims: [],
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
