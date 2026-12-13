# S24 card numbers

Task ticket "S24 card numbers" on the season recap map (`docs/plans/2026-12-12-season-recap-map.md`), 2026-12-12.
Aggregates only: no names, ids or match guids.

## How measured

Read-only on the dev data dir's `tracker.db`. The live dev tracker's `GET /api/period?kind=season&season=3` for each
counted filter (classic, duel, extra), plus a scratch Bun script outside the repo that ran the app's own code: the
query reader's `readMyMatches` over the S24 range, played matches with `isCounted`, then `aggregate`, `clutchStats`,
`cutSessions`, `dayOf` (the day-cutoff hour applies) and `noise.ts`'s `twoProportionZ` and `wilson`. Tilt's verdict is
from the classic filter's API counts (there's no counted-union filter), through `tiltBuckets`/`tiltVerdict`.
A comparison's z is the group against the rest of the season's decided matches; the bar is |z| ≥ 2.5.

## Coverage

- Season 23 Sep to 8 Dec (11 weeks). First tracked match 19 Oct, last 4 Dec (local days; the map's earlier 20 Oct and
  5 Dec were UTC dates). That's 7 of 11 weeks.
- 469 played matches: 433 counted, 33 private and 3 hidden left out (the map's 471 included spectated ones).
- 30 days played; 41 sessions.

## Numbers per candidate card

| Candidate | S24 numbers (counted set) | n | Noise bar |
|---|---|---|---|
| Season in numbers | 433 matches, 205–224 (4 no result), 47.8%; 633 goals, 199 assists, 621 saves, 1,303 shots, 141 demos, 119 MVPs; 50.0 h in matches | 433 | counts, none needed |
| By playlist | Ranked Doubles 230, Doubles 106, Ranked Standard 83, Standard 3; 9 more playlists at 1–2 each (14 matches) | 13 playlists | counts |
| Teammates | 3 friends. With a friend 179–181 (49.7%), none 26–43 (37.7%); the top friend 126–127 (254 matches), the others 47–51 and 46–47 | 360 / 69 | with vs without z 1.83, fails; no friend differs (z ≤ 1.0) |
| Close games | one-goal games 87–105 (45.3%); without overtime 64–60 | 192 / 124 | z −0.92 / 1.01, fail |
| Overtime | 68 overtime matches, 23–45 (33.8%, Wilson 24–46%); 13 overtime goals of yours | 68 | z −2.51, **passes by 0.01**: fragile |
| Goal timing | late goals (last 30 s) 104 for, 109 against; late winners 17–19; team goals by minute 252/226/252/235/193, opponents 238/223/256/230/224; overtime 23 vs 45 | 213 late goals | late share z −0.13, minute 5 share z −1.55: fail |
| Comebacks | 14 comebacks from 168 matches behind; 150 of 176 leads held; best comeback and worst collapse were both by 4 goals | 168 / 176 | counts (a comeback rate against something would need the bar) |
| Scored first | 145–63 scoring first, 60–159 conceding first | 208 / 219 | true of everyone, not a story |
| Best night | most matches 46 in one day (24–22, 5.6 h, 57 goals); best net day 9–4 (13 matches); best session 13–6 (19 matches) | 30 days | counts; a day's win rate would need the bar (no day under 10 decided games was ranked) |
| Streaks | longest win streak 8, longest losing streak 11 | 433 | counts |
| Firsts and milestones | everything is a first in S24 (tracking began in it). Milestones crossed: 400 matches, 200 wins, 500 goals. Rare statfeed: 10 flip resets, 25 bicycle hits, 1 backwards goal, 2 pool shots, 96 hat tricks; hardest shot 187 km/h | — | counts |
| Tilt | classic filter verdict "so far no sign" (the strongest bucket, 3+ losses in a row, 21–21, z 0.22) | 41 sessions | fails, by design shows nothing |
| Demos | 141 demos, 169 demoed; 3 demos just before your team scored, 16 demos taken just before conceding (classic filter) | 141 / 169 | counts; the near-goal split is small |
| Clutch | 429 matches with goal order, 0 skipped | 429 | its tiles keep their own gates |
| 2v2 vs 3v3 | 163–170 (48.9%) vs 40–45 (47.1%) | 333 / 85 | z 0.90, fails |

## What this means for the card list

- Pass on counts alone: Season in numbers, By playlist, Best night, Streaks, Comebacks (as counts), Milestones,
  rare moments.
- Only one comparison clears the bar: overtime losses (23–45, |z| 2.51), right at the line. Any wording rests on it
  passing at build time, never on this note.
- Teammates: the story is who you played with and how much (362 of 433 with a friend), not a win-rate difference.
  With vs without leans one way (z 1.83) but doesn't pass.
- Goal timing, close games, Tilt and 2v2 vs 3v3 all show nothing in S24. Each card needs a gate that drops it, rather
  than "Too few to tell" filler.
- "Firsts" mean nothing in the first tracked season. They need a history to be firsts *against*.
