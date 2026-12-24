// The season recap's Stage, banner and Trends link on the `season-recap` seed: E2E-S2's recap is ready (8 cards:
// title, Season in numbers, Teammates, Best night, Streaks, Comebacks, Close games, summary), E2E-S1 is under the
// floor, E2E-S3 runs. Serial: the stack is shared per worker and the last test's Dismiss changes server state.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Download, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { EXPORTED, stubClipboard } from "./share-card";

test.use({ seed: "season-recap" });
test.describe.configure({ mode: "serial" });

const MEANT_TO_FAIL = /^Failed to load resource: .* (404|409|500) .*\/api\/recap/;
/** One test's own expected error, cleared after it. */
let expected: RegExp | null = null;
test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors.filter((e) => !MEANT_TO_FAIL.test(e) && !expected?.test(e))).toEqual([]);
  expected = null;
});

const CARDS = 8;

async function seasonIds(request: APIRequestContext): Promise<Record<string, number>> {
  const res = await request.get("/api/seasons");
  const { seasons } = (await res.json()) as { seasons: { id: number; name: string }[] };
  return Object.fromEntries(seasons.map((s) => [s.name, s.id]));
}

const stage = (page: Page) => page.getByRole("dialog", { name: "Season recap" });
const counter = (page: Page) => stage(page).getByText(new RegExp(`^\\d+ / ${String(CARDS)}$`));
const host = (page: Page) => stage(page).locator("[aria-live=polite][tabindex]");
const banner = (page: Page) => page.getByRole("region", { name: "Season recap" });
/** Axe only on settled frames: mid-fade, a card's colours are blended with the one before. */
const settled = (page: Page) => page.waitForFunction("document.getAnimations().every((a) => a.playState !== 'running')");

// The DOM bits the motion checks read in the browser (the e2e config has no DOM lib).
interface Anim { animationName?: string; effect: { getTiming(): { iterations?: number } } | null }
interface El { getAnimations(o?: { subtree: boolean }): Anim[]; scrollLeft: number; scrollTop: number; scrollHeight: number; clientHeight: number; closest(sel: string): unknown }
/** The animation names of an element's animations, its subtree's too with `sub`. */
const animationNames = (n: unknown, sub: boolean) => (n as El).getAnimations({ subtree: sub }).map((a) => a.animationName ?? "?");

/** Reduced motion keeps WP4a's step: no outgoing layer, nothing in the card area but the fade. */
async function fadeOnly(page: Page) {
  await expect(stage(page).locator("[inert]")).toHaveCount(0);
  const running = await host(page).evaluate(animationNames, true);
  expect(running.filter((a) => !a.includes("fadeIn"))).toEqual([]);
}

async function openFromBanner(page: Page) {
  await page.goto("/recap");
  await expect(banner(page)).toContainText("E2E-S2 is over. Your season recap is ready.");
  await banner(page).getByRole("button", { name: "See your season" }).click();
  await expect(stage(page)).toBeVisible();
  await expect(counter(page)).toHaveText(`1 / ${String(CARDS)}`);
}

