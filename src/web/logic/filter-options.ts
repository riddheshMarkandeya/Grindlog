// The playlist and teammate dropdowns' rules, the same on Recap and Trends but for Everything, which only Recap has.
// The filters live in the query string as their API values.
import { inFilter, MODES, picksFilter, picksOf, pickOf, type ModePick, type PlaylistFilter } from "../../shared/playlist-filter";
import { filterParam, teammateParam } from "../../shared/schemas/params";
import { pairKey, withTeammate, type TeammateFilter } from "../../shared/teammate-filter";

/** The filter a query value names; left out is the fallback (the page's own), a bad value is the fallback and `bad`. */
export function parseFilter(value: string | null, fallback: PlaylistFilter): { filter: PlaylistFilter; bad: boolean } {
  if (value === null) return { filter: fallback, bad: false };
  const parsed = filterParam.safeParse(value);
  return parsed.success ? { filter: parsed.data, bad: false } : { filter: fallback, bad: true };
}

export type FilterPage = "recap" | "trends";

/** What a dimmed choice says to a screen reader. */
export const NOT_HERE: Readonly<Record<FilterPage, string>> = { recap: "Not in this session", trends: "Not in this period" };

/** The filter after ticking or unticking a mode. The last untick is Everything on Recap; Trends has none, so there it changes nothing. */
export function togglePick(value: PlaylistFilter, pick: ModePick, page: FilterPage): PlaylistFilter {
  const picks = picksOf(value);
  const next = picksFilter(picks.includes(pick) ? picks.filter((p) => p !== pick) : [...picks, pick]);
  return next === "everything" && page === "trends" ? value : next;
}

/** A match of yours as the filters see it. */
interface FilteredMatch { playlistId: number | null; friends: readonly string[] }

/** Whether any of these matches is under both filters: whether a session still shows something after a pick. */
export const holds = (played: readonly FilteredMatch[], filter: PlaylistFilter, teammate: TeammateFilter): boolean =>
  played.some((m) => inFilter(m.playlistId, filter) && withTeammate(m.friends, teammate));

export interface ModeChoice {
  pick: ModePick;
  label: string;
  /** Nothing of it here (the session or period shown); it can still be ticked. */
  dimmed: boolean;
  /** Never played at all, so it can't be ticked. */
  never: boolean;
}

/**
 * Every mode, in one order whatever was played. `ever` is every playlist you've played (undefined while it loads:
 * nothing is ruled out). A ticked mode is never ruled out, so it can be unticked.
 */
export function modeChoices(value: PlaylistFilter, ever: readonly number[] | undefined, here: (pick: ModePick) => boolean): ModeChoice[] {
  const played = new Set(ever?.map(pickOf));
  const ticked = picksOf(value);
  return MODES.map(({ pick, label }) => ({ pick, label, dimmed: !here(pick), never: ever !== undefined && !played.has(pick) && !ticked.includes(pick) }));
}

/** Which of the two filters a jump to another session keeps when no session fits both: the one just used. */
export type Keep = "filter" | "with";

/** The filters to try when no session fits both, and which one gave way; null when only one is set, so nothing can. */
export function noSessionReset(filter: PlaylistFilter, teammate: TeammateFilter, keep: Keep | undefined): { filter: PlaylistFilter; teammate: TeammateFilter; reset: Keep } | null {
  if (teammate === "anyone") return null;
  return filter === "everything" || keep === "filter" ? { filter, teammate: "anyone", reset: "with" } : { filter: "everything", teammate, reset: "filter" };
}

/** The teammate filter `?with=` names; left out is anyone, a bad value is anyone and `bad`. */
export function parseTeammate(value: string | null): { teammate: TeammateFilter; bad: boolean } {
  if (value === null) return { teammate: "anyone", bad: false };
  const parsed = teammateParam.safeParse(value);
  return parsed.success ? { teammate: parsed.data, bad: false } : { teammate: "anyone", bad: true };
}

/** The friends a "with teammate" filter can name: those on your team in at least one match. */
export const offeredFriends = <F extends { with: { n: number } }>(friends: readonly F[]): F[] => friends.filter((f) => f.with.n > 0);

/** Whether the filter names a friend not offered, so it resets to Anyone. Soloqueue always fits. */
export function teammateMissing(value: TeammateFilter, offered: readonly { id: string }[]): boolean {
  if (value === "anyone" || value === "solo") return false;
  return !value.friends.every((id) => offered.some((f) => f.id === id));
}

