# Playlist ids: tournaments, Solo Standard, ids 81 and 90

Date: 2026-11-27. Feeds the "Playlist ids" ticket in `docs/plans/2026-11-27-playlist-scope-map.md`.
Labels: [OFFICIAL] Psyonix/Epic page, [LOCAL] this machine's `tracker.db`/`raw.db`, [COMMUNITY] third-party, [INFERENCE] mine.

## Findings

1. **Tournaments (34, 22): unanswered by any source; no local data.**
   - No tournament match exists in the local data (playlist ids seen: 1, 2, 3, 4, 6, 10, 11, 13, 27-30, 53, 63, 65, 81, 90). [LOCAL]
   - Nothing official or community says whether one id covers every tournament mode. rlapi lists 22 as "Online custom tournaments - they may be public or private" and 34 as "Official ranked tournaments organized regularly", one entry each, and defines no ids above 70. [COMMUNITY] https://rlapi.readthedocs.io/en/latest/_modules/rlapi/population.html (fetched via r.jina.ai)
   - Epic's help text says custom tournaments use the wide private-match settings (mode choice included). The page returned 403; this comes from a search-result snippet only. [OFFICIAL, unverified] https://www.epicgames.com/help/en-US/rocket-league-c5719357623323/gameplay-c7262179951387/rocket-league-custom-tournaments-a5720183940763
   - [INFERENCE] Custom tournaments (22) can be any mode, so one id probably spans modes. Whether the mode can then be told apart is a separate question (next point). Official Tournaments (34) are described as scheduled 3v3 brackets (Dignitas guide snippet, community: https://dignitas.gg/articles/a-guide-to-tournaments-in-rocket-league); unverified.

2. **What the API gives to tell a mode apart: only `Arena`, the per-team player count, and `PlaylistId` itself.**
   - The official `Game` object has: `Teams`, `PlaylistId`, `TimeSeconds`, `bOvertime`, `Ball`, `bReplay`, `bHasWinner`, `Winner`, `Arena`, `bHasTarget`, `Target`, `Frame`, `Elapsed`. `PlaylistId` is only "Playlist Id of the current match." There is no game-mode, team-size, tournament, round or bracket field. [OFFICIAL] https://www.rocketleague.com/en/developer/stats-api (403 to direct fetch; read via https://r.jina.ai/https://www.rocketleague.com/en/developer/stats-api)
   - The 21 events documented are: BallHit, BoostPickup, ClockUpdatedSeconds, CountdownBegin, CrossbarHit, GoalReplayEnd, GoalReplayStart, GoalReplayWillEnd, GoalScored, MatchCreated, MatchDestroyed, MatchEnded, MatchInitialized, MatchPaused, MatchUnpaused, PlayerJoined, PlayerLeft, PodiumStart, ReplayCreated, RoundStarted, StatfeedEvent, plus the `UpdateState` tick. None concerns tournaments, rounds of a bracket, or tournament wins. `RoundStarted`/`CountdownBegin` are per-goal rounds, not bracket rounds. [OFFICIAL, same page]
   - So: **no tournament-specific data** is documented. A tournament win or elimination could not be read from the API; it could at best be inferred from `Winner`. [INFERENCE]
   - A mode could be guessed from `Arena` (e.g. `HoopsStadium_P` appears for Ranked Hoops, `ShatterShot_P` for Ranked Dropshot [LOCAL]) and team size from `Players[].TeamNum` counts. [INFERENCE] Arena is only a hint: standard soccar maps are shared by 2v2 and 3v3, and Rumble ranked used a standard map (`FF_Dusk_P`, playlist 28) [LOCAL]. Rumble powerups show up as `PickupClass` on players (a documented field per `docs/research/2026-10-15-rl-stats-api-and-trackers.md`), though in the 81 match every value was "None".
   - Verdict for the ticket: if a tournament match arrives, record the raw id, arena and per-team player count, and keep tournaments out of stats until a real one has been captured. This matches the plan's current stance.

3. **Ranked Solo Standard (12): retired, not live.**
   - Official free-to-play release notes (2020-09-23) discontinued Solo Standard to have one unified 3v3 Competitive playlist; read only as a search-result summary, page not opened. [OFFICIAL, via snippet] https://www.rocketleague.com/news/patch-notes--free-to-play-release
   - rlapi marks 12 "mode no longer available", `player_count=6`, ranked. [COMMUNITY] same rlapi URL as above.
   - No patch notes 2021 to Mar 2026 found restoring it (search only). Id 12 has zero local matches. [LOCAL]
   - Plain 3v3 soccar: [INFERENCE] yes (6 players, "Standard" in the name), but it is unreachable in current play, so mapping 12 to Classic only matters for old data.

4. **Ids 81 and 90: both are 2v2 matches in the same session as the other LTMs, not named by any source.**
   - Both were played on 2026-11-02 (UTC, `started_at` is in ms; 05:55 and 06:01), in a run beside Haunted Heatseeker (65, 05:46 UTC) and Ranked Heatseeker (63). The scope map's "about 2026-10-31" date is off by two days. [LOCAL]
   - **90** (`Park_Night_P`): 2 players per team (max seen), 300 s regulation, ended early (`early_end`) with 31 s left. Final team scores 32 vs 148 (155 in the last tick), zero goals, shots or saves in the match; no `GoalScored` events at all. Statfeed shows only Demolition (2), Bicycle Hit (4), Win, MVP. Team score tracks something other than goals (individual scores were in the tens). [LOCAL] [INFERENCE] A mode where the winner is decided by points, not goals (collect/demolish style). No source names it. Not soccar.
   - **81** (`Labs_Holyfield_P`): 2 players per team, 300 s regulation, `early_end` with 208 s left; 4-1 by goals, 9 `GoalScored` events were logged (5 replays), statfeed has Goal, Shot, Assist, 7 demolitions. Ordinary goal scoring on a "Labs" arena. `PickupClass` was "None" throughout, so it is not a Rumble-powerup mode. [LOCAL] [INFERENCE] A goals mode on a Labs-prefixed arena; the Rocket Labs playlists are 16 and 35, but those ids are taken, so 81 is likely a newer experimental or LTM mode.
   - Neither id nor the arena `Labs_Holyfield_P` / use of `Park_Night_P` appears in official patch notes I could find (searches for "Holyfield" returned nothing; the Oct/Nov 2026 event page was not found). rlapi stops at 70. [COMMUNITY]
   - There is no game-mode field in either match's raw events; the `Game` keys are exactly the documented ones. [LOCAL]
   - To resolve: ask the user what they queued around 06:00 UTC on 2026-11-02, or capture the in-game playlist name next time an unmapped id appears.

5. **Ids missing from `src/shared/playlists.ts`.**
   - Seen live and unmapped: 81, 90 only. [LOCAL]
   - Still unmapped from community lists: 36, 39, 40, 42, 45, 51, 55-61, 69 (rlapi: unknown, or an internal test for 55) and ids above 70. [COMMUNITY] Competitive Quads: id never found anywhere (`docs/research/2026-10-15-rl-playlist-ids.md` open question 1; 61 is claimed for Ranked 4v4 by one community list quoted in `docs/research/2026-10-15-rl-stats-api-and-trackers.md:37`, unverified). No ranked Quads match exists locally.
   - Already settled elsewhere: Casual Quads is 4, and 53 and 63 were fitted to live play (`src/shared/playlists.ts`).

## Open questions
- What modes are 81 and 90 (the user may remember)?
- Do 22/34 report one id across modes, and what do they send? Needs a captured tournament match.
- Does the Stats API run in tournament matches at all? No official statement (same open item as `docs/research/2026-10-15-rl-stats-api-and-trackers.md:133`).
- Competitive Quads id.
- The game install (DefaultStatsAPI.ini / docs) is not on this machine, so no local game files were checked; only the `TAStatsAPI.ini` copies written by e2e temp dirs exist.
- The official Stats API page and Epic help pages block direct fetches (403); I read the Stats API page through a proxy.
