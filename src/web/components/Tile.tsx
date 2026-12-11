// The big condensed stat tile: a value and an optional icon over an uppercase label, then an optional
// comparison line and an optional small note (one line, or two for a long one), all centred; the caller
// writes the comparison and the note. An optional pill sits on the tile's top border. The recap's
// headline tiles and the Friends page's.
import type { ReactNode } from "react";
import type { IconKey } from "../logic/icons";
import { cx } from "./cx";
import { Icon } from "./Icon";
import styles from "./Tile.module.css";

/** `className` is a page's variant of the row (the Friends zones drop its top margin). */
export function Tiles({ className, children }: { className?: string; children: ReactNode }) {
  return <ul className={cx(styles.tiles, className)}>{children}</ul>;
}

export function Tile({ label, value, icon, vs, pill, note, noteLines = 1 }: {
  label: string; value: string; icon?: IconKey | undefined; vs?: ReactNode; pill?: ReactNode; note?: string; noteLines?: 1 | 2;
}) {
  return (
    <li className={cx(pill ? styles.pilled : undefined)}>
      <b className="num display">
        {icon && <Icon k={icon} className={styles.ico} />}
        {value}
      </b>
      <span className={styles.label}>{label}</span>
      {pill}
      {vs !== undefined && vs !== null && <small className={styles.vs}>{vs}</small>}
      {note && <small className={cx(styles.note, noteLines === 2 && styles.two)} title={note}>{note}</small>}
    </li>
  );
}
