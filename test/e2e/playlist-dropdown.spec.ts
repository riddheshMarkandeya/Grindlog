// The playlist dropdown on Recap and Trends, and the Extra modes notes, against the extra seed: a session
// each of Ranked 3v3 with Casual 2v2, Ranked 1v1, Extra modes (Casual Quads and Hoops) and, newest, private.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { dropdown, option, options, slowCrossfade } from "./dropdown";
import { expect, test } from "./fixtures";

test.use({ seed: "extra" });

const THEMES = ["carbon", "slate", "oled"] as const;
const playlist = (page: Page) => dropdown(page, "Playlist");
const sideways = (page: Page) => page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth");

// The browser logs the failed requests two tests bring about.
const FAILED = /^Failed to load resource: .*( 500 .*\/api\/settings| 404 .*\/api\/sessions\/latest)/;
test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors.filter((e) => !FAILED.test(e))).toEqual([]);
});

test("Recap opens on Everything; the list is fixed, modes not in the session dimmed, ones never played off", async ({ page }) => {
  await page.goto("/recap");
  await expect(page).toHaveURL(/\/recap\/e2e-x-private\?filter=everything$/);
  await expect(playlist(page)).toHaveText("Everything");
  await playlist(page).click();
  await expect(options(page)).toHaveText([
    "Everything",
    "Casual 1v1Never played",
    "Honor DuelNever played",
    "Ranked 1v1Not in this session",
    "Casual 2v2Not in this session",
    "Ranked 2v2Never played",
    "Casual 3v3Never played",
    "Ranked 3v3Not in this session",
    "Extra modesNot in this session",
    "Private matches",
  ]);
  await expect(page.getByRole("listbox").locator("[aria-disabled=true]")).toHaveCount(4);
  await expect(option(page, "Everything")).toHaveAttribute("aria-selected", "true");
});

test("several ticks with the list open; paging keeps them; the last untick is Everything again", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a");
  await playlist(page).click();
  await option(page, "Ranked 3v3").click();
  await expect(page).toHaveURL(/\/recap\/e2e-x-classic-a\?filter=13$/);
  await expect(option(page, "Everything")).toHaveAttribute("aria-selected", "false");
  await expect(option(page, "Ranked 3v3")).toBeFocused();
  // In the list's order, not the order ticked.
  await option(page, "Casual 2v2").click();
  await expect(page).toHaveURL(/\?filter=2,13$/);
  await expect(playlist(page)).toHaveText("Casual 2v2 + Ranked 3v3");
  await expect(page.getByRole("img", { name: "1 win, 1 loss", exact: true })).toBeVisible();

  await option(page, "Ranked 3v3").click();
  await expect(page).toHaveURL(/\?filter=2$/);
  await option(page, "Casual 2v2").click();
  await expect(page).toHaveURL(/\?filter=everything$/);
  await expect(option(page, "Everything")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(playlist(page)).toBeFocused();

  // The next sessions back and forward under both picks skip the ones with neither.
  await page.goto("/recap/e2e-x-classic-a?filter=2,13");
  await expect(page.getByRole("button", { name: "Next session" })).toBeDisabled();
  await page.getByRole("link", { name: "Previous session" }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-x-pad-00\?filter=2,13$/);
});

test("a second tick before the page has caught up with the first keeps both", async ({ page }) => {
  await slowCrossfade(page);
  await page.goto("/recap/e2e-x-classic-a");
  await playlist(page).click();
  await option(page, "Casual 2v2").focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/\?filter=2,13$/);
  await expect(playlist(page)).toHaveText("Casual 2v2 + Ranked 3v3");
  // Back undoes one tick at a time, and the list follows the URL.
  await page.goBack();
  await expect(playlist(page)).toHaveText("Casual 2v2");
  await page.goBack();
  await expect(playlist(page)).toHaveText("Everything");
});

test("a mode not in this session jumps to the newest one that has it, with focus on the dropdown", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a");
  await playlist(page).click();
  await option(page, "Extra modes").click();
  await expect(page).toHaveURL(/\/recap\/e2e-x-quads-0\?filter=extra$/);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(playlist(page)).toHaveText("Extra modes");
  await expect(playlist(page)).toBeFocused();
});

test("an old link's filter opens as its modes", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a?filter=classic");
  await expect(playlist(page)).toHaveText("Casual 2v2 + 3 more");
  await page.goto("/recap/e2e-x-duel?filter=10");
  await expect(playlist(page)).toHaveText("Ranked 1v1");
});

