// The Stage's one motion gate. Motion on drives a `data-motion` attribute that every Kinetic rule in
// SeasonRecap.module.css is scoped under; without it the Stage is its reduced-motion self (final states, the fade),
// so nothing has to be undone. Per element, not only the media query: the outgoing card renders without it so it
// doesn't replay its entrance as it leaves.
import { useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: no-preference)";

/** True while the OS allows motion; follows a change of the setting while the Stage is open. */
export function useMotion(): boolean {
  const [on, setOn] = useState(() => matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = matchMedia(QUERY);
    const sync = () => { setOn(mq.matches); };
    sync();
    mq.addEventListener("change", sync);
    return () => { mq.removeEventListener("change", sync); };
  }, []);
  return on;
}

/** A duration token from tokens.css in ms (`s` or `ms`); 0 when missing, which shows the final state at once. */
export function msToken(name: string): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  if (!Number.isFinite(n)) return 0;
  return raw.endsWith("ms") ? n : raw.endsWith("s") ? n * 1000 : n;
}
