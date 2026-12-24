// The Type wall's share controls, in the Stage's bottom row: hide friends' names, copy the wall or save it as a
// 1080×1920 PNG. The wall on screen is the preview and the node that's exported.
import type { RefObject } from "react";
import { IconLabel } from "../../components/Icon";
import { useImageExport } from "../../components/useImageExport";
import { seasonFilename } from "../../logic/share-card";
import styles from "./SeasonRecap.module.css";

/** The wall at its own size, without the Stage's scale. */
const FULL_SIZE = { transform: "none" };

interface Props {
  wall: RefObject<HTMLDivElement | null>;
  season: { id: number; name: string };
  /** Your name and the season's days have loaded or failed: an image can't miss one just for being early. */
  ready: boolean;
  /** Whether each is on the wall, for the log. */
  on: { name: boolean; dates: boolean };
  /** The wall names a friend, so there's something to hide. */
  hasFriend: boolean;
  hidden: boolean;
  setHidden: (hidden: boolean) => void;
}

export function WallShare({ wall, season, ready, on, hasFriend, hidden, setHidden }: Props) {
  const { busy, status, run, clear } = useImageExport({
    node: wall,
    filename: seasonFilename(season.name),
    log: { card: "season", season: season.id, hidden, ...on },
    style: FULL_SIZE,
  });
  const off = !ready || busy;
  return (
    <>
      <div className={styles.share}>
        {hasFriend && (
          <label className={styles.hide}>
            <input
              type="checkbox"
              checked={hidden}
              aria-disabled={busy}
              onChange={(e) => {
                if (busy) return;
                clear();
                setHidden(e.target.checked);
              }}
            />
            Hide friends&apos; names
          </label>
        )}
        {/* aria-disabled, not disabled: a disabled button drops keyboard focus mid-export. */}
        <button type="button" className={styles.pill} aria-disabled={off} onClick={() => { if (!off) void run("copy"); }}><IconLabel k="copy">Copy image</IconLabel></button>
        <button type="button" className={styles.pill} aria-disabled={off} onClick={() => { if (!off) void run("download"); }}><IconLabel k="download">Download PNG</IconLabel></button>
      </div>
      <span className={styles.shareStatus} aria-live="polite">{status}</span>
    </>
  );
}
