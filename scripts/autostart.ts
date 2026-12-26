// Installs the developer's background tracker: compiles the one exe (tracker and supervisor) and
// the tray exe into <dataDir>\bin, builds the dashboard into <dataDir>\bin\web, registers a logon
// task that runs the exe as the supervisor, and adds a Start menu shortcut that opens the dashboard.
// Running it again is the update path. Every name comes from this build's channel, so it never
// touches a friend's install.
// `bun run install-autostart` / `bun run uninstall-autostart`.
import { closeSync, existsSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { dataDir, identity } from "../src/server/paths";
import { APP_NAME, CHANNEL } from "../src/shared/channel";
import { DASHBOARD_HOST } from "../src/shared/constants";
import { version as appVersion } from "../package.json";
import { killExe } from "../src/server/control";
import { runPowerShell, type CommandResult } from "../src/server/powershell";
import { parseTaskState } from "../src/server/logon-task";
import { compileArgs } from "./build-exe";
import { buildTray, exeIcon, TrayBuildFailed } from "./build-tray";
import { fixExeIcon } from "./exe-icon";
import { retryWhileLocked, StepFailed } from "./steps";
import { stopTracker } from "./stop";

const ID = identity();
const REPO = join(import.meta.dirname, "..");
const ENTRY = join(REPO, "src", "server", "grindlog.ts");
// Absolute, because the builds run with no cwd.
const EXE_ICON = exeIcon(CHANNEL);
const DASHBOARD_URL = `http://${DASHBOARD_HOST}:${String(ID.port)}/`;
/** The tray and the supervisor must agree on Quit's exit code, which has changed before. */
const OLD_TRAY_QUIT = "If an older tray icon stays, its Quit may only restart the icon; quit from the dashboard instead.";

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The Task Scheduler definition. Declared UTF-16, so it must be written as UTF-16 with a BOM. */
export function taskXml({ userId, exe, args, workDir }: { userId: string; exe: string; args: string; workDir: string }): string {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Grindlog: records Rocket League matches in the background.</Description></RegistrationInfo>
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${xmlEscape(userId)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${xmlEscape(userId)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>3</Count></RestartOnFailure>
  </Settings>
  <Actions Context="Author"><Exec><Command>${xmlEscape(exe)}</Command><Arguments>${xmlEscape(args)}</Arguments><WorkingDirectory>${xmlEscape(workDir)}</WorkingDirectory></Exec></Actions>
</Task>
`;
}

function run(cmd: string[], cwd?: string): string {
  const res = Bun.spawnSync(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  if (res.exitCode !== 0) throw new StepFailed(`${cmd.slice(0, 2).join(" ")} failed (exit ${String(res.exitCode)}):\n${res.stderr.toString().trim() || res.stdout.toString().trim()}`);
  return res.stdout.toString();
}

/**
 * Whether the dashboard's startup switch turned the task off. A missing task (first install) counts as on,
 * the default; so does one whose XML can't be read, with a warning, since it gets re-enabled.
 */
function taskSwitchedOff(): boolean {
  const res = Bun.spawnSync(["schtasks", "/Query", "/TN", ID.task, "/XML"], { stdout: "pipe", stderr: "pipe", timeout: 10_000 });
  const state = res.exitCode === 0 ? parseTaskState(res.stdout.toString()) : null;
  // A failed query is a missing task on first install, so only a hang or unreadable XML warns.
  if (res.exitedDueToTimeout || state === "unknown") console.warn(`Couldn't read whether ${ID.task} was switched off; it will start with Windows.`);
  return state === "off";
}

/** A running exe can't be opened for writing, so this says whether it's still in use. */
function locked(path: string): boolean {
  if (!existsSync(path)) return false;
  try {
    closeSync(openSync(path, "r+"));
    return false;
  } catch {
    return true;
  }
}

async function waitUnlocked(paths: string[], ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (paths.some(locked)) {
    if (Date.now() > deadline) return false;
    await Bun.sleep(250);
  }
  return true;
}

/** Stops the background tracker, its supervisor and its tray, so their exes can be replaced or removed. */
async function stopInstalled(bin: string): Promise<void> {
  const exe = join(bin, ID.exe);
  const trayExe = join(bin, ID.trayExe);
  const { message, exitCode, notRunning } = await stopTracker(ID.port, true);
  console.log(message);
  if (exitCode !== 0 && !notRunning) throw new StepFailed("Could not stop the running tracker.");
  // The supervisor closes its tray before exiting, and the tray dies with it in any case (Bun's job).
  if (await waitUnlocked([exe, trayExe], 10_000)) return;
  // A supervisor sleeping between restarts has no tracker to ask; nothing is recording, so ending
  // it loses nothing. Only processes running this install's exes hold them. The supervisor goes
  // first, so it can't restart the tracker in between; a tray left without one records nothing.
  console.log("Ending the leftover background processes.");
  for (const [path, arg] of [[exe, "--supervisor"], [exe, ""], [trayExe, ""]] as const) {
    const result = killExe(path, arg);
    if (result.kind === "failed") console.error(`Could not end ${[path, arg].filter(Boolean).join(" ")} (${result.error}).`);
  }
  if (!(await waitUnlocked([exe, trayExe], 10_000))) throw new StepFailed(`${bin} is still in use; end ${ID.exe} and ${ID.trayExe} in Task Manager's Details tab and try again.`);
}

/** Moves `from` over `to`, retrying while antivirus still holds the fresh exe. */
async function replace(from: string, to: string): Promise<void> {
  try {
    await retryWhileLocked(`Replacing ${to}`, () => {
      renameSync(from, to);
    });
  } catch (err) {
    throw new StepFailed(`Could not replace ${to}: ${(err as Error).message}. Run bun run install-autostart again.`);
  }
}

export type ExeSwap = { kind: "updated" } | { kind: "kept_old"; reason: string } | { kind: "not_installed"; reason: string };

export interface SwapDeps {
  replace: (from: string, to: string) => Promise<void>;
  exists: (path: string) => boolean;
}

/** Moves the fresh exe over the installed one, and says what is left to run if that fails. */
export async function swapExe(fresh: string, exe: string, deps: SwapDeps = { replace, exists: existsSync }): Promise<ExeSwap> {
  try {
    await deps.replace(fresh, exe);
    return { kind: "updated" };
  } catch (err) {
    // replace only throws StepFailed (a rename that stayed refused); the message says which file.
    const reason = (err as Error).message;
    // The rename is atomic, so a failure leaves the old exe as it was, or no exe on a first install.
    return deps.exists(exe) ? { kind: "kept_old", reason } : { kind: "not_installed", reason };
  }
}

/** Best-effort removal of an install leftover: a held file only costs disk until the next install. */
function removeLeftover(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 5 });
  } catch (err) {
    // Only rmSync above; a failure here must not hide the real outcome or skip the restart.
    console.log(`Could not remove ${path} (${(err as Error).message}); the next install removes it.`);
  }
}

