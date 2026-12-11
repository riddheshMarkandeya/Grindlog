// The grid stat card: an uppercase label (with an optional icon) over a big condensed value, then an
// optional comparison, a small sub line and a sparkline as children. With onClick it's a toggle
// button, as the Trends cards that pick the charted metric are. The caller writes each part's text;
// `vs` is a node so each page keeps its own direction words for screen readers. `pill` is a judged number's
// tier, drawn on the card itself, which is positioned for it (a tier pill on the top border).
import { useId, type ReactNode } from "react";
import type { IconKey } from "../logic/icons";
import { tierSentence, type Judged } from "../logic/tiers";
import { cx } from "./cx";
import { Icon } from "./Icon";
import styles from "./StatCard.module.css";
import { TierPill } from "./TierPill";

/** `stretch` widens a fixed set of cards to fill the row, instead of leaving the row's end empty. */
export function StatCards({ stretch = false, children }: { stretch?: boolean; children: ReactNode }) {
  return <ul className={cx(styles.cards, stretch && styles.stretch)}>{children}</ul>;
}

/**
 * `vs=""` keeps an empty comparison line (a row of cards that sometimes has none); leave it out to drop
 * the line. On a button card the pill's sentence is the button's description rather than part of its name, so
 * a screen reader reads the label, value and n first and the tier after.
 */
export function StatCard({ label, icon, value, unit, sub, vs, pill, pressed, onClick, children }: {
  label: string; icon?: IconKey | undefined; value: string; unit?: string | null; sub?: string | null; vs?: ReactNode;
  pill?: Judged | null; pressed?: boolean; onClick?: () => void; children?: ReactNode;
}) {
  const descId = useId();
  const j = pill ?? null;
  const described = onClick !== undefined && j !== null;
  const body = (
    <>
      <span className={styles.label}>{icon && <Icon k={icon} className={styles.ico} />}{label}</span>
      <b className="num display">{value}{unit && <small>{unit}</small>}</b>
      {j !== null && <TierPill j={j} placement="edge" sr={!described} />}
      {vs !== undefined && vs !== null && <span className={styles.vs}>{vs}</span>}
      {sub && <span className={cx(styles.sub, "num")}>{sub}</span>}
      {children}
    </>
  );
  return (
    <li className={styles.item}>
      {onClick ? (
        <button type="button" className={styles.card} aria-pressed={pressed} aria-describedby={described ? descId : undefined} onClick={onClick}>{body}</button>
      ) : (
        <div className={styles.card}>{body}</div>
      )}
      {/* A hidden element still gives its text to aria-describedby; outside the button, so it's not in the name. */}
      {described && <span id={descId} hidden>{tierSentence(j)}</span>}
    </li>
  );
}
