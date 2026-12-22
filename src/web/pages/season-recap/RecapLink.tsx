// The Trends season head's recap entry, at the end of the grey title line: "Season recap" (opens the Stage) for a
// ready recap, the quiet floor line below it, and nothing while the season runs or waits (a date fix may still
// move the count), loads or fails.
import { useSeasonRecap } from "../../queries";
import { useStage } from "./Stage";
import styles from "./RecapLink.module.css";

export function RecapLink({ seasonId, running }: { seasonId: number; running: boolean }) {
  const recap = useSeasonRecap(seasonId, !running);
  const stage = useStage("trends");
  const r = running ? undefined : recap.data;
  return (
    <>
      {r?.state === "below_floor" && <span className={styles.quiet}> · Season recap needs {r.floor} matches; this season has {r.counted}</span>}
      {r?.state === "ready" && (
        <>
          {" · "}
          <button type="button" className={styles.link} aria-haspopup="dialog" onClick={() => { stage.open(seasonId); }}>Season recap</button>
        </>
      )}
      {/* Always mounted: a refetch that hides the link mustn't pull the Stage out from under its reader. */}
      {stage.element}
    </>
  );
}
