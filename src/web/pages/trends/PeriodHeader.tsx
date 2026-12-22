// The period's title line (title with ‹ ›, its days, "still running", what it's compared with) and
// its stats line (W–L, matches, sessions, best win streak, MVPs, the left-early note).
import type { ReactNode, RefObject } from "react";
import type { PeriodRange, PeriodSpec, Season } from "../../../shared/periods";
import type { PeriodView } from "../../../shared/schemas/responses";
import { plural, whole } from "../../logic/format";
import { comparedText, periodTitle, rangeText, showsRunning, stepTarget } from "../../logic/trends";
import { cx } from "../../components/cx";
import { Icon } from "../../components/Icon";
import styles from "./Trends.module.css";

export function PeriodHeader({
  spec,
  range,
  days,
  ctx,
  view,
  titleRef,
  onStep,
  trailing,
}: {
  spec: PeriodSpec;
  range: PeriodRange;
  /** The first and last day shown; null for a period with none yet (a season entered ahead). */
  days: { from: string; last: string } | null;
  ctx: { today: string; seasons: readonly Season[]; firstDay: string | null };
  /** The loaded period, for what it's compared with; undefined while it loads. */
  view: PeriodView | undefined;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onStep: (spec: PeriodSpec) => void;
  /** Shown at the end of the grey line (a season's recap link); it brings its own separator. */
  trailing?: ReactNode;
}) {
  const noun = spec.kind === "week" || spec.kind === "month" || spec.kind === "season" ? spec.kind : null;
  const earlier = noun ? stepTarget(spec, -1, ctx) : null;
  const later = noun ? stepTarget(spec, 1, ctx) : null;
  const parts = [
    days && rangeText(days, ctx),
    showsRunning(spec, range.running) && "still running",
    view && comparedText(spec, { hasPrevious: view.previous !== null, previousMatches: view.previous?.aggregate.matches ?? 0 }, ctx),
  ].filter((p): p is string => typeof p === "string");
  return (
    <div className={styles.head}>
      {noun && (
        <button type="button" className={styles.step} aria-label={`Earlier ${noun}`} disabled={!earlier} onClick={() => { if (earlier) onStep(earlier); }}>‹</button>
      )}
      <h2 className={cx(styles.title, "display")} ref={titleRef} tabIndex={-1}>{periodTitle(spec, ctx)}</h2>
      {noun && (
        <button type="button" className={styles.step} aria-label={`Later ${noun}`} disabled={!later} onClick={() => { if (later) onStep(later); }}>›</button>
      )}
      <span className="muted">{parts.join(" · ")}{trailing}</span>
    </div>
  );
}

export function StatsLine({ view }: { view: PeriodView }) {
  const a = view.aggregate;
  const left = a.leftEarly ?? 0;
  return (
    <div className={styles.stats}>
      <span className={cx(styles.record, "num", "display")}>
        <span className={styles.win}>{a.wins ?? 0}W</span> – <span className={styles.loss}>{a.losses ?? 0}L</span>
      </span>
      <span className="muted">
        {plural(a.matches, "match", "matches")} · {plural(view.sessions, "session")} · best win streak {a.bestWinStreak ?? 0} ·{" "}
        <Icon k="mvp" className={styles.ico} label="MVPs" /> ×{a.mvps ?? 0}
      </span>
      {left > 0 && (
        <span className={styles.flag}><Icon k="flag" className={styles.ico} /> {whole(left)} left early, counted as {left === 1 ? "a loss" : "losses"}</span>
      )}
    </div>
  );
}
