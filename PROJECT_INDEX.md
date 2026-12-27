# Project index

Grindlog is a personal Rocket League stats tracker: a local Windows tracker first, with a web or
mobile app maybe later. It was called RL Tracker; the internal ids moved to grindlog in step 4's package 1.

## Code layout and commands
- `src/server/` (Bun process: `main.ts` entry, `host.ts` HTTP server and shutdown endpoint,
  `grindlog.ts` the compiled entry (`--supervisor` runs `supervisor.ts`'s restart loop over the same
  exe, `--open` and `--quit` run `launcher.ts`, bare runs `main.ts`), `launcher.ts` the short-lived modes
  (`--open` starts the supervisor detached if nothing answers and opens the dashboard; `--quit`, for the
  installer and updater, asks the tracker to stop and ends supervisors and waiting `--open`s, never a
  recording tracker), `control.ts` probing, listing, ending and starting this install's processes
  (shared with `stop.ts` and `autostart.ts`), `runtime-info.ts` version, channel, Windows and Bun for
  `started` lines, `game-watch.ts` game detection and the "Stats API off" toast, `notifier.ts` routes toasts through the
  tray (acked queue, 10 s PowerShell fallback) or PowerShell (under Grindlog's own app ID `Grindlog.Grindlog` in prod, set on the
  installer's Start menu shortcut; PowerShell's in dev), `tray-view.ts` the pure tray view for `/api/tray` (update lines included), `fs-retry.ts` `renameRetry` (EPERM/EBUSY/EACCES, for antivirus holds), `exit-codes.ts`, `log.ts`
  logger, `paths.ts` per-channel `identity()` (data dir, port, exe, task, shortcut) and paths from it, `storage.ts` opens both DBs, `maintenance.ts` schedules retention and backups, `seasons.ts` the seasons table's writes (with the season-file
  `sync`: an edited row stops following the file, a deleted one goes on `seasons_dismissed`), `seasons-file.ts` parses
  and fetches the repo-root `seasons.json` (`SEASONS_FILE_URL`) daily, 60 s after start (`GRINDLOG_SEASONS_FEED`: `off`, an
  http(s) URL or a file path; `GRINDLOG_SEASONS_DELAY_MS` brings the first run forward for e2e; ends with the
  `seasons_changed` event when it added or moved one), `release-recompute.ts` rebuilds every match record in
  the background when a release build's version differs from tracker.db's `meta.recomputed_version` (dev builds
  never; pauses while a match records; ends with the `records_recomputed` event); `db/`: `sqlite.ts` driver seam, `migrate.ts`, `migrations.ts`,
  `backup.ts`, `retention.ts`; `recorder/`: Stats API client, lifecycle, raw store, dedup,
  summary, checks, `play.ts` live-play view, `extras.ts` stat registry, `read-match.ts`, `thin.ts`
  which old UpdateStates retention deletes); `records/`: `record.ts` summary → rows, `save.ts` writer,
  `recompute.ts`, `rules-diff.ts`); `rules/`: `registry.ts` every stat rule with its version,
  `definitions.ts` renders the doc; `query/`: `read.ts` match records for pages with "you"
  joined (its `account` option narrows every match read to one id's matches; `ids.ts` `effectiveAccount` gives it
  from the `account` setting), `sessions.ts` session cutting, `aggregate.ts` stats, the 30-day baseline and `sampleOf`; `api/`: the
  dashboard API mounted on the host: `index.ts` routes and writes, `pages.ts` composes each page
  (`periodMatches` is the Trends period's match selection, shared by the period and `GET /api/range`, the By match
  line's chance range on demand; `periodRows` the same before any filter, which the season recap reads),
  `recap.ts` the season recap (`GET /api/recap/:id`, `GET /api/recap/latest`, `POST /api/recap/:id/dismiss`; the
  dismissed season in `meta` under `recap-meta.ts`'s key, dropped with its season),
  `events.ts` SSE (`status`, `match_ended`, `session_break`, `records_recomputed`), `router.ts` (a `quiet` route
  logs no 2xx request lines), `static.ts` built web app (every file `Cache-Control: no-cache`); `remarks/`: the recap headline,
  `copy.ts` line pool, `triggers.ts` mood and quip triggers (mood bands by the two-proportion z), `pick.ts` the pure picker, `store.ts`
  stored picks and history); `update/` (WP6a): `checker.ts` the supervisor's check loop (3 min, then 6 h
  plus jitter; prod builds with a baked key only; `checkDue`'s 5 s poll of `request.json` runs a
  dashboard-asked check at once), `feed.ts` GitHub `releases/latest` or the
  `GRINDLOG_UPDATE_FEED` override (http or a folder with `latest.json`) and the candidate pick, `download.ts`
  capped, timed downloads through `.partial`, `minisign.ts` the verifier (node:crypto, both algorithms),
  `state.ts` `<data>/update/state.json` (supervisor writes; the updater alone while `apply` is set),
  `request.json` (`autoApply`, `install`, `checkRequestedAt`) and `start-failure.json` (tracker writes;
  the installer writes the first `request.json` when there's none);
  state.json's `checkedAt`/`finishedAt` are a check's start and end (a request is pending until a check
  starts after it; the manual-check cooldown counts from the end), `view.ts` the tracker's `/api/update`
  view (with `lastApply`) and writes, `fixtures/` real minisign-made signatures; WP6b: `files.ts` download paths and
  `checkInstaller`, `apply-end.ts` `endApply` (how an apply ends, for both sides), `gate.ts` the supervisor's
  30 s apply gate, its startup `resumeApply` and per-tick `settleInterrupted` of an interrupted apply and
  `startApplyGate`, `apply.ts` `runUpdate` (stop, install, health check, rollback), `updater.ts` the
  `--update` entry (`<data>/update/grindlog-updater.exe`, logging to `updater.log`), `health.ts` `waitHealthy`
  (one pid for 2 min passes, 10 min fails), `restore.ts` puts migrated DBs back from pre-migration backups by
  rename, keeping the failed ones in `<data>/failed-update/<version>/`); `db/backup.ts` also backs up raw.db
  before a migration (`raw-…-premigration.db`, kept 24 h), once per schema version (dropped once the DB opens at
  that version with no migration due), after a free-space check
  (`LowDiskError`); `shared/recap.ts` the pure season recap core (states running / waiting / below_floor / ready,
  `RECAP_FLOOR`, `RECAP_WAIT_DAYS`, Season in numbers, coverage and `accountsPlayed`); `shared/recap-cards.ts` the recap's fact cards
  (Teammates, Best night, Streaks, Comebacks, Close games, New records), each gate a registry rule, a gated card null;
  `shared/recap-claims.ts` the recap's claim lines (tested win-rate comparisons on a shown card, positive only at z
  2.5, cap 3, every test returned for the log); `shared/update-text.ts` the last-update sentence the tray and Settings share,
  `src/web/` (the dashboard: Vite + React + React Router + TanStack Query; `main.tsx`, `App.tsx`
  routes, `api.ts` fetch + Zod parse; `events/`: `hub.ts` one `/api/events` stream fanned out to
  tabs from a SharedWorker (`worker.ts`, in-page fallback in `client.ts`; it reads each status's `version`
  leniently first and posts it on its own), `live.ts` header state, `useLiveEvents.ts` refetch on events and
  one reload when the tracker's version changes (`logic/version-watch.ts`); `logic/` pure header logic; `components/` header and empty
  state, `Select.tsx` the single-choice dropdown (React Aria Components' Select, themed in `Select.module.css`), and
  two multi-selects on the same classes with their rules in `logic/filter-options.ts`: `PlaylistFilter.tsx` (any number of
  modes; `togglePick`, `modeChoices`, `holds` for what a session has) and `TeammateFilter.tsx` the With list (up to two
  friends; `friendChoices`),
  `AccountPicker.tsx` the header's account dropdown (2+ confirmed ids; `logic/accounts.ts`), `Icon.tsx` every dashboard icon by `IconKey` (`logic/icons.ts`; Lucide, Phosphor's ball, two drawn),
  `Contribution.tsx` the share bars (Friends and the recap), `TouchThirds.tsx` touches by third (`logic/thirds.ts`),
  `TierPill.tsx` the noise-tier pill and its average/n note (`logic/tiers.ts`: a number judged against a baseline, and
  its words; `fewJudged` the floor-only FEW pill), `Bars.module.css` their shared styles and `BarPct.tsx` a segment's % label that hides where it can't fit,
  `ModeSwitch.tsx` the team size and Online/Private picker, `WlBar.tsx` a thin win/loss bar,
  `PlaylistRecords.tsx` By playlist rows, `useIndicator.ts` the sliding selection indicator (header nav, Recap
  tabs, match rail, X axis, Settings segments, ModeSwitch; `.ind-x`/`.ind-y` in `global.css`);
  `usePageTransition.ts` the shown location behind a view transition (`<main>` rises on a new path, crossfades on
  a new filter; `logic/page-transition.ts`), `redirect.tsx` replace-redirects skipped once the URL has moved on;
  `styles/tokens.css` themes carbon, slate, oled and the motion tokens (durations, easings, springs, `--press`,
  `--rise`; the reduced-motion block zeroes the spatial ones, and a test bans raw durations elsewhere),
  `global.css` the shared `.button`; `pages/trends/chart-motion.ts` the charts' draw-once and tween;
  `pages/trends/Clutch.tsx` the Trends Clutch section, its text from `logic/clutch.ts`;
  `pages/trends/Tilt.tsx` the Trends Tilt section (verdict, two column charts), its text and marks from `logic/tilt.ts`;
  `pages/season-recap/` the season recap: `Stage.tsx` (`useStage`: the full-screen `<dialog>`, one card at a time, Back/Next,
  ←/→/Space, a click with the left third back, All cards; with motion on, a step slides the new card over the old one
  on an inert layer), `Card.tsx` (final state; with `motion`, the Kinetic entrance and the hero count-up), `motion.ts`
  (`useMotion`, the one `data-motion` gate; reduced motion keeps the final states and the fade), `AllCards.tsx`, `TypeWall.tsx` (the summary's 360×640
  node, scaled to fit), `WallShare.tsx` (its Copy, Download and hide-friends'-names controls; exports that node through
  `components/useImageExport.ts`, shared with the session's `ShareCard.tsx`; file name from `seasonFilename` in
  `logic/share-card.ts`), `RecapBanner.tsx` (`RecapLayout`, the banner above every Recap route, with Dismiss) and
  `RecapLink.tsx` (the Trends season head's link or quiet floor line); every string, card gate and claim line from
  `logic/season-recap.ts` (`recapBeats`, `stepTo`, `wallSize`, `wallName`, `seasonSpan`, `countAt`, `slideDir`, `kickerWords`);
  `pages/` placeholders until WP6+),
  `src/tray/` (`Tray.cs` the C# 5 tray exe: polls `/api/tray` every 2 s, icon states (reloaded when the primary monitor's scale changes), menu, balloons; `tray.manifest`
  DPI awareness; `icons/<channel>-<state>.ico` from `bun run icons`; built by `scripts/build-tray.ts`; live
  `tray.test.ts`),
  `src/shared/` (`channel.ts` the baked dev/prod channel and `APP_NAME`, `version.ts` the baked
  `GRINDLOG_VERSION` (null in dev and source runs), `release.ts` release version parsing and compare, installer name, the
  minisign trusted comment and its parser, the update repo URLs, `update-key.ts` the baked `GRINDLOG_UPDATE_KEY`, `constants.ts`, `result.ts` your W/L, `lobby.ts` a match's lines and `Thirds`, `contribution.ts`
  the carry and per-session contribution (shares and touch thirds per mode), `playlists.ts` ID map, `compare-group.ts` which matches a match is compared with (size and kind), `comparison.ts` Recap's session against the 30 days before by group, with the gates, `goal-range.ts`
  close/mid/long, `clutch.ts` Clutch's counted matches, goal order, comebacks, the goal clock (late goals, goals answered,
  late winners) and the period's stats (Trends, the recap's match cards and the remarks share it), `tilt.ts` Tilt's session game number and streak buckets
  and verdict (the server counts, the web reads the verdict), `noise.ts` the house noise method (Wilson, the two z tests
  with the small-baseline guard, the same two stratified by group, tiers and their constants; Recap's "What stood out", Tilt and the Trends tiles read it), `random.ts` the seeded RNG
  and shuffle, `trends.ts` the Trends stats, `rangePair`/`chanceRange` (a By match line's chance range by seeded
  shuffles) and `autoWindow` (the By match window under Auto; the `trendsWindow` setting is picked on the chart), `periods.ts` local days and periods, `playlist-filter.ts` the modes (`MODES`), a filter's picks and scope predicates, `accounts.ts` which account the dashboard shows (server and picker share
  it), `schemas/` API params
  and response shapes),
  `scripts/` (standalone `capture.ts`; `make-icons.ts` packs `src/web/assets/icon.svg` and
  `icon-small.svg` into `src/web/public/favicon.ico`, a teal dev copy (`src/web/assets/favicon-dev.ico`,
  `icon-small-dev.svg`) and the tray set with state dots and a teal dev line into `src/tray/icons/`
  (`bun run icons`, output committed; on dev builds `vite.config.ts` adds the dev favicon and aliases
  `@channel/logo.svg` to the teal logo, and the dev exes embed the teal icon); `build-tray.ts` compiles the tray with `csc.exe`;
  `build-exe.ts` the shared `bun build --compile` args and `COPYRIGHT` (exes, tray, installer; LICENSE repeats it);
  `exe-icon.ts` points a compiled exe's first icon group at the .ico's full set (Bun leaves a 16 px one first;
  the release build and install-autostart run it, and a later Bun that gets it right prints "already right");
  `steps.ts` the release scripts' step runner, `StepFailed` and `retryWhileLocked` (antivirus holds on a fresh exe);
  `build-release.ts` (`bun run build-release [--tag vX.Y.Z]`:
  prod web, exe (its icon fixed) and tray staged in `release/app`, `rcedit.ts` sets `InternalName`, a smoke run of the
  exe with the icon read back, then
  `installer/grindlog.iss` through ISCC into `release/`); `sign-release.ts` (`bun run sign-release vX.Y.Z`: minisign
  a CI draft and upload the `.minisig`); `.github/workflows/release.yml` builds a draft on a `v*` tag; how to
  release: `docs/releasing.md`;
  `stop.ts`, `autostart.ts`, `move-data.ts` (`bun run move-data <from> <to> [--copy]`: a verified
  copy of a data dir without `bin`; a move keeps the source as `<to>.pre-move-backup`), `replay.ts` fake Stats API,
  `import-capture.ts` (also writes records), `recompute.ts`, `make-fixture.ts`, `definitions.ts`,
  `rules-diff.ts`, `screens-data.ts` (`bun run screens-data [--from dir] [--since YYYY-MM-DD] [--max-matches N]`:
  a pseudonymised, leak-scanned copy of a data dir's `tracker.db` in `%TEMP%\grindlog-screens` for the landing
  page's screenshots)), `test/fixtures/`
  (anonymised capture excerpts), `test/e2e/` (Playwright on Node: `fixtures.ts` starts
  `stack.ts` under Bun, which seeds a temp data dir and runs the real tracker against a gated
  replay; `shell.spec.ts`; the `screens` seed copies the screens-data db; `site.spec.ts` tests the landing page
  from disk), `test/site/` (`bun run site:screens`: a prod-look build shot into `site/screens/*.png` and the
  `og.html` template into `site/og.png`).
- Landing page: `site/` (static, no build: `index.html`, `style.css`, `main.js` with the pure `whats-new.js`, the
  lightbox and scroll reveal; CSP meta, no inline scripts; type-checked by `tsconfig.site.json`, kept out of
  the published dir), published by `.github/workflows/pages.yml` on a push to
  master that touches `site/`.
- Root docs: `README.md` (friends first: install, privacy, updates, uninstall, building), `LICENSE` (MIT),
  `THIRD_PARTY_NOTICES.md` (what ships: Bun and zod in the exe, the dashboard's packages; the installer puts it
  and LICENSE next to the app as `.txt`), `CHANGELOG.md` (Keep a Changelog; Unreleased moves to the version at
  release), `CONTRIBUTING.md` (working rules for people and AI agents).
- Agent config: `.claude/skills/stat-honesty/` (the noise checklist every new or changed shown stat answers, with
  worked examples in `references/methods.md`) and `.claude/rules/stat-honesty.md` (loads on the stat code and
  points at the skill).
- `bun run recompute` rebuilds match records in `tracker.db` from `raw.db` (safe with the
  tracker running; never deletes records).
- Rules: `docs/definitions.md` is generated from `src/server/rules/registry.ts` (`bun run
  definitions`, which also writes `src/server/rules/constant-pins.json`; a test fails when out of
  sync or when a constant changed without a version bump). To change a rule, one at a time: edit its entry and bump its
  version, `bun run rules-diff` (recomputes into a scratch DB and reports what moved; read-only on
  the data dir), ADR if past the gate, `bun run definitions`, `bun run deploy`.
- `STATS_API_URL` points `bun run start` at a replay: `bun run scripts/replay.ts <file> --port P`.
- `bun run check` = typecheck + lint (zero warnings) + tests (Vitest under Bun);
  `bun run start` runs the server from source on the dev install's data dir and port 49102;
  `bun run dev` runs it beside the background one (`.dev-data/`, port 49101); `bun run stop`
  stops it (`GRINDLOG_PORT=49101` for dev). `bun run web:dev` serves `src/web` on
  `127.0.0.1:5173` with `/api/` proxied to the dev tracker; `bun run web:build` builds `dist/`.
  `bun run e2e` builds `dist/` and runs Playwright in the installed Chrome (`GRINDLOG_E2E_KEEP=1` keeps
  the temp data dir and its logs). Bun lives at `~/.bun/bin/bun` and may not be on PATH.
- Channel: every source run and the CLI install are the dev channel (`GrindlogDev`, port 49102,
  `grindlog-dev.exe`, task `GrindlogDev`, "Grindlog Dev" with a Dev badge). Only a build with
  `GRINDLOG_CHANNEL=prod` baked in (`--define`, never read at runtime; only `build-release` passes it, with
  `GRINDLOG_VERSION`, and `site:screens` for its web build, which leaves a prod-look `dist/` until the next `e2e`
  or `web:build`) is prod (`Grindlog`, 49100,
  `grindlog.exe`), so a friend's install and the developer's share no data, port, task or exe.
- Background: `bun run install-autostart` compiles `grindlog-dev.exe` and the dashboard (`bin\web`,
  which the tracker serves) into `%LOCALAPPDATA%\GrindlogDev\bin\`, registers the `GrindlogDev`
  logon task (`grindlog-dev.exe --supervisor`) and adds the `Grindlog Dev.lnk` Start menu app shortcut
  (`grindlog-dev.exe --open`: starts the tracker if needed, then opens `http://127.0.0.1:49102/`; it
  replaces older installs' `Grindlog Dev.url`). It runs that snapshot, not the repo. `bun run deploy` ships code
  changes: check, e2e, then install-autostart (builds while the old one records, then swaps and
  restarts), then recompute. `uninstall-autostart` removes the task, both shortcut kinds and `bin`.
- Data and logs: `%LOCALAPPDATA%\GrindlogDev\` (`logs\tracker.log`, `logs\supervisor.log` and `logs\launcher.log` (`--open`/`--quit`),
  5 × 5 MB, JSON lines); `GRINDLOG_DATA_DIR` overrides it for tests and dev runs. Also `tracker.db` (settings, seasons,
  IDs, match records, `meta` app state such as the last recomputed version; backed up to `backups/`, 7 kept), `raw.db` (raw events; after 90 days a
  match's UpdateStates are thinned to the scoreboard changes, with its car stats and camera
  snapshotted in `retention_matches`; a flagged match is kept whole, as is one whose thinned
  rebuild gives a different record (`retention/thin_mismatch`), and every other event is kept).

## Decisions
- `docs/decisions/2026-12-24-tray-quit-exit-code.md`: the tray's Quit exits 86, not 0, because a kill can exit 0;
  corrects the tray process model's "only 0 means quit".
- `docs/decisions/2026-11-18-season-file-in-repo.md`: new seasons from `seasons.json` in the repo, fetched daily;
  scraping and a migration per release rejected; the user's edits and deletes always win.
- `docs/decisions/2026-11-10-tray-view-contract.md`: `/api/tray` (header-gated GET, view from the pure `trayView`);
  toasts through the tray, acked with a 10 s PowerShell fallback; acks name the tracker run; `/`-only urls.
- `docs/decisions/2026-11-10-tray-process-model.md`: the tray exe as a second supervised child; its own exit code for Quit
  (86 since 2026-12-24), 3 = stdin closed; the quit protocol and own-pid check; tray logs through `supervisor.log`; corrects Task
  Scheduler End (it ends the whole tree).
- `docs/decisions/2026-10-21-query-sessions-baseline.md`: sessions cut at read time over every
  match, key = first match's GUID; baseline = 30 days before the session; "everything" leaves out
  private and offline (since replaced: Recap's Everything has private in, under the playlist multiselect plan).
- `docs/decisions/2026-10-20-raw-thinning.md`: retention thins old UpdateStates and keeps every
  other event; dense outputs snapshotted; flagged matches kept whole; dense rules in the registry.
- `docs/decisions/2026-10-20-rule-registry-versions.md`: one rule registry generates the
  definitions doc; each match stores the rule versions it was computed under; rules-diff warns per
  match, reviews per column.
- `docs/decisions/2026-10-20-match-extras-play-view.md`: match extras and goal points read one
  live-play view; shot, aerial, touch, woodwork and goal-origin rules; registry with ranges.
- `docs/decisions/2026-10-20-match-records-per-player.md`: match records cover every player and
  "you" is joined at read time; result with no winner; camera share; final player stats.
- `docs/decisions/2026-10-19-supervisor-autostart.md`: the background tracker is a compiled
  snapshot run by a supervisor exe from a logon task; exit codes; the port as single-instance guard.
- `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`: recorder reads the Stats API over
  WebSocket, stores raw and dedups on read, attribution to a match is final at write time.
- `docs/decisions/2026-10-16-bun-runtime.md`: Bun runtime, Vitest under Bun, Playwright on Node;
  Task Scheduler doesn't restart a crashed task.

## Plans
Newest first. Decisions, Plans and Research together hold at most 50 entries; decisions and research are
never archived, so when the total passes 50, move the oldest plan entries (a plan with its review) to the top
of Plans in [`PROJECT_INDEX_ARCHIVE.md`](PROJECT_INDEX_ARCHIVE.md).
- `docs/reviews/2026-12-26-playlist-multiselect-step1.md` and `-step2.md`: compare at each team size, and the picker: review summaries (2 and 3 rounds, 1 deferred each).
- `docs/plans/2026-12-26-playlist-multiselect.md`: step 1, Recap compares at each team size (stratified z, measured); step 2, the playlist picker as a multiselect on Recap and Trends.
- `docs/reviews/2026-12-21-season-recap-wp4a-stage.md`: season recap WP4a review summary (2 rounds, nothing deferred).
- `docs/plans/2026-12-15-season-recap-wp4a-stage.md`: season recap WP4a, the Stage with every card in its final
  state, All cards, the Type wall (display only), the Recap banner with Dismiss and the Trends link; wording in
  `logic/season-recap.ts`; WP4 split into WP4a and WP4b (motion), sharing stays WP5 (user 2026-12-15).
- `docs/plans/2026-12-15-season-recap-wp3-claim-lines.md`: season recap WP3, claim lines on a `ready` recap:
  `shared/recap-claims.ts` (teammates, overtime, late goals, previous season per playlist; Ranked Doubles vs
  Standard), positive only at z 2.5, cap 3, the seeded permutation null; Tilt dropped (user 2026-12-15).
- `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`: season recap WP2, the fact cards' data on a `ready` recap:
  `shared/recap-cards.ts` (Teammates, Best night, Streaks, Comebacks, Close games, New records, each gated; firsts
  dropped, user 2026-12-14) and six registry rules.
- `docs/plans/2026-12-14-season-recap-wp1-core.md`: season recap WP1, the server core: `shared/recap.ts` (states
  running / waiting / below_floor / ready, the 30 floor, the 3-day wait, Season in numbers, coverage) and
  `api/recap.ts` (`GET /api/recap/:id`, `GET /api/recap/latest`, `POST /api/recap/:id/dismiss`).
- `docs/reviews/2026-12-15-season-recap-wp3-claim-lines.md`: season recap WP3 review summary (2 rounds, nothing deferred).
- `docs/reviews/2026-12-14-season-recap-wp1-core.md`: season recap WP1 review summary (2 rounds, nothing deferred).
- `docs/plans/2026-12-12-season-recap-map.md`: the season recap map (charted 2026-12-12): a story of what only Grindlog
  knows after one Season in numbers card, click-through cards plus a reopenable one-page view, the shared counted set,
  no quips, a 9:16 share card, a fixed card list with per-card gates and per-playlist claim lines, a 30-match floor, a Kinetic type stage and a Type wall share card, compute on read; year recap and a playstyle classifier out. Frozen 2026-12-14;
  built as WP1–WP5 (`git log --grep="season recap WP"`).
- `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`: stats honesty WP4, Clutch, Demos, Tilt and Friends on the noise
  tiers: the FEW pill under MIN_N (`fewJudged`) on tiles, rungs and the scorebug; Leads held; the Tilt streak hint;
  best/worst on Wilson floor vs ceiling; the Friends Diff coloured past z 2.5 (`diffJudged`); rules `few_floor`,
  `friends_best_worst`, `friends_compare`, `clutch_goal_order` v2. Review log inside (3 rounds).
- `docs/reviews/2026-12-11-wp4-clutch-friends-tiers.md`: stats honesty WP4 review summary (3 rounds; best/worst pick
  fixed, nothing deferred).
- `docs/plans/2026-12-10-wp3-trends-tiers.md`: stats honesty WP3, Trends on the noise tiers: tiles against the previous
  period, a button card's tier sentence as `aria-describedby`, the team-size note (`playlistsShown`), the chance range on
  every By match line (A5 measurement; per-game over one team size only), the Auto window on the chart (the period's
  `window`); rules `trends_tiers`, `chance_range`, `rolling_window`. Review log inside (3 rounds).
- `docs/reviews/2026-12-11-wp3-trends-tiers.md`: stats honesty WP3 review summary (3 rounds; duel ranges, the range
  kept out of cache invalidation by the user's pick; three Watch list items).
- `docs/plans/2026-12-10-wp2-recap-tiers.md`: stats honesty WP2, Recap on the noise tiers: Win % and Shooting % by the
  two-proportion z, per-game cards on their own tier (no cap), the CE tier pill (`TierPill`), shared `logic/tiers.ts`
  (`Judged`, the tier sentences) for WP3 and WP4; mood bands at z 1 and 2.5 with a `fresh` set for a thin baseline,
  and a finished session re-picks its mood line when its band moves. Review log inside (3 rounds).
- `docs/reviews/2026-12-10-wp2-recap-tiers.md`: stats honesty WP2 review summary (2 rounds; the Shooting % goals > shots
  fix; one a11y item deferred to WP3).
- `docs/plans/2026-12-09-wp1-noise-module.md`: stats honesty WP1, `src/shared/noise.ts` (house method, small-baseline
  guard picked in TDD, calibration as unit tests), the baseline SD on the wire, "What stood out" and the share card on it.
- `docs/plans/2026-12-09-stats-honesty-audit.md`: the stats honesty audit: every
  dashboard stat measured for noise on real data (permutation nulls on `prototype/honesty-audit`), a findings
  table with the user's verdicts (z ≥ 2.5, three wording tiers, mood retuned, demo-difference win % not built),
  and work packages WP1–WP5 plus a prototype; plan review folded in.
- `docs/plans/2026-12-07-demo-stats.md`: demo stats: every demo stored with both players
  (`demo_events`, WP1), taken and net on Recap and Trends plus a Contribution Demos row (WP2), Trends' near-a-goal
  counts and the `demoed_a_lot` and revenge remarks (WP3); N = 5 s chosen by measurement; plan review folded in.
- `docs/reviews/2026-12-08-demo-stats-wp3.md`: demo stats WP3 review summary (2 rounds; revenge pairing made maximal).
- `docs/reviews/2026-12-08-demo-stats-wp2.md`: demo stats WP2 review summary (2 rounds; joined-match bias kept by the user).
- `docs/reviews/2026-12-07-demo-stats-wp1.md`: demo stats WP1 review summary (2 rounds; `demos_match_statfeed` check added).
- `docs/plans/2026-11-27-playlist-scope-map.md`: the playlist scope map (charted 2026-11-27): Classic (2v2, 3v3)
  as the default, Duel and Extra apart, LTMs, unmapped ids and tournaments hidden; filter values `classic`, `classic-ranked`, `classic-casual`, `extra`, `private`; the 30-day comparison needs 10 baseline matches; the goal timeline keeps its own playlist set; Contribution keeps its team-size modes. Two plan reviews and a layman-readability review (Duel (1v1) entry, the chip following the Recap default, tags that say why) folded in; frozen 2026-11-28; built WP1–WP10 by 2026-12-07; its filters and defaults since replaced by the playlist multiselect plan.
- `docs/reviews/2026-12-06-playlist-scope-wp8.md`: playlist scope WP8 (Friends) review summary (2 rounds, 1 disputed: the Recap index fetching friends for a name).

## Research
- `docs/research/2026-12-13-recap-visuals-and-motion.md`: how Wrapped-style recaps are built visually and in code
  (Spotify's Lottie/Rive, Ente Rewind's one-colour-one-pattern cards and wave transition, GitHub Unwrapped's Remotion
  scenes) and offline CSS/SVG techniques (`@property` gradients, feTurbulence grain, View Transitions, count-ups).
- `docs/research/2026-12-12-stats-recaps.md`: how Wrapped-style recaps work (Spotify, Steam, PlayStation, Strava,
  Duolingo, League, Valorant, Psyonix's own per-season Rocket Rundown and more): card types, story vs page, tone,
  per-card gates for thin data, timing and reopening, 9:16 share cards, WCAG 2.2.2 for auto-advancing slides.
- `docs/research/2026-12-09-small-sample-methods.md`: small-sample methods for the honesty audit: Wilson for small
  n, a z on per-match means against your own spread (the audit made it two-sample), shrinkage only for ranking many players, a high fixed bar for
  scanning many stats, and fixed wording tiers.
- `docs/research/2026-11-27-playlist-ids.md`: tournament ids and data in the Stats API (none beyond PlaylistId
  and Arena), Ranked Solo Standard retired, the unnamed ids 81 and 90.
- `docs/overtime-rl/2026-11-26-round-1.md`: review of a friend's separate app (OvertimeRL) for features to adopt;
  most rejected (car positions guessed from ball hits), 4 adopted. Later rounds get a new file in that folder.
- `docs/research/2026-11-17-ui-motion.md`: what motion to add and how (tokens, springs, reduced motion); its
  "Prototype verdict" section is the motion build's spec.
- `docs/research/2026-11-17-route-view-transitions.md`: page-transition mechanisms for React Router, ranked.
- `docs/research/2026-11-06-installer-updater.md`: installer and self-update tooling; recommends Inno Setup plus a
  small hand-written updater, with Velopack the runner-up.
- `docs/research/2026-11-06-tray-technology.md`: what to build the tray with; recommends a .NET Framework 4.8
  `NotifyIcon` exe, with memory and antivirus behaviour unverified.
- `docs/research/2026-11-06-code-signing.md`: Windows code signing options, cost and eligibility; none removes
  the SmartScreen warning on day one.
- `docs/research/2026-10-19-weekend-captures.md`: weekend captures (casual/ranked, private,
  spectated 1v1): duplicates, mis-tagged teardown, winner/MVP sources, bots, WP3a requirements,
  captures still wanted.
- `docs/research/2026-10-16-bun-windows-check.md`: Vitest/Playwright under Bun, Task Scheduler
  restart and console behaviour (sources only; results in the Bun ADR).
- `docs/research/2026-10-15-rl-stats-api-and-trackers.md`: Stats API events and limits, MMR
  sources, features of existing trackers, season dates.
- `docs/research/2026-10-15-rl-playlist-ids.md`: playlist ID to name mapping and how to handle
  unknown IDs.
- `docs/research/2026-10-15-live-capture-findings.md`: what the Stats API actually sends in online
  play (6 captured matches): car state for your team only, match-end and leave signatures, playlist
  IDs, and stream volume.
