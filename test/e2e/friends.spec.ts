// The "with teammate" filter against the friends seed: last month, a 22-match session (e2e-fr-00)
// with Sammy on your team in its first four and on the other team in the fifth, and a 2-match
// session (e2e-nofr-a) with no friend. Opal, a friend only ever on the other team, is never offered.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { dropdown, option, options, pick, withButton } from "./dropdown";
import { expect, test } from "./fixtures";
import { openCard, shareDialog } from "./share-card";

test.use({ seed: "friends" });

const THEMES = ["carbon", "slate", "oled"] as const;
const SAM = "Steam%7Ce2e-sam%7C0";
const bug = (page: Page, name: string) => page.getByRole("img", { name, exact: true });

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors).toEqual([]);
});

test("the recap's With filters the matches and keeps focus", async ({ page }) => {
  await page.goto("/recap/e2e-fr-00");
  await expect(bug(page, "14 wins, 8 losses")).toBeVisible();
  await withButton(page).click();
  await expect(options(page)).toHaveText(["Anyone", "Soloqueue", "Sammy"]);

  // A tick keeps the list open, with focus on the friend, while the session reloads under it.
  await option(page, "Sammy").click();
  await expect(page).toHaveURL(new RegExp(`/recap/e2e-fr-00\\?filter=everything&with=${SAM}$`));
  await expect(bug(page, "2 wins, 2 losses")).toBeVisible();
  await expect(option(page, "Sammy")).toBeFocused();

  // Sammy on the other team in the fifth match doesn't count against soloqueue. Soloqueue closes the list.
  await option(page, "Soloqueue").click();
  await expect(page).toHaveURL(/\/recap\/e2e-fr-00\?filter=everything&with=solo$/);
  await expect(bug(page, "12 wins, 6 losses")).toBeVisible();
  await expect(withButton(page)).toBeFocused();

  // The filter rides along to the matches page.
  await page.getByRole("link", { name: "Matches & numbers" }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-fr-00\/matches\?filter=everything&with=solo$/);
});

test("a session with no friend: a link naming one goes back to Anyone; in With they're dimmed, and a tick jumps to the latest session with them", async ({ page }) => {
  await page.goto(`/recap/e2e-nofr-a?filter=everything&with=${SAM}`);
  await expect(page).toHaveURL(/\/recap\/e2e-nofr-a\?filter=everything$/);
  await expect(bug(page, "1 win, 1 loss")).toBeVisible();
  await expect(withButton(page)).toHaveText("Anyone");

  await withButton(page).click();
  // Colour alone wouldn't say why it's dimmed.
  await expect(options(page)).toHaveText(["Anyone", "Soloqueue", "SammyNot in this session"]);
  await option(page, "Sammy").click();
  await expect(page).toHaveURL(new RegExp(`/recap/e2e-tog-0\\?filter=everything&with=${SAM}$`));
  await expect(withButton(page)).toBeFocused();

  // Soloqueue stays, as paging under it lands on sessions like this one.
  await page.goto("/recap/e2e-nofr-a?filter=everything&with=solo");
  await expect(bug(page, "1 win, 1 loss")).toBeVisible();
  await expect(page).toHaveURL(/with=solo$/);
});

test("a mode the friend didn't play here jumps to the latest session where they did, focus back on the playlist dropdown", async ({ page }) => {
  // This session's one Ranked 2v2 match is without Sammy: mode and friend are judged together.
  await page.goto(`/recap/e2e-fr-00?filter=everything&with=${SAM}`);
  await dropdown(page, "Playlist").click();
  await expect(option(page, "Ranked 2v2")).toHaveText("Ranked 2v2Not in this session");
  await option(page, "Ranked 2v2").click();
  await expect(page).toHaveURL(new RegExp(`/recap/e2e-tog-0\\?filter=11&with=${SAM}$`));
  await expect(bug(page, "2 wins, 0 losses")).toBeVisible();
  await expect(dropdown(page, "Playlist")).toBeFocused();
});

test("no session fits both filters: the one just used wins", async ({ page }) => {
  const resets: string[] = [];
  page.on("console", (m) => { const r = /recap\/(with|filter)_reset/.exec(m.text()); if (r?.[1]) resets.push(r[1]); });
  // Sammy never played an Extra mode with you. Picking the mode drops them.
  await page.goto(`/recap/e2e-fr-00?filter=everything&with=${SAM}`);
  await dropdown(page, "Playlist").click();
  await option(page, "Extra modes").click();
  await expect(page).toHaveURL(/\/recap\/e2e-pair-2\?filter=extra$/);
  await expect(dropdown(page, "Playlist")).toBeFocused();

  // Picking them drops the mode.
  await withButton(page).click();
  await option(page, "Sammy").click();
  await expect(page).toHaveURL(new RegExp(`/recap/e2e-tog-0\\?filter=everything&with=${SAM}$`));
  await expect(withButton(page)).toBeFocused();
  expect(resets).toEqual(["with", "filter"]);
});

