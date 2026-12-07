// One match of the session: the session's match list on the side (hidden-playlist matches dimmed
// between the counted ones), then the match's header, its flag note, the scoreboard (every player,
// from the match's own query), where everyone's touches were, its goal map and your extras.
import { useEffect, useLayoutEffect, useRef } from "react";
import { Link } from "react-router";
import { aggregate } from "../../../shared/aggregate";
import type { PlaylistFilter } from "../../../shared/playlist-filter";
import type { TeammateFilter } from "../../../shared/teammate-filter";
import { playlistInfo } from "../../../shared/playlists";
import type { MatchDetail, MyMatchWire, SessionDetail } from "../../../shared/schemas/responses";
import { ApiError } from "../../api";
import { cx } from "../../components/cx";
import { GoalMap } from "../../components/GoalMap";
import { GoalTimeline } from "../../components/GoalTimeline";
import { Icon, IconLabel } from "../../components/Icon";
import { Section } from "../../components/Section";
import { TouchThirds } from "../../components/TouchThirds";
import { useIndicator } from "../../components/useIndicator";
import { filterValue } from "../../../shared/playlist-filter";
import { clock, whole } from "../../logic/format";
import { flagLines, flagShort, isMyMvp, letter, matchLabel, notInViewFix, recapPath, resultWord, scoreboardTeams, scoreFor, sessionRows, uncountedTag, WHAT_COUNTS, type ScoreTeam } from "../../logic/recap";
import { matchThirdRows, standardPitch } from "../../logic/thirds";
import { useMatchDetail, useSettings } from "../../queries";
import { ExtrasSection } from "./Overview";
import styles from "./MatchView.module.css";

interface Filters { detail: SessionDetail; filter: PlaylistFilter; teammate: TeammateFilter; guid: string }

export function MatchView({ detail, filter, teammate, guid }: Filters) {
  // A counted match, else one of the session's hidden-playlist matches, which has no number.
  const row = sessionRows(detail).find(({ m }) => m.guid === guid);
  return (
    <div className={styles.split}>
      <Rail detail={detail} filter={filter} teammate={teammate} guid={guid} />
      <div className={styles.detail}>
        {row ? <Match detail={detail} m={row.m} n={row.n} /> : <NotInView detail={detail} filter={filter} teammate={teammate} guid={guid} />}
      </div>
    </div>
  );
}