/** Swaps the fresh web build in, putting the old one back if that fails. Runs with the tracker stopped. */
async function swapWeb(fresh: string, web: string): Promise<void> {
  const old = `${web}.old`;
  let hadOld: boolean;
  if (existsSync(web)) {
    removeLeftover(old);
    await replace(web, old);
    hadOld = true;
  } else {
    // From an interrupted install whose rollback failed: the leftover is the only working dashboard,
    // so it stays as the backup rather than being deleted.
    hadOld = existsSync(old);
  }
  try {
    await replace(fresh, web);
  } catch (err) {
    if (hadOld) {
      try {
        renameSync(old, web);
      } catch (rollback) {
        throw new StepFailed(`${(err as Error).message} Putting the previous dashboard back also failed (${(rollback as Error).message}); it is in ${old}.`);
      }
    }
    throw err;
  }
  removeLeftover(old);
}

/** The Start menu's Programs folder, or null when APPDATA is unset. */
function startMenuDir(): string | null {
  const appData = process.env.APPDATA;
  return appData ? join(appData, "Microsoft", "Windows", "Start Menu", "Programs") : null;
}

/** Best-effort, like writing one: a shortcut left behind only costs deleting it by hand. */
function removeShortcut(path: string): void {
  if (!existsSync(path)) return;
  try {
    rmSync(path, { force: true });
    console.log(`Removed the Start menu shortcut ${path}`);
  } catch (err) {
    console.log(`Could not remove the Start menu shortcut ${path} (${(err as Error).message}); delete it by hand.`);
  }
}

// Mirrors the installer's prod shortcut: the exe with --open starts the app if it isn't running and
// opens the dashboard. Every path comes in through env, so no character in it can end a quoted string.
export const SHORTCUT_SCRIPT = `
$ErrorActionPreference = 'Stop'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:GRINDLOG_LNK)
$s.TargetPath = $env:GRINDLOG_EXE
$s.Arguments = '--open'
$s.WorkingDirectory = $env:GRINDLOG_BIN
$s.IconLocation = $env:GRINDLOG_EXE + ',0'
$s.Save()`;

export type ShortcutRunner = (script: string, env: Record<string, string>) => Promise<CommandResult>;