test("the banner opens the Stage at the title card; keys, buttons and the counter walk the cards", async ({ page }) => {
  await openFromBanner(page);
  await expect(host(page)).toBeFocused();
  await expect(stage(page).getByRole("heading", { name: "E2E-S2 is over" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(`2 / ${String(CARDS)}`);
  await expect(stage(page).getByRole("heading", { name: "You played" })).toBeVisible();
  await fadeOnly(page);
  await expect(host(page)).toBeFocused();
  await page.keyboard.press(" ");
  await expect(stage(page).getByRole("heading", { name: "Your most-played teammate" })).toBeVisible();
  await expect(stage(page).getByText("with Sammy")).toBeVisible();
  await stage(page).getByRole("button", { name: "Next" }).click();
  await expect(counter(page)).toHaveText(`4 / ${String(CARDS)}`);
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText(`3 / ${String(CARDS)}`);
  await fadeOnly(page);
  await stage(page).getByRole("button", { name: "Back" }).click();
  await expect(counter(page)).toHaveText(`2 / ${String(CARDS)}`);
  // Space on a focused Back presses Back once; the Stage's own Space (forward) stays out of it.
  await stage(page).getByRole("button", { name: "Back" }).focus();
  await page.keyboard.press(" ");
  await expect(counter(page)).toHaveText(`1 / ${String(CARDS)}`);
  await expect(stage(page).getByRole("button", { name: "Back" })).toBeDisabled();
  for (let i = 1; i < CARDS; i++) await stage(page).getByRole("button", { name: "Next" }).click();
  await expect(stage(page).getByRole("heading", { name: "Your season" })).toBeVisible();
  await stage(page).getByRole("button", { name: "Done" }).click();
  await expect(stage(page)).toBeHidden();
  await expect(banner(page).getByRole("button", { name: "See your season" })).toBeFocused();
});

test("a click on the card steps: the left third back, the rest forward", async ({ page }) => {
  await openFromBanner(page);
  const box = await host(page).boundingBox();
  if (!box) throw new Error("no card box");
  await page.mouse.click(box.x + box.width * 0.8, box.y + 10);
  await expect(counter(page)).toHaveText(`2 / ${String(CARDS)}`);
  await page.mouse.click(box.x + box.width * 0.1, box.y + 10);
  await expect(counter(page)).toHaveText(`1 / ${String(CARDS)}`);
});

test("Esc and × close it, focus back on the opener, and each close is logged", async ({ page }) => {
  const closes: string[] = [];
  page.on("console", (m) => { if (m.text().includes("recap/close")) closes.push(m.text()); });
  await openFromBanner(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(stage(page)).toBeHidden();
  const opener = banner(page).getByRole("button", { name: "See your season" });
  await expect(opener).toBeFocused();
  await opener.click();
  await stage(page).getByRole("button", { name: "Close" }).click();
  await expect(stage(page)).toBeHidden();
  await expect(opener).toBeFocused();
  // The body unmounts on the close event itself; the line must still be written, with how far the walk got.
  await expect.poll(() => closes.length).toBe(2);
  expect(closes[0]).toContain("at: 2");
  expect(closes[1]).toContain("at: 1");
});

test("All cards shows every card; a thumbnail goes to its card, Card by card back to the one left", async ({ page }) => {
  await openFromBanner(page);
  await page.keyboard.press("ArrowRight");
  await stage(page).getByRole("button", { name: "All cards" }).click();
  await expect(stage(page).getByRole("button", { name: /^Season in numbers/ })).toBeFocused();
  await expect(stage(page).getByRole("button", { name: /^Streaks/ })).toBeVisible();
  // Keys in the grid are the buttons' own: → doesn't move the Stage.
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText(`2 / ${String(CARDS)}`);
  // A thumbnail per card, besides Card by card and Close.
  await expect(stage(page).getByRole("button")).toHaveCount(CARDS + 2);
  await settled(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await stage(page).getByRole("button", { name: /^Streaks/ }).click();
  await expect(stage(page).getByRole("heading", { name: "Your best run" })).toBeVisible();
  await expect(counter(page)).toHaveText(`5 / ${String(CARDS)}`);
  await expect(host(page)).toBeFocused();
  await stage(page).getByRole("button", { name: "All cards" }).click();
  await stage(page).getByRole("button", { name: "Card by card" }).click();
  await expect(counter(page)).toHaveText(`5 / ${String(CARDS)}`);
});

test("every card passes axe, and the Stage fits 320px", async ({ page }) => {
  await openFromBanner(page);
  for (let i = 0; i < CARDS; i++) {
    await expect(counter(page)).toHaveText(`${String(i + 1)} / ${String(CARDS)}`);
    await settled(page);
    expect((await new AxeBuilder({ page }).analyze()).violations, `card ${String(i + 1)}`).toEqual([]);
    if (i < CARDS - 1) await page.keyboard.press("ArrowRight");
  }
  await page.setViewportSize({ width: 320, height: 640 });
  for (let i = 0; i < CARDS; i++) {
    expect(await page.evaluate("document.documentElement.scrollWidth"), `card ${String(i + 1)}`).toBeLessThanOrEqual(320);
    expect(await page.evaluate("document.querySelector('dialog[open]').scrollWidth"), `card ${String(i + 1)}`).toBeLessThanOrEqual(320);
    await page.keyboard.press("ArrowLeft");
  }
});

test("the Trends season head: the link for a ready recap, the quiet line under the floor, nothing while running", async ({ page, request }) => {
  const ids = await seasonIds(request);
  await page.goto(`/trends?kind=season&season=${String(ids["E2E-S2"])}`);
  const link = page.getByRole("button", { name: "Season recap" });
  await link.click();
  await expect(counter(page)).toHaveText(`1 / ${String(CARDS)}`);
  await page.keyboard.press("Escape");
  await expect(link).toBeFocused();
  await page.goto(`/trends?kind=season&season=${String(ids["E2E-S1"])}`);
  await expect(page.getByText("Season recap needs 30 matches; this season has 12")).toBeVisible();
  await expect(page.getByRole("button", { name: "Season recap" })).toHaveCount(0);
  await page.goto(`/trends?kind=season&season=${String(ids["E2E-S3"])}`);
  await expect(page.getByRole("heading", { level: 2, name: "E2E-S3" })).toBeVisible();
  await expect(page.getByText(/Season recap/)).toHaveCount(0);
});

test("the Stage's own states: a season gone from the table, a recap no longer ready", async ({ page }) => {
  await page.route("**/api/recap/*", (route) => (route.request().url().endsWith("/latest") ? route.continue() : route.fulfill({ status: 404, json: { error: "not_found" } })));
  await page.goto("/recap");
  await banner(page).getByRole("button", { name: "See your season" }).click();
  await expect(stage(page)).toContainText("This season isn't in the season table.");
  await page.keyboard.press("Escape");
  await page.unroute("**/api/recap/*");
  await page.route("**/api/recap/*", (route) => (route.request().url().endsWith("/latest") ? route.continue() : route.fulfill({ json: { state: "waiting", season: { id: 1, name: "E2E-S2" }, availableAt: 0 } })));
  await page.reload();
  await banner(page).getByRole("button", { name: "See your season" }).click();
  await expect(stage(page)).toContainText("This season's recap isn't available any more.");
});

test("a failed banner or head fetch shows nothing", async ({ page, request }) => {
  await page.route("**/api/recap/latest", (route) => route.fulfill({ status: 500, json: { error: "internal" } }));
  await page.goto("/recap");
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(banner(page)).toHaveCount(0);
  const ids = await seasonIds(request);
  await page.route(`**/api/recap/${String(ids["E2E-S2"])}`, (route) => route.fulfill({ status: 500, json: { error: "internal" } }));
  await page.goto(`/trends?kind=season&season=${String(ids["E2E-S2"])}`);
  await expect(page.getByRole("heading", { level: 2, name: "E2E-S2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Season recap" })).toHaveCount(0);
});

// Kinetic motion: the config defaults to reduced motion (every test above runs the WP4a fade), so this block turns
// it on. Keyframe names are scoped by CSS modules, so they're matched by their source name inside the hashed one.
test.describe("motion", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  const outgoing = (page: Page) => stage(page).locator("[inert]");
  const keyed = (page: Page) => host(page).locator(":scope > div");
  /** The source keyframe names of an element's animations (its subtree's too, with `subtree`). */
  const names = (el: ReturnType<typeof keyed>, subtree = false) =>
    el.evaluate(animationNames, subtree)
      .then((all) => all.map((a) => /(slideInBack|slideIn|slideOutBack|slideOut|[A-Za-z]+)/.exec(a.replace(/^_/, ""))?.[1] ?? a));

  async function recap(page: Page, request: APIRequestContext) {
    const ids = await seasonIds(request);
    const res = await request.get(`/api/recap/${String(ids["E2E-S2"])}`);
    const r = (await res.json()) as { numbers: { matches: number }; cards: { teammates: { top: { matches: number } } } };
    const fmt = (n: number) => page.evaluate((v) => new Intl.NumberFormat().format(v), n);
    return { matches: await fmt(r.numbers.matches), together: await fmt(r.cards.teammates.top.matches) };
  }
  /** The hero line once its count-up is done: only the final value and the unit, no counting overlay. */
  const heroDone = (page: Page, hero: string, unit: string) =>
    expect(host(page).locator("p").filter({ hasText: new RegExp(`^${hero}`) }).first()).toHaveText(`${hero}${unit}`);

  test("Next slides the new card over the old one; Back mirrors it; the hero counts up to its final value", async ({ page, request }) => {
    const want = await recap(page, request);
    await openFromBanner(page);
    await settled(page);
    await page.keyboard.press("ArrowRight");
    // Readers and the live region get the final value and the whole kicker from the start.
    await expect(host(page)).toContainText(want.matches);
    await expect(stage(page).getByRole("heading", { name: "You played" })).toBeVisible();
    await expect(host(page)).toBeFocused();
    await expect(outgoing(page)).toHaveAttribute("aria-hidden", "true");
    expect(await outgoing(page).evaluate((n) => (n as unknown as El).closest("[aria-live]") === null)).toBe(true);
    expect(await names(keyed(page))).toContain("slideIn");
    // The leaving card shows its final state: nothing in it replays its entrance.
    expect(new Set(await names(outgoing(page), true))).toEqual(new Set(["slideOut"]));
    await heroDone(page, want.matches, "matches");
    await settled(page);
    await expect(outgoing(page)).toHaveCount(0);
    await expect(host(page)).toBeFocused();
    // The background words drift once and stop.
    const iterations = await host(page).locator("[data-word]").evaluateAll((els) => (els as unknown as El[]).flatMap((e) => e.getAnimations().map((a) => a.effect?.getTiming().iterations)));
    expect(iterations.length).toBeGreaterThan(0);
    expect(iterations.every((i) => i === 1)).toBe(true);
    await page.keyboard.press("ArrowLeft");
    expect(await names(keyed(page))).toContain("slideInBack");
    expect(new Set(await names(outgoing(page), true))).toEqual(new Set(["slideOutBack"]));
    await settled(page);
    await expect(outgoing(page)).toHaveCount(0);
  });

  test("mashing Next mid-count lands on a card that shows its final hero", async ({ page, request }) => {
    const want = await recap(page, request);
    await openFromBanner(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(counter(page)).toHaveText(`3 / ${String(CARDS)}`);
    await heroDone(page, want.together, "matches together");
    await settled(page);
    await expect(outgoing(page)).toHaveCount(0);
  });

  test("mid-slide at 320px nothing scrolls sideways; settled cards pass axe", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openFromBanner(page);
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("ArrowRight");
      await page.evaluate("document.getAnimations().forEach((a) => a.pause())");
      await expect(outgoing(page)).toHaveCount(1);
      // The sliding card overflows the host by design (clipped): it mustn't become a sideways scroller (headless
      // hides scrollbars, so a sideways wheel stands in for seeing one).
      const box = await host(page).boundingBox();
      if (!box) throw new Error("no card box");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(200, 0);
      expect(await host(page).evaluate((n) => (n as unknown as El).scrollLeft), `card ${String(i + 2)}`).toBe(0);
      expect(await page.evaluate("document.querySelector('dialog[open]').scrollWidth")).toBeLessThanOrEqual(320);
      await page.evaluate("document.getAnimations().forEach((a) => a.play())");
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const to of [2, 4, CARDS]) {
      for (let now = 0; now !== to; ) {
        now = Number((await counter(page).textContent())?.split(" / ")[0]);
        if (now !== to) await page.keyboard.press(now > to ? "ArrowLeft" : "ArrowRight");
      }
      await settled(page);
      expect((await new AxeBuilder({ page }).analyze()).violations, `card ${String(to)}`).toEqual([]);
    }
  });

  test("a thumbnail pick shows the card's entrance with no slide", async ({ page }) => {
    await openFromBanner(page);
    await stage(page).getByRole("button", { name: "All cards" }).click();
    await stage(page).getByRole("button", { name: /^Streaks/ }).click();
    await expect(counter(page)).toHaveText(`5 / ${String(CARDS)}`);
    await expect(outgoing(page)).toHaveCount(0);
    expect(await names(keyed(page))).not.toContain("slideIn");
  });

  test("leaving for All cards mid-slide doesn't replay the slide on return", async ({ page }) => {
    await openFromBanner(page);
    await page.keyboard.press("ArrowRight");
    await stage(page).getByRole("button", { name: "All cards" }).click();
    await stage(page).getByRole("button", { name: "Card by card" }).click();
    await expect(counter(page)).toHaveText(`2 / ${String(CARDS)}`);
    // Read at once: a replayed slide clears itself after its run, which a retrying assertion would wait out.
    expect(await names(keyed(page))).not.toContain("slideIn");
    expect(await outgoing(page).count()).toBe(0);
  });

  test("a step starts the next card at its top", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 320 });
    await openFromBanner(page);
    const top = () => host(page).evaluate((n) => (n as unknown as El).scrollTop);
    const tall = () => host(page).evaluate((n) => (n as unknown as El).scrollHeight > (n as unknown as El).clientHeight);
    // Two tall cards in a row: a short one would clamp the scroll to 0 on its own.
    let checked = false;
    for (let i = 1; i < CARDS && !checked; i++) {
      await settled(page);
      const scrolled = await tall();
      if (scrolled) await host(page).evaluate((n) => { (n as unknown as El).scrollTop = 10_000; });
      await page.keyboard.press("ArrowRight");
      if (scrolled && (await tall())) {
        expect(await top(), `card ${String(i + 1)}`).toBe(0);
        checked = true;
      }
    }
    expect(checked, "two tall cards in a row at 320x320").toBe(true);
  });
});


