// The recap headline for a session under a filter: picked on first view, stored, and kept on
// revisits. Only the session still going on is re-fitted as matches land (and a pick made while
// it was, on the first view after); ↻ re-rolls.
import { groupCounts } from "../../shared/comparison";
import { filterValue, type PlaylistFilter } from "../../shared/playlist-filter";
import { teammateValue, type TeammateFilter } from "../../shared/teammate-filter";
import type { Remarks } from "../../shared/schemas/responses";
import type { Pages } from "../api/pages";
import type { Db } from "../db/sqlite";
import type { Logger } from "../log";
import { MOOD_LINES, TRIGGERS } from "./copy";
import { pick, type StoredPick } from "./pick";
import { demoZs, moodOf, triggersFor } from "./triggers";

const C = "remarks";
/** Lines shown in this many of the latest sessions aren't picked again while others are left. */
const RECENT_SESSIONS = 10;

interface PickRow {
  mood_band: string;
  mood_line: string;
  quip_trigger: string | null;
  quip_line: string | null;
  picked_at: number;
}

/** A pick per filter, teammate and account; all accounts adds nothing, so picks stored before accounts still match. */
function keyOf(filter: PlaylistFilter, teammate: TeammateFilter, account: string | null): string {
  const t = teammateValue(teammate);
  const base = t === null ? filterValue(filter) : `${filterValue(filter)}|${t === "solo" ? "solo" : `with:${t}`}`;
  return account === null ? base : `${base}|acct:${account}`;
}

const textOf = (lines: readonly { id: string; text: string }[], id: string) => lines.find((l) => l.id === id)?.text ?? "";

export function createRemarks({ tracker, pages, logger, now = Date.now, rng = Math.random }: { tracker: Db; pages: Pages; logger: Logger; now?: () => number; rng?: () => number }) {
  function recent(): Map<string, number> {
    const rows = tracker.all<{ line_id: string; at: number }>(
      `SELECT line_id, MAX(shown_at) AS at FROM remark_shown
       WHERE session_key IN (SELECT session_key FROM remark_shown GROUP BY session_key ORDER BY MAX(shown_at) DESC LIMIT ?)
       GROUP BY line_id`,
      RECENT_SESSIONS,
    );
    return new Map(rows.map((r) => [r.line_id, r.at]));
  }

  /** Null when the session is unknown or has nothing of yours under the filter. */
  function remarks(key: string, filter: PlaylistFilter, teammate: TeammateFilter, reroll: boolean): Remarks | null {
    const detail = pages.sessionDetail(key, filter, teammate);
    if (!detail?.matches.length) return null;
    const f = keyOf(filter, teammate, pages.account());
    const mood = moodOf(detail.aggregate, detail.comparison);
    const demo = demoZs(detail.comparison);
    const fired = triggersFor({ ...detail, teammate, demos: pages.demos(detail.matches.map((m) => m.guid)) });
    return tracker.transaction(() => {
      const row = tracker.get<PickRow>("SELECT mood_band, mood_line, quip_trigger, quip_line, picked_at FROM remark_picks WHERE session_key = ? AND filter = ?", key, f);
      const stored: StoredPick | null = row ? { moodBand: row.mood_band, moodLine: row.mood_line, quipTrigger: row.quip_trigger, quipLine: row.quip_line } : null;
      const history = recent();
      // A pick made before the session's last match ended saw only part of it, so it's still live.
      const refit = detail.current || (row !== undefined && row.picked_at < detail.endedAt);
      const p = pick({ mood: mood.band, fired, stored, refit, reroll, recent: history, rng });
      const shown = [p.moodLine, p.quipLine].filter((id): id is string => id !== null && id !== stored?.moodLine && id !== stored?.quipLine);
      const changed = p.moodBand !== stored?.moodBand || p.moodLine !== stored.moodLine || p.quipTrigger !== stored.quipTrigger || p.quipLine !== stored.quipLine;
      if (changed || reroll) {
        const at = now();
        tracker.run(
          "INSERT OR REPLACE INTO remark_picks (session_key, filter, mood_band, mood_line, quip_trigger, quip_line, picked_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          key, f, p.moodBand, p.moodLine, p.quipTrigger, p.quipLine, at,
        );
        for (const id of shown) tracker.run("INSERT INTO remark_shown (line_id, session_key, shown_at) VALUES (?, ?, ?)", id, key, at);
        logger.info(C, "remark_picked", {
          sessionKey: key,
          filter: f,
          // A finished session changes only when a stored part stopped being kept: its band moved (a late
          // import, a grown baseline or a rule change), a line or trigger gone, or a pinned trigger
          // displacing the quip (`pinned` says which).
          reason: stored === null ? "first" : reroll ? "reroll" : refit ? "refit" : stored.moodBand !== mood.band ? "band_changed" : "kept_changed",
          storedBand: stored?.moodBand,
          band: p.moodBand,
          computedBand: mood.band,
          z: mood.z,
          n: mood.n,
          // The demo quips fire on these past NOISE_Z; a null z is a gate (few session or baseline matches, no spread).
          demoZ: demo.given.z,
          demoN: demo.given.n,
          takenZ: demo.taken.z,
          takenN: demo.taken.n,
          // Why the mood is the fresh set: no size with enough earlier decided matches, or too few of the session's decided ones at those.
          groups: groupCounts(detail.comparison),
          fired: fired.map((t) => t.id),
          pinned: fired.filter((t) => t.pinned).map((t) => t.id),
          tier: p.tier,
          trigger: p.quipTrigger,
          moodLine: p.moodLine,
          quipLine: p.quipLine,
          shown,
          recentCount: history.size,
          poolExhausted: p.poolExhausted,
        });
      } else if (refit && !detail.current) {
        // The refit kept everything; the pick has now seen the whole session, so it's final.
        const at = now();
        tracker.run("UPDATE remark_picks SET picked_at = ? WHERE session_key = ? AND filter = ?", at, key, f);
        logger.info(C, "remark_final", { sessionKey: key, filter: f, pickedAt: row?.picked_at, endedAt: detail.endedAt, at });
      }
      const quip = p.quipTrigger === null || p.quipLine === null ? null : {
        trigger: p.quipTrigger,
        text: textOf(TRIGGERS[p.quipTrigger].lines, p.quipLine),
        values: fired.find((t) => t.id === p.quipTrigger)?.values ?? {},
      };
      return { mood: { band: p.moodBand, text: textOf(MOOD_LINES[p.moodBand], p.moodLine) }, quip };
    });
  }

  return {
    get: (key: string, filter: PlaylistFilter, teammate: TeammateFilter = "anyone") => remarks(key, filter, teammate, false),
    reroll: (key: string, filter: PlaylistFilter, teammate: TeammateFilter = "anyone") => remarks(key, filter, teammate, true),
  };
}

export type RemarksStore = ReturnType<typeof createRemarks>;
