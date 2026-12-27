# Changelog

All notable changes to Grindlog are listed here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and Grindlog uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.10] - 2026-12-27

### Added
- The installer asks whether Grindlog starts with Windows and installs updates by itself. Both are ticked, and updates
  keep your choices.

### Changed
- The playlist dropdown on Recap and Trends takes any number of modes, from one short list: casual and ranked 1v1, 2v2
  and 3v3, Honor Duel, Extra modes and private matches. Modes not in the session or period are dimmed.
- Recap opens on Everything you played, private matches included. Picking a mode or a friend that isn't in the session
  takes you to the latest session that has them.
- Trends opens on the modes you last picked, or your most played one at first. A note says when the picked modes mix,
  since per-game numbers then move with how much of each you played.
- The two playlist settings are gone, as the pages now remember or don't need them. Old links still work.
- Settings' startup switch has a plainer name, and Updates says that new versions download by themselves.
- Recap compares each match with your usual at its own team size, so a night of mostly 3v3 no longer reads as better or
  worse just for the mix. Honor Duel, Extra modes and private matches are compared only with their own kind. A size
  with fewer than 10 matches in the 30 days before is left out, and Recap says so.

## [0.1.9] - 2026-12-25

### Fixed
- If something else closes the tray icon, such as an antivirus, Grindlog keeps recording, and brings the icon back if
  its file is still there. Before, it could take that as Quit and stop.
- A match with an own goal now shows its "How the match went" timeline. The own goal sits on its scorer's row, in the
  colour of the side it counted for.

## [0.1.8] - 2026-12-24

### Added
- Season recap: a few days after a new season starts, Recap offers a full-screen look back at the one that ended,
  one card at a time: the season in numbers, teammates, best night, streaks, comebacks, close games and new records.
  It needs 30 matches that count, and leaves out cards without enough to say. The last card is a poster you can copy
  or download, with a box to hide friends' names. Trends links to a season's recap too.
- Demos taken, next to demos, with the net per game: on Recap and Trends, and a Demos row in Contribution. Trends
  also shows how often a demo came just before a goal, each way. Your older matches are filled in after the update,
  except any that weren't recorded from the start.
- Trends' By match lines show a chance range: how far the line would move if the same matches came in random order.
  Per-game stats need one team size for it, so pick a single playlist to see it there.
- New remarks for getting demoed a lot and for paying a demo back, and mood lines for when Grindlog doesn't know
  your usual yet.
- Recap says when a newer session is outside the playlists you're looking at, and links to it.

### Changed
- Recap and Trends now start on Classic (2v2 and 3v3, ranked and casual), so your numbers may move. Before, Recap
  started on everything but private matches, and Trends on all ranked. For something close to the old Trends, pick
  Classic ranked.
- The playlist list has Classic, Duel, Extra modes and Private matches in place of everything, all ranked and all
  casual. Extra modes now includes the ranked ones. A saved default moves over once: everything to Classic, all
  ranked to Classic ranked, all casual to Classic casual.
- Limited-time modes and tournaments don't count in stats. A session still lists those matches, tagged with why.
- Recap and Trends mark a stat ▲ Higher or ▼ Lower only when the gap is bigger than chance would explain; otherwise
  it says Usual, or Few when there are too few matches to tell. This replaces Recap's "!" marks and the old
  arrows, so expect fewer highlights. Clutch, the demo tiles and Friends show Few too.
- The mood line follows the same idea, and the remarks about giving or taking a lot of demos now go by your rate
  per match, not the session's total.
- In Clutch, "Blown leads" is now "Leads held": your wins after leading by 2 or more, so higher is better.
- Clutch and Tilt can now include Honor Duel and casual extra modes, when your playlist pick does.
- The rolling window moved from Settings to the Trends chart: 20, 30, 50, 100, or Auto, which sizes it to the period.
  It starts on Auto, even if you had saved one.
- Friends counts Classic, Duel, Extra modes and private matches. For a friend you've only met in other modes, it
  shows how many matches that was.

### Fixed
- A page opened just as something changed could miss it and show old data until you reloaded.

## [0.1.7] - 2026-11-26

### Added
- A Clutch section on Trends, following the period, playlist and With filters: 1-goal games (with the record
  without OT), overtime, scored and conceded first, comebacks (a win from 2+ down), blown leads (a loss after 2+
  up), forfeits, and your win % by the biggest deficit and lead, with links to your best comeback and worst
  collapse. Four more tiles cover the end of a match: Late winners (your win % in matches decided in the last 30
  seconds), Late goals (scored and conceded in the last 30 seconds of regular time), and Scored / Conceded right
  back (a goal answered by the other team within 15 seconds, each way). The section says every number is your
  team's.
- A Tilt section below Clutch: your win % by game number in the session and by the run before a match (after a
  win, or after 1, 2 or 3+ losses), with a verdict on whether you drop off.
