# Season recap WP4a: the Stage, cards, wording and entry points

Tier: Substantial

## Context

BACKLOG "Next up" step 6 builds the season recap from the frozen map `docs/plans/2026-12-12-season-recap-map.md`.
WP1–WP3 (`858e385`, `f9741d8`, `8590f8b`) built `GET /api/recap/:id` (`ready`: `numbers`, `cards`, `claims`),
`GET /api/recap/latest` (`{ banner }`) and `POST /api/recap/:id/dismiss`. No web code reads them yet. WP4 adds the UI.

**User decisions this session (2026-12-15):**
- **Split WP4 in two sessions.** **WP4a** (this plan): data hooks, every wording and claim line (pure, unit-tested),
  the Stage with every card in its **final state**, All cards, the summary card's Type wall (display only), the banner
  with Dismiss, the Trends link and quiet line, e2e. Usable on its own. **WP4b** (own plan, next session): the Kinetic
  motion (drifting outlined words, word-by-word kicker, number slam, count-up, sideways slides). WP4a's reduced-motion
  rendering *is* the final state, so WP4b only adds motion on top.
- **Type wall in WP4, sharing in WP5.** WP4a renders the Type wall as the last Stage card, friends' names shown, no
  Share button or hide-names box. WP5 adds Share, "Hide friends' names", the off-screen static render and the export.
