import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { subscribe } from "./client";
import { invalidateFresh, refetchOnLink, staleAfterLive } from "../logic/invalidation";
import { createVersionWatch } from "../logic/version-watch";
import { live } from "./live";

// One per page load, outside the effect: StrictMode runs effects twice in dev, and a second watch
// would take the new version as its baseline and miss the change.
const versionChanged = createVersionWatch();

/** Feeds the events stream into the live store and keeps the query cache fresh. */
export function useLiveEvents(): void {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribe((message) => {
        switch (message.type) {
          case "status":
            live.set({ status: message.data });
            break;
          case "link": {
            const previous = live.get().link;
            // Open again means whatever this tab's Quit stopped is running again.
            live.set(message.link === "open" ? { link: "open", stopped: false } : { link: message.link });
            // Any event published before this open missed the tab.
            if (refetchOnLink(previous, message.link)) {
              console.info("[grindlog] cache/refetch_on_open", { from: previous });
              void invalidateFresh(queryClient);
            }
            break;
          }
          case "match_ended":
          case "session_break":
            void invalidateFresh(queryClient, staleAfterLive);
            break;
          case "records_recomputed":
          case "seasons_changed":
            // A background recompute may have changed any record, and a season change any season period.
            void invalidateFresh(queryClient);
            break;
          case "version": {
            // The tracker restarted as another release (an update or a rollback): this tab's JS
            // and worker are the old build's, so load the new one. Once per page load.
            const change = versionChanged(message.version);
            if (change !== undefined) {
              console.info("[grindlog] reload/version", { from: change.from, to: message.version });
              location.reload();
            }
            break;
          }
        }
      }),
    [queryClient],
  );
}
