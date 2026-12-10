// The grid stat card: an uppercase label (with an optional icon) over a big condensed value, then an
// optional comparison, a small sub line and a sparkline as children. With onClick it's a toggle
// button, as the Trends cards that pick the charted metric are. The caller writes each part's text;
// `vs` is a node so each page keeps its own direction words for screen readers. `pill` is drawn on
// the card itself, which is positioned for it (a tier pill on the top border).
import type { ReactNode } from "react";
import type { IconKey } from "../logic/icons";
import { cx } from "./cx";
import { Icon } from "./Icon";
import styles from "./StatCard.module.css";

/** `stretch` widens a fixed set of cards to fill the row, instead of leaving the row's end empty. */
export function StatCards({ stretch = false, children }: { stretch?: boolean; children: ReactNode }) {
  return <ul className={cx(styles.cards, stretch && styles.stretch)}>{children}</ul>;
}

/**
 * `vs=""` keeps an empty comparison line (a row of cards that sometimes has none); leave it out to drop
 * the line. `pill` must hold no control, since an `onClick` card is itself a button.
 */
export function StatCard({ label, icon, value, unit, sub, vs, pill, pressed, onClick, children }: {
  label: string; icon?: IconKey | undefined; value: string; unit?: string | null; sub?: string | null; vs?: ReactNode;
  pill?: ReactNode; pressed?: boolean; onClick?: () => void; children?: ReactNode;
}) {
  const body = (
    <>
      <span className={styles.label}>{icon && <Icon k={icon} className={styles.ico} />}{label}</span>
      <b className="num display">{value}{unit && <small>{unit}</small>}</b>
      {pill}
      {vs !== undefined && vs !== null && <span className={styles.vs}>{vs}</span>}
      {sub && <span className={cx(styles.sub, "num")}>{sub}</span>}
      {children}
    </>
  );
  return (
    <li className={styles.item}>
      {onClick ? <button type="button" className={styles.card} aria-pressed={pressed} onClick={onClick}>{body}</button> : <div className={styles.card}>{body}</div>}
    </li>
  );
}