// A hung COM call would otherwise hold up the install's last step.
const SHORTCUT_TIMEOUT_MS = 15_000;
const runShortcutScript: ShortcutRunner = (script, env) => runPowerShell(script, SHORTCUT_TIMEOUT_MS, env);

/** This channel's Start menu shortcuts: the app shortcut, and the Internet Shortcut older dev installs wrote. */
function shortcutPaths(dir: string): { lnk: string; legacy: string } {
  return { lnk: join(dir, ID.shortcut), legacy: join(dir, ID.shortcut.replace(/\.lnk$/, ".url")) };
}

/**
 * Best-effort: by now the tracker is installed and running, so a missing shortcut only costs a lookup
 * of the URL. Windows Start search lists an app shortcut but not an Internet Shortcut, hence the .lnk.
 */
export async function writeShortcut(exe: string, run: ShortcutRunner = runShortcutScript): Promise<void> {
  const noShortcut = (why: string) => { console.log(`Could not create the Start menu shortcut (${why}); the dashboard is at ${DASHBOARD_URL}`); };
  const dir = startMenuDir();
  if (dir === null) {
    noShortcut("APPDATA is not set");
    return;
  }
  const paths = shortcutPaths(dir);
  const failure = await createLnk(paths.lnk, exe, run);
  if (failure !== null) {
    noShortcut(failure);
    return;
  }
  console.log(`Added the Start menu shortcut ${paths.lnk}`);
  // Only now: until the .lnk exists, the old link is the user's only Start menu entry.
  removeShortcut(paths.legacy);
}

/** Why the .lnk wasn't written, or null once it is. */
async function createLnk(lnk: string, exe: string, run: ShortcutRunner): Promise<string | null> {
  let r: CommandResult;
  try {
    mkdirSync(dirname(lnk), { recursive: true });
    r = await run(SHORTCUT_SCRIPT, { GRINDLOG_LNK: lnk, GRINDLOG_EXE: exe, GRINDLOG_BIN: dirname(exe) });
  } catch (err) {
    // The folder couldn't be made or PowerShell couldn't start; either way there's no shortcut.
    return (err as Error).message;
  }
  if (r.timedOut) return "PowerShell timed out";
  return r.code === 0 ? null : `exit ${String(r.code)}: ${r.stderr.trim()}`;
}

export function removeShortcuts(): void {
  const dir = startMenuDir();
  if (dir === null) return;
  const { lnk, legacy } = shortcutPaths(dir);
  removeShortcut(lnk);
  removeShortcut(legacy);
}

