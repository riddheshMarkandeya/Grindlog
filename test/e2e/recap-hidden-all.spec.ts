// A history of only hidden-playlist matches (the hidden-all seed): /recap points to them rather than
// saying there's no data yet.
import { expect, test } from "./fixtures";

test.use({ seed: "hidden-all" });

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors).toEqual([]);
});

test("/recap shows the hidden-only line in place of the not-enough-data notice", async ({ page }) => {
  await page.goto("/recap");
  await expect(page.getByText(/^Not enough data yet/)).toHaveCount(0);
  await page.getByRole("link", { name: /^(Today's|The) 2 matches (on .+ )?were all in modes that don't count toward stats$/ }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-h-only-a\/matches\?filter=everything$/);
  await expect(page.locator("tbody tr td:first-child")).toHaveText(["–", "–"]);
});
