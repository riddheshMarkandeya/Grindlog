# Stat rule definitions

<!-- Generated from src/server/rules/registry.ts by `bun run definitions`. Don't edit by hand. -->

Every rule we apply to the game's data, as it stands now. This file is the current source; plans,
ADRs and review logs are dated history that say why a rule was decided.

## Changing a rule
1. Edit its entry in `src/server/rules/registry.ts` and bump its `version`. Change one rule per
   run of step 2: a bump hides another rule's unbumped change from the WARNING. A changed constant
   without a bump fails `bun run check` and `bun run definitions`.
2. Run `bun run rules-diff` and read every moved column, not only the WARNING. A match that
   changed while no rule's version did is a WARNING: bump the rule that changed, or add a
   recorded rule for what moved if none covers it. A moved column none of whose listed rules was
   bumped, or that no rule lists, is a "review:" line: the lists are best-effort, so look at
   whether the bumped rule explains it.
3. Write an ADR if the change passes the ADR gate.
4. Run `bun run definitions` to regenerate this file and the constant pins.
5. Run `bun run deploy`.

**When applied**:
- *stored*: while recording, into raw.db; recompute can't change it.
- *recorded*: when a match's record is computed, live or by recompute; each record stores these
  rules' versions.
- *read*: when a page reads the record, so it always applies at its current version.

A *dense* rule reads every UpdateState. Once retention has thinned a match, the match keeps the
outputs snapshotted when it was thinned, and the rule's version from then, so a change to a dense
rule reaches only matches still whole (recent or flagged ones).

## Recording

### `update_state_sampling` · v1 · stored

UpdateState is stored about once per interval; the latest dropped one is held and written just before the next other event (and before any close), so the scoreboard at a goal, MatchEnded or a close is never lost.

- **Constants**: `UPDATE_STATE_INTERVAL_MS` = 500
- **Evidence**: About 2 states a second follows the scoreboard; the car stats weigh each sample by the gap to the next, and car time covers 0.98–0.997 of live play on the 46 captured matches.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`

### `loadout_once` · v1 · stored

Each player's Loadout is stored only the first time they appear in a match's states.

- **Evidence**: Loadout is constant within a match and makes up most of an UpdateState's size.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`

### `menu_states_dropped` · v1 · stored

UpdateStates still showing the menu's PlaylistId 0, before the match's first non-zero one, are not stored.

- **Evidence**: They carry the menu, not the match.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`

### `update_state_thinning` · v1 · stored

Once a match's last event is older than this many days, its UpdateStates are thinned to the first, the last, and each that changes a player's Name, PrimaryId, Shortcut, TeamNum or scoreboard stats, the teams' scores (or whether there is a scoreboard), PlaylistId, Arena or bOvertime, or reads a clock other than the running one; every other event is kept. The dense rules' outputs are snapshotted first.

- **Constants**: `RETENTION_DAYS` = 90
- **Checks**: `thinned_snapshot_covers_dense`
- **Evidence**: UpdateState is 94% of raw.db. On the 46 captured matches it kept 6,572 of 42,974 states in the 45 it thinned, raw.db went from 98.1 MB to 27.3 MB, and rules-diff showed no change: the car stats and camera came from the snapshot.
- **Decided in**: `docs/decisions/2026-10-20-raw-thinning.md`, `docs/plans/2026-10-20-wp4c-b-retention-split.md`

### `retention_flag_exempt` · v1 · stored

A match past retention that any check flags under the current rules is kept whole, as the corpus for fixing a rule; the decision is re-checked when the recorded rule versions change, and a match no longer flagged is thinned.

- **Evidence**: Flagged matches are the ones a rule fix needs whole: the unseen-shape rule fits a rule to the real match when one first appears.
- **Decided in**: `docs/decisions/2026-10-20-raw-thinning.md`, `docs/plans/2026-10-20-wp4c-b-retention-split.md`

### `open_match_owns_events` · v1 · stored

One match is open at a time, and it owns every event, whatever guid the event carries, until a MatchDestroyed (any guid) closes it.

- **Evidence**: After a private game the old match's teardown arrives under the next match's guid: 5 retagged teardowns on the 4 weekend captures, each kept with its match.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`, `docs/research/2026-10-19-weekend-captures.md`

### `match_superseded` · v1 · stored

A MatchCreated with another guid closes the open match, whatever its phase, with cause superseded.

- **Evidence**: Never seen on the captures; a safety net against a lost MatchDestroyed.
- **Decided in**: `docs/plans/2026-10-19-wp3a-recorder.md`

### `orphan_timeout` · v1 · stored

The recorder closes the open match itself with cause timeout after this long with no events, and with cause restart when it starts with a match left open.

- **Constants**: `ORPHAN_TIMEOUT_MS` = 600000
- **Evidence**: Matches are serial, so only the last match can be left open; a restart on a real data dir closed its open match as restart.
- **Decided in**: `docs/plans/2026-10-19-wp3a-recorder.md`

### `close_cause` · v1 · stored

closed_via is destroyed when the game's MatchDestroyed closed the match, else the recorder's cause (timeout, restart, superseded), stored with its RecorderClosed marker.

- **Evidence**: The cause tells a leave from a lost ending: it feeds the end kind (left vs orphaned) and your result.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`, `docs/decisions/2026-10-20-match-records-per-player.md`

### `finished_match_stays_closed` · v1 · stored

A guid whose stored match reached MatchEnded never reopens: its events are dropped until another guid opens. A match closed before MatchEnded still reopens (Reconnect). The check flags a stretch between close markers of at least REPLAY_MIN_STATES states with at least REPLAY_PLAYBACK_SHARE of them bReplay.

- **Constants**: `REPLAY_MIN_STATES` = 20, `REPLAY_PLAYBACK_SHARE` = 0.9
- **Checks**: `replay_playback`
- **Evidence**: Watching a saved replay re-sends its match's guid: on 24 Oct two finished matches reopened 56 times, every UpdateState bReplay (1046/1046, 1777/1777, against about a fifth in live play), with no MatchEnded and a MatchCreated/MatchDestroyed per scrub. No reopen came from a real Reconnect.
- **Decided in**: `docs/research/2026-10-19-weekend-captures.md`

### `lobby_no_record` · v1 · recorded

A match that closes before any live trigger (MatchInitialized, CountdownBegin, RoundStarted, GoalScored) is a lobby and gets no record; recompute keeps a lobby's existing record and warns.

- **Evidence**: A lobby opened and closed with no game on the captures.
- **Decided in**: `docs/plans/2026-10-19-wp3a-recorder.md`, `docs/decisions/2026-10-20-match-records-per-player.md`

### `only_latest_match_open` · v1 · recorded

Recompute skips a match with no close marker as still open; only the match with the latest event can be live, so another unclosed one is warned about.

- **Evidence**: Matches are serial: an unclosed match that isn't the latest lost its close marker in a failed write.
- **Decided in**: `docs/plans/2026-10-19-wp3a-recorder.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `dedup_replay_goal` · v1 · recorded

A GoalScored with an empty scorer name, GoalSpeed 0 and GoalTime 0 is the replay's copy, dropped on read.

- **Checks**: `goal_events_equal_score`
- **Writes**: `match_players.hardest_shot_kmh`
- **Evidence**: Every goal is sent twice, the copy when the replay ends or is skipped; the three markers always come together on the captures.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`, `docs/research/2026-10-19-weekend-captures.md`

### `dedup_repeat_crossbar` · v1 · recorded

A CrossbarHit whose data equals the previous CrossbarHit's is dropped on read.

- **Writes**: `match_players.woodwork_hits`
- **Evidence**: The game repeats CrossbarHit with identical data.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`

### `dedup_repeat_ballhit` · v1 · recorded

A BallHit whose data equals the previous BallHit's is dropped on read.