test("a match the With filter leaves out links to the filter that leaves it out", async ({ page }) => {
  // e2e-fr-21 is Ranked 2v2 without Sammy: Everything holds it, With doesn't.
  await page.goto(`/recap/e2e-fr-00/match/e2e-fr-21?filter=everything&with=${SAM}`);
  await expect(page.getByRole("heading", { name: "This match isn't in this view." })).toBeVisible();
  await page.getByRole("link", { name: "Show it with no teammate filter" }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-fr-00\/match\/e2e-fr-21\?filter=everything$/);
  await expect(page.getByRole("heading", { name: /^Match 22:/ })).toBeVisible();

  // Under Ranked 3v3 both leave it out: Everything with anyone.
  await page.goto(`/recap/e2e-fr-00/match/e2e-fr-21?filter=13&with=${SAM}`);
  await page.getByRole("link", { name: "Show it with no filters" }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-fr-00\/match\/e2e-fr-21\?filter=everything$/);
  await expect(page.getByRole("heading", { name: /^Match 22:/ })).toBeVisible();
});

test("the share card's label names the playlist pick, then the friend by nickname", async ({ page }) => {
  await page.goto(`/recap/e2e-fr-00?filter=classic&with=${SAM}`);
  await openCard(page);
  await expect(shareDialog(page).locator("[data-part=filter]")).toHaveText("Casual 2v2 + 3 more · with Sammy");
});

test("under With the duo line takes the quip, and ↻ gives another duo line", async ({ page }) => {
  await page.goto(`/recap/e2e-fr-00?filter=classic&with=${SAM}`);
  const again = page.getByRole("button", { name: "Another remark" });
  // The quip alone: the mood line, which holds ↻, changes on a reroll too.
  const quip = page.locator("p").filter({ has: again }).locator("xpath=following-sibling::p");
  await expect(quip).toContainText("Sammy");
  const first = await quip.innerText();
  await again.click();
  await expect(quip).not.toHaveText(first);
  await expect(quip).toContainText("Sammy");
});

test("Trends lists only friends ever on your team (not Opal); picking one goes in the URL, and an id that isn't one goes back to Anyone", async ({ page }) => {
  await page.goto("/trends?kind=all");
  await withButton(page).click();
  await expect(options(page)).toHaveText(["Anyone", "Soloqueue", "Sammy"]);
  await option(page, "Sammy").click();
  await expect(page).toHaveURL(new RegExp(`with=${SAM}`));
  // The controls stay mounted while the filtered period loads, so the list and its focus stay.
  await expect(page.getByRole("heading", { level: 3, name: /^Win % · / })).toBeVisible();
  await expect(option(page, "Sammy")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(withButton(page)).toBeFocused();
  // The playlist's focus too.
  await pick(page, "Playlist", "Ranked 2v2");
  await expect(page.getByRole("heading", { level: 3, name: /^Win % · / })).toBeVisible();
  await expect(dropdown(page, "Playlist")).toBeFocused();

  await page.goto("/trends?kind=all&with=Steam%7Cnobody%7C0");
  await expect(page).not.toHaveURL(/with=/);
  await expect(withButton(page)).toHaveText("Anyone");
});

test("at 320px the bars with both filters fit without a sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of [`/recap/e2e-fr-00?filter=classic&with=${SAM}`, `/trends?kind=all&with=${SAM}`]) {
    await page.goto(path);
    await expect(withButton(page)).toBeVisible();
    await expect(dropdown(page, "Playlist")).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"), path).toBe(0);
  }
});

test("axe: the recap and Trends under With, in every theme", async ({ page }) => {
  for (const path of [`/recap/e2e-fr-00?filter=classic&with=${SAM}`, "/recap/e2e-nofr-a", `/trends?kind=all&with=${SAM}`]) {
    await page.goto(path);
    await expect(withButton(page)).toBeVisible();
    for (const theme of THEMES) {
      // A string expression: the root tsconfig has no DOM lib for a page-side function.
      await page.evaluate(`document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)})`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${path} ${theme}: ${v.id} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`)).toEqual([]);
    }
  }
});
