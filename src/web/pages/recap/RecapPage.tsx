// The recap routes. `/recap` finds the newest session under the filter and moves to it; a session's
// pages show the picker, the playlist and teammate filters, the tabs, and the Overview, Matches &
// numbers or one match. The filters live in `?filter=` and `?with=`.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Link, NavigationType, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from "react-router";
import { filterValue, type PlaylistFilter as Filter } from "../../../shared/playlist-filter";
import { teammateValue, type TeammateFilter as Teammate } from "../../../shared/teammate-filter";
import { ApiError } from "../../api";
import { EmptyState } from "../../components/EmptyState";
import { Loading } from "../../components/Loading";
import { PlaylistFilter } from "../../components/PlaylistFilter";
import { TeammateFilter } from "../../components/TeammateFilter";
import { filterLabel, holds, noSessionReset, offeredFriends, pairsTogether, parseFilter, parseTeammate, recapReset, teammateLabel, type Keep } from "../../logic/filter-options";
import { hiddenOnlyText, newerSessionText, recapPath, withElsewhereText, type RecapView } from "../../logic/recap";
import { dayOf } from "../../../shared/periods";
import type { LatestSession } from "../../../shared/schemas/responses";
import { useNow } from "../../components/useNow";
import { useEverPlayed, useFriends, useLatestSession, useSessionDetail } from "../../queries";
import { redirect, Redirect } from "../../redirect";
import { GuessCard } from "./GuessCard";
import { IconLabel } from "../../components/Icon";
import { cx } from "../../components/cx";
import { useIndicator } from "../../components/useIndicator";
import { Matches } from "./Matches";
import { MatchView } from "./MatchView";
import { Overview, UncountedLink } from "./Overview";
import { SessionPicker } from "./SessionPicker";
import { ShareButton } from "./ShareCard";
import styles from "./RecapPage.module.css";

function useRecapFilter(): Filter {
  const [params] = useSearchParams();
  const raw = params.get("filter");
  // Memoized, so effects that depend on the filter run when it changes, not on every render.
  const { filter, bad } = useMemo(() => parseFilter(raw, "everything"), [raw]);
  useEffect(() => {
    if (bad) console.warn("[grindlog] recap/bad_filter", { value: raw });
  }, [bad, raw]);
  return filter;
}

function useRecapTeammate(): Teammate {
  const [params] = useSearchParams();
  const raw = params.get("with");
  const { teammate, bad } = useMemo(() => parseTeammate(raw), [raw]);
  useEffect(() => {
    if (bad) console.warn("[grindlog] recap/bad_with", { value: raw });
  }, [bad, raw]);
  return teammate;
}

/** A pick with nothing in this session jumps to the newest session that has it; this is the filter just used, kept if none fits both. */
interface JumpState { keep: Keep }
const isJump = (state: unknown): state is JumpState => typeof state === "object" && state !== null && "keep" in state;
const jumpOf = (state: unknown): JumpState | undefined => (isJump(state) ? state : undefined);

/** The h1 of a state with no session to name, so every page has one; hidden, as the header tab shows the name. */
const Title = () => <h1 className="visually-hidden">Recap</h1>;

/** A state with nothing to recap. */
function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <Title />
      <GuessCard />
      <EmptyState title={title}>{children}</EmptyState>
    </>
  );
}

function RecapLoading() {
  return (
    <>
      <Title />
      <Loading label="Loading the session…" className={styles.loading} />
    </>
  );
}

/** One quiet line linking to a newer session the picks leave out: under Everything, keeping the teammate filter. */
function NewerSession({ newer, teammate }: { newer: NonNullable<LatestSession["newer"]>; teammate: Teammate }) {
  const today = dayOf(useNow());
  return (
    <p className={styles.newer}>
      <Link to={recapPath(newer.key, "everything", "overview", teammate)}>{newerSessionText(newer, today, teammate !== "anyone")}</Link>
    </p>
  );
}

/**
 * One quiet line linking to the newest session when all its matches were in hidden playlists: to its
 * match list, with no teammate, since no friend is offered from hidden matches.
 */
