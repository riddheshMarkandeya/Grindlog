// The season recap with two accounts, on the `season-recap-accounts` seed: E2E-S2 is 15 matches on ME and 25 on ALT,
// each under the recap floor alone. Each test leaves the setting at all accounts.
import type { Page } from "@playwright/test";
import { pick } from "./dropdown";
import { expect, test } from "./fixtures";

test.use({ seed: "season-recap-accounts" });
test.describe.configure({ mode: "serial" });

const ALT_NAME = "AltAccount";
const stage = (page: Page) => page.getByRole("dialog", { name: "Season recap" });
const banner = (page: Page) => page.getByRole("region", { name: "Season recap" });

test.afterEach(async ({ consoleErrors, request }) => {
  expect((await request.post("/api/settings?account=all", { headers: { "X-Grindlog-Request": "1" } })).ok()).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test("the Type wall counts both accounts' matches under the most played one's name", async ({ page }) => {
  await page.goto("/recap");
  await banner(page).getByRole("button", { name: "See your season" }).click();
  const summary = stage(page).getByRole("heading", { name: "Your season" });
  const done = stage(page).getByRole("button", { name: "Done" });
  await expect(stage(page).getByText(/^1 \/ \d+$/)).toBeVisible();
  while (!(await done.isVisible())) await stage(page).getByRole("button", { name: "Next" }).click();
  await expect(summary).toBeVisible();
  await expect(stage(page).getByText("40", { exact: true })).toBeVisible();
  await expect(stage(page).getByText("MATCHES", { exact: true })).toBeVisible();
  await expect(stage(page).getByText(ALT_NAME, { exact: true })).toBeVisible();
});

test("an account under the floor alone has no banner; all accounts brings it back", async ({ page }) => {
  await page.goto("/recap");
  await expect(banner(page)).toContainText("E2E-S2 is over.");
  await pick(page, "Account", `${ALT_NAME} · Steam`);
  await expect(banner(page)).toHaveCount(0);
  await pick(page, "Account", "All accounts");
  await expect(banner(page)).toContainText("E2E-S2 is over.");
});
