// The summary's Type wall: the season as stacked display lines, filled and outlined in turn, on a 360×640 node
// (the size the share card exports at). On the Stage it's scaled down to fit the space it has, never up.
import { useLayoutEffect, useRef, useState } from "react";
import type { WallBlock } from "../../logic/season-recap";
import { cx } from "../../components/cx";
import styles from "./SeasonRecap.module.css";

const W = 360;
const H = 640;

export function TypeWall({ wall }: { wall: WallBlock }) {
  const fit = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    const el = fit.current;
    if (!el) return;
    // Layout size, not the bounding box: the wall card's pop-in scales its wrapper, which must not change the fit.
    const measure = () => {
      setK(Math.min(1, el.clientWidth / W, el.clientHeight / H));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { ro.disconnect(); };
  }, []);
  return (
    <div className={styles.wallFit} ref={fit}>
      <div className={styles.wallBox} style={{ width: W * k, height: H * k }}>
        <div className={styles.wall} style={{ transform: `scale(${String(k)})` }}>
          <div className={styles.wallHead}>
            {wall.name && <b>{wall.name}</b>}
            <span>{wall.head}</span>
          </div>
          <div className={styles.wallLines}>
            {wall.lines.map((l, i) => (
              <div key={l.text} className={cx("display", "num", l.outlined && styles.outlined)} style={{ fontSize: wall.sizes[i] }}>{l.text}</div>
            ))}
          </div>
          <div className={styles.wallFoot}>Grindlog</div>
        </div>
      </div>
    </div>
  );
}
