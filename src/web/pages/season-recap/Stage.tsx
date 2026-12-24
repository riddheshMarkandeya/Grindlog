// The season recap's Stage: a full-screen modal <dialog>, one card at a time, then "All cards". Click-through only:
// Back/Next, ←/→/Space, a click on the card (left third back), never auto-advance. No route: Esc or × closes it
// and the browser puts focus back on the opener. Its content, and its queries, exist only while open. With motion on
// (useMotion), a step slides the new card in over the old one, which leaves on an inert layer of its own.
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { ApiError } from "../../api";
import { recapBeats, seasonSpan, slideDir, stepTo, wallName, type Step } from "../../logic/season-recap";
import { cx } from "../../components/cx";
import { useIds, useSeasonRecap, useSeasons, useSettings } from "../../queries";
import { AllCards } from "./AllCards";
import { Card } from "./Card";
import { useMotion } from "./motion";
import styles from "./SeasonRecap.module.css";
import { WallShare } from "./WallShare";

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

/** A card change in progress: the card just left and which way it goes. */
interface Slide { from: number; dir: "next" | "back" }

/** A key that belongs to the control it was pressed on: Space on Back must press Back, not step forward. */
const ownKey = (e: KeyboardEvent, host: HTMLElement | null) => {
  const t = e.target as HTMLElement;
  return t !== host && t.closest("button, a, input") !== null;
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
  const motion = useMotion();
  const [slide, setSlide] = useState<Slide | null>(null);
  // The last step was Back: the progress segment it lands on is already full, so it doesn't refill.
  const [back, setBack] = useState(false);
  // Here, not in the share controls: it outlives stepping back, and resets with each opening.
  const [hideFriends, setHideFriends] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const close = () => dialog.current?.close();

  const data = recap.data;
  const ready = data?.state === "ready" ? data : null;
  const name = ids.data && ready ? wallName(ids.data, ready.accounts) : null;
  const span = useMemo(() => (seasons.data ? seasonSpan(seasons.data, seasonId) : null), [seasons.data, seasonId]);
  const beats = useMemo(() => (ready ? recapBeats(ready, { clock: settings.clock, name, span, hideFriends }) : []), [ready, settings.clock, name, span, hideFriends]);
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

  // Each card change (and the first card) puts focus on the card, whose text the live region reads, and starts it at
  // its top: the host is one scroller for every card, so a scrolled tall card would hand its offset to the next.
  useEffect(() => {
    if (grid || !ready || !host.current) return;
    host.current.scrollTop = 0;
    host.current.focus();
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
    if (to.done) { close(); return; }
    const dir = slideDir(at, to.index);
    setSlide(motion && dir ? { from: at, dir } : null);
    setBack(dir === "back");
    setIndex(to.index);
  };
  const pick = (i: number) => {
    setSlide(null);
    setBack(false);
    setIndex(i);
    setGrid(false);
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
  const onWall = beat?.id === "summary";
  // Only while motion is on and the card left still exists: an OS switch to reduced motion mid-slide (no animationend
  // comes), leaving for the grid or a refetch that drops cards can't leave the layer, or the incoming slide, behind.
  const leaving = motion && slide ? beats[slide.from] : undefined;
  const slot = motion
    ? cx(styles.slot, leaving !== undefined && slide !== null && (slide.dir === "back" ? styles.inBack : styles.in))
    : cx(styles.slot, styles.fade);
  return (
    <div className={styles.shell} onKeyDown={onKeyDown} data-motion={motion ? "" : undefined}>
      <TopBar close={close}>
        <span className={styles.segs} aria-hidden="true">
          {beats.map((b, i) => <i key={b.id} className={cx(styles.seg, i <= at && styles.segOn, i === at && !back && styles.segNow)}><i /></i>)}
        </span>
        <span className={cx(styles.count, "num")}>{at + 1} / {beats.length}</span>
        <button type="button" className={styles.pill} onClick={() => { setSlide(null); setGrid(!grid); }}>{grid ? "Card by card" : "All cards"}</button>
      </TopBar>
      <div className={styles.body}>
        {grid ? (
          <AllCards beats={beats} at={at} pick={pick} />
        ) : (
          <>
            {leaving && slide && (
              <div
                key={slide.from}
                className={cx(styles.leaving, slide.dir === "back" && styles.outBack)}
                aria-hidden="true"
                inert
                onAnimationEnd={(e) => { if (e.target === e.currentTarget) setSlide(null); }}
              >
                <Card beat={leaving} />
              </div>
            )}
            {/* The Back and Next buttons are the keyboard and reader path; this click is a pointer shortcut. */}
            <div className={styles.host} ref={host} tabIndex={-1} aria-live="polite" onClick={onCardClick}>
              {beat && <div key={beat.id} className={slot}><Card beat={beat} motion={motion} wallRef={wall} /></div>}
            </div>
          </>
        )}
      </div>
      {!grid && (
        <div className={cx(styles.nav, onWall && styles.navShare)}>
          <button type="button" className={styles.pill} disabled={at === 0} onClick={() => { step("back"); }}>Back</button>
          {onWall && ready && (
            <WallShare
              wall={wall}
              season={ready.season}
              ready={!ids.isPending && !seasons.isPending}
              on={{ name: name !== null, dates: span !== null }}
              hasFriend={ready.cards.teammates !== null}
              hidden={hideFriends}
              setHidden={setHideFriends}
            />
          )}
          <button type="button" className={cx(styles.pill, styles.next)} onClick={() => { step("next"); }}>{last ? "Done" : "Next"}</button>
        </div>
      )}
    </div>
  );
}
