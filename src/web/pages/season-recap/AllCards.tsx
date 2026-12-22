// "All cards": the whole season at once, one thumbnail button per card (its name, kicker and hero). Picking one
// goes back to the Stage at that card. Focus starts on the thumbnail of the card the grid was opened from.
import { useEffect, useRef } from "react";
import type { Beat } from "../../logic/season-recap";
import { cx } from "../../components/cx";
import { hueStyle } from "./Card";
import styles from "./SeasonRecap.module.css";

export function AllCards({ beats, at, pick }: { beats: readonly Beat[]; at: number; pick: (i: number) => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => { current.current?.focus(); }, []);
  return (
    <div className={styles.grid}>
      {beats.map((b, i) => (
        <button
          key={b.id}
          type="button"
          ref={i === at ? current : undefined}
          className={styles.thumb}
          style={hueStyle(b.hue)}
          aria-current={i === at ? "true" : undefined}
          onClick={() => { pick(i); }}
        >
          <span className={styles.thumbTitle}>{b.title}</span>
          <span className={styles.thumbKicker}>{b.kicker}</span>
          <span className={cx(styles.thumbHero, "display", "num")}>{b.hero}</span>
        </button>
      ))}
    </div>
  );
}