- **Writes**: `match_players.hardest_shot_kmh`, `match_players.woodwork_hits`, `match_players.aerial_touches`, `match_players.touches_defence`, `match_players.touches_midfield`, `match_players.touches_attack`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`
- **Evidence**: The game repeats BallHit with identical data.
- **Decided in**: `docs/decisions/2026-10-19-recorder-websocket-raw-store.md`, `docs/plans/2026-10-19-wp3a-recorder.md`
## Match

### `finished_match_ends_at_first_close` · v1 · recorded

A match's record reads its events up to its first close marker after MatchEnded; anything stored after it is not the match. ended_at is the last event read, and closed_via is that marker's cause.

- **Writes**: `matches.ended_at`, `matches.closed_via`
- **Evidence**: Replay playback reopened two finished matches before the recorder refused it: their ended_at moved 1.5–2.5 days to the replay's last event and its goals were counted. Cut at the first close they end 22 Oct 03:23:39 and 23 Oct 03:58:52, with score and winner unchanged.
- **Decided in**: `docs/research/2026-10-19-weekend-captures.md`

### `roster` · v1 · recorded

The roster is every player in a state before MatchEnded: team_num is their last real team, teams_seen has bit 1 << team for each team they were on, present_at_end says they were in the last state before MatchEnded.

- **Writes**: `match_players.primary_id`, `match_players.name`, `match_players.team_num`, `match_players.teams_seen`, `match_players.present_at_end`
- **Evidence**: Records cover every player, so pages resolve "you" and "with you" at read time; about 5 rows per match.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `real_teams_only` · v1 · recorded

Only TeamNum 0 and 1 are teams, wherever a team number is read; 255 (not on a team yet), -1 (no contest) and anything else are no team.

- **Checks**: `winner_valid`
- **Writes**: `match_players.team_num`, `match_players.teams_seen`, `matches.winner_team_num`, `matches.winner_source`, `matches.mvp_key`, `matches.mvp_source`, `match_goals.team_num`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`, `match_players.hardest_shot_kmh`
- **Evidence**: A winner no player is on would show every player a loss (user's choice).
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `score_last_full_scoreboard` · v1 · recorded

The score is the last scoreboard before MatchEnded with both teams' goals whole and non-negative; a scoreboard without them is rejected and counted.

- **Checks**: `scoreboards_complete`, `goal_events_equal_score`, `player_goals_equal_score`, `assists_within_goals`
- **Writes**: `matches.score_team0`, `matches.score_team1`
- **Evidence**: A scoreboard missing a team's goals says nothing reliable; none was rejected on the 46 captured matches.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `final_player_stats` · v1 · recorded

Each scoreboard stat is the last state before MatchEnded raised to its highest value in the states after it, for players still in them.

- **Checks**: `statfeed_matches_scoreboard`, `player_goals_equal_score`, `assists_within_goals`, `player_stats_non_negative`
- **Writes**: `match_players.score`, `match_players.goals`, `match_players.shots`, `match_players.assists`, `match_players.saves`, `match_players.touches`, `match_players.demos`
- **Evidence**: In two real matches a shot under 0.5 s before MatchEnded reached the scoreboard only afterwards; teardown states can carry reset counters, so the highest value is kept.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `statfeed_counts` · v2 · recorded

Each StatfeedEvent counts once for its resolved target, by event name; one whose target doesn't resolve is counted apart, and so is a Demolish whose victim (SecondaryTarget) is missing or doesn't resolve.

- **Checks**: `statfeed_resolved`, `statfeed_matches_scoreboard`
- **Writes**: `match_player_statfeed.count`
- **Evidence**: The statfeed matched the scoreboard on every captured match recorded from its start. Every real Demolish has a SecondaryTarget, and all 1,049 attackers and victims on 455 release-install matches resolved (1,115 demos on 471 dev-install matches too).
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`, `docs/plans/2026-12-07-demo-stats.md`

### `end_kind` · v1 · recorded

With MatchEnded, a match ended early when, outside overtime, the last clock reading before it is above 0 or the one before that above 1, else it completed; without MatchEnded it was left (MatchDestroyed) or orphaned (the recorder closed it).

- **Checks**: `clock_non_negative`
- **Writes**: `matches.end_kind`
- **Evidence**: Every match resets the clock to 0 just before MatchEnded: a full match counts down through 1, a forfeit jumps from where it stopped; in overtime the clock counts up.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `overtime` · v1 · recorded

A match went to overtime when any clock reading (a state or ClockUpdatedSeconds) has bOvertime.

- **Writes**: `matches.overtime`
- **Evidence**: bOvertime is the game's own flag.
- **Decided in**: `docs/plans/2026-10-20-wp4a-match-records.md`

### `regulation_length` · v1 · recorded

A match's regulation length is its largest non-overtime ClockUpdatedSeconds reading, rounded up to a whole minute; null with no such reading above 0. A reading whose bOvertime isn't a boolean is taken as regulation and flagged. A match joined in progress can read short.

- **Checks**: `clock_overtime_flagged`
- **Writes**: `matches.regulation_seconds`
- **Evidence**: Of 360 stored matches, 341 start the clock at 299 and 11 at 300; 2 joined in progress read at most 245 and 296; all of them give 300. 2 private matches start at 180. 2 matches joined at the very end have only the final reset to 0, and 2 have no reading, so 4 are null. A private match starting at 372 (→ 420) is in raw.db but not stored.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-24-goal-clock.md`

### `timeline_moments` · v1 · recorded

Every Shot, Save, EpicSave and Assist statfeed from the start of the match until the first Win statfeed or MatchEnded, whose MainTarget resolves to a roster player, is a moment: its kind, player and the last ClockUpdatedSeconds reading before it (as for a goal). The clock starts at the kickoff's first touch, so a moment before the first reading takes the regulation length when that reading is within 2 s of it; joined in progress, with no regulation length, or after a later first reading (early readings missing), it's null and flagged. At each live goal, the scorer's last shot since the kickoff that isn't paired yet becomes that goal's shot. The moments of each kind equal each player's statfeed tally, which is checked.

- **Checks**: `moments_clocked`, `moments_match_statfeed`
- **Writes**: `match_moments.kind`, `match_moments.player_key`, `match_moments.clock_seconds`, `match_moments.clock_overtime`, `match_moments.goal_idx`
- **Evidence**: In the dev data's non-joined matches, Save+EpicSave and Assist statfeeds equal the scoreboard for all 1,601 player rows and Shot statfeeds for all but 5. Shot statfeeds are 4,370 in play and 1 in the countdown; the rest are all in play. 1,878 of 1,987 goals have a Shot by the scorer since the kickoff (the game didn't count the other 109 as shots); the gap is a median 1.0 s, p99 5.4 s and up to 84 s, so the pairing uses no time window. In 9 of 360 stored matches a kickoff Shot comes before the first reading, the 299 tick, while the states still show 300. No Shot, Save or Assist statfeed comes after its GoalScored or after the first Win.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-24-goal-timeline.md`

### `demo_events` · v2 · recorded

Every Demolish statfeed from the start of the match until the first Win statfeed or MatchEnded whose attacker (MainTarget) and victim (SecondaryTarget) both resolve is a demo: both players, the last ClockUpdatedSeconds reading before it (filled before the first reading as for a moment, else null), whether it came in live play (not between a goal and the next kickoff, nor in the countdown), and how many goals came before it, so it falls in the stretch of the goal with that index. A player's demos taken count every demo with them as the victim. Each attacker's demos equal their Demolish statfeed tally, which is checked. In a match joined between a goal and the next countdown, the demos before that countdown read as in live play; the match is flagged when that goal's replay ends, if any of them came before it.

- **Checks**: `statfeed_resolved`, `demos_match_statfeed`, `demos_in_play_known`
- **Writes**: `match_demos.attacker_key`, `match_demos.victim_key`, `match_demos.clock_seconds`, `match_demos.clock_overtime`, `match_demos.in_play`, `match_demos.goals_before`, `match_players.demos_taken`
- **Evidence**: On the release install's 455 matches, name and team matched exactly one roster player for all 1,049 attackers and victims; 45 demos came between a goal and the next kickoff, and 2 before the clock's first reading. On the dev install's 471 matches, all 1,115 demos got a row, 46 not in live play. Of 7 joined matches (504 stored on 2026-12-24), the 3 demos before a first goal were all in live play, so no match shows the flagged shape yet.
- **Decided in**: `docs/plans/2026-12-07-demo-stats.md`

### `end_clock` · v1 · recorded

A match's end clock is the last ClockUpdatedSeconds reading before the first Win statfeed (resolved or not) that comes before MatchEnded, or the last reading at all when no Win comes (left, orphaned); null with no reading. It's stored as read, with the reading's bOvertime. A forfeit resets the clock to 0 only after its Win, hence the cut there; a forfeit with no Win statfeed is flagged.

- **Checks**: `forfeit_end_clocked`
- **Writes**: `matches.end_clock_seconds`, `matches.end_clock_overtime`
- **Evidence**: In the dev data, all 81 non-joined forfeits have a Win statfeed and a non-zero regulation reading before it. 199 of 207 regulation completions read 0 and 8 read 1; all 53 overtime completions read in overtime. None of the 11 left matches has a Win: 9 have a reading and 2 have none.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-24-goal-timeline.md`

### `joined_in_progress` · v1 · recorded

A match whose stored events have no MatchInitialized was joined in progress.

- **Writes**: `matches.joined_in_progress`
- **Evidence**: MatchInitialized comes once at the start; re-derived from the stored events so recompute needs only raw.db.
- **Decided in**: `docs/plans/2026-10-19-wp3a-recorder.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `playlist_and_arena` · v1 · recorded

playlist_id is the last non-zero PlaylistId and arena the last Arena in the states before MatchEnded, both stored raw.

- **Checks**: `playlist_present`
- **Writes**: `matches.playlist_id`, `matches.arena`
- **Evidence**: The playlist map is applied when a page reads it, so a corrected map reaches old matches.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `winner` · v1 · recorded

The winner is MatchEnded's WinnerTeamNum when it names a real team (a no contest names none); without MatchEnded, the team ahead when the clock had reached 0 or it was overtime ("decided").

- **Checks**: `winner_valid`
- **Writes**: `matches.winner_team_num`, `matches.winner_source`, `matches.mvp_key`, `matches.mvp_source`
- **Evidence**: Every MatchEnded match on the captures has a winner; a one-goal lead at 0 s could in theory still be equalised, which the feature map accepts.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `mvp` · v2 · recorded

The MVP is the MVP statfeed's target; with none, the winning team's unique top scorer among players present at the end; a tie or no winner gives none.

- **Checks**: `mvp_count`, `mvp_on_roster`
- **Writes**: `matches.mvp_key`, `matches.mvp_source`
- **Evidence**: Of 65 real matches, 61 had a podium and one award, 3 a podium and none, 1 an award and no podium. 61 of the 62 awards went to the winning team's top scorer (the other was a tie on score), never to a player who had left. In 2 of the 3 without an award that top scorer had left, so the game held it back and the inference names someone it didn't pick: kept by the user's choice.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`, `docs/plans/2026-10-26-wp6a-a-recap-navigation.md`

