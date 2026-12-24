// One season recap card in its final state: kicker, hero and unit, the line after it, facts, the card's block
// (By playlist bars, the win run, the biggest comeback, the records board or the Type wall), a note and its claim
// lines. Everything shown comes from the Beat, worded and tested in logic/season-recap.ts. With `motion` the same
// final state gets the Kinetic entrance (CSS under [data-motion]); readers only ever get the final text.
import { useEffect, useState, type CSSProperties, type RefObject } from "react";
import { whole } from "../../logic/format";
import { recordLabel } from "../../logic/friends";
import { countAt, kickerWords, type Beat, type Extra, type Seg, type WallBlock } from "../../logic/season-recap";
import { PlaylistRecords } from "../../components/PlaylistRecords";
import { cx } from "../../components/cx";
import { msToken } from "./motion";
import styles from "./SeasonRecap.module.css";
import { TypeWall } from "./TypeWall";

export const hueStyle = (hue: string) => ({ "--hue": `var(${hue})` }) as CSSProperties;
/** An element's place in a staggered entrance. */
const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** The kicker, word by word with motion on; its accessible name stays the whole kicker. */
function Kicker({ text, motion }: { text: string; motion: boolean }) {
  if (!motion) return <h2 className={styles.kicker}>{text}</h2>;
  return (
    <h2 className={styles.kicker}>
      <span className="visually-hidden">{text}</span>
      {kickerWords(text).map((w, i) => (
        <span key={i} aria-hidden="true">{i > 0 && " "}<span className={styles.kw} style={order(i)}>{w}</span></span>
      ))}
    </h2>
  );
}

/** A number hero counting up after the slam. The final text stays in flow (it holds the width and is what readers
 *  get, transparent while counting); the count is an aria-hidden overlay, gone once it reaches the value. */
function CountUp({ to, text }: { to: number; text: string }) {
  const [shown, setShown] = useState<number | null>(0);
  useEffect(() => {
    const delay = msToken("--delay-recap-hero");
    const dur = msToken("--dur-recap-count");
    const t0 = performance.now() + delay;
    let raf = 0;
    const tick = (now: number) => {
      const p = dur > 0 ? (now - t0) / dur : 1;
      if (p >= 1) { setShown(null); return; }
      setShown(countAt(to, p));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); };
  }, [to]);
  return (
    <span className={cx(styles.hero, styles.stack, "display", "num")}>
      <span className={cx(shown !== null && styles.counting)}>{text}</span>
      {shown !== null && <span aria-hidden="true">{whole(shown)}</span>}
    </span>
  );
}

/** A W–L result chip; read aloud as "N won, M lost". */
function Chip({ w, l }: { w: number; l: number }) {
  return (
    <span className={cx(styles.chip, "num")}>
      <span aria-hidden="true"><span className={styles.w}>{whole(w)}</span>–<span className={styles.l}>{whole(l)}</span></span>
      <span className="visually-hidden">{recordLabel({ w, l })}</span>
    </span>
  );
}

export function Segs({ segs }: { segs: readonly Seg[] }) {
  return <>{segs.map((s, i) => (typeof s === "string" ? <span key={i}>{s}</span> : <Chip key={i} w={s.result.w} l={s.result.l} />))}</>;
}

/** The blocks under a fact card's hero; the summary's wall is a card of its own. */
function Block({ extra }: { extra: Exclude<Extra, WallBlock> }) {
  switch (extra.kind) {
    case "bars":
      return (
        <div className={styles.bars}>
          <PlaylistRecords rows={extra.rows} boxed={false} />
          {extra.tail && <p className={styles.tail}><span>{extra.tail.label}</span><span className="num">{extra.tail.matches}</span></p>}
        </div>
      );
    case "streak":
      return (
        <div className={styles.runs} aria-hidden="true">
          {Array.from({ length: extra.blocks }, (_, i) => <i key={i} />)}
          {extra.more > 0 && <span className="num">+{extra.more}</span>}
        </div>
      );
    case "comeback":
      return (
        <div className={styles.comeback}>
          <p>{extra.title}</p>
          <p className={cx(styles.score, "display", "num")}>{extra.score}</p>
          <p className="muted">{extra.day}</p>
        </div>
      );
    case "records":
      return (
        <ul className={styles.board}>
          {extra.rows.map((r) => (
            <li key={r.what}><b className="display num">{r.value}</b><span>{r.what}</span><em>{r.was}</em></li>
          ))}
        </ul>
      );
  }
}

export function Card({ beat, motion = false, wallRef }: { beat: Beat; motion?: boolean; wallRef?: RefObject<HTMLDivElement | null> }) {
  const gate = motion ? "" : undefined;
  if (beat.extra?.kind === "wall") {
    return (
      <article className={styles.wallCard} style={hueStyle(beat.hue)} data-motion={gate}>
        <Kicker text={beat.kicker} motion={motion} />
        {/* The wrapper pops in, not the wall node: that one is what the export draws, even mid-entrance. */}
        <div className={styles.wallIn}><TypeWall wall={beat.extra} wallRef={wallRef} /></div>
      </article>
    );
  }
  let rise = 0;
  const next = () => order(rise++);
  return (
    <article className={styles.card} style={hueStyle(beat.hue)} data-motion={gate}>
      {/* The card's name as giant decoration behind it, drawn by CSS from the attribute: not text to read or contrast-check. */}
      <div className={styles.word} data-word={beat.title} aria-hidden="true" />
      <div className={cx(styles.word, styles.word2)} data-word={beat.title} aria-hidden="true" />
      <div className={styles.content}>
        <Kicker text={beat.kicker} motion={motion} />
        <p className={styles.heroLine}>
          {motion && beat.heroValue !== null
            ? <CountUp to={beat.heroValue} text={beat.hero} />
            : <span className={cx(styles.hero, "display", "num")}>{beat.hero}</span>}
          {beat.unit && <span className={styles.unit}>{beat.unit}</span>}
        </p>
        {beat.after.length > 0 && <p className={cx(styles.after, styles.rise)} style={next()}><Segs segs={beat.after} /></p>}
        {beat.facts.length > 0 && (
          <dl className={cx(styles.facts, styles.rise)} style={next()}>
            {beat.facts.map((f) => (
              <div key={f.label} className={styles.fact}><dt>{f.label}</dt><dd className="num"><Segs segs={f.value} /></dd></div>
            ))}
          </dl>
        )}
        {beat.extra && <div className={styles.rise} style={next()}><Block extra={beat.extra} /></div>}
        {beat.note && <p className={cx(styles.note, styles.rise)} style={next()}>{beat.note}</p>}
        {beat.claims.length > 0 && <ul className={cx(styles.claims, styles.rise)} style={next()}>{beat.claims.map((c) => <li key={c}>{c}</li>)}</ul>}
      </div>
    </article>
  );
}
