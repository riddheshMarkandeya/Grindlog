/** One day in ms. */
export const DAY_MS = 24 * 60 * 60 * 1000;

// Values v1 keeps fixed; each is meant to become a user setting later.

/** A gap longer than this between matches starts a new session. */
export const SESSION_GAP_MS = 30 * 60 * 1000;
/** Local hour at which a "day" rolls over, so late-night play counts toward the previous day. */
export const DAY_CUTOFF_HOUR = 4;
/** First day of the week, as Date.getDay() numbers it (1 = Monday). */
export const WEEK_START_DAY = 1;
/** The short and long rolling periods, in local days counting today. */
export const ROLLING_SHORT_DAYS = 7;
export const ROLLING_LONG_DAYS = 30;
/** A session's recap compares it with this many local days before it. */
export const BASELINE_DAYS = 30;
/** Comparisons with the baseline need this many of its matches; fewer swing too much to compare with. */
export const BASELINE_MIN_N = 10;
/** The goal lines are at Y ±5120 on the pitch, goal line to goal line 10240 uu. */
export const GOAL_LINE_Y = 5120;
/** The side walls are at X ±4096. */
export const SIDE_WALL_X = 4096;
/** How long raw match data is kept. */
export const RETENTION_DAYS = 90;
/** The game's Stats API (WebSocket, ws://127.0.0.1:49124). */
export const STATS_API_PORT = 49124;
/** The dashboard listens on loopback only. */
export const DASHBOARD_HOST = "127.0.0.1";
/** Required on the shutdown POST, so a cross-site form can't stop the tracker. */
export const SHUTDOWN_HEADER = "X-Grindlog-Shutdown";
/** Required on GET /api/tray, which acks notices, so a cross-site page can't drain the tray's toasts. */
export const TRAY_HEADER = "X-Grindlog-Tray";
/**
 * Required on every other write. The Host check stops DNS rebinding but not a cross-site form POST to
 * 127.0.0.1; a cross-site request can't add a custom header without a preflight, which is never answered.
 */
export const REQUEST_HEADER = "X-Grindlog-Request";
/** The game's per-user Stats API settings file. */
export const STATS_INI = "TAStatsAPI.ini";
/** Where that file usually is, for text that can't name the real path. */
export const USER_INI_HINT = `Documents\\My Games\\Rocket League\\TAGame\\Config\\${STATS_INI}`;
/** The send rate the setup suggests and writes; any value above 0 works. */
export const SUGGESTED_RATE = 30;

/** After a check ends, how long before the dashboard can ask for another (GitHub rate-limits anonymous calls). */
export const UPDATE_CHECK_COOLDOWN_MS = 60_000;
/** How long an asked-for check counts as pending: long enough for a slow installer download, short enough that a request nothing answers can't leave "Checking…" up for good. */
export const UPDATE_CHECK_PENDING_MS = 10 * 60_000;
