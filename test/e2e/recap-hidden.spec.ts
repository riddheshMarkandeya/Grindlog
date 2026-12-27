// Hidden-playlist matches in sessions, against the hidden seed: a Classic session with a limited-time,
// a tournament and an unmapped match between its counted ones, a newer Duel session, and today's
// session of only hidden matches (FRIEND in one of them).
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test.use({ seed: "hidden" });

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors).toEqual([]);
});

const SAM = "Steam%7Ce2e-sam%7C0";
const HIDDEN_ONLY = /^(Today's|The) 2 matches (on .+ )?were all in modes that don't count toward stats$/;

test("the table lists hidden matches dimmed between the counted ones, marked and unnumbered", async ({ page }) => {
  await page.goto("/recap/e2e-h-classic-a/matches");
  await expect(page.getByRole("heading", { name: "Every match · 3 matches · 2–1 · 3 not counted", exact: true })).toBeVisible();
  const rows = page.locator("tbody tr");
  await expect(rows.locator("td:first-child")).toHaveText(["1", "–", "2", "–", "–", "3"]);
  await expect(rows.nth(1).locator("td").nth(2)).toHaveText("Haunted Heatseeker (3v3)Limited-time mode · not counted in stats");
  await expect(rows.nth(3).locator("td").nth(2)).toHaveText("Official TournamentTournament (not counted yet) · not counted in stats");
  await expect(rows.nth(4).locator("td").nth(2)).toHaveText("Unknown playlist (81)not counted in stats");
  await expect(rows.nth(1).getByText("Limited-time mode · not counted in stats")).toHaveAttribute("title", /^Stats count casual and ranked matches, Honor Duel, Extra modes and private matches\./);
  await expect(rows.nth(1).getByRole("link")).toHaveAccessibleName(/^Match not counted in stats, .+, win, 2–1, Haunted Heatseeker \(3v3\)/);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test("a hidden row opens its match page, marked, with its scoreboard; the rail marks it too", async ({ page }) => {
  await page.goto("/recap/e2e-h-classic-a/matches");
  await page.locator("tbody tr").nth(1).getByRole("link").click();
  await expect(page).toHaveURL(/\/recap\/e2e-h-classic-a\/match\/e2e-h-ltm\?filter=everything$/);
  await expect(page.getByRole("heading", { level: 2, name: /^Match not counted in stats: win/ })).toBeVisible();
  const detail = page.locator("[class*=detail]");
  await expect(detail.getByText("Limited-time mode · not counted in stats", { exact: true })).toBeVisible();
  // The meta is the time alone; the tag line already says it isn't counted.
  await expect(detail.getByText(/^\d{2}:\d{2}$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Scoreboard" })).toBeAttached();
  await expect(page.getByRole("heading", { name: "Where the goals came from" })).toHaveCount(0);
  const rail = page.getByRole("navigation", { name: "Matches" });
  await expect(rail.getByRole("listitem")).toHaveCount(6);
  await expect(rail.locator("[aria-current=page]")).toContainText(/Not counted · /);
  await expect(rail.getByRole("listitem").nth(2)).toContainText(/#2 · /);
});

test("the overview's line under the cards goes to the table", async ({ page }) => {
  await page.goto("/recap/e2e-h-classic-a");
  await page.getByRole("link", { name: "3 more matches not counted in stats", exact: true }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-h-classic-a\/matches\?filter=everything$/);
});

test("under a pick, /recap shows the newer session's line; the hidden-only line opens that session's matches with no With", async ({ page }) => {
  // An old Classic link: its latest session, with the Duel session after it.
  await page.goto("/recap?filter=classic");
  await expect(page).toHaveURL(/\/recap\/e2e-h-classic-a\?filter=2,11,3,13$/);
  await expect(page.getByRole("link", { name: HIDDEN_ONLY })).toBeVisible();
  await page.getByRole("link", { name: /^A newer session \(.+, 1 match\) has none of these modes$/ }).click();
  // Everything's latest is that one; only the hidden-only session is newer.
  await expect(page).toHaveURL(/\/recap\/e2e-h-duel\?filter=everything$/);
  await expect(page.getByRole("link", { name: /^A newer session/ })).toHaveCount(0);
  await page.getByRole("link", { name: HIDDEN_ONLY }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-h-only-a\/matches\?filter=everything$/);
  await expect(page.getByRole("heading", { name: "Every match · 2 not counted", exact: true })).toBeVisible();
  await expect(page.locator("tbody tr td:first-child")).toHaveText(["–", "–"]);
});

test("the hidden-only session's overview: no counted matches, and the line to its table", async ({ page }) => {
  await page.goto("/recap/e2e-h-only-a");
  await expect(page.getByText("No counted matches under these filters in this session.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "2 matches not counted in stats", exact: true }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-h-only-a\/matches\?filter=everything$/);
});

test("with a friend seen only in hidden matches, /recap resets to Anyone and still shows the hidden-only line", async ({ page }) => {
  await page.goto(`/recap?with=${SAM}`);
  await expect(page).toHaveURL(/\/recap\/e2e-h-duel\?filter=everything$/);
  await expect(page.getByRole("link", { name: HIDDEN_ONLY })).toBeVisible();
});

test("a friend seen only in hidden matches: the Friends card and their page say so in place of the records", async ({ page }) => {
  const line = "1 match in a mode that doesn't count";
  await page.goto("/friends");
  const card = page.getByRole("link", { name: /^Sammy/ });
  await expect(card).toContainText(line);
  await expect(card).not.toContainText("not yet");
  await expect(card).not.toContainText("Last played");
  await card.click();
  await expect(page).toHaveURL(new RegExp(`/friends/${SAM}$`));
  await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByText(/^Last together/)).toHaveCount(0);
});
