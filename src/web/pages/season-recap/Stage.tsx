// The season recap's Stage: a full-screen modal <dialog>, one card at a time, then "All cards". Click-through only:
// Back/Next, ←/→/Space, a click on the card (left third back), never auto-advance. No route: Esc or × closes it
// and the browser puts focus back on the opener. Its content, and its queries, exist only while open.
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { ApiError } from "../../api";
import { recapBeats, seasonSpan, stepTo, wallName, type Step } from "../../logic/season-recap";
import { cx } from "../../components/cx";
import { useIds, useSeasonRecap, useSeasons, useSettings } from "../../queries";
import { AllCards } from "./AllCards";
import { Card } from "./Card";
import styles from "./SeasonRecap.module.css";

export type StageFrom = "banner" | "trends";

/** The Stage's dialog and an `open` for the button that shows it; render `element` once, anywhere (it portals to the body). */
export function useStage(from: StageFrom) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [season, setSeason] = useState<number | null>(null);
  // What was seen, for the close line. Logged here: the body unmounts on this same close event, so a listener of
  // its own would be removed before it ran.
  const seenRef = useRef<Seen>({ at: 0, of: 0, grid: false });
  const onClose = () => {
    if (season !== null) console.info("[grindlog] recap/close", { season, ...seenRef.current });
    seenRef.current = { at: 0, of: 0, grid: false };
    setSeason(null);
  };
  const open = (id: number) => {
    // Called from the opener's click, so the dialog restores focus to it on close.
    dialog.current?.showModal();
    setSeason(id);
  };
  // Portalled: an opener may sit inside phrasing content (the Trends head's grey line), where a dialog can't.
  const element = createPortal(
    <dialog ref={dialog} className={styles.stage} aria-label="Season recap" onClose={onClose}>
      {season !== null && <StageBody seasonId={season} from={from} dialog={dialog} seenRef={seenRef} />}
    </dialog>,
    document.body,
  );
  return { open, element };
}

function TopBar({ children, close }: { children?: ReactNode; close: () => void }) {
  return (
    <div className={styles.top}>
      {children ?? <span className={styles.segs} />}
      <button type="button" className={cx(styles.pill, styles.x)} aria-label="Close" onClick={close}>×</button>
    </div>
  );
}

function State({ close, children }: { close: () => void; children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <TopBar close={close} />
      <div className={styles.state} role="status">{children}</div>
    </div>
  );
}

interface Seen { at: number; of: number; grid: boolean }

/** A dialog-level key that isn't a button's or link's own: Space on Back must press Back, not step forward. */
const ownKey = (e: KeyboardEvent, host: HTMLElement | null) => {
  const t = e.target as HTMLElement;
  return t !== host && t.closest("button, a") !== null;
};

function StageBody({ seasonId, from, dialog, seenRef }: {
  seasonId: number;
  from: StageFrom;
  dialog: RefObject<HTMLDialogElement | null>;
  seenRef: RefObject<Seen>;
}) {
  const recap = useSeasonRecap(seasonId);
  const seasons = useSeasons();
  const ids = useIds();
  const settings = useSettings();
  const [index, setIndex] = useState(0);
  const [grid, setGrid] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const close = () => dialog.current?.close();

  const data = recap.data;
  const ready = data?.state === "ready" ? data : null;
  const name = ids.data ? wallName(ids.data, settings.account) : null;
  const span = useMemo(() => (seasons.data ? seasonSpan(seasons.data, seasonId) : null), [seasons.data, seasonId]);
  const beats = useMemo(() => (ready ? recapBeats(ready, { clock: settings.clock, name, span }) : []), [ready, settings.clock, name, span]);
  // A refetch can drop cards (a season edit); the index stays in range.
  const at = stepTo(index, "stay", beats.length).index;
  const gone = recap.error instanceof ApiError && recap.error.status === 404;
  const notReady = data !== undefined && data.state !== "ready";

  useEffect(() => {
    seenRef.current = { at: at + 1, of: beats.length, grid };
  }, [seenRef, at, beats.length, grid]);

  const opened = useRef(false);
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    console.info("[grindlog] recap/open", { season: seasonId, from, cards: beats.length });
    if (ids.data && name === null) console.info("[grindlog] recap/wall_no_name", { season: seasonId });
  }, [ready, seasonId, from, beats.length, ids.data, name]);
  useEffect(() => {
    if (gone) console.warn("[grindlog] recap/unknown_season", { season: seasonId });
  }, [gone, seasonId]);
  useEffect(() => {
    if (notReady) console.info("[grindlog] recap/not_ready", { season: seasonId, state: data.state });
  }, [notReady, seasonId, data?.state]);

  // Each card change (and the first card) puts focus on the card, whose text the live region reads.
  useEffect(() => {
    if (!grid && ready) host.current?.focus();
  }, [at, grid, ready]);

  if (gone) return <State close={close}><p>This season isn&apos;t in the season table.</p></State>;
  if (notReady) return <State close={close}><p>This season&apos;s recap isn&apos;t available any more.</p></State>;
  if (!data) {
    if (recap.isError) {
      return (
        <State close={close}>
          <p>Couldn&apos;t load the season recap. Is the tracker running?</p>
          <button type="button" className={styles.pill} onClick={() => { void recap.refetch(); }}>Retry</button>
        </State>
      );
    }
    return <State close={close}><p>Loading</p></State>;
  }

  const step = (action: Step) => {
    const to = stepTo(at, action, beats.length);
    if (to.done) close();
    else setIndex(to.index);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (grid || ownKey(e, host.current)) return;
    if (e.key === "ArrowRight" || e.key === " ") step("next");
    else if (e.key === "ArrowLeft") step("back");
    else return;
    e.preventDefault();
  };
  // A click on the card steps too (left third back), unless it was on a control or ended a text selection.
  const onCardClick = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a") || document.getSelection()?.toString()) return;
    const r = e.currentTarget.getBoundingClientRect();
    step(e.clientX - r.left < r.width / 3 ? "back" : "next");
  };
  const beat = beats[at];
  const last = at === beats.length - 1;
  return (
    <div className={styles.shell} onKeyDown={onKeyDown}>
      <TopBar close={close}>
        <span className={styles.segs} aria-hidden="true">
          {beats.map((b, i) => <i key={b.id} className={cx(styles.seg, i <= at && styles.segOn)} />)}
        </span>
        <span className={cx(styles.count, "num")}>{at + 1} / {beats.length}</span>
        <button type="button" className={styles.pill} onClick={() => { setGrid(!grid); }}>{grid ? "Card by card" : "All cards"}</button>
      </TopBar>
      <div className={styles.body}>
        {grid ? (
          <AllCards beats={beats} at={at} pick={(i) => { setIndex(i); setGrid(false); }} />
        ) : (
          // The Back and Next buttons are the keyboard and reader path; this click is a pointer shortcut.
          <div className={styles.host} ref={host} tabIndex={-1} aria-live="polite" onClick={onCardClick}>
            {beat && <div key={beat.id} className={styles.fade}><Card beat={beat} /></div>}
          </div>
        )}
      </div>
      {!grid && (
        <div className={styles.nav}>
          <button type="button" className={styles.pill} disabled={at === 0} onClick={() => { step("back"); }}>Back</button>
          <button type="button" className={cx(styles.pill, styles.next)} onClick={() => { step("next"); }}>{last ? "Done" : "Next"}</button>
        </div>
      )}
    </div>
  );
}