function HiddenOnlySession({ hidden, filter }: { hidden: NonNullable<LatestSession["hiddenOnly"]>; filter: Filter }) {
  const today = dayOf(useNow());
  return (
    <p className={styles.newer}>
      <Link to={recapPath(hidden.key, filter, "matches")}>{hiddenOnlyText(hidden, today)}</Link>
    </p>
  );
}

/**
 * One quiet line when the teammate filter's friends have matches in this session that Friends counts but this pick
 * leaves out. Plain text, pointing at the dropdown beside it.
 * Nothing until the friends list arrives, or the names would read "Anyone". `friendsPresent` won't do: it holds only friends inside the pick.
 */
function WithElsewhere({ n, filter, teammate }: { n: number; filter: Filter; teammate: Teammate }) {
  const friends = useFriends().data;
  if (!friends) return null;
  return <p className={styles.newer}>{withElsewhereText(filterLabel(filter), teammateLabel(teammate, friends), n)}</p>;
}

/** The lines to sessions the filter's latest leaves out: a newer one with no match under the filters, a newer hidden-only one. */
function LaterSessions({ latest, filter, teammate }: { latest: LatestSession; filter: Filter; teammate: Teammate }) {
  return (
    <>
      {latest.newer && <NewerSession newer={latest.newer} teammate={teammate} />}
      {latest.hiddenOnly && <HiddenOnlySession hidden={latest.hiddenOnly} filter={filter} />}
    </>
  );
}

const NOT_ENOUGH = "Not enough data yet. Play a match with the tracker running and its recap appears here.";

export function RecapIndex() {
  const filter = useRecapFilter();
  const teammate = useRecapTeammate();
  const navigate = useNavigate();
  const jump = jumpOf(useLocation().state);
  const latest = useLatestSession(filter, teammate);
  // No session fits both filters: the one not just used gives way, the playlists when neither was.
  const reset = latest.data?.session === null ? noSessionReset(filter, teammate, jump?.keep) : null;
  const gaveWay = reset?.reset;
  useEffect(() => {
    if (gaveWay !== undefined) console.info(`[grindlog] recap/${gaveWay}_reset`, { filter: filterValue(filter), with: teammateValue(teammate), reason: "no_session" });
  }, [gaveWay, filter, teammate]);

  // The state goes along, so the session page can put the focus back on the filter used.
  if (latest.data?.session) return <Redirect to={recapPath(latest.data.session.key, filter, "overview", teammate)} state={jump} />;
  if (reset) return <Redirect to={recapPath(null, reset.filter, "overview", reset.teammate)} state={jump} />;
  if (latest.isError) return <Notice title="Couldn't load the recap. Is the tracker running?" />;
  if (!latest.data) return <RecapLoading />;
  // Nothing under this filter: an empty history, a history of only hidden playlists, or a filter
  // that misses everything played.
  const { playlistsPresent, newer, hiddenOnly } = latest.data;
  if (!playlistsPresent.length && !hiddenOnly) return <Notice title={NOT_ENOUGH} />;
  return (
    <>
      <Title />
      <GuessCard />
      <div className={styles.bar}>
        {/* No session is shown to dim against. */}
        <PlaylistFilter page="recap" value={filter} here={() => true} onChange={(f) => { void navigate(recapPath(null, f)); }} />
      </div>
      {newer || hiddenOnly ? <LaterSessions latest={latest.data} filter={filter} teammate={teammate} /> : <EmptyState title="No matches under this filter yet." />}
    </>
  );
}

export type SessionView = "overview" | "matches" | "match";