test("keyboard only: opens, moves past the modes never played, ticks two and closes", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a");
  await playlist(page).focus();
  await page.keyboard.press("Enter");
  await expect(option(page, "Everything")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(option(page, "Ranked 1v1")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?filter=2$/);
  await expect(option(page, "Casual 2v2")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(option(page, "Ranked 3v3")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/\?filter=2,13$/);
  await page.keyboard.press("Escape");
  await expect(playlist(page)).toBeFocused();
});

// In this order, one stack: the first two opens have nothing saved, which the later tests change.
test("Trends opens on Ranked 2v2 and logs why when nothing is saved and the most played mode can't be asked for", async ({ page }) => {
  const logged = page.waitForEvent("console", (m) => m.text().includes("trends/default_picks"));
  await page.route("**/api/sessions/latest?*", (route) => route.fulfill({ status: 404, json: { error: "not_found" } })); // a 4xx isn't retried
  await page.goto("/trends?kind=all");
  await expect(playlist(page)).toHaveText("Ranked 2v2");
  expect(await (await logged).args()[1]?.jsonValue()).toMatchObject({ picks: "11", reason: "failed" });
});

test("Trends opens on the most played mode, keeps at least one, and says when modes mix; a reload opens the last picks", async ({ page }) => {
  const mix = page.getByText(/^Mixing 2v2 and 3v3: /);
  await page.goto("/trends?kind=all");
  await expect(playlist(page)).toHaveText("Ranked 3v3");
  await expect(mix).toHaveCount(0);
  await playlist(page).click();
  await expect(option(page, "Everything")).toHaveCount(0);
  await option(page, "Ranked 3v3").click();
  await expect(option(page, "Ranked 3v3")).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/filter=13$/);

  const saved = page.waitForResponse((r) => r.url().includes("/api/settings?") && r.request().method() === "POST" && r.ok());
  await option(page, "Casual 2v2").click();
  await expect(page).toHaveURL(/filter=2%2C13/);
  await expect(mix).toBeVisible();
  await saved;
  // Back shows what Trends opened on, not what the tick saved.
  await page.goBack();
  await expect(playlist(page)).toHaveText("Ranked 3v3");

  await page.goto("/trends?kind=all");
  await expect(playlist(page)).toHaveText("Casual 2v2 + Ranked 3v3");
  // A link opens its own picks and leaves the saved ones alone.
  await page.goto("/trends?kind=all&filter=13");
  await expect(playlist(page)).toHaveText("Ranked 3v3");
  await page.goto("/trends?kind=all");
  await expect(playlist(page)).toHaveText("Casual 2v2 + Ranked 3v3");
});

test("on Trends a second tick keeps the first, though the first one's save lands before the page catches up", async ({ page }) => {
  await slowCrossfade(page);
  // Not the picks the test above saved: saving the same ones again changes nothing on the page.
  await page.goto("/trends?kind=all&filter=11");
  await playlist(page).click();
  await option(page, "Casual 2v2").focus();
  const saved = page.waitForResponse((r) => r.url().includes("/api/settings?") && r.request().method() === "POST" && r.ok());
  await page.keyboard.press("Space");
  await saved;
  await page.waitForTimeout(100); // the answer reaching the page, well within the crossfade's stall
  await option(page, "Private matches").focus();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/filter=2%2C11%2Cprivate/);
});

test("on Trends a failed save keeps the page's picks and logs it", async ({ page }) => {
  const warned: string[] = [];
  page.on("console", (m) => { if (m.text().includes("trends/picks_save_failed")) warned.push(m.text()); });
  await page.route("**/api/settings?*", (route) => route.fulfill({ status: 500, json: { error: "internal" } }));
  await page.goto("/trends?kind=all&filter=13");
  await playlist(page).click();
  await option(page, "Private matches").click();
  await expect.poll(() => warned.length).toBe(1);
  await expect(playlist(page)).toHaveText("Ranked 3v3 + Private matches");
  await expect(page).toHaveURL(/filter=13%2Cprivate/);
});

test("a short session with enough earlier matches at its size: every pill says few, and what's needed", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a?filter=13");
  const heading = page.getByRole("heading", { name: "Per game vs your 30-day average at the same team size" });
  const cards = page.locator("section").filter({ has: heading }).getByRole("listitem");
  await expect(cards.locator("[aria-hidden=true][title]").first()).toHaveText("few");
  await expect(cards.first().locator(".visually-hidden")).toHaveText("Too few to tell · 1 match (5 needed)");
  await expect(page.getByText(/^Win %/).locator(".visually-hidden")).toHaveText("Too few to tell · 1 match (10 needed)");
});

test("under Extra modes, a mixed session says which modes, and Contribution says it covers Quads only", async ({ page }) => {
  await page.goto("/recap/e2e-x-quads-0?filter=extra");
  await expect(page.getByText("Mixed modes: Casual Quads, Hoops", { exact: true })).toBeVisible();
  const contribution = page.locator("section").filter({ has: page.getByRole("heading", { name: "Contribution", exact: true }) });
  await expect(contribution.getByText("Quads only (other modes have no team breakdown)", { exact: true })).toBeVisible();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  // Neither line under Everything.
  await page.goto("/recap/e2e-x-quads-0");
  await expect(page.getByRole("heading", { name: "Contribution", exact: true })).toBeVisible();
  await expect(page.getByText(/^Mixed modes: /)).toHaveCount(0);
  await expect(page.getByText(/^Quads only /)).toHaveCount(0);
});

for (const path of ["/recap/e2e-x-classic-a?filter=13", "/trends?kind=all&filter=2,13"]) {
  test(`${path}: the open list passes axe in every theme and fits at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(path);
    await playlist(page).click();
    await expect(options(page)).toHaveCount(path.startsWith("/recap") ? 10 : 9);
    const box = await page.getByRole("listbox").boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320);
    expect(await sideways(page)).toBe(0);
    for (const theme of THEMES) {
      await page.evaluate(`document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)})`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${theme}: ${v.id} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`)).toEqual([]);
    }
  });
}

test("at 320px the Extra modes notes fit without a sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/recap/e2e-x-quads-0?filter=extra");
  await expect(page.getByText(/^Quads only /)).toBeVisible();
  expect(await sideways(page)).toBe(0);
});
