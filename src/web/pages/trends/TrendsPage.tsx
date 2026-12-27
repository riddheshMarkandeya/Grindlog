// The Trends page: the period controls and year strip, the period's title line, then its stats
// line, the metric tiles, the two charts, and the Clutch, Demos and Tilt sections. The state lives in
// the query string. The controls and the title line are built from the URL and the seasons alone, so
// they stay mounted while a period loads and focus stays on the control used; everything below them
// waits for the period.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { dayOf, periodRange, shiftDay } from "../../../shared/periods";
import { teammateValue } from "../../../shared/teammate-filter";
import { EmptyState } from "../../components/EmptyState";
import { Loading } from "../../components/Loading";
import { useNow } from "../../components/useNow";
import { offeredFriends, parseFilter, teammateMissing } from "../../logic/filter-options";
import { rangeShown } from "../../../shared/trends";
import { chartMode } from "../../logic/trend-chart";
import { ENOUGH_MATCHES, parseTrends, patchTrends, stripYear, trendsPath, type TrendsState } from "../../logic/trends";
import { codeOf } from "../../api";
import { filterValue, picksFilter, picksOf, type PlaylistFilter } from "../../../shared/playlist-filter";
import { useEverPlayed, useFriends, usePeriod, usePlayedDays, useRange, useSaveSettings, useSeasons, useSettings } from "../../queries";
import { Redirect, redirect } from "../../redirect";
import { Clutch } from "./Clutch";
import { Demos } from "./Demos";
import { MetricTiles } from "./MetricTiles";
import { PeriodControls } from "./PeriodControls";
import { RecapLink } from "../season-recap/RecapLink";
import { PeriodHeader, StatsLine } from "./PeriodHeader";
import { Tilt } from "./Tilt";
import { TrendChart } from "./TrendChart";
import styles from "./Trends.module.css";
import { WinLossChart } from "./WinLossChart";

const Title = () => <h1 className="visually-hidden">Trends</h1>;

const NOT_ENOUGH = `Not enough data yet. Trends appear once you've played ${String(ENOUGH_MATCHES)} matches with the tracker running.`;

/** What Trends opens on with nothing saved when there's no most-played mode to go by. */
const LAST_RESORT = picksFilter(["11"]);

/** The modes Trends opens on when the URL names none: the last ones picked, else the most played; null while that loads and is needed. */
function useOpeningPicks(): PlaylistFilter | null {
  const { trendsPicks } = useSettings();
  const history = useEverPlayed();
  const most = history.data?.mostPlayed ?? null;
  const saved = useMemo(() => (trendsPicks === null ? null : picksFilter(trendsPicks)), [trendsPicks]);
  const played = useMemo(() => (most === null ? null : picksFilter([most])), [most]);
  const lastResort = saved === null && played === null && !history.isPending;
  const code = history.error ? codeOf(history.error) : null;
  useEffect(() => {
    if (lastResort) console.info("[grindlog] trends/default_picks", { picks: filterValue(LAST_RESORT), reason: code === null ? "nothing_played" : "failed", code });
  }, [lastResort, code]);
  return saved ?? played ?? (lastResort ? LAST_RESORT : null);
}

/** The state in the URL; `opening` stands in for a missing or bad filter. */
function useTrendsState(opening: PlaylistFilter): TrendsState {
  const [params] = useSearchParams();
  const query = params.toString();
  const { state, bad } = useMemo(() => parseTrends(new URLSearchParams(query), opening), [query, opening]);
  const badKey = bad.join(",");
  useEffect(() => {
    if (badKey) console.warn("[grindlog] trends/bad_param", { params: badKey, query });
  }, [badKey, query]);
  return state;
}

export function TrendsPage() {
  const [params] = useSearchParams();
  // Everything isn't a Trends filter, so it stands for a missing or bad value.
  const named = parseFilter(params.get("filter"), "everything").filter !== "everything";
  return named ? <Trends /> : <TrendsIndex />;
}

/** Trends with no modes in the URL. */
function TrendsIndex() {
  const opening = useOpeningPicks();
  return opening === null ? <TrendsLoading /> : <OpenOn opening={opening} />;
}