/**
 * Why a session's recap resets its teammate filter to Anyone, or null to keep it. `friendsPresent`
 * is the union over the session, so a pair who each played but never together passes the missing
 * check yet lists no match: no summary under the filters.
 */
export function recapReset(value: TeammateFilter, session: { friendsPresent: readonly { id: string }[]; summary: object | null }): "not_in_session" | "not_together" | null {
  if (teammateMissing(value, session.friendsPresent)) return "not_in_session";
  return typeof value === "object" && value.friends.length > 1 && session.summary === null ? "not_together" : null;
}

const ticked = (value: TeammateFilter): readonly string[] => (typeof value === "object" ? value.friends : []);

/** The filter after ticking or unticking a friend in the With list: up to two friends, a pair in key order; the last untick is Anyone, a third tick changes nothing. */
export function toggleFriend(value: TeammateFilter, id: string): TeammateFilter {
  const t = ticked(value);
  if (t.includes(id)) {
    const rest = t.filter((x) => x !== id);
    return rest.length === 0 ? "anyone" : { friends: rest };
  }
  const [only, second] = t;
  if (only === undefined) return { friends: [id] };
  return second === undefined ? { friends: pairKey(only, id) } : value;
}

/** Whether two friends were on your team together, as far as a page can tell. */
export type Together = (a: string, b: string) => boolean;

export interface FriendChoice {
  id: string;
  name: string;
  disabled: boolean;
  /** Why it's greyed, shown under the name; null when it can be ticked. */
  reason: string | null;
  /** Ticking them would show nothing here (the session shown); they can still be ticked. */
  dimmed: boolean;
}

/**
 * The friends in the With list, ticked or greyed. A third friend is greyed once two are ticked; with
 * one ticked, a friend never on your team alongside them is. A ticked friend never is, so it can be
 * unticked. Trends' pairs are thresholded, so its wording doesn't claim "never". `shows` says whether the page would
 * have a match under a teammate filter.
 */
export function friendChoices(value: TeammateFilter, friends: readonly { id: string; name: string }[], together: Together, page: FilterPage, shows: (t: TeammateFilter) => boolean = () => true): FriendChoice[] {
  const t = ticked(value);
  const one = t.length === 1 ? t[0] : undefined;
  const first = one === undefined ? null : { id: one, name: friends.find((f) => f.id === one)?.name ?? "them" };
  return friends.map(({ id, name }) => {
    const checked = t.includes(id);
    let reason: string | null = null;
    if (!checked && t.length >= 2) reason = "Two friends at most";
    else if (!checked && first !== null && !together(first.id, id)) {
      reason = page === "trends" ? `Not enough matches with ${first.name} on your team` : `Never on your team with ${first.name}`;
    }
    return { id, name, disabled: reason !== null, reason, dimmed: !shows(checked ? value : toggleFriend(value, id)) };
  });
}

/** Together when the pair is one of these, each with its ids in key order. While they load (undefined), nobody is ruled out. */
export function pairsTogether(listed: readonly (readonly string[])[] | undefined): Together {
  if (listed === undefined) return () => true;
  const pairs = new Set(listed.map((ids) => ids.join(",")));
  return (a, b) => pairs.has(pairKey(a, b).join(","));
}

/** The closed With button's text. A friend not offered is left out: the filter is about to reset to Anyone. */
export function teammateLabel(value: TeammateFilter, friends: readonly { id: string; name: string }[]): string {
  if (value === "anyone") return "Anyone";
  if (value === "solo") return "Soloqueue";
  const names = value.friends.flatMap((id) => friends.find((f) => f.id === id)?.name ?? []);
  return names.length === 0 ? "Anyone" : names.join(" + ");
}

/** A filter's name, on the closed dropdown and where no dropdown is beside it: up to two modes, or the first and how many more. */
export function filterLabel(filter: PlaylistFilter): string {
  const picks = picksOf(filter);
  const [first, second, ...more] = MODES.filter((m) => picks.includes(m.pick)).map((m) => m.label);
  if (first === undefined) return "Everything";
  if (second === undefined) return first;
  return more.length ? `${first} + ${String(more.length + 1)} more` : `${first} + ${second}`;
}
