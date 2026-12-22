// The Recap page's season recap banner: "See your season" opens the Stage, a labelled Dismiss is the only thing
// that removes it (opening doesn't). Mounted once above the Recap routes, so a redirect or a move between a
// session's pages doesn't unmount it, its Stage, or re-fire its log.
import { useEffect, useRef, useState } from "react";
import { Outlet } from "react-router";
import { ApiError, codeOf } from "../../api";
import { RECAP_LATEST_KEY, useDismissRecap, useRecapLatest } from "../../queries";
import { useQueryClient } from "@tanstack/react-query";
import { useStage } from "./Stage";
import styles from "./RecapBanner.module.css";

/** The page's h1, focusable, for focus after the banner goes. */
function focusTitle() {
  const h1 = document.querySelector<HTMLElement>("main h1");
  if (!h1) return;
  h1.tabIndex = -1;
  h1.focus();
}

export function RecapBanner() {
  const latest = useRecapLatest();
  const dismiss = useDismissRecap();
  const queryClient = useQueryClient();
  const stage = useStage("banner");
  const [failed, setFailed] = useState(false);
  const banner = latest.data?.banner ?? null;
  const logged = useRef(new Set<number>());

  useEffect(() => {
    if (!banner || logged.current.has(banner.id)) return;
    logged.current.add(banner.id);
    console.info("[grindlog] recap/banner_shown", { season: banner.id });
  }, [banner]);

  const onDismiss = (id: number) => {
    setFailed(false);
    dismiss.mutate(id, {
      onSuccess: () => {
        console.info("[grindlog] recap/banner_dismissed", { season: id });
        focusTitle();
      },
      onError: (e) => {
        // Edited out of ready, or deleted, since it showed: the banner follows the server.
        if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
          console.info("[grindlog] recap/dismiss_refused", { season: id, code: e.code });
          void queryClient.invalidateQueries({ queryKey: RECAP_LATEST_KEY }).then(focusTitle);
          return;
        }
        console.warn("[grindlog] recap/dismiss_failed", { season: id, code: codeOf(e) });
        setFailed(true);
      },
    });
  };

  return (
    <>
      {banner && (
        <section className={styles.banner} aria-label="Season recap">
          <p>{banner.name} is over. Your season recap is ready.</p>
          <div className={styles.actions}>
            {failed && <span className={styles.error} role="alert">Couldn&apos;t dismiss, try again.</span>}
            <button type="button" className="button" aria-haspopup="dialog" onClick={() => { stage.open(banner.id); }}>See your season</button>
            <button type="button" className="button" disabled={dismiss.isPending} onClick={() => { onDismiss(banner.id); }}>Dismiss</button>
          </div>
        </section>
      )}
      {stage.element}
    </>
  );
}

/** The Recap routes' frame: the banner above whichever page shows. */
export function RecapLayout() {
  return (
    <>
      <RecapBanner />
      <Outlet />
    </>
  );
}