### `your_result` · v1 · read

Your result: a winner decides it; without one, a leave, a superseded close or a timeout is a loss, a restart is unknown, and any other end has no result.

- **Evidence**: After a restart the tracker was down and play may have gone on, so a loss would be a guess (user's choice).
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `match_flags` · v2 · read

A match is flagged when you left, the tracker lost its ending, you joined in progress, the winner was taken from the score, the MVP was inferred, or a check failed other than the tournament check, which only keeps the match whole; a forfeit counts normally and isn't flagged.

- **Evidence**: The user's choice (2026-10-27): flag what was guessed or cut short. Real data then: 4 of 76 matches (1 left, 3 inferred MVPs); 21 forfeits unflagged. The user's choice (2026-12-07): a tournament match's numbers are fine and its tag already says it isn't counted yet, so the tournament check isn't shown as a failed data check.
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-27-wp6a-c-matches-and-match-page.md`

### `playlist_map` · v4 · read

A playlist id maps to a name, a scope (classic, duel, extra, hidden, tournament, private or offline) and a ranked flag when a page reads it. Tournament reads as hidden until a real match is captured: when one is recorded, the tournament check notes its arena and team sizes and keeps it whole past retention, without showing it as flagged, until the rule is fitted to it. An unmapped id is hidden and is logged once per run with the team sizes.

- **Checks**: `tournament_playlist`
- **Evidence**: From community lists checked against live play; the game reuses ids (4 was Chaos, now Casual Quads). Extra is judged per id: a playlist that stays in the game. No stored match has a tournament id (0 of 471 on 2026-12-07), and the Stats API documents no tournament fields.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/research/2026-10-15-rl-playlist-ids.md`, `docs/plans/2026-11-27-playlist-scope-map.md`
## Identity

### `player_key` · v1 · recorded

A player's key within a match is their PrimaryId; bots, which all share Unknown|0|0, are keyed bot:<Name>.

- **Writes**: `match_players.player_key`, `match_players.is_bot`
- **Evidence**: Every bot has the PrimaryId Unknown|0|0.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `target_resolution` · v1 · recorded

An event's player reference (Name, Shortcut, TeamNum, no id) is the player with that Shortcut in the latest state when name and team agree, else the one roster player with that name and team, else unresolved.

- **Checks**: `statfeed_resolved`, `mvp_on_roster`
- **Writes**: `match_player_statfeed.count`, `matches.mvp_key`, `matches.camera_primary_id`, `match_goals.scorer_key`, `match_goals.assister_key`, `match_goals.aerial`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`, `match_players.hardest_shot_kmh`
- **Evidence**: Statfeed targets, hitters, scorers and assisters carry no PrimaryId, only Name, Shortcut and TeamNum; the roster is keyed by PrimaryId.
- **Decided in**: `docs/plans/2026-10-20-wp4a-match-records.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `camera_identity` · v1 · recorded · dense

The camera's player is the roster player holding at least this share of the resolved camera targets in play (replays and the podium don't count, unresolved targets say nothing); a bot or no such player gives none.

- **Constants**: `CAMERA_SHARE` = 0.95
- **Checks**: `camera_on_roster`, `thinned_snapshot_on_roster`
- **Writes**: `matches.camera_primary_id`
- **Evidence**: The user's own matches had 100% of targets on one player and a spectated private 1v1 71%; counting unresolved targets put a real match at 94.6%.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `pending_guess` · v1 · recorded

The camera's PrimaryId becomes a pending my_ids guess unless it is already in my_ids (any status) or a confirmed id played the match.

- **Evidence**: 46 real matches gave exactly one pending guess, the user's.
- **Decided in**: `docs/decisions/2026-10-20-match-records-per-player.md`, `docs/plans/2026-10-20-wp4a-match-records.md`

### `your_row` · v2 · read

You, in a match, are the player whose PrimaryId is in my_ids and not rejected (a pending guess counts); none is a spectated match, with no result and not in your stats. Two of your ids in one match: the account picked in the header is you, else the camera's, else the lowest key, logged once per match. With an account picked, only matches that id played count.

- **Evidence**: Found at read time, so confirming or rejecting an id, or picking an account, re-labels every match. Two ids in one lobby has never been seen; it is logged (query/two_yous) to fit the rule when it happens.
- **Decided in**: `docs/plans/2026-10-20-wp4a-match-records.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`, `docs/plans/2026-11-22-account-profiles.md`
## Attribution

### `live_play_window` · v1 · recorded

Only live play counts for the extras: from RoundStarted to the live GoalScored or MatchEnded, less pauses; a match joined in progress starts in play.

- **Checks**: `extras_computed`
- **Writes**: `match_players.hardest_shot_kmh`, `match_players.woodwork_hits`, `match_players.aerial_touches`, `match_players.touches_defence`, `match_players.touches_midfield`, `match_players.touches_attack`, `match_players.car_ms`, `match_players.boost_avg`, `match_players.supersonic_ms`, `match_players.empty_boost_ms`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`, `match_goals.aerial`
- **Evidence**: 212 of 212 BallHits in the completed fixture fell in live play; CrossbarHit fires in replays and on the podium too.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `every_entry_a_hitter` · v1 · recorded

Every entry of BallHit.Players is a hitter, so a 50/50 credits both players.

- **Writes**: `match_players.hardest_shot_kmh`, `match_players.aerial_touches`, `match_players.touches_defence`, `match_players.touches_midfield`, `match_players.touches_attack`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`
- **Evidence**: 100 of 1,164 fixture hits list two players; crediting only the first made a kickoff 50/50 look like an own goal.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `reference_resolution` · v1 · recorded

A hit, shot, woodwork or goal-last-touch reference that isn't an object is missing and not counted; a player object off the roster counts as unresolved under its kind; a hit's non-object Players entry counts as an unidentified hitter.

- **Checks**: `touches_resolved`
- **Writes**: `match_players.hardest_shot_kmh`, `match_players.woodwork_hits`, `match_players.aerial_touches`, `match_players.touches_defence`, `match_players.touches_midfield`, `match_players.touches_attack`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`
- **Evidence**: A stat credited to a guessed player would be wrong without a trace, so an unknown reference counts toward touches_resolved instead. No unresolved reference on the 46 captured matches.
- **Decided in**: `docs/plans/2026-10-20-wp4b-match-extras.md`

### `last_touch_comparison` · v1 · recorded

A goal's BallLastTouch is compared with the last hit only when both are known (the last touch and every last hitter resolve, or no hit came since a seen kickoff); it disagrees when it isn't among the last hit's hitters.

- **Checks**: `goal_last_touch_agrees`
- **Evidence**: An unknown side can't show a disagreement, and counting it either way would flag correct matches or hide wrong ones. No missing BallLastTouch in 432 real GoalScoreds.
- **Decided in**: `docs/plans/2026-10-20-wp4b-match-extras.md`

### `touch_merge` · v1 · recorded

A player's hit counts as a new touch only when someone else hit since their last counted one, or this long has passed.

- **Constants**: `TOUCH_MERGE_MS` = 1000
- **Checks**: `extras_in_range`
- **Writes**: `match_players.aerial_touches`, `match_players.touches_defence`, `match_players.touches_midfield`, `match_players.touches_attack`
- **Evidence**: The game sends a BallHit per contact, 1.2–1.8× its own touch count.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`
## Extras

### `hardest_shot` · v1 · recorded

Hardest shot is the fastest PostHitSpeed (km/h) over each Shot statfeed's last live hit by the shooter since the kickoff and each goal's origin hit; checked against the maximum.

- **Constants**: `HARDEST_SHOT_MAX_KMH` = 250
- **Checks**: `shots_have_touch`, `extras_in_range`
- **Writes**: `match_players.hardest_shot_kmh`
- **Evidence**: The Shot statfeed arrives 0.1–1.7 s after the touch; PostHitSpeed peaked at 177 km/h (p99 131) on the captures. Every hit would count dribbles and clears.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `aerial_touch` · v1 · recorded

A counted touch is aerial when the ball is at least AERIAL_MIN_Z high and at least WALL_MARGIN from every wall (|x| ≤ SIDE_WALL_X − WALL_MARGIN, |y| ≤ GOAL_LINE_Y − WALL_MARGIN), including the 45° corners (|x| + |y| ≤ CORNER_MAX_XY_SUM).

- **Constants**: `AERIAL_MIN_Z` = 550, `WALL_MARGIN` = 300, `SIDE_WALL_X` = 4096, `GOAL_LINE_Y` = 5120, `CORNER_MAX_XY_SUM` = 7640
- **Checks**: `extras_in_range`
- **Writes**: `match_players.aerial_touches`
- **Evidence**: Every AerialGoal's scoring touch was at Z 558–1066 and all but 5 other goals at ≤ 430; 334 of 768 touches at Z ≥ 550 were within 300 of a wall. Some real aerials off the backboard are missed.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `touch_thirds` · v1 · recorded