test.describe("sharing the Type wall", () => {
  const button = (page: Page, name: string) => stage(page).getByRole("button", { name });
  const box = (page: Page) => stage(page).getByRole("checkbox", { name: "Hide friends' names" });
  const exportable = async (page: Page) => {
    await expect(button(page, "Copy image")).toHaveAttribute("aria-disabled", "false");
    await expect(button(page, "Download PNG")).toHaveAttribute("aria-disabled", "false");
  };
  async function toWall(page: Page) {
    while ((await button(page, "Done").count()) === 0) await button(page, "Next").click();
    await expect(stage(page).getByRole("heading", { name: "Your season" })).toBeVisible();
  }
  async function openWall(page: Page) {
    await openFromBanner(page);
    await toWall(page);
  }
  /** The fields of each `[grindlog] <event>` line, from now on. */
  const logged = (page: Page, event: string) => {
    const seen: Promise<unknown>[] = [];
    page.on("console", (m) => { if (m.text().startsWith(`[grindlog] ${event} `)) seen.push(m.args()[1]?.jsonValue() ?? Promise.resolve(null)); });
    return seen;
  };
  async function save(page: Page): Promise<Download> {
    const [download] = await Promise.all([page.waitForEvent("download"), button(page, "Download PNG").click()]);
    return download;
  }
  /** A PNG's size, its four corner pixels' alpha, and whether each edge's middle is plain background (no frame line). */
  const inspect = (page: Page, png: Buffer) => page.evaluate<{ size: number[]; corners: number[]; plainEdges: boolean[] }>(`(async () => {
    const bytes = Uint8Array.from(atob("${png.toString("base64")}"), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    ctx.drawImage(bmp, 0, 0);
    const px = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
    const alpha = (x, y) => px(x, y)[3];
    const plain = (x, y) => String(px(x, y)) === String(px(20, 20));
    const [r, b] = [bmp.width - 1, bmp.height - 1];
    return { size: [bmp.width, bmp.height], corners: [alpha(0, 0), alpha(r, 0), alpha(0, b), alpha(r, b)], plainEdges: [plain(0, b >> 1), plain(r, b >> 1), plain(r >> 1, 0), plain(r >> 1, b)] };
  })()`);
  const FULL = { size: [1080, 1920], corners: [255, 255, 255, 255], plainEdges: [true, true, true, true] };

  test("Download saves the wall at 1080×1920, edge to edge, though the Stage shows it scaled down", async ({ page }) => {
    const lines = logged(page, "share/export");
    await page.setViewportSize({ width: 1024, height: 600 });
    await openWall(page);
    await exportable(page);
    const shown = await stage(page).getByText("MATCHES", { exact: true }).evaluate((n) => (n as unknown as El & { getBoundingClientRect(): { height: number }; offsetHeight: number }).getBoundingClientRect().height / (n as unknown as { offsetHeight: number }).offsetHeight);
    expect(shown).toBeLessThan(0.95);
    const download = await save(page);
    expect(download.suggestedFilename()).toBe("rl-season-e2e-s2.png");
    expect(await inspect(page, readFileSync(await download.path()))).toEqual(FULL);
    await expect(stage(page).getByText("Saved")).toBeVisible(EXPORTED);
    expect(lines).toHaveLength(1);
    expect(await lines[0]).toMatchObject({ card: "season", kind: "download", hidden: false, name: true, dates: true });
  });

  // A Chrome started at that scale: Playwright's deviceScaleFactor leaves borders at 1px, where real scaling snaps
  // them to device pixels: a border on the wall would put the PNG a pixel or two off.
  for (const scale of [1.25, 1.5]) {
    test(`at ${String(scale * 100)}% Windows scaling the PNG is still exactly 1080×1920`, async ({ playwright, baseURL, consoleErrors }) => {
      const browser = await playwright.chromium.launch({ channel: "chrome", args: [`--force-device-scale-factor=${String(scale)}`] });
      try {
        const page = await browser.newPage({ viewport: null, reducedMotion: "reduce", ...(baseURL ? { baseURL } : {}) });
        // The fixture only watches its own page; this one's errors go to the same check.
        page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`${m.text()} (${m.location().url})`); });
        page.on("pageerror", (e) => consoleErrors.push(e.message));
        await openWall(page);
        await exportable(page);
        expect(await page.evaluate("devicePixelRatio")).toBe(scale);
        expect(await inspect(page, readFileSync(await (await save(page)).path()))).toEqual(FULL);
      } finally {
        await browser.close();
      }
    });
  }

  test("Copy hands over the PNG; changing the box clears the message about the old image", async ({ page }) => {
    const lines = logged(page, "share/export");
    await stubClipboard(page, false);
    await openWall(page);
    await exportable(page);
    await button(page, "Copy image").click();
    await expect(stage(page).getByText("Copied")).toBeVisible(EXPORTED);
    expect(await page.evaluate(`(async () => { const b = await createImageBitmap(window.__clip); return [window.__clip.type, b.width, b.height]; })()`)).toEqual(["image/png", 1080, 1920]);
    await box(page).check();
    await expect(stage(page).getByText("Copied")).toHaveCount(0);
    await button(page, "Copy image").click();
    await expect(stage(page).getByText("Copied")).toBeVisible(EXPORTED);
    expect(await lines[1]).toMatchObject({ card: "season", kind: "copy", hidden: true });
  });

  test("the box hides the friend's name on the wall alone, by keyboard, until the Stage closes", async ({ page }) => {
    await openWall(page);
    await expect(box(page)).not.toBeChecked();
    await expect(host(page)).toContainText("WITH SAMMY");
    await box(page).focus();
    await page.keyboard.press(" ");
    await expect(box(page)).toBeChecked();
    await expect(counter(page)).toHaveText(`${String(CARDS)} / ${String(CARDS)}`);
    await expect(host(page)).toContainText("WITH A FRIEND");
    await expect(host(page)).not.toContainText("SAMMY");
    await button(page, "Back").click();
    await expect(box(page)).toHaveCount(0);
    await button(page, "Next").click();
    await expect(box(page)).toBeChecked();
    await expect(host(page)).toContainText("WITH A FRIEND");
    await button(page, "Done").click();
    await banner(page).getByRole("button", { name: "See your season" }).click();
    await toWall(page);
    await expect(box(page)).not.toBeChecked();
    await expect(host(page)).toContainText("WITH SAMMY");
  });

  test("a refused copy points to Download and warns once; at 320px its message fits and the wall keeps its size", async ({ page }) => {
    test.slow(); // four exports, any of them slow to encode
    const warned = logged(page, "share/export_failed");
    await stubClipboard(page, true);
    await openWall(page);
    await exportable(page);
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 640 });
      // Clears the last width's message.
      await box(page).click();
      const wall = () => stage(page).getByText("MATCHES", { exact: true }).boundingBox();
      const before = await wall();
      await button(page, "Copy image").click();
      const message = stage(page).getByText("Couldn't copy, try Download");
      await expect(message).toBeVisible(EXPORTED);
      expect(await wall(), String(width)).toEqual(before);
      expect(await page.evaluate("document.querySelector('dialog[open]').scrollWidth"), String(width)).toBeLessThanOrEqual(width);
      const at = await message.boundingBox();
      const done = await button(page, "Done").boundingBox();
      if (!at || !done) throw new Error("no box");
      expect(at.x + at.width, String(width)).toBeLessThanOrEqual(done.x);
      expect(at.y + at.height, String(width)).toBeLessThanOrEqual(640);
    }
    expect(warned).toHaveLength(4);
    expect(await warned[0]).toMatchObject({ card: "season", kind: "copy", step: "clipboard", hidden: true, name: true, dates: true });
  });

  test("the export waits for your name, and goes ahead without it once that fetch fails", async ({ page }) => {
    expected = /^Failed to load resource: .* 404 .*\/api\/ids/;
    const lines = logged(page, "share/export");
    const { promise: held, resolve: release } = Promise.withResolvers<undefined>();
    await page.route("**/api/ids", async (route) => {
      await held;
      await route.fulfill({ status: 404, json: { error: "not_found" } });
    });
    await openWall(page);
    await expect(button(page, "Copy image")).toHaveAttribute("aria-disabled", "true");
    await expect(button(page, "Download PNG")).toHaveAttribute("aria-disabled", "true");
    release(undefined);
    await exportable(page);
    await save(page);
    await expect(stage(page).getByText("Saved")).toBeVisible(EXPORTED);
    expect(await lines[0]).toMatchObject({ card: "season", name: false, dates: true });
  });

  test("mid-export the box is dimmed like the buttons, and ignores a press", async ({ page }) => {
    await page.addInitScript("Object.defineProperty(navigator, 'clipboard', { value: { write: () => new Promise(() => {}) } })");
    await openWall(page);
    await exportable(page);
    const label = box(page).locator("xpath=..");
    await expect(label).toHaveCSS("opacity", "1");
    await button(page, "Copy image").click();
    await expect(box(page)).toHaveAttribute("aria-disabled", "true");
    await expect(label).toHaveCSS("opacity", "0.35");
    await box(page).focus();
    await page.keyboard.press(" ");
    await expect(box(page)).not.toBeChecked();
    await expect(host(page)).toContainText("WITH SAMMY");
  });

  test("without a teammates card there is no box, and the wall still exports", async ({ page }) => {
    await page.route("**/api/recap/*", async (route) => {
      if (route.request().url().endsWith("/latest")) { await route.continue(); return; }
      const res = await route.fetch();
      const body = (await res.json()) as { cards: object };
      await route.fulfill({ response: res, json: { ...body, cards: { ...body.cards, teammates: null } } });
    });
    await page.goto("/recap");
    await banner(page).getByRole("button", { name: "See your season" }).click();
    await expect(button(page, "Next")).toBeVisible();
    await toWall(page);
    await exportable(page);
    await expect(stage(page).getByRole("checkbox")).toHaveCount(0);
    expect((await save(page)).suggestedFilename()).toBe("rl-season-e2e-s2.png");
  });

  test("only the wall card has the controls, never the grid", async ({ page }) => {
    await openFromBanner(page);
    await expect(button(page, "Copy image")).toHaveCount(0);
    await toWall(page);
    await expect(button(page, "Copy image")).toBeVisible();
    await button(page, "All cards").click();
    await expect(button(page, "Copy image")).toHaveCount(0);
    await expect(box(page)).toHaveCount(0);
  });
});

test("Dismiss failing says so inline; refused (409), the banner follows the refetch", async ({ page }) => {
  await page.route("**/api/recap/*/dismiss", (route) => route.fulfill({ status: 500, json: { error: "internal" } }));
  await page.goto("/recap");
  const dismiss = banner(page).getByRole("button", { name: "Dismiss" });
  await dismiss.click();
  await expect(banner(page).getByRole("alert")).toHaveText("Couldn't dismiss, try again.");
  await expect(banner(page)).toBeVisible();
  await page.unroute("**/api/recap/*/dismiss");
  let refused = false;
  await page.route("**/api/recap/*/dismiss", (route) => {
    refused = true;
    return route.fulfill({ status: 409, json: { error: "not_ready", state: "waiting" } });
  });
  await page.route("**/api/recap/latest", (route) => (refused ? route.fulfill({ json: { banner: null } }) : route.continue()));
  await dismiss.click();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("Dismiss removes the banner for good", async ({ page }) => {
  await page.goto("/recap");
  await banner(page).getByRole("button", { name: "Dismiss" }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
  await expect(banner(page)).toHaveCount(0);
});
