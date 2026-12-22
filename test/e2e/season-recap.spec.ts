// The season recap's Stage, banner and Trends link on the `season-recap` seed: E2E-S2's recap is ready (8 cards:
// title, Season in numbers, Teammates, Best night, Streaks, Comebacks, Close games, summary), E2E-S1 is under the
// floor, E2E-S3 runs. Serial: the stack is shared per worker and the last test's Dismiss changes server state.
import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ seed: "season-recap" });
test.describe.configure({ mode: "serial" });

const MEANT_TO_FAIL = /^Failed to load resource: .* (404|409|500) .*\/api\/recap/;
test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors.filter((e) => !MEANT_TO_FAIL.test(e))).toEqual([]);
});

const CARDS = 8;

async function seasonIds(request: APIRequestContext): Promise<Record<string, number>> {
  const res = await request.get("/api/seasons");
  const { seasons } = (await res.json()) as { seasons: { id: number; name: string }[] };
  return Object.fromEntries(seasons.map((s) => [s.name, s.id]));
}

const stage = (page: Page) => page.getByRole("dialog", { name: "Season recap" });
const counter = (page: Page) => stage(page).getByText(new RegExp(`^\\d+ / ${String(CARDS)}$`));
const host = (page: Page) => stage(page).locator("[aria-live=polite]");
const banner = (page: Page) => page.getByRole("region", { name: "Season recap" });
/** Axe only on settled frames: mid-fade, a card's colours are blended with the one before. */
const settled = (page: Page) => page.waitForFunction("document.getAnimations().every((a) => a.playState !== 'running')");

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
  await expect(host(page)).toBeFocused();
  await page.keyboard.press(" ");
  await expect(stage(page).getByRole("heading", { name: "Your most-played teammate" })).toBeVisible();
  await expect(stage(page).getByText("with Sammy")).toBeVisible();
  await stage(page).getByRole("button", { name: "Next" }).click();
  await expect(counter(page)).toHaveText(`4 / ${String(CARDS)}`);
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText(`3 / ${String(CARDS)}`);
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
