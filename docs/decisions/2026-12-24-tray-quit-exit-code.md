# The tray's Quit has its own exit code, 86

Date: 2026-12-24

## Context
On 2026-12-23 Defender killed the running 0.1.7 tray (a false positive). The tray's exit code was 0, which meant Quit,
so the supervisor stopped the tracker and nothing was recorded for about a day. The log shows `exited` code 0 with no
`quit_clicked` before it; all six real quits in that log have one.

Measured on Windows 11 the next day: whatever ends a process picks its exit code, and `TerminateProcess(handle, 0)`
reaches the supervisor as 0. Bun keeps only the low byte, so `0x100` arrives as 0 too, and Windows' sign-out code
`0x40010004` as 4.

## Decision
Quit exits **86**. 0 is now like any other unexpected code: the tray is restarted, and after three short failures in a
row (its exe quarantined, say) the supervisor gives up on the tray while the tracker keeps recording. The other codes
and the quit protocol are unchanged.

## Why
- 86 isn't used by the tray (1, 2, 3), isn't a usual kill code (0, 1, 255), and isn't the low byte of a common Windows
  one (4 sign-out, 5 access violation, 58 Ctrl+C, 82 .NET exception).
- Also requiring the `quit_clicked` line was rejected: a real Quit would then depend on a log line getting through the
  pipe within a second, only to rule out a kill code that happens to end in 86.
- The installer replaces the tray and supervisor together, so they agree on the code. `install-autostart` (dev) can
  leave an old tray beside a new supervisor; that icon's Quit only restarts the icon, and its warnings say so.
- The tracker's own stop codes (0, 3, 4) have the same weakness. Left alone: it hasn't been seen, and an antivirus that
  takes `grindlog.exe` takes the supervisor with it. It's on the BACKLOG Watch list.

## Files touched
`src/server/exit-codes.ts`, `src/tray/Tray.cs`, `scripts/autostart.ts`, and the tests beside them.

## Verification
`tray.test.ts` kills a real tray with code 0 and checks that `Tray.cs` and `exit-codes.ts` agree;
`supervisor.test.ts` replays the incident (killed with 0, then the exe is gone).

## Related
Corrects "only 0 means quit" in `docs/decisions/2026-11-10-tray-process-model.md`.
