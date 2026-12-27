import { useState, type Key } from "react";

/** The key a multi-select's pick added or removed: it reports the whole new set. */
export function toggledKey(before: readonly string[], after: readonly Key[]): string | undefined {
  const now = after.map(String);
  return now.find((k) => !before.includes(k)) ?? before.find((k) => !now.includes(k));
}

/**
 * A multi-select's value, moved by a tick at once. The filters live in the URL, and a page keeps the old ones until
 * its crossfade swaps; a second tick in between would start from them and lose the first. `value` must keep its
 * identity until the URL changes: a new one reads as the page having caught up, and drops the tick.
 */
export function useTicks<T>(value: T, onChange: (v: T) => void): [T, (v: T) => void] {
  const [last, setLast] = useState(value);
  const [ticked, setTicked] = useState<{ to: T } | null>(null);
  // The page has caught up, or moved some other way (Back): its value is the one to show again.
  if (last !== value) {
    setLast(value);
    setTicked(null);
  }
  return [ticked === null ? value : ticked.to, (to) => { setTicked({ to }); onChange(to); }];
}