export function RecapSession({ view }: { view: SessionView }) {
  const { session = "", guid = "" } = useParams();
  const filter = useRecapFilter();
  const teammate = useRecapTeammate();
  const navigate = useNavigate();
  const location = useLocation();
  const detail = useSessionDetail(session, filter, teammate);
  // Usually cached from /recap's redirect; it says whether this is the filter's latest session.
  const latest = useLatestSession(filter, teammate);
  const page = useRef<HTMLDivElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const filterSelect = useRef<HTMLButtonElement>(null);
  const teammateSelect = useRef<HTMLButtonElement>(null);
  const friends = useFriends().data;
  const pairs = useEverPlayed().data?.friendPairs;
  const ready = detail.data !== undefined;
  const navigation = useNavigationType();
  const shownFilter = filterValue(filter);
  const shownWith = teammateValue(teammate) ?? "anyone";
  const seen = useRef<{ session: string; filter: string; with: string; view: SessionView; guid: string } | null>(null);
  const here: RecapView = useMemo(() => (view === "match" ? { match: guid } : view), [view, guid]);

  // A friend not on your team in this session (under the playlist filter) goes back to Anyone;
  // replaced, so Back doesn't return to the empty view. Soloqueue stays, as paging lands on sessions
  // with no friend. A pair who never played together in it goes back too.
  // The dropdowns jump rather than land here; this is for a URL opened directly.
  // Not on placeholder data: that's the session under the last filters, kept while a tick loads.
  const reset = detail.data === undefined || detail.isPlaceholderData ? null : recapReset(teammate, detail.data);
  useEffect(() => {
    if (!reset) return;
    console.info("[grindlog] recap/with_reset", { with: shownWith, session, reason: reset });
    redirect(navigate, recapPath(session, filter, here, "anyone"), location);
  }, [reset, shownWith, session, filter, here, navigate, location]);

  // While a session loads, the loading state replaces the controls, so the one used loses focus to
  // the page. Once a session is on screen, focus that fell there goes to the picker, the h1 naming
  // the session; after a filter change (not Back or Forward), back to that filter's dropdown, the
  // control just used. Moving between the session's pages unmounts the link used, so focus goes to
  // the open match in the list, or to the open page's tab. Arriving by a filter's jump, focus goes to that filter's dropdown.
  // Focus anywhere else, or arriving any other way, is left be.
  useEffect(() => {
    if (!ready) return;
    const last = seen.current;
    seen.current = { session, filter: shownFilter, with: shownWith, view, guid };
    if (document.activeElement !== document.body) return;
    if (last === null) {
      // A reload keeps the state, but comes as a pop.
      const jumped = navigation === NavigationType.Pop ? undefined : jumpOf(location.state)?.keep;
      if (jumped === undefined) return;
      console.debug("[grindlog] recap/focus", { to: jumped, navigation, session, jump: true });
      (jumped === "filter" ? filterSelect : teammateSelect).current?.focus();
      return;
    }
    const sameSession = last.session === session && last.filter === shownFilter && last.with === shownWith;
    const pushed = navigation !== NavigationType.Pop && last.session === session;
    const filterChange = pushed && last.filter !== shownFilter;
    const withChange = pushed && last.filter === shownFilter && last.with !== shownWith;
    const pageChange = sameSession && (last.view !== view || last.guid !== guid);
    const current = (nav: "rail" | "tabs") => page.current?.querySelector<HTMLElement>(`nav[data-nav=${nav}] [aria-current]`) ?? null;
    let to: "filter" | "with" | "picker" | "rail" | "tab" = "picker";
    let target: HTMLElement | null = pickerButton.current;
    if (filterChange) [to, target] = ["filter", filterSelect.current];
    else if (withChange) [to, target] = ["with", teammateSelect.current];
    else if (pageChange) {
      const rail = view === "match" ? current("rail") : null;
      [to, target] = rail ? ["rail", rail] : ["tab", current("tabs")];
    }
    console.debug("[grindlog] recap/focus", { to, navigation, session, filter: shownFilter, with: shownWith, view });
    target?.focus();
  }, [ready, session, shownFilter, shownWith, navigation, view, guid, location.state]);

  const gone = detail.error instanceof ApiError && detail.error.status === 404;
  // A failed refetch keeps the session on screen, unless the session is gone.
  if (detail.isError && (gone || !detail.data)) {
    return (
      <Notice title={gone ? "This session isn't here any more." : "Couldn't load this session. Is the tracker running?"}>
        <p><Link to={recapPath(null, filter, "overview", teammate)}>Go to the latest session</Link></p>
      </Notice>
    );
  }
  // Waits for the session rather than showing the last one, whose controls would act on old data.
  // The one exception is a filter change on the same session: the previous detail stays as placeholder
  // data, so the list stays open for the next tick. What the dropdowns dim by (`played`) is the whole
  // session's, so it holds; Share (which would carry the old stats) hides.
  if (!detail.data) return <RecapLoading />;

  const d = detail.data;
  /** Stays on this session while it has a match under the filters, else jumps to the newest one that has. */
  const pick = (f: Filter, t: Teammate, keep: Keep) => {
    const stay = holds(d.played, f, t);
    console.debug("[grindlog] recap/pick", { session, filter: filterValue(f), with: teammateValue(t), keep, stay });
    if (stay) void navigate(recapPath(session, f, here, t));
    else void navigate(recapPath(null, f, "overview", t), { state: { keep } satisfies JumpState });
  };
  return (
    <div data-session={d.key} ref={page} aria-busy={detail.isPlaceholderData}>
      <GuessCard />
      <div className={styles.bar}>
        <SessionPicker detail={d} filter={filter} teammate={teammate} view={view === "overview" ? "overview" : "matches"} buttonRef={pickerButton} />
        <div className={styles.end}>
          <PlaylistFilter
            page="recap"
            value={filter}
            here={(p) => holds(d.played, { picks: [p] }, teammate)}
            selectRef={filterSelect}
            onChange={(f) => { pick(f, teammate, "filter"); }}
          />
          {/* Until the friends load, the session's own, so a ticked one keeps their name. */}
          <TeammateFilter
            value={teammate}
            friends={friends ? offeredFriends(friends) : d.friendsPresent}
            together={pairsTogether(pairs)}
            page="recap"
            shows={(t) => holds(d.played, filter, t)}
            selectRef={teammateSelect}
            onChange={(t) => { pick(filter, t, "with"); }}
          />
          {d.summary && !detail.isPlaceholderData && <ShareButton detail={d} summary={d.summary} filter={filter} teammate={teammate} />}
        </div>
      </div>
      <RecapTabs session={session} filter={filter} teammate={teammate} view={view} />
      {d.withElsewhere > 0 && !detail.isPlaceholderData && <WithElsewhere n={d.withElsewhere} filter={filter} teammate={teammate} />}
      {latest.data?.session?.key === d.key && <LaterSessions latest={latest.data} filter={filter} teammate={teammate} />}
      {/* A session of only hidden-playlist matches still lists them on its match pages. */}
      {!d.summary && (view === "overview" || !d.uncounted.length) ? (
        <EmptyState title={d.uncounted.length ? "No counted matches under these filters in this session." : "No matches under these filters in this session."}>
          {d.uncounted.length > 0 && <UncountedLink detail={d} filter={filter} teammate={teammate} />}
        </EmptyState>
      ) : view === "overview" && d.summary ? (
        <Overview detail={d} summary={d.summary} filter={filter} teammate={teammate} />
      ) : view === "matches" ? (
        <Matches detail={d} filter={filter} teammate={teammate} />
      ) : (
        <MatchView detail={d} filter={filter} teammate={teammate} guid={guid} />
      )}
    </div>
  );
}

function RecapTabs({ session, filter, teammate, view }: { session: string; filter: Filter; teammate: Teammate; view: SessionView }) {
  const nav = useRef<HTMLElement>(null);
  useIndicator(nav, "[aria-current]", "x", view === "overview");
  return (
    <nav ref={nav} className={cx(styles.tabs, "ind-x", "vt-keep")} aria-label="Recap pages" data-nav="tabs">
      <Link to={recapPath(session, filter, "overview", teammate)} aria-current={view === "overview" ? "page" : undefined}><IconLabel k="overview">Overview</IconLabel></Link>
      <Link to={recapPath(session, filter, "matches", teammate)} aria-current={view === "matches" ? "page" : view === "match" ? "true" : undefined}><IconLabel k="matches">Matches &amp; numbers</IconLabel></Link>
    </nav>
  );
}