/**
 * Writes the opening modes into the URL, so the page has one source for them: a tick saves its picks, and an entry
 * without modes would then read as the new ones, on Back and while the tick is still on its way.
 */
function OpenOn({ opening }: { opening: PlaylistFilter }) {
  const state = useTrendsState(opening);
  return (
    <>
      <TrendsLoading />
      <Redirect to={trendsPath(state)} />
    </>
  );
}

function TrendsLoading() {
  return (
    <>
      <Title />
      <Loading label="Loading your trends…" className={styles.loading} />
    </>
  );
}

function Trends() {
  const state = useTrendsState(LAST_RESORT);
  const saveSettings = useSaveSettings();
  const navigate = useNavigate();
  const location = useLocation();
  const now = useNow();
  const today = dayOf(now);
  const seasons = useSeasons();
  const range = seasons.data ? periodRange(state.spec, { now, seasons: seasons.data }) : null;
  // The period's first and last day; all time starts at your first match under the filter.
  const lastDay = range ? dayOf(range.to - 1) : today;
  const year = stripYear(state.year, lastDay, today);
  const played = usePlayedDays(year, state.filter, state.teammate);
  const { trendsWindow } = useSettings();
  const period = usePeriod(state.spec, state.filter, today, trendsWindow, state.teammate);
  const friends = useFriends();
  // A friend only ever met as an opponent has nothing to filter by here.
  const offered = useMemo(() => (friends.data === undefined ? undefined : offeredFriends(friends.data)), [friends.data]);
  const firstDay = played.data?.firstDay ?? null;
  // While the next period loads, period.data is still the last one: right for the dimmed stats and
  // charts, wrong for anything that names this period (its first day, what it's compared with).
  const current = period.isPlaceholderData ? undefined : period.data;
  const fromDay = range && range.from !== null ? dayOf(range.from) : (current?.firstDay ?? null);
  const days = fromDay !== null && range && range.to > (range.from ?? -Infinity) ? { from: fromDay, last: lastDay < fromDay ? fromDay : lastDay } : null;

  const go = (patch: Partial<TrendsState>) => { void navigate(trendsPath(patchTrends(state, patch))); };

  // Saved on a tick, not when a link opens, so a shared link never changes what Trends opens on. The URL
  // carries the picks, so a failed save loses only the memory of them.
  const onFilter = (filter: PlaylistFilter) => {
    go({ filter });
    const trendsPicks = [...picksOf(filter)];
    saveSettings.mutate({ trendsPicks }, { onError: (error) => { console.warn("[grindlog] trends/picks_save_failed", { trendsPicks, code: codeOf(error) }); } });
  };

  // Once the friends load, an id that isn't one offered goes back to Anyone; replaced, so Back doesn't
  // return to it. Not a patch: the x axis the URL set stays, as the user changed nothing.
  const missing = offered !== undefined && teammateMissing(state.teammate, offered);
  const resetTo = missing ? trendsPath({ ...state, teammate: "anyone" }) : null;
  const missingWith = teammateValue(state.teammate);
  useEffect(() => {
    if (resetTo === null) return;
    console.info("[grindlog] trends/with_reset", { with: missingWith });
    redirect(navigate, resetTo, location);
  }, [resetTo, missingWith, navigate, location]);

  // Logged when the chart's mode or its inputs change, so the console says why By match was shown.
  const chart = period.data ? chartMode(state.x, period.data.buckets, period.data.rolling.length) : null;
  const rolling = period.data?.rolling.length;
  const [mode, auto, withData] = [chart?.mode, chart?.auto, chart?.withData];
  // Asked only of the fresh period, with its window and the state that keyed it, so a range never pairs with the
  // last period's line or window while the next loads. Keyed on the period's answer and never invalidated on its own,
  // so it's refetched only once the line it's drawn over has landed.
  const wantRange = mode === "match" && current !== undefined && rangeShown(state.metric, current.playlistsShown);
  const chanceRange = useRange(state.spec, state.filter, today, current?.window ?? 0, state.metric, state.teammate, period.dataUpdatedAt, wantRange);
  useEffect(() => {
    if (mode !== undefined) console.debug("[grindlog] trends/chart", { mode, auto, withData, rolling });
  }, [mode, auto, withData, rolling]);
  // A day with matches but no session to open has no link; the server's fallback should rule it out.
  // Joined, so the effect's dependency is a value that only changes when the days do.
  const orphans = period.data?.bucket === "day" ? period.data.buckets.filter((b) => b.stats.matches > 0 && b.session === null).map((b) => b.day).join(",") : "";
  useEffect(() => {
    if (orphans) console.warn("[grindlog] trends/day_no_session", { days: orphans.split(",") });
  }, [orphans]);

  // The modes are dimmed by the period's playlists; kept from the last load, so they don't flash while
  // the next period loads.
  const [present, setPresent] = useState<number[] | null>(null);
  const loaded = period.data?.playlistsPresent;
  if (loaded && loaded !== present) setPresent(loaded);

  // A control that disables itself (› reaching this week) keeps focus but can't be used; focus that
  // lands there, or falls to the page, goes to the period's title instead.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shown = trendsPath(state);
  useEffect(() => {
    const at = document.activeElement;
    const lost = at === document.body || (at instanceof HTMLButtonElement && at.disabled);
    if (!lost || !titleRef.current) return;
    console.debug("[grindlog] trends/focus", { to: "title", path: shown });
    titleRef.current.focus();
  }, [shown]);

  if (seasons.isError || (played.isError && !played.data)) {
    return (
      <>
        <Title />
        <EmptyState title="Couldn't load your trends. Is the tracker running?" />
      </>
    );
  }
  if (!seasons.data || !played.data) return <TrendsLoading />;
  if (played.data.totalMatches < ENOUGH_MATCHES) {
    return (
      <>
        <Title />
        <EmptyState title={NOT_ENOUGH} />
      </>
    );
  }

  const ctx = { today, seasons: seasons.data, firstDay };
  return (
    <>
      <Title />
      <PeriodControls
        state={state}
        today={today}
        seasons={seasons.data}
        year={year}
        firstDay={firstDay}
        playedDays={played.data.days}
        selected={days && { from: days.from, to: shiftDay(days.last, 1) }}
        present={present}
        shown={period.data?.playlistsShown ?? []}
        friends={offered ?? []}
        onPeriod={(spec, keepYear) => { go({ spec, year: keepYear ? state.year : null }); }}
        onFilter={onFilter}
        onTeammate={(teammate) => { go({ teammate }); }}
        onYear={(y) => { go({ year: y }); }}
      />
      {range === null ? (
        <EmptyState title="This season isn't in the season table." />
      ) : (
        <>
          <PeriodHeader
            spec={state.spec}
            range={range}
            days={days}
            ctx={ctx}
            view={current}
            titleRef={titleRef}
            onStep={(spec) => { go({ spec, year: null }); }}
            trailing={state.spec.kind === "season" ? <RecapLink seasonId={state.spec.id} running={range.running} /> : undefined}
          />
          <div className={styles.period} aria-busy={period.isPlaceholderData}>
            {period.isError && !period.data ? (
              <EmptyState title="Couldn't load this period. Is the tracker running?" />
            ) : !period.data || (period.isPlaceholderData && period.data.aggregate.matches === 0) ? (
              // The last period's "no matches" would read as this one's while it loads.
              <Loading label="Loading the period…" className={styles.loading} />
            ) : period.data.aggregate.matches === 0 ? (
              <EmptyState title="No matches in this period with these filters." />
            ) : (
              <>
                <StatsLine view={period.data} />
                <MetricTiles view={period.data} metric={state.metric} onMetric={(metric) => { go({ metric }); }} />
                {chart && <TrendChart view={period.data} choice={trendsWindow} range={wantRange ? (chanceRange.data ?? null) : null} metric={state.metric} chart={chart} seasons={seasons.data} onX={(x) => { go({ x }); }} />}
                <WinLossChart view={period.data} state={state} seasons={seasons.data} />
                <Clutch view={period.data} state={state} />
                <Demos view={period.data} />
                <Tilt view={period.data} />
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
