// The metric tiles: the period's value, its noise tier against the previous period (a pill, the previous value and
// n), a note where one has one (the demos tile's net), and a sparkline over the buckets. A tile picks the metric the
// big chart plots.
import type { PeriodView } from "../../../shared/schemas/responses";
import { trendStats } from "../../../shared/trends";
import { METRICS, metricJudged, metricNote, metricValue, sparkPath, type MetricId } from "../../logic/trends";
import { StatCard, StatCards } from "../../components/StatCard";
import { TierNote } from "../../components/TierPill";
import styles from "./Trends.module.css";

/** Passive: the tile's value and tier are its text, so the line is hidden from screen readers. */
function Sparkline({ path }: { path: string | null }) {
  return (
    <svg className={styles.spark} viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
      {path && <path d={path} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export function MetricTiles({ view, metric, onMetric }: { view: PeriodView; metric: MetricId; onMetric: (m: MetricId) => void }) {
  const cur = trendStats(view.aggregate);
  const prev = view.previous?.aggregate ?? null;
  const buckets = view.buckets.map((b) => b.stats);
  return (
    <div className={styles.tiles} role="group" aria-label="Metric to chart">
      <StatCards stretch>
        {METRICS.map((m) => {
          const j = metricJudged(m.id, view.aggregate, prev);
          return (
            <StatCard
              key={m.id} label={m.label} icon={m.icon} value={metricValue(m.id, cur)} sub={metricNote(m.id, cur)}
              vs={j ? <TierNote j={j} /> : ""} pill={j} pressed={m.id === metric} onClick={() => { onMetric(m.id); }}
            >
              <Sparkline path={sparkPath(m.id, buckets)} />
            </StatCard>
          );
        })}
      </StatCards>
    </div>
  );
}
