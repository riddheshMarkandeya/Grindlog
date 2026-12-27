// A judged number's noise tier as a pill (FEW / USUAL / ▲ HIGHER / ▼ LOWER) and, beside or under it, the average
// and n. The pill is passive: its full sentence is the visible label's hover title and, once, a screen reader's text.
import { avgText, overText, pillTone, tierSentence, type Judged } from "../logic/tiers";
import { cx } from "./cx";
import styles from "./TierPill.module.css";

const LABEL = { few: "few", usual: "usual", higher: "▲ higher", lower: "▼ lower" } as const;

/**
 * `edge` straddles a tile or card's top border at the right (the parent is positioned); `inline` sits in a line of text.
 * `sr={false}` leaves out the screen-reader sentence, for a caller that gives it another way (a button's description).
 */
export function TierPill({ j, placement, sr = true }: { j: Judged; placement: "edge" | "inline"; sr?: boolean }) {
  const tone = pillTone(j);
  const sentence = tierSentence(j);
  return (
    <span className={styles[placement]}>
      <span className={cx(styles.pill, styles[j.tier], tone !== null && styles[tone])} aria-hidden="true" title={sentence}>{LABEL[j.tier]}</span>
      {sr && <span className="visually-hidden">{sentence}</span>}
    </span>
  );
}

/**
 * The average ("30-day avg (1.2)", left out when too few) and n ("12 matches", or "2.4 over 10 of 12 matches"):
 * stacked under a value, or `inline` after the pill on a line of text, dot-separated, with the pill first.
 */
export function TierNote({ j, inline = false }: { j: Judged; inline?: boolean }) {
  const avg = j.tier === "few" ? null : avgText(j);
  return (
    <span className={inline ? styles.line : styles.note}>
      {inline && <TierPill j={j} placement="inline" />}
      {avg !== null && <span>{avg}</span>}
      <span className={styles.n}>{overText(j)}</span>
    </span>
  );
}