- Recap match cards tell the match's story ("from 0-3", "led 5-1"), and show a small clock on a match decided in
  the last 30 seconds: green for your late winner, red for theirs, with the time left in its tooltip. New remarks
  for comebacks, blown leads and a run of close losses.
- The match page shows how the match went: a row per player along the match clock with the running score, goals,
  saves, assists and shots, overtime, and where a forfeit or a match you left stopped.
- With two or more accounts, a picker next to the Grindlog name shows one account's matches, sessions and stats,
  or all of them.
- "With" takes up to two friends: tick a second friend to see the matches where both were on your team. The list
  stays open after the first tick, and friends who can't join the one you ticked are greyed out with the reason.

### Changed
- The dropdowns (playlist, With, account and the Settings playlist pickers) match the dashboard's theme instead of
  looking like the browser's own.

### Fixed
- An own goal is now credited to the team it counted for, taken from the scoreboard, and marked as an own goal
  with no shot position, instead of going to the team of the player who put it in.
- A page could keep showing old data after a change arrived while it was still loading (for example, a new season
  list or an account switch) until you reloaded it.

## [0.1.6] - 2026-11-19

### Added
- New seasons arrive on their own: once a day Grindlog fetches the season list from its GitHub repository. Seasons
  you edit or delete stay as you left them. Switch it off in Settings → Seasons.

### Fixed
- Notifications sent while the tray isn't running, and the updater's own, now show as Grindlog with its icon, not
  as "Windows PowerShell".
- Season 23 starts on June 10, not June 9 (unless you changed it yourself).
- Grindlog's icon is sharp in Start, search and Explorer; it was a 16 px image scaled up. The tray icon stays sharp
  when you change the display scale.

## [0.1.5] - 2026-11-18

### Changed
- A maintenance release with no visible changes. It tests that "Check now" finds and downloads a new version.

## [0.1.4] - 2026-11-18

### Added
- Contribution on the recap: your share of your team's score, goals, assists, saves, shots, touches and MVPs this
  session, per team size, with filtered friends broken out. Beside it, "Where the touches were": you, friends,
  teammates and opponents split into defence, midfield and attack thirds.
- The match page shows each player's touches by third under the scoreboard (not on Hoops, Dropshot or Knockout).
- Goal map hovers name the scorer and the assister.
- Settings → Updates has a "Check now" button that checks for an update (and downloads it) straight away
  instead of waiting for the next check, which runs every ~6 hours. It also says when it last checked.

### Changed
- Friends' Contribution panel (renamed from "Who carries") gains Shots and Touches rows and a hover with each
  share's numbers; "Teammate"/"Teammates" replace "Others" and "3rd teammate".
- The goal map has one layout on both pages: the pitch, then Scored and Conceded side by side.
- Icons across the dashboard: the nav, buttons, stat cards and tiles, match rows and markers. They replace the
  game's statfeed icons, and the share card marks its stood-out line with a trend arrow.
- Motion across the dashboard: buttons and cards respond to a press, selection lines slide between tabs, charts
  draw in and then animate between values, and pages rise in as you move between them. With reduced motion turned
  on in Windows, things fade instead of moving.
- Developer installs only: a teal favicon, header logo and exe icon, and a Start menu app shortcut that starts
  the tracker and shows up in search (it was a web link that search skipped). Release builds are unchanged.

## [0.1.3] - 2026-11-13

### Added
- A README, an MIT licence, this changelog and a contributing guide.
- The installer puts `LICENSE.txt` and `THIRD_PARTY_NOTICES.txt` (the licences of the software Grindlog ships) next
  to the app.

### Changed
- `grindlog.exe`, the tray app and the installer carry Grindlog's copyright in their file properties, in place of
  Bun's licensing link.
- The installer's support link points at the renamed `Grindlog` repository.

## [0.1.1] - 2026-11-12

No changes to the app. This release proved the update path end to end: 0.1.0 found it on GitHub, verified it and
installed it on its own.

0.1.2 was used for an internal rollback test and skipped.

## [0.1.0] - 2026-11-12

The first release.

### Added
- Records every Rocket League match through the game's Stats API and keeps it on your PC.
- A dashboard in the browser with your sessions, match recaps, stats and trends.
- A per-user Windows installer that needs no admin rights, starts Grindlog when you sign in, and asks on uninstall
  whether to keep your match history.
- A tray icon that shows Grindlog's state and helps turn on the game's Stats API.
- Update checks against GitHub releases, with signed downloads, installs only while the game is closed, and an
  automatic rollback if a new version doesn't start.

[Unreleased]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.10...HEAD
[0.1.10]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.9...v0.1.10
[0.1.9]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.1...v0.1.3
[0.1.1]: https://github.com/riddheshMarkandeya/Grindlog/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/riddheshMarkandeya/Grindlog/releases/tag/v0.1.0