- **Claim wording: numbers first** (the map's previous-season shape), see Wording.

Binding (map "Format", "Surfacing", "Tone", "Card list", "Look and flow", "Unseen card states", "Build rules";
WP2/WP3 plans): click-through cards, no auto-advance; Back/Next, ←/→/Space, click (left third back), progress
segments; "All cards" thumbnail grid; Stage is a `<dialog>` (Esc closes, focus back to the opener), no route; banner
on the Recap page only ("See your season" + a labelled **Dismiss**, the only thing that removes it; opening does not
dismiss); Trends season head: "Season recap" link at the end of the grey title line, the quiet line below the floor,
nothing while running; no quips; green/red only on results, in dark chips; recap-only hue per card; Streaks shows
the win run, losing run as a small note; Comebacks "trailed by 2 or more goals" plus the biggest with its score;
By playlist tail "N other playlists", set apart; New records as a Board, "new record", never "better"; claim lines
under their host card (Season in numbers: under their own playlist's bar, coverage note once); a thin recap needs no
layout (gated cards drop out); WP3 "no arrows or colour" on claims; firsts dropped (WP2), Tilt not a claim (WP3).

## Step 0

`git status` clean. Save this plan as `docs/plans/2026-12-15-season-recap-wp4a-stage.md`, add it to PROJECT_INDEX
"Plans", and split the BACKLOG WP4 item into WP4a (this) and WP4b (Kinetic motion), WP5 noting the Type wall is
already rendered (user, 2026-12-15).

## Design contract

- **Job**: tell the finished season's story, one card at a time, then all at once.
- **Primary action**: Next (→ / Space / click right two-thirds).
- **States**: loading (Stage shows `Loading` until the recap answers), error (`Couldn't load the season recap. Is the
  tracker running?` + Retry), 404 (`This season isn't in the season table.`, Trends' EmptyState wording, log
  `recap/unknown_season`), not ready any more (a season edit made it running/waiting/below floor while open:
  `This season's recap isn't available any more.`), ready (cards), thin (fewer cards; no special layout).
- **Responsive**: Stage full-viewport at every width; card content in a centred column `min(560px, 100% − 2·--s4)`;
  hero size `clamp()` on viewport height and width; All cards grid `repeat(auto-fill, minmax(150px, 1fr))`. Checked
  at 320, 768, 1024, 1440 (no horizontal scroll at 320: e2e asserts `scrollWidth`).
- **Reject**: auto-advance, swipe-only nav, percentages as heroes, arrows/colour on claims, confetti, a route.
- **Theme**: inside the Stage only, the recap palette: near-black `#070709`, per-card hues as CSS custom properties
  from the prototype (intro/summary `#6d4aff`, numbers `#7c3aed`, teammates `#c026d3`, best night `#db2777`, streaks
  `#0f766e`, comebacks `#b45309`, close games `#4338ca`, records `#0e7490`), type white, `--display` (Bahnschrift
  condensed italic 800) for heroes/kickers, `num` tabular figures, result chips with the app's `--win`/`--loss` on dark.
  Outside the Stage (banner, Trends line) the app's own tokens only.

## Interaction contract

| Trigger | What shows | Focus |
|---|---|---|
| Banner "See your season" / Trends "Season recap" | Stage opens (`showModal`) at card 1 (title card); log `recap/open {season, from}` | the card's focus host (`tabIndex -1`, `aria-live="polite"` region holds the card text) |
| Next button, →, Space, click right 2/3 | next card; last card: Next reads "Done" and closes | focus host |
| Back button, ←, click left 1/3 | previous card; disabled/no-op on card 1 | focus host |
| Space / Enter with focus on a button or link (Back, ×, All cards) | the native button action only; dialog-level ←/→/Space are ignored when the event target is a button or link (except the focus host) | per that button |
| Progress segments | passive (`aria-hidden`); a visible "3 / 9" counter for readers too | — |
| "All cards" | grid of thumbnails (one button per card, the card's kicker + hero), replaces the card | the thumbnail of the current card |
| Thumbnail click/Enter | Stage at that card | focus host |
| "Card by card" (in grid) | Stage at the card it left | focus host |
| Esc, × (`aria-label="Close"`) | dialog closes (`onClose` resets index and grid) | back to the opener (native `<dialog>` restore; e2e asserts) |
| Keys inside the grid | ←/→/Space not captured (native grid buttons) | — |
| Browser Back / reload | page navigates / reloads; dialog unmounts closed (no route by design) | — |
| Recap refetch while open (a live match invalidates every key) | same data → nothing moves; card count changes → index clamped to the new last card; state no longer ready → "isn't available any more" | unchanged |
| Banner "Dismiss" | POST dismiss; on success the answer goes into the `recap-latest` cache (banner gone: `latest()` returns null once the newest is dismissed); log `recap/banner_dismissed` | the Recap page's `h1` (gains `tabIndex -1`) |
| Dismiss fails (network/500) | inline `Couldn't dismiss, try again.` beside the button; log `recap/dismiss_failed {season, code}` | stays on Dismiss |
| Dismiss 409 `not_ready` / 404 | refetch `recap-latest` (season edited or deleted); banner follows it | Recap `h1` |
| `recap-latest` fails | no banner (`api.ts` already logs `api/failed` with path and code) | — |
| Trends season `GET /api/recap/:id` fails | no link, no quiet line (`api/failed` already logged) | — |
| Seasons query fails | Trends already handles it; recap entry points stay hidden. The map's "seasons query failing" log is `api.ts`'s generic `api/failed` on `/api/seasons`; nothing new | — |
| A session appears while the Stage is open on the Recap index (its redirect) | Stage and banner stay: both mount once in a wrapper above `RecapPage`'s branches, so the redirect doesn't unmount them | unchanged |

## Design

### Data (`src/web/queries.ts`)

- `useSeasonRecap(id, enabled)`: key `["recap", id]`, `getJson('/api/recap/${id}', recapResponse)`. Used by the Trends
  head (to choose link / quiet line / nothing) and the Stage, so opening from Trends reuses the cache. Stale rules:
  covered by `staleAfterLive` / `staleAfterTables` (keys refresh without listing, `logic/invalidation.ts`).
- `useRecapLatest()`: key `["recap-latest"]`, `recapLatestResponse`.
- `useDismissRecap()`: `useWholeWrite(["recap-latest"], id => postJson('/api/recap/${id}/dismiss', WRITE, recapLatestResponse))`.
  409/404 handled in the banner (refetch `recap-latest`).

### Pure model and wording (`src/web/logic/season-recap.ts`, new, unit-tested)

`recapBeats(ready, { locale? }) → Beat[]`, the fixed order, gated cards (`null`) left out, claims attached by `card`:

```ts
interface Beat {
  id: "intro" | "numbers" | CardName | "summary";
  hue: string;               // CSS custom property name, e.g. "--recap-teammates"
  title: string;             // card name (thumbnail, drifting word in WP4b)
  kicker: string;
  hero: string;              // the big number or text, final value
  heroValue: number | null;  // for WP4b's count-up
  unit: string;
  after: Seg[];              // one line under the hero; Seg = text | { result: {w,l} } chip
  facts: { label: string; value: Seg[] }[];
  claims: string[];          // claim lines, already worded
  extra?: BarsBlock | StreakBlock | ComebackBlock | RecordsBlock | WallBlock;
}
```

The Stage, the All cards grid and WP5's share render read only `Beat`s, so every string and gate-dependent layout
choice is tested in vitest (no DOM test library in the repo).

### Wording (all in `season-recap.ts`; `dayLabel`, `durationText`, `plural`, `pctText`, `playlistInfo().name`)

`{S}` = `season.name` (user-editable, e.g. "S24"). Counts use `plural`. W–L are result chips. Every time field
(`winEndedAt`, `startedAt`, `at`, `was.at`) is ms: days via `dayOf(ms)` (the day cutoff), then `dayLabel` — tested
with a value just before and after 04:00. `busiestDay.day` and `coverage.from` are already day strings.

- **Title card** (`intro`): kicker `{S} is over`; hero `{S}`; after: coverage, full `Covers all {of} weeks.`, partial
  `Covers {weeks} of {of} weeks, from {shortDayLabel(from)}.`; fact `Played on {days} days`.
- **Season in numbers**: kicker `You played`; hero matches; unit `matches`; after `[W–L chip] · {pct}% won · {hours}`
  (win % of decided matches, a share, n beside it; `+ · {n} without a result` when `noResult > 0`). Facts: Goals,
  Assists, Saves. `extra: Bars`: By playlist rows via the existing `PlaylistRecords` (name, record, W/L bar, pct).
  Row choice: first every playlist a `numbers` claim names (≤ 3, each ≥ 60 decided), then fill to 4 by matches among
  playlists with ≥ `MIN_N` decided matches; the rest (and `playlistId: null`) fold into one set-apart tail row
  `{n} other playlists` with their match count (`1 other playlist` singular), shown by matches order. The pct string
  is built with `logic/tiers` (`fewJudged` → "Too few to tell" under `MIN_N` decided; can't trigger for a shown row
  but stays the one path). Claim lines with `card: "numbers"` go under their playlist's row: `PlaylistRecords` gains
  optional `note` per row and an optional `className` (drops the app's `panel` box inside the recap palette); its
  other callers' output unchanged.
- **Teammates**: kicker `Your most-played teammate`; hero `top.matches`; unit `matches together`; after `[W–L] with
  {top.name}`; facts: up to 4 others `{name}` → `{matches} · [W–L]`, then `and {n} more friends` when more; `Solo`
  → `{solo.matches} of {solo.of}`. (Names on; WP5 adds hiding on the share card.)
- **Best night**: kicker `Your busiest day, {dayLabel(day)}`; hero matches; unit `matches in one day`; after
  `[W–L] · {hours} · {goals} goals`; fact `Best session` → `{matches} matches from {dayLabel} {HH:MM}, [W–L]` when not null.
- **Streaks**: kicker `Your best run`; hero `win`; unit `wins in a row`; after `Ended {dayLabel(winEndedAt)}`;
  `extra: Streak` (one block per win, capped at 20 blocks with `+{n}`; decorative, `aria-hidden`); note
  `Longest losing run: {loss}` (small, muted).
- **Comebacks**: kicker `Down {SWING_MIN_GOALS} or more, then won`; hero `n`; unit `comebacks`; after `from {of}
  matches where you trailed by {SWING_MIN_GOALS} or more goals`; fact `{SWING_MIN_GOALS}+ goal leads held` → `{n} of
  {of}` when not null; `extra: Comeback`: `Biggest comeback: {by} goals down` / `{at} → {score}` / `{dayLabel}`.
- **Close games**: kicker `Decided by one goal`; hero matches; unit `matches`; after `[W–L]`; fact `Went to overtime`
  → `{w+l} · [W–L]` (overtime 0 → fact left out).
- **New records** (Board): kicker `Beat every earlier tracked season`; hero `{n}`; unit `new record(s)`; one row per
  record: busiest_day `{value}` · `matches in one day, {dayLabel(at)}` · `was {was.value}, {dayLabel(was.at)}
  ({was.season.name})`; win_run `wins in a row` · `was {v} ({season})`; comeback `goals down, then won, {dayLabel}` ·
  `was {v} down ({season})`. `was.season` null → the season part left out.
- **Summary** (Type wall, display only): stacked lines, filled/outlined in turn, each only when its source shows:
  `{matches}` / `MATCHES` / `{wins} WINS` / `{busiest} IN ONE NIGHT` (bestNight) / `{win} STRAIGHT WINS` (streaks) /
  `{n} COMEBACKS` (comebacks) / `{top.matches} WITH {TOP NAME}` (teammates); header your name from `useIds()` (the
  confirmed id's name, `responses.ts` ids schema; none → the header shows the season only, log
  `recap/wall_no_name`) and `{S} · {range}`; footer `Grindlog`. Line size from a pure `wallSize(lineCount)` in
  `season-recap.ts` (tested) so a thin wall fills the 9:16 card. Claim lines never go on it (map). The wall's node is the one WP5 renders off screen.

**Claim lines** (WP3 kinds; numbers first; `pct` = `Math.round(100·k/n)`; no arrow, no colour, never "significant"):
- `teammates`: `{P}: won {a%} of {a.n} with a friend, against {b%} of {b.n} solo.`
- `overtime`: `{P}: won {a%} of {a.n} in overtime, against {b%} of {b.n} otherwise.`
- `late_goals`: `{P}: your team scored {a%} of the {a.n} goals in the last {LATE_SECONDS} seconds, against {b%} of
  {b.n} at other times.` ("other times" covers overtime goals, which WP3's B includes.)
- `previous_season` (under P's bar): `Won {a%} of {a.n}, up from {b%} of {b.n} in {prev}.` (or ` ({prev} tracked {weeks}
  of {of} weeks).` when partial). Several partial lines → the note on the first only (map "coverage note once").
- `ranked_split` (under the better bar): `Won {a%} of {a.n}, more than {b%} of {b.n} in {other}.`
  Rounding can make a% = b% on a kept claim only in theory (z ≥ 2.5 needs a real gap); a test pins that a rounded tie
  still renders (no special case).

### Components (`src/web/pages/season-recap/`, new; CSS modules)

- `Stage.tsx`: `<dialog>` with no `closedby` (a `showModal` dialog defaults to close-request: Esc closes, a click
  outside doesn't, so a stray left-third click never closes it); props `{ seasonId, from, onClose }`; reads
  `useSeasonRecap`; renders state per the contract; index + grid state; key handling on the dialog (ignored while
  the grid shows, and when the target is a button or link other than the focus host); tap zones
  are two `aria-hidden` `tabIndex -1` buttons under the content (the real buttons stay the accessible path). Nav step
  logic is pure: `stepTo(i, action, n)` in `season-recap.ts` (tested; this also fixes the prototype's stale-closure).
- `Card.tsx`: one `Beat` in its final state (kicker, hero, unit, after, facts, claims, extra), `--hue` from `beat.hue`.
- `AllCards.tsx`: thumbnail grid.
- `TypeWall.tsx`: the summary's 360×640 node (WP5 reuses it).
- `RecapBanner.tsx`: mounted once (with its Stage) in a wrapper around `RecapPage`'s route content, above the
  `RecapIndex`/`RecapSession` branches, so redirects and branch switches don't unmount it or re-fire its log;
  `{name} is over. Your season recap is ready.` + `See your season` + `Dismiss`; opens `Stage`; logs
  `recap/banner_shown {season}` once per season per mount.
- Trends: `PeriodHeader` gains an optional trailing node at the end of the grey line; `TrendsPage` passes
  `<RecapLink seasonId>` for a season spec: `ready` → `· Season recap` link-styled button opening the Stage;
  `below_floor` → `· Season recap needs {floor} matches; this season has {counted}` (muted, italic); `waiting`,
  `running`, loading, error → nothing (WP1: nothing shows while waiting, a date fix may still move the count).
- Reduced motion in WP4a: nothing moves except a ~150 ms opacity fade on card change (uses existing `--dur-*` tokens,
  which `tokens.css` already zeroes for reduce where needed).

### Logging (web, `console.*("[grindlog] recap/…")`, the app's primitive)

Questions: was the banner seen and dismissed, and for which season; did the Stage open from where and fail why;
how far people go (cards seen). `api.ts` already logs every failed fetch with path and code (`api/network`,
`api/failed`), so recap events are only those adding season or source: `recap/banner_shown {season}`,
`recap/banner_dismissed {season}`, `recap/dismiss_failed {season, code}`, `recap/open {season, from, cards}`,
`recap/close {season, at, of, grid}`, `recap/unknown_season {season}`, `recap/not_ready {season, state}`,
`recap/wall_no_name`. Fire one failure path offline once (stop the server, open the Stage) and read the lines.

## Noise (stat-honesty checklist)

1. Unit and n: every number shown with its n (matches, "of {n}", W–L); claim lines show k/n as % with n on both sides.
2. Floor: card gates are WP2's; By playlist pct uses `logic/tiers` ("Too few to tell" under `MIN_N`); claims WP3's.
3. Comparison: only WP3's claims (z ≥ 2.5, server-side); the UI adds none. Win % on Season in numbers is a share.
4. Many scanned: WP3's cap of 3 and the null figures; the UI shows exactly what the server kept.
5. Wording: claims third tier only, numbers first, "won … against …", never "significant", no arrow, no colour;
   records "new record", never "better"; W–L chips are the only green/red.
6. Scope: counted set (WP1), named in no copy beyond "matches"; `late_goals` says "your team".
7. Mode mix: Season in numbers' overall win % mixes playlists but is a share, not a comparison; per-playlist rows
   carry their own rates.
8. Session length: busiest day / best session are counts ("matches in one day"), never "played well".
9. Facts vs claims: cards facts, claim lines claims (tested upstream).
10. Registry: no new gate. The By playlist row cut (≥ `MIN_N`, at most 4) is a display fold, not a stat rule; it hides
    no rate claim (folded rows are counts in the tail).

## Implementation order (TDD: each test seen red first)

1. Step 0.
2. `season-recap.ts` + `season-recap.test.ts`, beat by beat: order and gating (each card null → absent; thin recap of
   intro + numbers + summary); coverage full/partial; By playlist rows (claim playlists first even when 5+ reach 60,
   fill to 4 by matches, `MIN_N` on decided, null playlist, singular tail); claim placement per kind and the
   coverage-note-once rule; every claim string (each kind, partial and not, a rounded tie); others cap `and N more
   friends`; streak block cap; comeback/record strings incl. `was.season` null; `dayOf` near 04:00; Type wall lines
   per gated card and `wallSize`; `stepTo` (bounds, Done on last, clamp when n shrinks).
3. `queries.ts` hooks; `PlaylistRecords` optional `note` (existing callers' output unchanged).
4. Components: `Card`, `Stage`, `AllCards`, `TypeWall`, `RecapBanner`, `RecapLink` + `PeriodHeader` slot.
5. e2e seed `season_recap` in `test/e2e/stack.ts` (the `Seed` union in `fixtures.ts` **and** `SEED_DATA`, else the
   stack seeds `rich`): an older finished season under 30 counted matches (quiet line), then a season that ended 10+
   days before `Date.now()` with ≥ 30 counted matches (a friend, a comeback, close games, a win run), then the running
   season's row. `test/e2e/season-recap.spec.ts`, `test.describe.serial` (the stack is shared per worker and Dismiss
   changes server state), Dismiss last: banner shows → See your season → card 1 focused → Next/→/Space/Back/← walk the
   cards, counter right; focus on Back + Space goes back once (not forward); Done closes, focus back on the opener;
   Esc closes; All cards → thumbnail → that card; Trends season head shows the link (opens the Stage), the small
   season the quiet line, the running season neither; axe on the open Stage and the grid; 320px `scrollWidth` with the
   Stage open. `page.route` (as `settings.spec.ts`) for: Stage 404 → "isn't in the season table"; a non-ready body →
   "isn't available any more"; `recap-latest` 500 → no banner; head 500 → no link; Dismiss 500 → inline error;
   Dismiss 409 → banner follows the refetch. Last: Dismiss removes the banner and it stays gone after reload.
6. `bun run check`, `bun run e2e`. Compact offer here.
7. Real browser (`/run` with `GRINDLOG_DATA_DIR` on a `VACUUM INTO` copy of the dev `tracker.db` with S25's start
   moved back to 10 Dec, since S24 stays `waiting` until 17 Dec 04:00 and there is no clock override): every card,
   keyboard-only pass, 320/768/1024/1440, no console errors; the failure lines fired once. The copy's figures shift
   (S24 ends 9 Dec in it) and aren't recorded as S24's.

## Verification

- `bun run check` (typecheck, lint zero warnings, unit), `bun run e2e` (includes axe and 320px).
- Real data in the browser (the shifted copy, step 7): S24 shows title, Season in numbers (3 playlist rows + "10 other playlists"), Teammates,
  Best night, Streaks, Comebacks, Close games, summary; no claim lines (WP3 measured none kept); New records absent.
  Screenshots stay local (real names).
- Residual (hand to the user): the feel of the static Stage at the real window size, and whether the copy reads
  right. Motion is WP4b's.

## Documentation on finish

Commit body (the split and the WP4/WP5 boundary, user 2026-12-15; claim wording choice); PROJECT_INDEX lines for
`logic/season-recap.ts` and `pages/season-recap/`; BACKLOG WP4a ticked, WP4b open; plan Results and Review log. No
ADR (within the map).

## WP4b (next session, its own plan)

Built 2026-12-22: `git log --grep="season recap WP4b"` (the words drift once instead of a marquee, user's call).

Kinetic motion on WP4a's `Beat`s: two drifting outlined/solid marquee rows of `title`, kicker split word by word
(a visually-hidden span keeps the text; planned as `aria-label`), hero slam + rAF count-up on `heroValue` (tabular), facts sliding in, cards sliding
sideways with an outgoing layer (back mirrored), progress segment fill. Reduced motion keeps WP4a's final states and
fade. Prototype refs: `prototype/season-recap-look` `SeasonRecapRound2.tsx` (`CountUp`, `Split`, keyframes).

## Plan review

`plan-reviewer` (opus), 2026-12-15. All folded into the sections above unless noted:
1. `closedby="none"` blocks Esc → no `closedby` attribute (a `showModal` dialog defaults to close-request: Esc closes,
   outside clicks don't). Folded.
2. The `waiting` quiet line contradicts WP1 ("nothing shows… a date fix may still move the count") → nothing for
   `waiting`; WP1's decision stands (nothing new since). Folded.
3. S24 is `waiting` until 17 Dec 04:00 and there's no clock override → the real-browser check runs on a `VACUUM INTO`
   copy with S25's start moved back (`GRINDLOG_DATA_DIR`), figures shift and are not recorded as S24's. Folded.
4. "A claim's playlist can't be folded" was wrong (5+ playlists at ≥ 60) → claim playlists' rows first, then fill to 4;
   row cut and tier on decided matches via `logic/tiers` (wired, `PlaylistRecords` only takes a string); fallback
   branch and `claim_unplaced` log removed. Folded.
5. Type wall had no name source → `useIds()` confirmed id's name; none → header shows the season only, logged. Folded.
6. Banner/Stage mount and focus underspecified; `RecapIndex` redirect would unmount the Stage → mounted once in a
   wrapper above `RecapPage`'s branches; focus target is the banner region / `h1` with `tabIndex -1`. Folded.
7. e2e stack shared per worker, Dismiss mutates → `test.describe.serial`, Dismiss last; seed in `SEED_DATA` too. Folded.
8. Space clashes with button activation → nav keys only when the target isn't a button/link; Back+Space e2e. Folded.
9. Missing seams → `page.route` tests for dismiss failure, 409, Stage 404, not-ready, latest/head failing; Type wall
   sizing pure and unit-tested. Folded.
10. `dayLabel` takes a day string, the fields are ms → `dayOf(ms)` (day cutoff), tested near 04:00. Folded.
11. Duplicate failure logs (`api.ts` already logs path + code) → recap events kept only where they add season/source;
    the map's "seasons query failing" is `api/failed` on `/api/seasons`. Folded.
12. "Banner gone or the next one" wrong (`latest()` returns null once dismissed) → "banner gone". Folded.
13. `PlaylistRecords`' `panel` box clashes with the recap palette → optional `className` with `note`. Folded.

## Results

Built as planned; `season-recap.test.ts` 34 tests, `season-recap.spec.ts` 10 e2e (axe on every card and the grid,
320px on every card). Deviations, each for a reason found while building:
- **Tap zones → a click on the card host.** Two `aria-hidden` buttons under the content needed the host to pass
  pointer events through, which stopped a long card scrolling. The host takes the click (left third back), ignoring
  buttons, links and a text selection.
- **`PlaylistRecords` takes `notes` (a list)**, not `note`: a playlist can carry a previous-season and a
  ranked-split line at once.
- **`wallSize(lines)`** takes the lines, not a count: line length decides the size as much as the count does.
- **Chips use the text step `--up`/`--down`**, not `--win`/`--loss`: the fill colours fail 4.5:1 as text on
  near-black.
- **The recap palette lives in `tokens.css`** (`--recap-*`): the token test bans literal colours elsewhere.
- **The Stage stays mounted** beside each opener (banner, Trends link), its body only while open.
- **An extra log, `recap/dismiss_refused {season, code}`**, on a 409/404 Dismiss, so a refused dismiss isn't
  silent.
- **`recap/close` is logged by `useStage`'s `onClose`.** First written as a listener inside the body; the body
  unmounts on that same close event, React removes the listener mid-dispatch, and the line never ran (found in the
  real-browser pass; the e2e now asserts both closes log).
- **Page scroll locked while open** (`html:has(.stage[open])`) and no focus ring on the card host (focused by
  script for the live region; not a control). Found in the real-browser pass.
- **No season shift for the browser copy:** the dev DB already had S25 from 9 Dec, so S24 was `ready` as is; the
  copy's figures are S24's real ones (kept local).

Real browser (the `VACUUM INTO` copy, own port, Stats API off): every card as predicted (title, Season in numbers
with 3 rows + "10 other playlists", Teammates, Best night, Streaks, Comebacks, Close games, summary; no claims, no
New records); Trends link opens the Stage, Esc returns focus to it; keys walk the cards; no horizontal overflow and
no console errors at 320/768/1024 (Playwright on the same server; the Chrome window wouldn't shrink) and 1440.
Failure path fired once: server stopped, Stage opened → `api/network {path: /api/recap/3}` ×4 (query retries),
then "Couldn't load the season recap. Is the tracker running?"; server back, Retry → `recap/open`, card 1.
Residual for the user: the static Stage's feel at the real window size, and the Type wall's outlined lines (the
stroke shows the italic glyphs' overlaps).

## Review log

Substantial by design tier (and ~700 non-test lines). Snapshot before fixes: `7096a2d` (`git stash create`).

**Round 1**: `/code-review high`, `arch-reviewer` (opus), `security-reviewer`, `/simplify` (4 angles).
- code-review high: no findings.
- security: no findings (React text only, numeric ids in paths, schema-parsed answers, logs carry no names).
- arch 1, risk: PROJECT_INDEX past its 50-entry cap (54). [Fixed] the six 2026-11-24 entries (Tilt, goal clock,
  goal timeline plans and reviews) moved to the top of the archive's Plans; 48 left.
- arch 2, nit: `late_goals` patched `side()`'s output with `.replace`. [Fixed] `side(x, "the ")`.
- arch 3, q: `previous_season` line had no final period, unlike every other claim. [Fixed] period added, plan
  Wording and tests with it.
- arch 4, nit: `p.playlistId ?? 0` fallback unreachable. [Fixed] rows built with `flatMap` over non-null ids.
- arch 5, nit: `className=""` as "no box". [Fixed] `PlaylistRecords` takes `boxed?: boolean` (default true).
- arch 6, nit: the Trends Stage's `<dialog>` rendered inside the head's grey `<span>`. [Fixed] `useStage` portals
  the dialog to `document.body`, so every opener can render it anywhere.
- arch 7, nit: escaped backticks in `useStage`'s JSDoc. [Fixed]
- arch 8, nit: BACKLOG WP4a unticked. [Fixed] ticked; WP4b open.
- simplify (reuse): `side` re-rounded a share. [Fixed] `pct(k / n)` from `logic/tiers`.
- simplify (reuse): `seasonSpan` repeats `seasonRows`' "next start − 1" rule. [Verified, no fix needed]
  `seasonRows` needs a `today` and states the recap ignores; sharing the rule means a new `shared/periods` helper
  for two callers, outside this diff.
- simplify (reuse): dialog pattern, measure-and-fit and focus helpers like ShareCard's and Friends'. [Verified, no
  fix needed] two uses each with different shapes; a shared hook waits for a third.
- simplify (simplification): `Block`'s `case "wall"` unreachable (Card returns early). [Fixed] `Block` takes
  `Exclude<Extra, WallBlock>`.
- simplify (simplification/altitude): `["recap-latest"]` literal in the banner's 409/404 branch. [Fixed]
  `RECAP_LATEST_KEY` exported and used.
- simplify (simplification): `seenRef` mirror, three log effects, the `logged` Set, `running` masking cached
  data, `stepTo` for the clamp, the trailing slot's own separator, `TopBar`'s fallback, the extra `measure()`.
  [Verified, no fix needed] the ref is the close-log fix (body unmounts mid-event); the Set keeps "once per season
  per mount" across a banner that goes null and back; the mask hides a cached answer once a date edit makes the
  season run; `stepTo` is the one tested clamp; `RecapLink` often renders nothing, so the head can't place the
  separator; the first `measure()` avoids a first-paint jump.
- simplify (efficiency): one recap fetch per finished season on Trends. [Verified, no fix needed] the plan's data
  design (cached, the Stage reuses it).
- After fixes: `bun run check` green (2668 passed, 1 skipped); `bun run e2e` 199 passed.

**Round 2** (delta `git diff 7096a2d`): `correctness-reviewer`, `arch-reviewer` (sonnet), `security-reviewer`.
No findings; every round-1 `[Fixed]` closes without regressions (the portal keeps theme tokens, which sit on
`<html>`, the scroll lock, Esc and focus restore). Review done: 2 rounds, 11 fixed, 0 deferred.
