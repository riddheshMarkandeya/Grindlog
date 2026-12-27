// The playlist dropdown and the Extra modes notes against the extra seed: both sides of Classic, a lone
// Duel playlist, a mixed Extra session (Casual Quads and Hoops) and a private match.
import AxeBuilder from "@axe-core/playwright";
import { dropdown, options, pick } from "./dropdown";
import { expect, test } from "./fixtures";

test.use({ seed: "extra" });

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors).toEqual([]);
});

// Trends lists what the period played; Recap what the open session did.
for (const [path, entries] of [
  ["/trends?kind=all", ["Classic (2v2, 3v3)", "Duel (1v1)", "Extra modes", "Classic ranked", "Classic casual", "Ranked Standard", "Doubles", "Casual Quads", "Hoops", "Private matches"]],
  ["/recap", ["Classic (2v2, 3v3)", "Classic ranked", "Classic casual", "Ranked Standard", "Doubles"]],
] as const) {
  test(`${path}: Classic by default, the played sections in order, and a pick goes in the URL with focus kept`, async ({ page }) => {
    await page.goto(path);
    const select = dropdown(page, "Playlist");
    await expect(select).toHaveText("Classic (2v2, 3v3)");
    await select.click();
    // A lone Duel playlist would repeat Duel (1v1), so it gets no section.
    await expect(options(page)).toHaveText([...entries]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await pick(page, "Playlist", "Classic ranked");
    await expect(page).toHaveURL(/filter=classic-ranked/);
    await expect(select).toBeFocused();
    await expect(select).toHaveText("Classic ranked");
  });
}

test("a short session with enough earlier matches at its size: every pill says few, and what's needed", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a?filter=13");
  const heading = page.getByRole("heading", { name: "Per game vs your 30-day average at the same team size" });
  const cards = page.locator("section").filter({ has: heading }).getByRole("listitem");
  await expect(cards.locator("[aria-hidden=true][title]").first()).toHaveText("few");
  await expect(cards.first().locator(".visually-hidden")).toHaveText("Too few to tell · 1 match (5 needed)");
  await expect(page.getByText(/^Win %/).locator(".visually-hidden")).toHaveText("Too few to tell · 1 match (10 needed)");
});

test("keyboard only: the dropdown opens, moves and picks", async ({ page }) => {
  await page.goto("/recap/e2e-x-classic-a");
  const select = dropdown(page, "Playlist");
  await select.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/recap\/e2e-x-classic-a\?filter=classic-ranked$/);
  await expect(select).toBeFocused();
});

test("a link to a lone Duel playlist shows its section, holding it", async ({ page }) => {
  await page.goto("/recap/e2e-x-duel?filter=10");
  const select = dropdown(page, "Playlist");
  await expect(select).toHaveText("Ranked Duel");
  await select.click();
  await expect(page.getByRole("listbox").getByRole("option", { name: "Ranked Duel", exact: true })).toHaveAttribute("aria-selected", "true");
});

test("under Extra modes, a mixed session says which modes, and Contribution says it covers Quads only", async ({ page }) => {
  await page.goto("/recap/e2e-x-quads-0?filter=extra");
  await expect(page.getByText("Mixed modes: Casual Quads, Hoops", { exact: true })).toBeVisible();
  const contribution = page.locator("section").filter({ has: page.getByRole("heading", { name: "Contribution", exact: true }) });
  await expect(contribution.getByText("Quads only (other modes have no team breakdown)", { exact: true })).toBeVisible();
  // Neither line under a single playlist.
  await page.goto("/recap/e2e-x-quads-0?filter=4");
  await expect(page.getByRole("heading", { name: "Contribution", exact: true })).toBeVisible();
  await expect(page.getByText(/^Mixed modes: /)).toHaveCount(0);
  await expect(page.getByText(/^Quads only /)).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test("at 320px the Extra modes notes and the open dropdown fit without a sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/recap/e2e-x-quads-0?filter=extra");
  await expect(page.getByText(/^Quads only /)).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBe(0);
  await page.goto("/trends?kind=all");
  await dropdown(page, "Playlist").click();
  await expect(options(page)).toHaveCount(10);
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBe(0);
});