function Rail({ detail, filter, teammate, guid }: Filters) {
  const box = useRef<HTMLElement>(null);
  const { clock: hours } = useSettings();
  // Keeps the open match in view: centred in the list's own scroll box, so the page doesn't move.
  useLayoutEffect(() => {
    const b = box.current;
    const open = b?.querySelector<HTMLElement>("[aria-current=page]");
    if (!b || !open) return;
    b.scrollTop += open.getBoundingClientRect().top - b.getBoundingClientRect().top - (b.clientHeight - open.offsetHeight) / 2;
  }, [guid]);
  useIndicator(box, "[aria-current=page]", "y", guid);

  return (
    <nav ref={box} className={cx(styles.rail, "ind-y", "vt-keep")} aria-label="Matches" data-nav="rail">
      <Link className={styles.all} to={recapPath(detail.key, filter, "matches", teammate)}>
        <IconLabel k="back">All matches</IconLabel><span className={styles.meta}>full numbers table</span>
      </Link>
      <ol>
        {sessionRows(detail).map(({ m, n }) => {
          const mvp = isMyMvp(m);
          const flag = flagShort(m.flags);
          const score = scoreFor(m);
          const playlist = playlistInfo(m.playlistId).name;
          return (
            <li key={m.guid}>
              <Link
                className={cx(styles.row, n === null && styles.uncounted, n !== null && m.result === "win" && styles.win, n !== null && m.result === "loss" && styles.loss)}
                to={recapPath(detail.key, filter, { match: m.guid }, teammate)}
                aria-current={m.guid === guid ? "page" : undefined}
                aria-label={matchLabel(m, n, hours)}
              >
                <i aria-hidden="true">{letter(m.result)}</i>
                <span aria-hidden="true">
                  {playlist} <span className="num">{score}</span>
                  {mvp && <Icon k="mvp" className={styles.ico} />}
                  <span className={styles.meta}>{n === null ? "Not counted" : `#${String(n)}`} · {clock(m.startedAt, hours)}</span>
                </span>
                <span className={styles.flag} title={flag ?? undefined} aria-hidden="true">{flag && <Icon k="flag" className={styles.flagIco} />}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A null `n` is a hidden-playlist match: marked, and its goal map drops out since `detail.goals` holds counted matches only. */
function Match({ detail, m, n }: { detail: SessionDetail; m: MyMatchWire; n: number | null }) {
  const mvp = isMyMvp(m);
  const lines = flagLines(m.flags, m.result);
  const { clock: hours } = useSettings();
  const goals = detail.goals.filter((g) => g.matchGuid === m.guid);
  return (
    <>
      <div className="panel">
        <div className={styles.kpis}>
          <h2 className={cx(styles.title, "display")}>
            <span className="visually-hidden">{n === null ? "Match not counted in stats" : `Match ${String(n)}`}: </span>
            <i className={cx(m.result === "win" && styles.winText, m.result === "loss" && styles.lossText)} aria-hidden="true">{letter(m.result)}</i>
            <span className="visually-hidden">{resultWord(m.result)} </span>
            <b className="num">{scoreFor(m) ?? "–"}</b>
          </h2>
          <div>
            <b>{playlistInfo(m.playlistId).name}</b>
            {n === null && <div className={styles.tag} title={WHAT_COUNTS}>{uncountedTag(m.playlistId)}</div>}
            {/* A hidden match's tag line above already says it isn't counted. */}
            <div className={styles.meta}>{clock(m.startedAt, hours)}{n !== null && ` · match ${String(n)}`}</div>
          </div>
          {mvp && (
            <span className={styles.chip}>
              <Icon k="mvp" className={styles.ico} />MVP{m.flags.includes("mvp_inferred") && " (inferred)"}
            </span>
          )}
        </div>
      </div>
      {lines.length > 0 && (
        <div className={styles.callout} role="note" aria-label="Flagged">
          {lines.map((l) => <p key={l}>{l}</p>)}
        </div>
      )}
      <Scoreboard guid={m.guid} />
      <MatchTimeline guid={m.guid} />
      {standardPitch(m.playlistId) && <MatchTouches guid={m.guid} />}
      {goals.length > 0 && (
        <Section title="Where the goals came from" className={styles.tight}>
          <div className="panel">
            {/* The session's matches, so each mark's title numbers its match as the cards do. */}
            <GoalMap matches={detail.matches} goals={goals} viewKey={m.guid} />
          </div>
        </Section>
      )}
      <ExtrasSection agg={aggregate([m])} matches={[m]} heading="Your match" />
    </>
  );
}

const TEAM_LABEL: Record<ScoreTeam["side"], string> = { yours: "Your team", opponents: "Opponents", blue: "Blue team", orange: "Orange team", unknown: "Unknown team" };
// Blue/orange mean your side and the other side, so the game's teams get no tone when yours is unknown.
const TEAM_TONE: Partial<Record<ScoreTeam["side"], string>> = { yours: styles.blue, opponents: styles.orange };

function Scoreboard({ guid }: { guid: string }) {
  const full = useMatchDetail(guid);
  const data = full.data;
  const me = data?.players.find((p) => p.isMe);
  const teams = data ? scoreboardTeams(data.players, me?.teamNum ?? null) : [];
  const noTeam = teams.find((t) => t.side === "unknown")?.players.length ?? 0;

  // Unseen in real data: a player with no team. They're listed apart; the warn says where.
  useEffect(() => {
    if (noTeam > 0) console.warn("[grindlog] recap/player_no_team", { guid, count: noTeam });
  }, [guid, noTeam]);

  if (full.isError && !data) return <p className={styles.meta}>Couldn't load the scoreboard.</p>;
  if (!data) return <div className={styles.loading} role="status"><span className="visually-hidden">Loading the scoreboard…</span></div>;
  if (!teams.length) return null;
  return (
    <section aria-labelledby="scoreboard-heading">
      <h2 id="scoreboard-heading" className="visually-hidden">Scoreboard</h2>
      <div className={styles.teams}>
        {teams.map((t) => <Team key={t.side} team={t} winner={data.match.winnerTeamNum} />)}
      </div>
    </section>
  );
}

function Team({ team, winner }: { team: ScoreTeam; winner: number | null }) {
  // Only the winner says so: a heading per team that both say it reads as noise.
  const outcome = team.teamNum !== null && team.teamNum === winner ? " · won" : "";
  return (
    <div className={cx("panel", styles.team, TEAM_TONE[team.side])}>
      <h3 className={styles.h3}>{TEAM_LABEL[team.side]}{outcome}</h3>
      <table className="table num">
        <thead>
          <tr>
            <th scope="col">Player</th><th scope="col">Score</th><th scope="col"><abbr title="Goals">G</abbr></th>
            <th scope="col"><abbr title="Assists">A</abbr></th><th scope="col"><abbr title="Saves">Sv</abbr></th><th scope="col"><abbr title="Shots">Sh</abbr></th>
          </tr>
        </thead>
        <tbody>
          {team.players.map((p) => <PlayerRow key={p.playerKey} p={p} />)}
        </tbody>
      </table>
    </div>
  );
}

function PlayerRow({ p }: { p: MatchDetail["players"][number] }) {
  return (
    <tr className={cx(p.isMe && styles.me)}>
      <th scope="row">{p.name}{p.isMe && " (you)"}{p.isBot && <span className={styles.meta}> bot</span>}</th>
      <td>{whole(p.score)}</td><td>{p.goals}</td><td>{p.assists}</td><td>{p.saves}</td><td>{p.shots}</td>
    </tr>
  );
}

/** The goal timeline, from the scoreboard's query; nothing until it has loaded (the scoreboard shows the wait). */
function MatchTimeline({ guid }: { guid: string }) {
  const { data } = useMatchDetail(guid);
  return data ? <GoalTimeline detail={data} className={styles.tight} /> : null;
}

/** Each player's touches by third, from the scoreboard's query; nothing until it has loaded (the scoreboard shows the wait). */
function MatchTouches({ guid }: { guid: string }) {
  const { data } = useMatchDetail(guid);
  if (!data) return null;
  const rows = matchThirdRows(data.players);
  return (
    <Section title="Where the touches were" className={styles.tight}>
      <div className="panel">
        {rows === null ? <p className="muted">No touch data for this match.</p> : (
          <TouchThirds rows={rows} counts>
            Each player's counted touches, split into thirds from their own goal, with their total at the end. Hover a bar for each third.
          </TouchThirds>
        )}
      </div>
    </Section>
  );
}

/** A match page for a guid this session's list doesn't hold under the filters. */
function NotInView({ detail, filter, teammate, guid }: Filters) {
  const full = useMatchDetail(guid);
  const status = full.error instanceof ApiError ? full.error.status : full.error ? "network" : null;
  const elsewhere = full.data?.sessionKey ?? null;
  const f = filterValue(filter);
  const fix = full.data && elsewhere === detail.key
    ? notInViewFix({ playlistId: full.data.match.playlistId, friends: full.data.friends, played: full.data.players.some((p) => p.isMe) }, filter, teammate)
    : null;
  const fixKind = fix?.kind ?? null;

  // Tells a stale link (another session, or gone) from a filter that leaves the match out, and both
  // from a lookup that failed.
  useEffect(() => {
    if (!full.isPending) console.warn("[grindlog] recap/match_not_in_view", { session: detail.key, guid, filter: f, sessionKey: elsewhere, status, fix: fixKind });
  }, [detail.key, guid, f, elsewhere, status, fixKind, full.isPending]);

  if (full.isPending) return <div className={styles.loading} role="status"><span className="visually-hidden">Looking for this match…</span></div>;
  const heading = status === 404 ? "This match isn't here any more." : status !== null ? "Couldn't look up this match." : "This match isn't in this view.";
  return (
    <div className="panel">
      <h2 className={styles.h3}>{heading}</h2>
      <ul className={styles.links}>
        {elsewhere !== null && elsewhere !== detail.key && <li><Link to={recapPath(elsewhere, filter, { match: guid }, teammate)}>Open it in its own session</Link></li>}
        {fix && <li><Link to={recapPath(detail.key, fix.filter, { match: guid }, fix.teammate)}>{fix.label}</Link></li>}
        <li><Link to={recapPath(detail.key, filter, "matches", teammate)}>All matches in this session</Link></li>
      </ul>
    </div>
  );
}