Each counted touch with a ball position falls in a third of the pitch from the toucher's own goal, by the toucher's team at that hit (a hitter resolves only with a matching team; one that doesn't counts under touches_resolved): defence below −THIRD_Y, attack above THIRD_Y, midfield between (the cuts included). The thirds assume the standard pitch; on Hoops and Dropshot they are only approximate.

- **Constants**: `THIRD_Y` = 1706.6666666666667, `GOAL_LINE_Y` = 5120
- **Checks**: `touches_resolved`
- **Writes**: `match_players.touches_defence`, `match_players.touches_midfield`, `match_players.touches_attack`
- **Evidence**: Over 27 real sessions your touches leaned defensive (36–51% vs teammates' ~35%), and your team vs the opponents moved by a few points, tracking bad sessions. Counted touches are 0.97× the game's (median of 1,294 player-matches). Every one of 57,800 BallHit hitters on 284 matches had a team.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-11-16-contribution-stats.md`

### `woodwork` · v1 · recorded

A CrossbarHit in live play counts one woodwork hit for its BallLastTouch player, at most once per window.

- **Constants**: `WOODWORK_WINDOW_MS` = 1000
- **Checks**: `touches_resolved`
- **Writes**: `match_players.woodwork_hits`
- **Evidence**: CrossbarHit fires for the posts too, and repeatedly while the ball rolls along the bar.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `car_sampling` · v1 · recorded · dense

Car samples come from the in-play, non-replay UpdateStates of players with bHasCar, each weighted by the gap to the next state, capped; a player with no samples (the other team) has null car stats.

- **Constants**: `CAR_SAMPLE_CAP_MS` = 1000
- **Checks**: `extras_in_range`, `thinned_snapshot_on_roster`
- **Writes**: `match_players.car_ms`, `match_players.boost_avg`, `match_players.supersonic_ms`, `match_players.empty_boost_ms`
- **Evidence**: Car state comes only for your own team; car time covers 0.98–0.997 of live play on the 46 captured matches.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `car_stats` · v1 · recorded · dense

car_ms is the samples' total weight, boost_avg the weighted mean Boost (0–100), supersonic_ms and empty_boost_ms the weight with bSupersonic and with Boost 0.

- **Checks**: `extras_in_range`, `thinned_snapshot_on_roster`
- **Writes**: `match_players.car_ms`, `match_players.boost_avg`, `match_players.supersonic_ms`, `match_players.empty_boost_ms`
- **Evidence**: Stored as ms beside car_ms, so a share across matches is a ratio of sums.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `car_share_aggregate` · v1 · read

Across matches, average boost is weighted by car_ms, and the supersonic and empty-boost shares are summed ms over summed car_ms, over matches with car_ms; the extras count only matches that have them computed (woodwork_hits not null).

- **Evidence**: A plain mean of per-match boost would weigh a forfeit like a full match.
- **Decided in**: `docs/plans/2026-10-20-wp4b-match-extras.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`
## Goals

### `goal_team` · v1 · recorded

A goal's team is the one team whose scoreboard score rose by exactly 1 from the kickoff before it (or the first scoreboard, joined in progress) to the next kickoff, the next goal or MatchEnded; otherwise its scorer's TeamNum, counted and flagged. The Stats API's Scorer is whoever put the ball in, so on an own goal it's on the other team.

- **Checks**: `goal_team_from_scoreboard`, `goals_per_team_equal_score`
- **Writes**: `match_goals.team_num`, `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`, `match_players.hardest_shot_kmh`
- **Evidence**: In raw.db, 2,151 of 2,152 live goals paired with a scoreboard step on the scorer's team; the one other was an own goal (scorer on team 1, team 0's score rose). Every step lands within 2 s of its goal, 1,848 after the GoalScored and 304 before it, so the team is read when the stretch ends. Over the stretches, 2,138 goals agree with the scorer's team, 1 differs, and none fall back in matches with kickoffs.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `goal_origin` · v1 · recorded

A goal's point is the scoring team's last hit since the kickoff, preferring the scorer among a 50/50's hitters; the ball's location there is its position.

- **Checks**: `goals_per_team_equal_score`
- **Writes**: `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`, `match_players.hardest_shot_kmh`
- **Evidence**: The game's own last touch disagrees with the hits on 50/50s; the scoring team's last hit placed all 214 goals on the captures.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `goal_distance` · v1 · recorded

A goal's distance is from its point to the centre of the goal attacked; team 0 attacks +Y and team 1 −Y, the goal line at ±GOAL_LINE_Y.

- **Constants**: `GOAL_LINE_Y` = 5120
- **Writes**: `match_goals.distance`
- **Evidence**: Field orientation measured on the captures.
- **Decided in**: `docs/plans/2026-10-20-wp4b-match-extras.md`

### `deflected` · v1 · recorded

A goal is deflected when the other team hit the ball after its origin hit; the other player in a 50/50 origin doesn't count.

- **Writes**: `match_goals.deflected`
- **Evidence**: 38 of 214 captured goals.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `own_goal` · v2 · recorded

A goal is an own goal when the scoring team never hit the ball since a seen kickoff, or when the goal's team isn't its scorer's (the scorer put it in their own net); it then has no point. Joined before the first kickoff, the first case isn't one.

- **Writes**: `match_goals.toucher_key`, `match_goals.x`, `match_goals.y`, `match_goals.z`, `match_goals.distance`, `match_goals.deflected`, `match_goals.own_goal`, `match_players.hardest_shot_kmh`
- **Evidence**: 0 of 214 captured goals; in raw.db, 1 of about 2,150 live goals was credited against its scorer's team.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `aerial_goal` · v1 · recorded

A goal is aerial when its scorer has a pending AerialGoal statfeed from live play, which the goal consumes; pending ones clear at each kickoff.

- **Checks**: `aerial_goals_match_statfeed`
- **Writes**: `match_goals.aerial`
- **Evidence**: 24 of 24 AerialGoal statfeeds marked on the captures; the statfeed comes just before its GoalScored.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `goal_speed` · v1 · recorded

A goal's speed is the live GoalScored's GoalSpeed, in km/h.

- **Writes**: `match_goals.speed_kmh`
- **Evidence**: The replay's copy has GoalSpeed 0 and is dropped by dedup.
- **Decided in**: `docs/plans/2026-10-20-wp4b-match-extras.md`

### `goal_clock` · v1 · recorded

A goal's clock is the last ClockUpdatedSeconds reading with a numeric TimeSeconds before its live GoalScored, stored as read (time left in regulation, time played in overtime) with the reading's bOvertime. A goal with no reading has a null clock and is flagged, as is a reading whose bOvertime isn't a boolean (it's taken as a regulation reading).

- **Checks**: `goals_clocked`, `clock_overtime_flagged`
- **Writes**: `match_goals.clock_seconds`, `match_goals.clock_overtime`
- **Evidence**: In raw.db, all 2,005 live goals in 356 matches (1,988 of them in stored matches) have a reading before them, a median 0.5 s and p99 1.0 s earlier; the 7 gaps over 1.1 s (up to 8.1 s) are goals at 0:00 with the ball still in play. A state's own TimeSeconds is off by 1 s on 13 goals, so it isn't used. Every reading carried a boolean bOvertime, and all 57 overtime goals had it true.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-24-goal-clock.md`

### `unresolved_scorer_dropped` · v1 · recorded

A goal whose scorer isn't a roster player with a team gets no goal row; it is counted and flagged rather than given a team.

- **Checks**: `goals_placed`, `goals_per_team_equal_score`
- **Writes**: `match_players.hardest_shot_kmh`
- **Evidence**: None seen in 214 captured goals; each way of inferring the team from other events broke on some event order, so a guess could credit the wrong team.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`

### `goal_range` · v1 · read

A goal is close under CLOSE_UNDER (a quarter of the pitch), long from LONG_FROM (half the pitch), else mid, from its stored distance.

- **Constants**: `CLOSE_UNDER` = 2560, `LONG_FROM` = 5120
- **Evidence**: The game's LongGoal follows no simple distance rule, so the classes are ours.
- **Decided in**: `docs/decisions/2026-10-20-match-extras-play-view.md`, `docs/plans/2026-10-20-wp4b-match-extras.md`
## Queries

### `session_cut` · v1 · read

A match starts a new session when it begins more than SESSION_GAP_MS after the latest end so far, or after a manual break placed since the previous match began. Sessions are cut over every match, any playlist and spectated too; one with none of your matches under the filter isn't listed.

- **Constants**: `SESSION_GAP_MS` = 1800000
- **Evidence**: A session is time at the PC; a break during a match cuts before the next one.
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `session_key` · v1 · read

A session's key is its first match's GUID.

- **Evidence**: Stable across recomputes; a re-cut that moves the first match gives a new key and fresh remark picks (user's choice).
- **Decided in**: `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `local_day` · v1 · read

A local day starts at DAY_CUTOFF_HOUR, so late-night play counts toward the day before; days are counted on calendar fields, so edges stay at the cutoff across DST.

- **Constants**: `DAY_CUTOFF_HOUR` = 4
- **Evidence**: The map's display rule: local time with a 4am cutoff, so a session past midnight stays on its evening's day.
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `week_start` · v1 · read

A week starts on WEEK_START_DAY (Date.getDay numbering) at the day cutoff; months and years start on the 1st at the cutoff.

- **Constants**: `WEEK_START_DAY` = 1
- **Evidence**: The map: weeks start Monday, calendar months. With the cutoff, Monday 03:30 is still the week before.
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `season_range` · v1 · read

A season runs from its start date's day start to the next season's, ordered by start date; the last one is open-ended.

- **Evidence**: Season dates come from the editable seasons table, so order is by date, not id.
- **Decided in**: `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `rolling_periods` · v1 · read

The rolling periods are today and the days before it, ROLLING_SHORT_DAYS and ROLLING_LONG_DAYS local days in all, from the first day's start to now.

- **Constants**: `ROLLING_SHORT_DAYS` = 7, `ROLLING_LONG_DAYS` = 30
- **Evidence**: Counted in local days, not 24 h steps, so a window across DST still starts at the cutoff.
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `playlist_filters` · v6 · read

Recap and Trends filter by mode: casual or ranked 1v1, 2v2 and 3v3 (the retired ranked solo 3v3 goes with ranked 3v3), Honor Duel, Extra modes (the extra scope) and Private matches (the private scope). A filter holds the matches of any of its modes, or, as Everything (Recap only), of every mode; hidden, tournament and offline matches have none, so no filter holds them. Recap opens on Everything, as does a request that names no filter; Trends opens on the modes last picked there, before any on the one played most (a tie goes to the newer match), or on ranked 2v2 when there is none. The counted set is Classic, Duel and Extra scopes; Friends' set is the counted set plus private; Tilt's pool is every playlist but private and offline. Friends (records, cards, pair and friend suggestions, the match table) counts Friends' set; hidden matches with a friend show only as a count of matches in modes that don't count.

- **Evidence**: Friends' lobbies and bot games would skew overall stats and the baseline, and extra modes or 1v1 pooled with team modes would skew per-game stats (map; user's choices). Recap can open on Everything since each match is compared at its own team size; Trends compares without groups, so it keeps to modes and says when they mix (user's choices, 2026-12-26). LTMs score differently, so a friend's records leave them out like the rest of the app, but still say they played (map, Layman review).
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`, `docs/plans/2026-11-27-playlist-scope-map.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `baseline_30_day` · v4 · read

A session's baseline is your matches under the same filters from the same local time BASELINE_DAYS days before the session's start, up to that start. Each match is compared only with its own group: casual and ranked 1v1, 2v2 and 3v3 by team size; Honor Duel by itself; Extra modes by team size; private matches by the scoreboard's sizes, your side first (2v1 and 1v2 are two groups). A private match with no team of yours is never compared. A group needs BASELINE_MIN_N baseline matches; one with fewer is left out of every comparison, and the recap says how many matches that is and how many there were before (unless there was no match under the filters in those days at all). Within a group a stat also needs BASELINE_MIN_N of its own n in the baseline and one in the session. Recap only: Trends and Friends compare as noise_tier says, without groups.

- **Constants**: `BASELINE_DAYS` = 30, `BASELINE_MIN_N` = 10
- **Evidence**: The session isn't compared with itself, and an old session is compared with its own era (user's choice). Under BASELINE_MIN_N matches a 30-day average swings too much to compare with (user's choice). The mood's 50% stand-in went in WP2 of the stats honesty audit: it was a made-up baseline (user's choice, 2026-12-10). Groups (user's choices, 2026-12-26): 2v2 and 3v3 differ far past noise in the user's data (goals z 14, shots z 13), so a session's mix moved every per-game number; ranked and casual pool because casual 2v2 (110 matches) against ranked 2v2 (259) shows no stat past z 1.7 (casual 3v3 has only 3 matches, so it can't be checked yet); Honor Duel's matches are 3 minutes, which moves per-match numbers.
- **Decided in**: `docs/plans/2026-10-15-rl-tracker-features-map.md`, `docs/plans/2026-10-21-wp5a-a-query-logic.md`, `docs/plans/2026-11-27-playlist-scope-map.md`, `docs/plans/2026-12-10-wp2-recap-tiers.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `streaks` · v1 · read

Win and loss streaks run in start order; a match with no result neither extends nor breaks one.

- **Evidence**: A restart leaves the result unknown, which says nothing about the run.
- **Decided in**: `docs/plans/2026-10-21-wp5a-a-query-logic.md`

### `clutch_playlists` · v2 · read

Clutch counts the shared counted set (the Classic, Duel and Extra scopes, ranked and casual), and of those every match with a team of yours and a win or loss, forfeits and matches you left included. Hidden playlists (LTMs, unmapped ids, tournaments), private and offline aren't counted, nor is a match with no result.

- **Evidence**: The user's choice (2026-11-23): only team modes where the most goals win. In the prototype's data, 59–19 of 340 counted matches were forfeits, shown on their own. The user's choice (2026-11-28): Clutch takes the shared counted set, so Honor Duel and casual Extra (Hoops, Rumble, Dropshot, Snow Day) come in with no ranked split inside Extra, and tournaments drop out with the rest of hidden.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-27-playlist-scope-map.md`

### `clutch_goal_order` · v2 · read

A match's goal order is its goals by idx, each credited to its team, used only when the goals per team equal the final score (else the match is left out of goal-order stats and kept in the final-score ones). A comeback is a win after being SWING_MIN_GOALS or more goals down at some point; a blown lead is a loss after being that many up, and a lead held is a win after being that many up. The ladder buckets each match by its biggest deficit and lead (1, 2, 3+). A match whose result contradicts its final score (a win while behind, as when the other side quits while ahead; a loss while ahead) is left out of comebacks, blown leads, leads held and the ladder.

- **Constants**: `SWING_MIN_GOALS` = 2
- **Checks**: `goals_per_team_equal_score`, `player_goals_equal_score`
- **Evidence**: The user's choice (2026-11-23): at any deficit about 3 in 4 comebacks were from one goal down, which happens in almost every match. A joined match (no checks, flagged joined) fails the per-team comparison; own goals are credited by the scoreboard (goal_team), so they pass it. In the 2026-11-23 data, 2 forfeit wins finished behind (one at 0–7) and would have read as comebacks (user's choice to leave them out). The stats honesty audit (2026-12-09, W2): the Blown leads tile became Leads held, so the tile reads higher-is-better; blown leads still name the worst collapse and feed the remark.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`

### `clutch_one_goal` · v1 · read

A 1-goal game is one whose final score differs by one, overtime included; the overtime record is the matches that went to overtime.

- **Evidence**: The user's choice (2026-11-24): the tile shows the win %, like the other share tiles, with the total record and the record without overtime in its note (on 2026-11-23 the total record was the value).
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`

### `clutch_late_goals` · v1 · read

Goal-clock stats count a match with a goal order whose goals all have a clock and consistent overtime flags: no overtime goal in a match without overtime, no regulation goal after an overtime one, and a completed overtime match ending on an overtime goal (else the match is left out of them only). A late goal is a regulation goal whose clock reading is LATE_SECONDS or less; overtime goals are never late. A goal is answered when the next goal by idx is the other team's and comes ANSWER_SECONDS or less of game clock later (both in regulation: the first reading minus the second; regulation then overtime: their sum; both in overtime: the second minus the first). Your goals answered are out of all your team's goals, theirs likewise, overtime goals included.

- **Constants**: `LATE_SECONDS` = 30, `ANSWER_SECONDS` = 15
- **Checks**: `goals_clocked`, `clock_overtime_flagged`, `goals_per_team_equal_score`
- **Evidence**: Real data (2026-11-25): 2,061 goals, all clocked, 0 matches breaking the overtime-flag rules. 173 regulation goals came in the last 30 s (13 at 0:00). Of 819 goals the other team answered, 210 came within 15 s of regulation clock (139 within 10 s, 280 within 20 s). The late-goals prototype (`4325383`) settled the tiles and their wording (user's choice).
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-25-late-goals.md`

### `demos_near_goals` · v1 · read

Over a period's matches under the filters (demo_events rows): your demos, the times you were demoed, and how many of each came in live play DEMO_NEAR_SECONDS or less of game clock before the goal ending their stretch (the goal whose idx is the demo's goals before), by your team for your demos, against it for the times you were demoed. The gap is read as for answered goals (clutch_late_goals); an overtime demo is never near a regulation goal. Near, not necessarily the cause. A match is left out whole when you were seen on both teams, when it's flagged goals_placed (a dropped goal merges its stretch with the next stored goal's), or when its goal clocks fail the clutch_late_goals check. Demos with no clock, out of live play, or after the last goal count only in the totals.

- **Constants**: `DEMO_NEAR_SECONDS` = 5
- **Checks**: `goals_placed`, `goals_clocked`, `clock_overtime_flagged`
- **Evidence**: Measured on the release install (455 matches, 2026-12-07): within 3 / 5 / 10 / 15 s, 3 / 3 / 9 / 11 of 142 of your demos came before your team's goal and 12 / 20 / 32 / 41 of 201 times demoed before a concede; the median gap from a demo to its stretch's goal is 27 s. 5 s and both counts, on Trends only (user's choice; per session they'd nearly always be 0). On the dev install (469 matches, 2026-12-08): 3 of 147 and 20 of 207, 1 match left out for a team switch.
- **Decided in**: `docs/plans/2026-12-07-demo-stats.md`

### `demo_revenge` · v1 · read

A revenge is your demo on a player REVENGE_MIN_SECONDS to REVENGE_MAX_SECONDS of game clock after that player demoed you, in the same match (demo_events rows). Each demo on you is paid back at most once: your demos, in order, each pay the oldest unpaid one still in their window, which gives the most paybacks. A pair where the earlier demo reads overtime and the later regulation is never one. It crosses goals and overtime (the clock stops in replays); demos with no clock are skipped. The session remark fires on one or more.

- **Constants**: `REVENGE_MIN_SECONDS` = 3, `REVENGE_MAX_SECONDS` = 30
- **Evidence**: Release install (455 matches, 2026-12-07), across all players: 9 paybacks fall in the same clock second with adjacent events, mutual trades from one head-on hit, which the 3 s minimum (about a respawn) leaves out; the rest spread over 5–30 s. Dev install (469 matches, 2026-12-08): 5 of yours. Rare tier, window up to 30 s (user's choice).
- **Decided in**: `docs/plans/2026-12-07-demo-stats.md`

### `clutch_late_winner` · v1 · read

A match's deciding goal is the winner's (loser's final + 1)-th goal: the go-ahead goal never given back. It's a late winner when it's a late goal (clutch_late_goals): yours in a win, theirs in a loss. There is none when the final score is tied, when you left the match (its score is wherever you stopped watching), when the result contradicts the final score, when the goal order fails, or when the clock check fails. The Late winners tile is the win % over matches with a late winner.

- **Checks**: `goals_clocked`, `clock_overtime_flagged`, `goals_per_team_equal_score`
- **Evidence**: Real data (2026-11-25): 32 of 354 deciding goals came in the last 30 s (both teams' wins; 59 were in overtime). 1 forfeit win at 2–2 has no deciding goal. The recap shows it as a clock icon on the match card (user's choice from the late-goals prototype).
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-25-late-goals.md`

### `tilt_session_order` · v2 · read

A match's session game number and the run before it count every match you played in its session but private and offline (Duel, Extra and hidden included), whatever the page's period or filters. Game numbers bucket 1–3, 4–6, 7–9, 10+; the run before a match buckets as after a win, 1 loss, 2 losses or 3+ losses (none for the session's first decided match). A match with no result keeps its game number but neither extends nor breaks the run. Only counted matches (Classic, Duel, Extra) with a result that started in the period and pass the filters land in buckets. Sessions ended on a loss: over sessions with a counted match in the period that passes the filters, with or without a result, each by its last decided match in any pooled mode, the current session left out.

- **Evidence**: The Tilt prototype (2026-11-24, three rounds on real data): a session is time at the PC, so a ranked match after four casual ones is game 5. Private and offline left out as the prototype did (user's choice, 2026-11-24). Tilt pooling (user's choice, 2026-11-27, revised in the 2026-11-28 Layman review): only the shared counted set lands in buckets, so casual Extra and Honor Duel come in and tournaments only number and streak; ended on a loss counts the sessions with a match in the pick that passes the teammate filter. Under the old "everything" value this drops sessions whose only in-period matches are hidden.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`, `docs/plans/2026-11-27-playlist-scope-map.md`

### `tilt_verdict` · v1 · read

Each bucket's win rate is compared with the rest of its chart (game buckets with every counted match, run buckets with those that have a decided match before them), z on the pooled rate. The verdict looks at 7–9, 10+, 2 losses and 3+ losses: too few to tell under FIRM_N counted matches or with any of them under MIN_N; else a drop where the worst is TILT_Z or more standard errors below; else no clear sign once all four have FIRM_N; else no sign so far. Bars are coloured only past TILT_Z and never under MIN_N, and striped under FIRM_N.

- **Constants**: `TILT_Z` = 2.5, `FIRM_N` = 60, `MIN_N` = 10
- **Evidence**: The Tilt prototype (2026-11-24): with four buckets checked per view, 2 standard errors would false-alarm in at most about 1 view in 11 with no real tilt, 2.5 in at most about 1 in 40 (a union bound over the four one-sided checks, which needs no independence between buckets that share matches; each check's rate is a normal approximation and runs a little high at small n); at 30 matches a bucket could show only a ~24-point drop, at 60 ~18. FIRM_N also gates "too few" overall (user's choice, 2026-11-24). Real data: no drop in any view.
- **Decided in**: `docs/plans/2026-11-23-analytics-map.md`

### `noise_tier` · v2 · read

The house method for whether a number differs from its baseline by more than chance. A rate shows "too few to tell" under MIN_N matches (Wilson 95% interval) and needs FIRM_N for a firm "no sign". A rate against its baseline is compared by the two-proportion z on the pooled rate; a per-match stat by the two-sample z, (session mean − baseline mean) / (baseline SD · √(1/n_session + 1/n_baseline)), read as t on n_baseline − 1 degrees of freedom and mapped to the normal scale, and only with SESSION_MIN_N session matches. Where a session is compared by group (baseline_30_day), each group is set against its own baseline and weighted by its share of the session's n: the difference is Σ w·(session − baseline), its variance Σ w²·(the group's own variance), with Welch–Satterthwaite degrees of freedom for a mean and the normal scale for a rate; one group gives the plain z. A mean leaves out a group whose baseline has no spread; a rate keeps a group at 0% or 100% on both sides, which adds no difference and no variance. |z| under NOISE_Z is about your usual; past it, higher or lower than usual; no z (too few matches, or a baseline with no spread) is too few to tell.

- **Constants**: `NOISE_Z` = 2.5, `SESSION_MIN_N` = 5, `MIN_N` = 10, `FIRM_N` = 60
- **Evidence**: The stats honesty audit (2026-12-09), on a seeded permutation null over 422 played matches in 41 finished sessions: z 2.5 with 5+ session matches flagged 0.11 times per session on shuffled noise against 0.67 on real sessions (measured before the small-baseline guard, which only removes flags, and only on baselines under ~30). WP1's synthetic checks with the guard, 20,000 draws each, Poisson(1.2) per match: 1.35% flagged at 12 vs 200 matches, 1.35% at 12 vs 30, 1.63% at 5 vs 30, 1.69% at 12 vs 13, 1.67% at 5 vs 10 (3.5% and 3.9% at the last two without the guard; the normal tail is 1.24%). Coin flips, two-proportion: 1.03% at 12 vs 210, 1.46% at 12 vs 13, 0.17% at 5 vs 210. By group (2026-12-26): 502 played matches, 43 finished sessions, shuffled within each group 1,000 times, private included: 0.074 per-game flags per session on noise against 0.16 on real sessions (pooling every size gave 0.093 against 0.42, so most real flags were the mix). Per test on noise: means 1.2–2.1% (Demos taken the highest), Win % 1.2%, Shooting % 1.9%. Classic alone: 0.075 per session.
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-09-wp1-noise-module.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `stood_out` · v3 · read

Each Recap per-game card shows its tier by group (noise_tier, baseline_30_day), with no cap; Demos taken is compared over each side's own matches with taken. The big number is the whole session's; the tier, the average and n cover the compared matches ("10 of 12 matches"), and the note and sentence then give the compared value. A move past the bar that rounds under 3% reads about your usual. The stats past the bar, at most STOOD_OUT_MAX, clearest (largest |z|) first, skipping a zero average, feed only the share card, which headlines the first where a rise is good and at least COMPARED_MIN_SHARE of the session's own n was compared, else the hardest shot.

- **Constants**: `STOOD_OUT_MAX` = 3, `NOISE_Z` = 2.5, `SESSION_MIN_N` = 5, `BASELINE_MIN_N` = 10, `COMPARED_MIN_SHARE` = 0.75
- **Evidence**: The stats honesty audit (2026-12-09): the old flat ±10% on the rounded percent marked 2.98 stats per session on shuffled noise against 3.00 on real sessions, so its marks were noise; this rule marks 0.11 against 0.67 (measured before the small-baseline guard, which only removes marks; see noise_tier). WP2: each card is its own claim, so the cards show every tier and the cap stays on the share card's list (user's choice, 2026-12-10). By group: the figures are under noise_tier. COMPARED_MIN_SHARE is mood_band's (user's choice, 2026-12-26): the card is meant to be flashy, so a few matches left out don't cost it its headline.
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-09-wp1-noise-module.md`, `docs/plans/2026-12-10-wp2-recap-tiers.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `recap_rates` · v2 · read

Recap's Win % (over decided matches) and Shooting % (your goals over your shots, n = shots) show their noise_tier by group (baseline_30_day): the two-proportion z, weighted over the groups compared; under MIN_N compared in the session, no group with enough in its baseline, or every group at 0% or 100% on both sides, is too few to tell. A side past 100% (goals not counted as shots) is judged at 100%, and a gap past the bar that rounds to 0 shown points reads about your usual.

- **Constants**: `MIN_N` = 10, `NOISE_Z` = 2.5, `BASELINE_MIN_N` = 10
- **Evidence**: The stats honesty audit (2026-12-09), rows 2–3: the old flat arrows showed on a 1-match session and on a handful of shots. On its seeded permutation null the two-proportion z at 2.5 with MIN_N flags about 1% (Win %) and 2% (Shooting %) of shuffled-noise sessions. The session's floor is the house MIN_N (user's choice, 2026-12-10); each group's baseline floor is BASELINE_MIN_N, the same 10. By group: the figures are under noise_tier.
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-10-wp2-recap-tiers.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `mood_band` · v2 · read

The recap mood line's band: the short set under shortUnder decided matches; the fresh set when no group (baseline_30_day) has BASELINE_MIN_N matches and BASELINE_MIN_N decided ones in its baseline, or the groups that do hold under shortUnder of the session's decided matches or under COMPARED_MIN_SHARE of them; else the session's win % against the baseline's by group (noise_tier) over decided matches, usual under usualBelowZ, good or rough up to NOISE_Z, great or disaster from it (usual when neither side varies at all). Every band is open from shortUnder matches. A finished session whose stored band no longer fits re-picks its mood line and keeps its quip.

- **Constants**: `shortUnder` = 4, `usualBelowZ` = 1, `NOISE_Z` = 2.5, `BASELINE_MIN_N` = 10, `COMPARED_MIN_SHARE` = 0.75
- **Evidence**: The stats honesty audit (2026-12-09), row 5: the old bands (z 0.5 and 1.5 against 50 points / √n) put 51% of shuffled-noise sessions in a non-usual band. Retuned by the user (2026-12-10) to z 1 and 2.5 on the same z as the Win % pill. The ruled playful exception to noise_tier: every band stays open from shortUnder matches, so on 4–9 matches the mood can say great or disaster (a 4–0 against a 100-match 20% baseline is z ≈ 3.7) while the Win % pill says too few (user's choice, asked twice). A thin baseline was to get the short set; its lines are all about a short session, so it got its own fresh set (user's choice, 2026-12-10). COMPARED_MIN_SHARE (2026-12-26): without it, 4–0 at 2v2 with 0–6 at a size with no history would read great. By group, 33% of shuffled-noise sessions leave usual, about the 32% that z 1 gives by design (measured with COMPARED_MIN_SHARE in place).
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-10-wp2-recap-tiers.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `demo_remarks` · v2 · read

The demos_given and demoed_a_lot quips fire when the session's per-match demos given (n = session matches) or taken (n = matches with taken measured) is higher than your usual by group (noise_tier, baseline_30_day), from NOISE_Z, with SESSION_MIN_N compared session matches; no z (a gate failed, or a baseline with no spread) never fires. The line still shows the count. A finished session whose stored demo quip no longer fires re-picks its quip.

- **Constants**: `SESSION_MIN_N` = 5, `BASELINE_MIN_N` = 10, `NOISE_Z` = 2.5
- **Evidence**: The stats honesty audit (2026-12-09), row 18 (M6): the old count triggers (5 given, 6 taken) tracked session length, so demoed_a_lot fired in 55% of long sessions and 11% of short ones, though 6 taken in 15 matches is the usual ~0.4 a match. The user chose NOISE_Z 2.5, the bar the Recap Demos card says "Higher than usual" at (2026-12-11). On the dev install's 41 finished Classic sessions, demos_given went from 14 sessions to 1 (z 5.0, not a 2v2/3v3 mix) and demoed_a_lot from 14 to 0 (top z 1.9); 11 sessions have no z under the gates. The user kept 2.5 with demoed_a_lot firing nowhere yet: one-sided at 2.5, noise alone fires in about 0.6% of sessions (2026-12-11). By group: the figures are under noise_tier.
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `trends_tiers` · v1 · read

Each Trends tile shows its noise_tier against the previous period under the same filters: Win % (decided matches) and Shooting % (n = shots) by the two-proportion z with MIN_N on each side; per-game stats by the two-sample z with SESSION_MIN_N in the period and BASELINE_MIN_N in the previous period (Demos taken over each side's own matches with taken). No previous period, or one with no matches, shows no tier.

- **Constants**: `MIN_N` = 10, `SESSION_MIN_N` = 5, `BASELINE_MIN_N` = 10, `NOISE_Z` = 2.5
- **Evidence**: The stats honesty audit (2026-12-09), row 6: the old ▲/▼ showed from 3 matches a period on a flat points or percent gap, so 2–1 against 1–2 read "▲ 33 pts", and every real week delta it checked was inside noise. Both periods carry noise, which the two-sample and two-proportion tests count; the floors are the ones Recap uses (noise_tier, recap_rates, stood_out).
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-10-wp3-trends-tiers.md`

### `chance_range` · v2 · read

Trends' By match line, on any metric, shows a chance range: the pooled value over the windows' matches (the period's, plus the up to window − 1 before it that the first windows reach), as Σnum/Σden of each match's pair (win %: a win over a decided match; shooting %: goals over shots; a per-game stat: its value over 1; demos taken: taken over 1 where measured), ± the half-width that RANGE_COVERAGE of RANGE_SHUFFLES seeded shuffles of those matches keep their whole rolling line inside. The shuffles start from the pairs sorted, never the real order; windows that weigh nothing are skipped, as the line skips them; a point on the edge is inside. It stops at 0, and at 100% for the two rates. No range without a full window, or with every match that weighs in at the same ratio; a per-game stat (not the two rates) shows one only when the period's shown matches are one kind at one team size (Honor Duel, Extra modes and private matches are kinds of their own, casual and ranked aren't), and never for private matches, whose size isn't in the playlist.

- **Constants**: `RANGE_SHUFFLES` = 1000, `RANGE_COVERAGE` = 0.99, `RANGE_SEED` = 20261210
- **Evidence**: The stats honesty audit (2026-12-09), M8: the rolling-20 win % line's range sat within what shuffled orders give, so its swings read as form when they're chance; a ±SE band would ignore the many overlapping points, so the range covers the whole line at once. 99% matches the house bar's z 2.5 (user's choice, 2026-12-10). WP3 on 422 real Classic matches, every metric: at 10,000 fresh shuffles 0.49–1.63% of random lines leave the range under the Auto windows, and down to 0.19% at window 20, where small whole-number stats tie the edge often (exits plus edge ties 0.69–3.08%); the edge counts as inside, erring toward 'may be chance' (user's choice, 2026-12-10). Goals and Shots left their ranges in 2 and 4 of 11 stepped Classic periods but never within Doubles or Standard alone, so the 2v2/3v3 mix drives them and per-game ranges need one team size. 28–32 ms per range on all time with the read. The kinds are baseline_30_day's (user's choices, 2026-12-26).
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-10-wp3-trends-tiers.md`, `docs/plans/2026-12-26-playlist-multiselect.md`

### `rolling_window` · v1 · read

Trends' By match line averages the last window matches at each point. The window is the one picked on the chart (one of the WINDOW_ constants), or under Auto (the default) the largest of them that the period's own matches under the filters hold AUTO_FITS times over, the smallest otherwise. The matches before the period that the first windows reach back to don't count toward the fit.

- **Constants**: `AUTO_FITS` = 5, `WINDOW_20` = 20, `WINDOW_30` = 30, `WINDOW_50` = 50, `WINDOW_100` = 100
- **Evidence**: Under 20 a window's value swings on a match or two (window 10 already spans 0–100% win %), and a fixed 20 on all time draws a line whose chance range spans most of the chart (±41 win % points on 422 matches against ±25 at 50). Five windows' worth of matches keeps room for the line to move. The window moved from Settings onto the chart, and saved windows reset to Auto (user's choice, 2026-12-10).
- **Decided in**: `docs/plans/2026-12-10-wp3-trends-tiers.md`

### `few_floor` · v1 · read

Clutch tiles and ladder rungs, the Demos tiles and the Friends scorebug's win % show 'too few to tell' (a FEW pill) when their n is above 0 and under MIN_N. n is decided matches, goals for the answered tiles, and demos for the Demos tiles. Friends' best and worst playlist tiles do the same on their row. Counts and records (Late goals, Forfeits) have no floor.

- **Constants**: `MIN_N` = 10
- **Evidence**: The stats honesty audit (2026-12-09), rows 8–12: these rates showed 100% on 1 match with no 'too few' state. They compare with nothing, so the floor alone applies, the one noise_tier uses for rates (MIN_N, where a Wilson 95% interval at 50% is still about ±26 points). The look is the noise-tiers prototype's CE pill (user's verdict, 2026-12-10).
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`

### `friends_best_worst` · v1 · read

Best and worst playlist over the with-side online playlists with BEST_MIN+ decided matches: best is the one with the highest Wilson 95% floor, worst the one with the lowest ceiling (ties by win %), shown only when there are 2+ such and that floor lies wholly above that ceiling. Otherwise both read 'not enough yet' (under 2 such playlists) or 'no clear gap yet'.

- **Constants**: `BEST_MIN` = 5
- **Evidence**: The stats honesty audit (2026-12-09), row 13: best and worst were ranked on the raw win %, so 4–1 against 1–4 named a best and a worst. Wilson non-overlap is about z 2.8 at equal n, stricter than the house z 2.5, but a max-and-min pick over k playlists still finds gaps in noise (6 playlists make 15 pairs, so roughly 8% of pages with no real gap could show one); the audit ruled it and the user upheld it (2026-12-11) over the two-proportion z. 5–0 against 0–5 is the thinnest pair it shows.
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`

### `friends_compare` · v1 · read

The Friends Contribution Diff is coloured only past noise_tier: Win % by the two-proportion z over decided matches (MIN_N each side), per-match stats by the two-sample z (SESSION_MIN_N with them, BASELINE_MIN_N in other matches), both within the mode shown. Its text, the gap itself, always shows; the hover gives the tier sentence and n.

- **Constants**: `NOISE_Z` = 2.5, `MIN_N` = 10, `SESSION_MIN_N` = 5, `BASELINE_MIN_N` = 10
- **Evidence**: The stats honesty audit (2026-12-09) didn't list it, but the Diff column coloured every with-vs-other gap with no noise check, so 1–0 with a friend read green. Added to WP4 by the user (2026-12-11), with 'other matches' as the baseline and no top-3 cap (extending WP2's ruling for the Recap cards: every row is shown anyway).
- **Decided in**: `docs/plans/2026-12-09-stats-honesty-audit.md`, `docs/plans/2026-12-11-wp4-clutch-friends-tiers.md`

### `season_recap_floor` · v1 · read

A finished season gets a recap at RECAP_FLOOR or more counted matches (the counted set under playlist_filters, in the season under season_range); under it there is no recap, only a quiet line with the count. There is no coverage minimum: a partly tracked season over the floor gets one, saying how many weeks it covers.

- **Constants**: `RECAP_FLOOR` = 30
- **Evidence**: At about 30 matches the recap's material cards (Best night, Streaks, Comebacks, Close games) can all have something to show; under it most would be gated and the story would be thin (season recap map, Recap floor, decided 2026-12-12).
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp1-core.md`

### `season_recap_wait` · v1 · read

A finished season's recap opens RECAP_WAIT_DAYS local days after the next season starts, at the day cutoff (calendar days, so DST doesn't move it). Until then nothing shows: no banner, link or quiet line. A running season, the open-ended newest one and one not begun have no recap.

- **Constants**: `RECAP_WAIT_DAYS` = 3
- **Evidence**: Season dates are fixed by hand after the fact: S25's start moved from 9 to 14 Dec once the real date was known, which moved matches between seasons. Waiting lets a fix land before anyone sees a recap with the wrong count (user, 2026-12-14).
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp1-core.md`

### `season_recap_numbers` · v1 · read

Season in numbers counts the season's counted matches (Classic, Duel and Extra; private, offline, hidden and spectated out; a match is in the season its local start time falls in), no Trends filter applied: matches, the W–L record (no-result in neither), goals, assists and saves as Trends' aggregate gives them; hours from summed match durations (a match with no end time adds none); days as distinct local days with a match; most played as the playlist with most matches, a tie to the lower id. Coverage: the season's weeks are its days / 7 rounded; when your first counted match ever came after the season's first day, the weeks from that day to the season's end, rounded and at least 1; partial only when those are fewer than the season's.

- **Evidence**: Totals must agree with Trends over the same matches, so they share its aggregate and season range (season recap map, Build rules and Matches counted). Rounding weeks means a start a day late still reads as the full season (WP1 plan review). S24 tracked from 19 Oct reads 8 of 12 weeks.
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp1-core.md`

### `season_recap_teammates` · v1 · read

Teammates counts, per added friend, the season's counted matches with that friend on your team at some point (a friend only on the other team doesn't count), no-results in the matches and in neither of W–L. The top friend has most matches, a tie to the name, then the id; the others follow in that order. The card shows at TOP_FRIEND_MIN or more matches with the top friend. Solo is the counted matches with no added friend on your team, out of all counted matches.

- **Constants**: `TOP_FRIEND_MIN` = 10
- **Evidence**: In S24 the top friend had 254 of 433 counted matches; at 10 a friend is a regular, under it the card would name someone from a handful of matches (season recap map, Card list).
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`

### `season_recap_best_night` · v1 · read

Best night is the local day (local_day) with most counted matches, a tie to the earlier day, with its W–L, summed match durations (a match with no end time adds none) and your goals; it shows at BUSIEST_DAY_MIN or more. Its best-session line is the session (session_cut) with most of the season's counted matches, a tie to the earlier, starting at its first counted match, shown at BEST_SESSION_MIN or more. Both are by matches played, not by how they went.

- **Constants**: `BUSIEST_DAY_MIN` = 5, `BEST_SESSION_MIN` = 5
- **Evidence**: A count is a fact, not a 'played well' claim, so it needs no noise test; 5 keeps a quiet evening from being named a best night (season recap map, Card list). S24's busiest day had 46.
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`

### `season_recap_streaks` · v1 · read

Streaks takes the season's longest win run and longest losing run over its counted matches as streaks defines them (a no-result neither extends nor breaks a run); the card shows at a win run of WIN_RUN_MIN or more, the losing run as a note.

- **Constants**: `WIN_RUN_MIN` = 3
- **Evidence**: Two wins in a row happen in almost any season; 3 is the shortest run worth a card (season recap map, Card list).
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`

### `season_recap_comebacks` · v1 · read

Comebacks counts the season's comebacks (clutch_goal_order: a win from SWING_MIN_GOALS or more down) out of the matches that far down, and shows at COMEBACK_MIN or more. The leads-held line shows at LEADS_HELD_MIN or more matches that far up. The biggest comeback is clutch's best, a tie to the newer match, with the score at its deficit and the final score, yours first. With no match counting for clutch (clutch_playlists), Comebacks and Close games are gated.

- **Constants**: `COMEBACK_MIN` = 1, `LEADS_HELD_MIN` = 10
- **Evidence**: One comeback is a story; leads held under 10 is a share of a handful (season recap map, Card list). Matches whose goals don't add up to the score are left out, as on Clutch, and logged.
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`

### `season_recap_close_games` · v1 · read

Close games counts the season's one-goal matches (clutch_one_goal: final score one apart, overtime included) with their W–L, and the overtime ones among them as a subset; it shows at CLOSE_MIN or more. An overtime match ending tied (left or forfeited in overtime) is in neither count.

- **Constants**: `CLOSE_MIN` = 5
- **Evidence**: The map said 'one-goal or overtime'; clutch's one-goal set leaves out only overtime matches ending tied, which weren't decided by one goal, so the card's wording holds (WP2 plan review, 2026-12-14). S24: 192 close, 87–105.
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`

### `season_recap_records` · v1 · read

New records compares three single-occasion bests: the busiest day (season_recap_best_night), the longest win run (streaks) and the biggest comeback deficit (season_recap_comebacks). A season best is a record when strictly greater than the same measure over all counted matches before the season starts; earlier win runs are cut at season boundaries, as the season's own is. A measure with no earlier occasion sets no record, and a measure sets one only when its own card shows (so never under that card's minimum). The card needs a previous season with RECAP_FLOOR or more counted matches (matches before the first season belong to none) and at least one record. No firsts.

- **Constants**: `RECAP_FLOOR` = 30
- **Evidence**: A max beating a max is a fact, worded 'new record', never 'better'. Firsts were dropped (user, 2026-12-14: not interesting enough); the previous-season floor is the user's choice in WP2's plan review (2026-12-14), so a thin history can't make filler records.
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-14-season-recap-wp2-fact-cards.md`

### `season_recap_claims` · v1 · read

Claim lines on a ready recap, over the counted set with no-results left out. Each playlist with CLAIM_PLAYLIST_MIN or more decided matches this season is tested on its own: teammates (on Teammates): win % of matches with at least one friend on your team against solo matches; overtime (on Close games): win % of overtime matches against the rest; late_goals (on Close games): your team's share of the goals in regulation's last LATE_SECONDS against its share of the other clock-checked goals (overtime goals among them), counted in goals; previous_season (on Season in numbers): this season's win % against the season directly before's, only with CLAIM_PLAYLIST_MIN decided there too, a partly tracked season before being a fair baseline (its coverage sent only when partial). ranked_split (on Season in numbers): with both Ranked Doubles and Ranked Standard at CLAIM_PLAYLIST_MIN decided, the better win % against the other (Doubles on a tie). Each side needs CLAIM_GROUP_MIN, else the test isn't run. Every test is the two-proportion z (noise_tier), one-sided: a line only at z ≥ NOISE_Z in the positive direction (A higher) and when its card shows. At most CLAIM_MAX lines, largest z first, ties by the kind order above, then playlist id. Tilt is not a claim (user, 2026-12-15).

- **Constants**: `CLAIM_PLAYLIST_MIN` = 60, `CLAIM_GROUP_MIN` = 10, `CLAIM_MAX` = 3, `NOISE_Z` = 2.5, `LATE_SECONDS` = 30
- **Evidence**: Seeded permutation null on the dev data (seed 20261215, 1,000 shuffles, every host card shown; results shuffled within each playlist with Ranked Doubles and Standard pooled and both seasons pooled, late goals' scoring team shuffled within each match): S24 whole, 10 tests over 3 playlists, 0.041 lines per recap (4.1% with any), against the bar of ~0.11; S24 split at 15 Nov (previous_season live in Ranked Doubles), 0.013. Per test on noise: teammates 0.60%, overtime 0.40%, late_goals 0.13%, previous_season 0.70%, ranked_split 1.30% (it takes the better side, so it is two-sided: ~1.24% expected). Real S24: no line passes (largest z 1.57). Tilt was dropped because ranked matchmaking inflates 'won more right after a loss' (user, 2026-12-15).
- **Decided in**: `docs/plans/2026-12-12-season-recap-map.md`, `docs/plans/2026-12-15-season-recap-wp3-claim-lines.md`
