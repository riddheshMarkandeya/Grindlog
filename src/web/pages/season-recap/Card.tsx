// One season recap card in its final state: kicker, hero and unit, the line after it, facts, the card's block
// (By playlist bars, the win run, the biggest comeback, the records board or the Type wall), a note and its claim
// lines. Everything shown comes from the Beat, worded and tested in logic/season-recap.ts.
import type { CSSProperties } from "react";
import { whole } from "../../logic/format";
import { recordLabel } from "../../logic/friends";
import type { Beat, Extra, Seg, WallBlock } from "../../logic/season-recap";
import { PlaylistRecords } from "../../components/PlaylistRecords";
import { cx } from "../../components/cx";
import styles from "./SeasonRecap.module.css";
import { TypeWall } from "./TypeWall";

export const hueStyle = (hue: string) => ({ "--hue": `var(${hue})` }) as CSSProperties;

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

export function Card({ beat }: { beat: Beat }) {
  if (beat.extra?.kind === "wall") {
    return (
      <article className={styles.wallCard} style={hueStyle(beat.hue)}>
        <h2 className={styles.kicker}>{beat.kicker}</h2>
        <TypeWall wall={beat.extra} />
      </article>
    );
  }
  return (
    <article className={styles.card} style={hueStyle(beat.hue)}>
      {/* The card's name as giant decoration behind it, drawn by CSS from the attribute: not text to read or contrast-check. */}
      <div className={styles.word} data-word={beat.title} aria-hidden="true" />
      <div className={cx(styles.word, styles.word2)} data-word={beat.title} aria-hidden="true" />
      <div className={styles.content}>
        <h2 className={styles.kicker}>{beat.kicker}</h2>
        <p className={styles.heroLine}>
          <span className={cx(styles.hero, "display", "num")}>{beat.hero}</span>
          {beat.unit && <span className={styles.unit}>{beat.unit}</span>}
        </p>
        {beat.after.length > 0 && <p className={styles.after}><Segs segs={beat.after} /></p>}
        {beat.facts.length > 0 && (
          <dl className={styles.facts}>
            {beat.facts.map((f) => (
              <div key={f.label} className={styles.fact}><dt>{f.label}</dt><dd className="num"><Segs segs={f.value} /></dd></div>
            ))}
          </dl>
        )}
        {beat.extra && <Block extra={beat.extra} />}
        {beat.note && <p className={styles.note}>{beat.note}</p>}
        {beat.claims.length > 0 && <ul className={styles.claims}>{beat.claims.map((c) => <li key={c}>{c}</li>)}</ul>}
      </div>
    </article>
  );
}