async function install(): Promise<void> {
  const bin = join(dataDir(), "bin");
  mkdirSync(bin, { recursive: true });
  // Build beside the installed exe while it keeps recording, and stop it only once everything built,
  // so a failed build leaves it intact and running.
  const exe = join(bin, ID.exe);
  const fresh = join(bin, ID.exe.replace(/\.exe$/, ".new.exe"));
  const trayExe = join(bin, ID.trayExe);
  const trayFresh = join(bin, ID.trayExe.replace(/\.exe$/, ".new.exe"));
  let trayBuilt = false;
  const web = join(bin, "web");
  const webFresh = join(bin, "web.new");
  let swapFailed: StepFailed | null = null;
  let exeSwap: ExeSwap;
  try {
    console.log(`Building ${exe}`);
    run([process.execPath, ...compileArgs({ entry: ENTRY, outfile: fresh, description: APP_NAME, icon: EXE_ICON, version: appVersion })]);
    try {
      console.log(`Icon: ${await fixExeIcon(fresh, EXE_ICON)}`);
    } catch (err) {
      if (!(err instanceof StepFailed)) throw err;
      // Like a failed tray build: recording matters more, and the fix only ever touches one entry of the icon directory.
      console.warn(`Warning: the exe's icon was not fixed, so Start and search show it blurry. ${err.message}`);
    }
    console.log(`Building ${trayExe}`);
    try {
      buildTray({ out: trayFresh, channel: CHANNEL, version: appVersion });
      trayBuilt = true;
    } catch (err) {
      if (!(err instanceof TrayBuildFailed)) throw err;
      // Recording matters more than the icon: install without it, and the supervisor gives up on
      // a missing tray after a few tries. An old tray exe, if any, stays.
      console.warn(`Warning: the tray icon was not built, so ${APP_NAME} installs without a new one. ${OLD_TRAY_QUIT} ${err.message}`);
    }
    // Its own build, not the repo's dist/, which may be stale.
    console.log(`Building the dashboard into ${web}`);
    try {
      run([process.execPath, "run", "web:build", "--outDir", webFresh, "--emptyOutDir"], REPO);
    } catch (err) {
      if (!(err instanceof StepFailed)) throw err;
      throw new StepFailed(`Building the dashboard failed: ${err.message}`);
    }
    await stopInstalled(bin);
    exeSwap = await swapExe(fresh, exe);
    // Only beside a new exe: the tray's command line is the supervisor's to define.
    if (trayBuilt && exeSwap.kind === "updated") {
      const traySwap = await swapExe(trayFresh, trayExe);
      if (traySwap.kind !== "updated") console.warn(`Warning: the tray icon was not updated: ${traySwap.reason} ${OLD_TRAY_QUIT}`);
    }
    // A kept old exe keeps its old dashboard too: a new dashboard can call API routes it lacks.
    if (exeSwap.kind === "updated") {
      console.log("Swapping in the new dashboard");
      try {
        await swapWeb(webFresh, web);
      } catch (err) {
        // Only filesystem calls in swapWeb, so any failure degrades the same way: the new exe is in
        // place, the tracker still gets restarted below, and the install reports it once it's running.
        swapFailed = err instanceof StepFailed ? err : new StepFailed(`Could not swap in the new dashboard: ${(err as Error).message}.`);
      }
    }
  } finally {
    // A swapped-in build is gone already; whatever failed leaves no ~92 MB leftovers.
    removeLeftover(fresh);
    removeLeftover(trayFresh);
    removeLeftover(webFresh);
  }

  // Nothing to start: registering a task for a missing exe would only fail at each logon.
  if (exeSwap.kind === "not_installed") throw new StepFailed(`${APP_NAME} is not installed: ${exeSwap.reason}`);
  // /Create /F writes the task enabled, so a task switched off in the dashboard is switched off again
  // below, as the installer leaves it off.
  const switchedOff = taskSwitchedOff();
  const xmlPath = join(tmpdir(), "grindlog-task.xml");
  writeFileSync(xmlPath, "﻿" + taskXml({ userId: `${process.env.USERDOMAIN ?? ""}\\${process.env.USERNAME ?? ""}`, exe, args: "--supervisor", workDir: bin }), "utf16le");
  try {
    run(["schtasks", "/Create", "/TN", ID.task, "/XML", xmlPath, "/F"]);
  } finally {
    rmSync(xmlPath, { force: true });
  }
  // /Run refuses a disabled task, so it runs first; disabling leaves the running supervisor alone.
  // A failed /Run must not leave the task enabled, hence finally.
  try {
    run(["schtasks", "/Run", "/TN", ID.task]);
  } finally {
    if (switchedOff) {
      run(["schtasks", "/Change", "/TN", ID.task, "/DISABLE"]);
      console.log('"Start Grindlog automatically when Windows starts" stays off, as the dashboard set it.');
    }
  }
  await writeShortcut(exe);
  if (exeSwap.kind === "kept_old") throw new StepFailed(`${APP_NAME} is running again, but not updated: ${exeSwap.reason}`);
  if (swapFailed !== null) throw new StepFailed(`${APP_NAME} is running again, but the dashboard was not updated: ${swapFailed.message}`);
  console.log(`${APP_NAME} is installed in ${bin} and running${switchedOff ? "" : "; it starts at each logon"}. The dashboard is at ${DASHBOARD_URL}`);
  console.log("Stop it: bun run stop. Remove it: bun run uninstall-autostart. After code changes, run bun run deploy.");
}

async function uninstall(): Promise<void> {
  const bin = join(dataDir(), "bin");
  try {
    run(["schtasks", "/Delete", "/TN", ID.task, "/F"]);
    console.log(`Removed the ${ID.task} task.`);
  } catch (err) {
    // Usually it's already gone. If the delete failed for another reason (printed above), going on is
    // still safe: a task left pointing at a removed exe just fails at logon.
    console.log((err as Error).message);
  }
  await stopInstalled(bin);
  removeShortcuts();
  try {
    rmSync(bin, { recursive: true, force: true });
    console.log(`Removed ${bin}. Your data in ${dataDir()} is kept.`);
  } catch (err) {
    throw new StepFailed(`Could not remove ${bin} (${(err as Error).message}); run bun run stop first.`);
  }
}

if (import.meta.main) {
  const action = process.argv[2];
  if (action !== "install" && action !== "uninstall") {
    console.error("usage: bun run scripts/autostart.ts install|uninstall");
    process.exit(1);
  }
  try {
    await (action === "install" ? install() : uninstall());
  } catch (err) {
    if (!(err instanceof StepFailed)) throw err;
    console.error(err.message);
    process.exit(1);
  }
}
