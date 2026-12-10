// The recap against the rich seed: the current session is one won match; last month holds a
// 26-match session, a private-only one and two sessions on one day; the month before, one.
// Runs before shell.spec.ts in the same worker, so the seed is as written (no replay yet).
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { dropdown, pick } from "./dropdown";
import { expect, test } from "./fixtures";
import { indPos, topOf } from "./indicator";

const THEMES = ["carbon", "slate", "oled"] as const;
const bug = (page: Page, name: string) => page.getByRole("img", { name, exact: true });
const prev = (page: Page) => page.getByRole("link", { name: "Previous session" });
const picker = (page: Page) => page.getByRole("button", { name: /^Recap: / });
/** At `key`, with its detail on screen (the URL changes before the page does). */
const at = async (page: Page, key: string) => {
  await expect(page).toHaveURL(new RegExp(`/recap/${key}(\\?filter=classic)?$`));
  await expect(page.locator(`[data-session="${key}"]`)).toHaveCount(1);
};

// The browser logs any 404 response as a console error; the unknown session's and match's are the expected ones,
// as is the reroll failure the remarks test fakes.
const NOT_FOUND = /^Failed to load resource: .* (404 .*\/api\/(sessions\/no-such-session\?|matches\/no-such-match\))|500 .*\/remarks\/reroll\?)/;
const rail = (page: Page) => page.getByRole("navigation", { name: "Matches" });
const numbersTab = (page: Page) => page.getByRole("link", { name: "Matches & numbers" });
const scoreboardLoaded = (page: Page) => expect(page.getByRole("rowheader", { name: /\(you\)/ })).toBeVisible();

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors.filter((e) => !NOT_FOUND.test(e))).toEqual([]);
});

test("/recap opens the latest session; ‹ steps back through the days, with 2nd of 2 on a shared day", async ({ page }) => {
  await page.goto("/recap");
  await expect(page).toHaveURL(/\/recap\/e2e-seed-won(\?filter=classic)?$/);
  await expect(bug(page, "1 win, 0 losses")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next session" })).toBeDisabled();

  await prev(page).click();
  await expect(page).toHaveURL(/\/recap\/e2e-second(\?filter=classic)?$/);
  await expect(picker(page)).toContainText("2nd of 2 that day");
  await expect(bug(page, "0 wins, 1 loss")).toBeVisible();

  await prev(page).click();
  await expect(page).toHaveURL(/\/recap\/e2e-first-a(\?filter=classic)?$/);
  await expect(picker(page)).toContainText("1st of 2 that day");
  await expect(bug(page, "2 wins, 2 losses")).toBeVisible();
  // The second match failed a check: its card says so.
  await expect(page.getByRole("link", { name: /^Match 2, .*flagged: a data check failed$/ })).toBeVisible();

  // Classic leaves the private-only session out, so the 26-match day comes next.
  await prev(page).click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00(\?filter=classic)?$/);
  await expect(page.getByRole("link", { name: /^Match 26,/ })).toBeVisible();
  await expect(page.locator("ol").filter({ has: page.getByRole("link", { name: /^Match 26,/ }) })).toHaveClass(/dense/);
});

test("remarks: a revisit shows the same lines; ↻ picks new ones, which stick", async ({ page }) => {
  const again = page.getByRole("button", { name: "Another remark" });
  const mood = page.locator("p").filter({ has: again });
  const moodText = async () => (await mood.innerText()).replace("↻", "").trim();
  await page.goto("/recap/e2e-seed-won");
  await expect(again).toBeVisible();
  const first = await moodText();
  expect(first.length).toBeGreaterThan(0);

  await page.reload();
  await expect(again).toBeVisible();
  expect(await moodText()).toBe(first);

  await again.click();
  await expect(mood).not.toContainText(first);
  await expect(again).toBeFocused();
  const rolled = await moodText();
  await page.reload();
  await expect(again).toBeVisible();
  expect(await moodText()).toBe(rolled);

  // A failed reroll keeps the lines and offers a retry, which works once the server answers.
  await page.route("**/remarks/reroll?*", (route) => route.fulfill({ status: 500, json: { error: "internal" } }), { times: 1 });
  await again.click();
  await expect(page.getByText("Couldn't re-roll")).toBeVisible();
  expect(await moodText()).toContain(rolled);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Couldn't re-roll")).toHaveCount(0);
  await expect(mood).not.toContainText(rolled);
});

test("« » step by month to the nearest session there; the ends are disabled", async ({ page }) => {
  await page.goto("/recap/e2e-seed-won");
  await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
  // The previous month's newest session.
  await page.getByRole("link", { name: "Previous month" }).click();
  await at(page, "e2e-second");
  // Focus a load took from the control used goes to the picker, the h1 naming the session.
  await expect(picker(page)).toBeFocused();
  await page.getByRole("link", { name: "Previous month" }).click();
  await at(page, "e2e-old");
  await expect(picker(page)).toBeFocused();
  await expect(page.getByRole("button", { name: "Previous month" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Previous session" })).toBeDisabled();
  // The next month's first session.
  await page.getByRole("link", { name: "Next month" }).click();
  await at(page, "e2e-long-00");
  await page.getByRole("link", { name: "Next month" }).click();
  await at(page, "e2e-seed-won");
});

test("the long session's Overview: per game with each card's noise tier, by playlist, the goal map, extras", async ({ page }) => {
  await page.goto("/recap/e2e-long-00");
  const section = (name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });

  const perGame = section("Per game vs your 30-day average");
  await expect(perGame.getByRole("listitem")).toHaveCount(7);
  // You gave 2 demos over the 26 matches and took 1 in each: the Demos card notes the net per game.
  const demos = perGame.getByRole("listitem").filter({ has: page.getByText("Demos", { exact: true }) });
  await expect(demos).toContainText("2 total · −0.92 net");
  const taken = perGame.getByRole("listitem").filter({ hasText: "Demos taken" });
  await expect(taken).toContainText("1 /game");
  await expect(taken).toContainText("26 total");
  await expect(perGame.getByRole("listitem").filter({ hasText: "Goals" })).toContainText("1.12 /game");
  await expect(perGame.getByRole("listitem").filter({ hasText: "Goals" })).toContainText("29 total");
  // Stat cards carry an icon before the label; the Highlights cards below stay text.
  await expect(perGame.getByRole("listitem").filter({ hasText: "Goals" }).locator("svg")).toHaveCount(1);
  // Each card's pill: the visible label (hidden from screen readers, its sentence the hover title), and the sentence
  // once in hidden text. Worked from the fixture: score's steady 100 against 75/85 is far past the bar; shots swing
  // 1/3 around the session's 2; goals, assists, saves, demos and demos taken don't vary in the baseline.
  const card = (label: string) => perGame.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
  const pill = (label: string) => card(label).locator("[aria-hidden=true][title]");
  const steady = "Too few to tell · your 30-day avg doesn't vary enough · 26 matches";
  await expect(pill("Score")).toHaveText("▲ higher");
  await expect(pill("Score")).toHaveAttribute("title", "Higher than usual · up 25% from 30-day avg (80) · 26 matches");
  await expect(card("Score").locator(".visually-hidden")).toHaveText("Higher than usual · up 25% from 30-day avg (80) · 26 matches");
  await expect(card("Score")).toContainText("30-day avg (80)26 matches");
  await expect(pill("Shots")).toHaveText("usual");
  await expect(pill("Shots")).toHaveAttribute("title", "About your usual · 30-day avg (2) · 26 matches");
  for (const label of ["Goals", "Assists", "Saves", "Demos", "Demos taken"]) {
    await expect(pill(label)).toHaveText("few");
    await expect(pill(label)).toHaveAttribute("title", steady);
  }
  // Too few: the average is left out under the value, n stays.
  await expect(card("Goals")).not.toContainText("30-day avg (1)");
  await expect(card("Goals")).toContainText("26 matches");
  // The pill is passive: no button in a card.
  await expect(perGame.getByRole("button")).toHaveCount(0);

  // Win % over decided matches: 17–9 against 10–0 is z ≈ −2.15, about your usual.
  const win = page.getByText(/^Win %/);
  await expect(win.locator("[aria-hidden=true][title]")).toHaveText("usual");
  await expect(win).toContainText("30-day avg (100%)");
  await expect(win.locator(".visually-hidden")).toHaveText("About your usual · 30-day avg (100%) · 26 matches");
  // Shooting: 29 goals on 52 shots against 10 on 20, about your usual.
  const shooting = page.getByRole("listitem").filter({ has: page.getByText("Shooting %", { exact: true }) });
  await expect(shooting.locator("[aria-hidden=true][title]")).toHaveText("usual");
  await expect(shooting).toContainText("30-day avg (50%)");
  await expect(shooting).toContainText("52 shots");
  await expect(page.getByRole("heading", { name: "What stood out" })).toHaveCount(0);

  const byPlaylist = section("By playlist");
  await expect(byPlaylist.getByRole("listitem")).toHaveCount(2);
  await expect(byPlaylist.getByRole("listitem").filter({ hasText: "Ranked Doubles" })).toContainText("1 won, 0 lost");

  const goals = section("Where the goals came from");
  await expect(goals.getByRole("group", { name: "Where 29 goals for and 26 against came from" })).toBeVisible();
  await expect(goals).toContainText("Scored · 29");
  await expect(goals).toContainText("2 close · 26 mid · 1 long");
  await expect(goals).toContainText("Conceded · 26 · 1 aerial");
  await expect(goals).toContainText("1 close · 25 mid · 0 long");
  await expect(goals).toContainText("You scored 29 of the team's 29.");

  const extras = section("Extras");
  await expect(extras.getByRole("listitem").filter({ hasText: "Hardest shot" })).toContainText("102 km/h");
  await expect(extras.getByRole("listitem").filter({ hasText: "Fastest goal" })).toContainText("120 km/h");
  await expect(extras.getByRole("listitem").filter({ hasText: "Crossbar hits" })).toContainText("26");
  await expect(extras.getByRole("listitem").filter({ hasText: "Supersonic" })).toContainText("10%");
  await expect(extras.getByRole("heading", { name: "Highlights" })).toBeVisible();
  await expect(extras.getByRole("listitem").filter({ hasText: "Hat tricks" })).toContainText("1");
  // Highlights stay text: no card in its own section carries an icon.
  const highlights = extras.getByRole("heading", { name: "Highlights" }).locator("xpath=ancestor::section[1]");
  await expect(highlights.getByRole("listitem").first()).toBeVisible();
  await expect(highlights.locator("svg")).toHaveCount(0);
});

test("the Overview's section headings share one size, each above its panel and never inside it", async ({ page }) => {
  await page.goto("/recap/e2e-long-00");
  for (const name of ["Matches", "Per game vs your 30-day average", "By playlist", "Where the goals came from", "Extras"]) {
    const h = page.getByRole("heading", { level: 2, name, exact: true });
    await expect(h).toHaveCSS("font-size", "16px");
    await expect(page.locator("[class*=panel]").filter({ has: h }), name).toHaveCount(0);
  }
});

test("match cards tell a comeback and a blown lead, in words for a screen reader", async ({ page }) => {
  await page.goto("/recap/e2e-first-a");
  const cards = page.getByRole("region", { name: "Matches" }).getByRole("link");
  await expect(cards.nth(0)).toContainText("from 0–2");
  await expect(cards.nth(0)).toHaveAccessibleName(/, win, 3–2, Ranked Doubles, came back from 0–2(,|$)/);
  await expect(cards.nth(1)).toContainText("led 2–0");
  await expect(cards.nth(1)).toHaveAccessibleName(/, loss, 2–3, Ranked Doubles, led 2–0(,|$)/);
});

test("one playlist: no By playlist, Per game alone; a short session is too few; no baseline: no pills", async ({ page }) => {
  await page.goto("/recap/e2e-first-a");
  await expect(page.getByRole("heading", { name: "Per game vs your 30-day average" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "By playlist" })).toHaveCount(0);
  // 4 matches against a compared baseline: every card is too few, saying what's needed.
  const cards = page.locator("section").filter({ has: page.getByRole("heading", { name: "Per game vs your 30-day average" }) }).getByRole("listitem");
  await expect(cards.locator("[aria-hidden=true][title]").first()).toHaveText("few");
  await expect(cards.first().locator(".visually-hidden")).toHaveText("Too few to tell · 4 matches (5 needed)");
  // Win % over its 4 decided matches (the one you left was decided by the score).
  await expect(page.getByText(/^Win %/).locator(".visually-hidden")).toHaveText("Too few to tell · 4 matches (10 needed)");

  await page.goto("/recap/e2e-old");
  await expect(page.getByRole("heading", { name: "Per game", exact: true })).toBeVisible();
  await expect(page.getByText(/30-day avg/)).toHaveCount(0);
  await expect(page.locator(".visually-hidden").filter({ hasText: /^(Too few to tell|About your usual|(Higher|Lower) than usual)/ })).toHaveCount(0);
  await expect(page.getByText(/^Win %/)).toHaveCount(0);
});

test("at 320px each edge pill sits on its card's border, clear of every word in the card", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/recap/e2e-long-00");
  await expect(page.getByText("▲ higher", { exact: true }).first()).toBeVisible();
  // Glyph boxes, not line boxes: the pill may sit in a line's leading but never on a word.
  const clashes = await page.evaluate<{ n: number; out: string[] }>(`(() => {
    const out = [];
    const pills = [...document.querySelectorAll("[aria-hidden='true'][title]")].filter((el) => getComputedStyle(el.parentElement).position === "absolute");
    for (const pill of pills) {
      const p = pill.getBoundingClientRect();
      if (p.left < 0 || p.right > document.documentElement.clientWidth) out.push("off-screen: " + pill.title);
      const card = pill.parentElement.offsetParent;
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (pill.contains(t) || t.parentElement.closest(".visually-hidden") || !t.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const r of range.getClientRects()) {
          if (r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top) out.push(pill.textContent + " over " + t.textContent.trim());
        }
      }
    }
    return { n: pills.length, out };
  })()`);
  expect(clashes.n).toBeGreaterThan(5);
  expect(clashes.out).toEqual([]);
});

test("the goal map sits beside By playlist, Contribution and the touches at 1024px; above them at 320px", async ({ page }) => {
  const box = async (name: string) => (await page.getByRole("heading", { level: 2, name, exact: true }).boundingBox()) ?? { x: NaN, y: NaN };
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/recap/e2e-long-00");
  const [goals, list, share, touches] = [await box("Where the goals came from"), await box("By playlist"), await box("Contribution"), await box("Where the touches were")];
  expect(list.y).toBeCloseTo(goals.y, 0);
  expect(list.x).toBeGreaterThan(goals.x);
  expect([share.x, touches.x]).toEqual([list.x, list.x]);
  expect(share.y).toBeGreaterThan(list.y);
  expect(touches.y).toBeGreaterThan(share.y);

  await page.setViewportSize({ width: 320, height: 700 });
  const [goals2, list2] = [await box("Where the goals came from"), await box("By playlist")];
  expect(list2.y).toBeGreaterThan(goals2.y);
  expect(list2.x).toBeCloseTo(goals2.x, 0);
});

test("Contribution and the touches: one mode picker drives both; a 1-match mode warns", async ({ page }) => {
  await page.goto("/recap/e2e-long-00");
  const section = (name: string) => page.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
  const share = section("Contribution");
  const touches = section("Where the touches were");
  const size = (n: string) => share.getByRole("button", { name: n, exact: true });

  // 25 of the 26 matches are 3v3, so it opens there; you were alone on your team.
  await expect(size("3v3")).toHaveAttribute("aria-pressed", "true");
  await expect(share).toContainText("Your share of the team's total over 25 3v3 matches this session.");
  await expect(share.getByRole("img", { name: /^Score: / })).toHaveAttribute("aria-label", "Score: you 100%, Teammates 0%");
  await expect(share.getByRole("img", { name: /^Demos: / })).toHaveAttribute("aria-label", "Demos: you 100%, Teammates 0%");
  // Your 24 x 2/2/1 and the hat trick's 6/2/1 (54/50/25), against the opponents' 25 x 2/2/1.
  const you = touches.getByRole("img", { name: /^You: / });
  await expect(you).toHaveAttribute("aria-label", "You: defence 42%, midfield 39%, attack 19%");
  await expect(touches.getByRole("img", { name: /^Opponents: / })).toHaveAttribute("aria-label", "Opponents: defence 40%, midfield 40%, attack 20%");
  await expect(you.locator("span[title]").first()).toHaveAttribute("title", "You · Defence · 54 touches · 42%");
  await expect(touches).toContainText("Counted touches over 25 3v3 matches");
  await expect(touches).not.toContainText("A few matches");

  await size("2v2").click();
  await expect(size("2v2")).toBeFocused();
  await expect(size("2v2")).toHaveAttribute("aria-pressed", "true");
  await expect(share).toContainText("over 1 2v2 match this session.");
  await expect(you).toHaveAttribute("aria-label", "You: defence 40%, midfield 40%, attack 20%");
  await expect(touches).toContainText("A few matches swing these a lot.");
});

test("a session with no team mode (a private 1v1) has no Contribution or touches", async ({ page }) => {
  await page.goto("/recap/e2e-private?filter=private");
  await expect(page.getByRole("heading", { name: "Matches", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Contribution" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Where the touches were" })).toHaveCount(0);
});

test("at 320px a two-digit scorebug and the full Overview fit without a sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/recap/e2e-long-00");
  await expect(page.getByRole("img", { name: "17 wins, 9 losses" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highlights" })).toBeVisible();
  // A string expression: the root tsconfig has no DOM lib for a page-side function.
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBe(0);
  // By playlist's record stays on one line.
  const byPlaylist = page.locator("section").filter({ has: page.getByRole("heading", { name: "By playlist", exact: true }) });
  await expect(byPlaylist.getByRole("listitem").first().locator("span.num").first()).toHaveCSS("white-space", "nowrap");
  // No share bar label shows cut: each visible one fits its segment (narrow ones hide instead).
  await expect(page.getByRole("heading", { name: "Where the touches were" })).toBeVisible();
  const clipped = `[...document.querySelectorAll("[role=img] > div > span > span")]
    .filter((l) => getComputedStyle(l).visibility === "visible" && l.getBoundingClientRect().width > l.parentElement.getBoundingClientRect().width + 0.5).length`;
  expect(await page.evaluate(clipped)).toBe(0);
});

test("the picker lists the open session's month, focused on its row; Escape, a step, Back close it", async ({ page }) => {
  await page.goto("/recap/e2e-second");
  await picker(page).click();
  await expect(picker(page)).toHaveAttribute("aria-expanded", "true");
  const list = page.locator(`[id="${String(await picker(page).getAttribute("aria-controls"))}"]`);
  // Classic leaves the private session out: last month's three sessions, newest first.
  await expect(list.getByRole("link")).toHaveCount(3);
  await expect(list.locator("a[aria-current=true]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveAttribute("aria-expanded", "false");
  await expect(picker(page)).toBeFocused();

  // Picking the open session's own row keeps focus on the picker.
  await picker(page).click();
  await list.locator("a[aria-current=true]").press("Enter");
  await expect(picker(page)).toBeFocused();

  // Picking a row goes there and hands focus back to the picker.
  await picker(page).click();
  await list.getByRole("link").last().click();
  await at(page, "e2e-long-00");
  await expect(picker(page)).toBeFocused();

  // A step closes it, and so does Back; coming Forward again doesn't reopen it.
  await picker(page).click();
  await prev(page).click();
  await at(page, "e2e-old");
  await expect(picker(page)).toHaveAttribute("aria-expanded", "false");
  await picker(page).click();
  await page.goBack();
  await at(page, "e2e-long-00");
  await expect(picker(page)).toHaveAttribute("aria-expanded", "false");
  // Back to a cached session leaves focus on the picker it was on.
  await expect(picker(page)).toBeFocused();
  await page.goForward();
  await at(page, "e2e-old");
  await expect(picker(page)).toHaveAttribute("aria-expanded", "false");
});

test("the playlist filter: in the URL, only what was played, and notes when nothing is under it", async ({ page }) => {
  // The long session played two classic playlists, so each is offered singly.
  await page.goto("/recap/e2e-long-00");
  const select = dropdown(page, "Playlist");
  await pick(page, "Playlist", "Ranked Doubles");
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\?filter=11$/);
  await expect(bug(page, "1 win, 0 losses")).toBeVisible();
  // A filter change hands focus back to the filter; Back to a cached entry leaves it there.
  await expect(select).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00(\?filter=classic)?$/);
  await expect(select).toBeFocused();

  await page.goto("/recap/e2e-first-a?filter=11");
  await expect(bug(page, "2 wins, 2 losses")).toBeVisible();
  // Under Ranked Doubles the baseline is e2e-long-02 alone: too few to compare, and it says so.
  await expect(page.getByText("1 match in the 30 days before: too few to compare (10 needed)")).toBeVisible();
  await expect(page.getByText("30-day avg")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Per game", exact: true })).toBeVisible();

  await page.goto("/recap?filter=private");
  await expect(page).toHaveURL(/\/recap\/e2e-private\?filter=private$/);
  await expect(bug(page, "1 win, 0 losses")).toBeVisible();
  // The filter's latest session points to the newer one under another pick.
  const newer = page.getByRole("link", { name: "A newer session (today, 1 match) is under Classic (2v2, 3v3)" });
  await expect(newer).toBeVisible();

  await page.goto("/recap/e2e-seed-won?filter=private");
  await expect(page.getByText("No matches under these filters in this session.")).toBeVisible();

  // Nothing under Hoops: the newer session's line stands in for the empty state, and opens it under its pick.
  await page.goto("/recap?filter=17");
  await expect(page.getByText("No matches under this filter yet.")).toHaveCount(0);
  // Classic's latest hasn't been fetched yet; wait for it so the absence check below means something.
  const classicLatest = page.waitForResponse((r) => r.url().includes("/api/sessions/latest?filter=classic"));
  await newer.click();
  await expect(page).toHaveURL(/\/recap\/e2e-seed-won\?filter=classic$/);
  await expect(bug(page, "1 win, 0 losses")).toBeVisible();
  await classicLatest;
  // The current session is the filter's latest there, so no line.
  await expect(newer).toHaveCount(0);

  await page.goto("/recap/no-such-session");
  await expect(page.getByText("This session isn't here any more.")).toBeVisible();
});

test("Matches & numbers: every match in a capped box; a row opens its match", async ({ page }) => {
  await page.goto("/recap/e2e-long-00");
  await numbersTab(page).click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\/matches(\?filter=classic)?$/);
  await expect(numbersTab(page)).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Every match · 26 matches · 17–9" })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.locator("tbody tr")).toHaveCount(26);
  await expect(table.locator("thead th").first()).toHaveCSS("position", "sticky");
  await expect(table.locator("tfoot")).toHaveCount(0);

  // A row opens its match; focus goes to that match in the side list, which keeps it in view.
  await page.getByRole("link", { name: /^Match 26,/ }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\/match\/e2e-long-25(\?filter=classic)?$/);
  const open = rail(page).locator("[aria-current=page]");
  await expect(open).toBeFocused();
  await expect(numbersTab(page)).toHaveAttribute("aria-current", "true");
  const box = await rail(page).boundingBox();
  const row = await open.boundingBox();
  expect(box && row && row.y >= box.y && row.y + row.height <= box.y + box.height).toBe(true);

  // Another match from the list keeps focus on it; All matches goes back, focus to its tab.
  await rail(page).getByRole("link", { name: /^Match 2,/ }).click();
  await expect(page).toHaveURL(/\/match\/e2e-long-01(\?filter=classic)?$/);
  await expect(rail(page).getByRole("link", { name: /^Match 2,/ })).toBeFocused();
  await rail(page).getByRole("link", { name: /All matches/ }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\/matches(\?filter=classic)?$/);
  await expect(numbersTab(page)).toBeFocused();

  // A step to another session stays on Matches & numbers.
  await prev(page).click();
  await expect(page).toHaveURL(/\/recap\/e2e-old\/matches(\?filter=classic)?$/);
});

test("a row arriving above the open match moves the rail's highlight with it", async ({ page }) => {
  await page.goto("/recap/e2e-long-00/match/e2e-long-25");
  const open = rail(page).locator("[aria-current=page]");
  await expect(rail(page)).toHaveAttribute("data-ind", "live");
  await expect.poll(() => indPos(rail(page))).toBe(await topOf(open));
  // A capped rail doesn't resize when a row lands above, as a live match does; its list does.
  await rail(page).locator("ol").evaluate((ol) => {
    const list = ol as unknown as { prepend(n: unknown): void; firstElementChild: { cloneNode(deep: boolean): unknown } };
    list.prepend(list.firstElementChild.cloneNode(true));
  });
  await expect.poll(async () => (await indPos(rail(page))) === (await topOf(open))).toBe(true);
});

test("the match page: header, scoreboard, the touches, the match's goal map and extras", async ({ page }) => {
  await page.goto("/recap/e2e-long-00/match/e2e-long-01");
  await expect(page.getByRole("heading", { name: /^Match 2: win 4–1$/ })).toBeVisible();
  await expect(page.getByText("MVP", { exact: true })).toBeVisible();
  await expect(page.getByRole("note")).toHaveCount(0);
  await scoreboardLoaded(page);
  await expect(page.getByRole("heading", { name: "Your team · won" })).toBeVisible();
  // Only the winner's heading says so.
  await expect(page.getByRole("heading", { name: "Opponents", exact: true })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: /\(you\)/ })).toHaveText("Epic|me|0 (you)");
  // Touches: your team first, you on top, the count at the end.
  const touches = page.locator("section").filter({ has: page.getByRole("heading", { name: "Where the touches were", exact: true }) });
  const bars = touches.getByRole("img");
  await expect(bars).toHaveCount(2);
  await expect(bars.nth(0)).toHaveAttribute("aria-label", "You: defence 67%, midfield 22%, attack 11%, 9 touches");
  await expect(bars.nth(1)).toHaveAttribute("aria-label", /^.+: defence 40%, midfield 40%, attack 20%, 5 touches$/);
  await expect(page.getByRole("group", { name: "Where 4 goals for and 1 against came from" })).toBeVisible();
  // Each goal's hover names the scorer, "you" for you.
  const titles = page.getByRole("group", { name: /^Where 4 goals/ }).locator("title");
  await expect(titles.filter({ hasText: /^Match 2 · you scored · / })).toHaveCount(4);
  await expect(titles.filter({ hasText: /^Match 2 · conceded: .+ scored · / })).toHaveCount(1);
  const mine = page.locator("section").filter({ has: page.getByRole("heading", { name: "Your match", exact: true }) });
  await expect(mine.getByRole("listitem").filter({ hasText: "Hat tricks" })).toContainText("1");
  await expect(mine.getByRole("listitem").filter({ hasText: "Fastest goal" })).toContainText("120 km/h");
});

test("flags: the note says why, worded by how the match counted", async ({ page }) => {
  await page.goto("/recap/e2e-first-a/match/e2e-first-c");
  await expect(page.getByRole("note")).toHaveText("You left before the end — counted as a loss.");
  await expect(rail(page).getByRole("link", { name: /^Match 3, .*flagged: you left early$/ })).toBeVisible();

  await rail(page).getByRole("link", { name: /^Match 4,/ }).click();
  await expect(page.getByRole("note")).toHaveText("MVP inferred: no MVP award fired, so it went to the top score on the winning team.");
  await expect(page.getByText("MVP (inferred)")).toBeVisible();

  await rail(page).getByRole("link", { name: /^Match 2,/ }).click();
  await expect(page.getByRole("note")).toHaveText("A data check failed on this match, so some numbers may be off.");

  await rail(page).getByRole("link", { name: /^Match 1,/ }).click();
  await expect(page.getByRole("note")).toHaveCount(0);

  await numbersTab(page).click();
  await expect(page.getByRole("table").locator("svg.lucide-flag")).toHaveCount(3);
});

test("links: a match card and a goal dot open their match", async ({ page }) => {
  await page.goto("/recap/e2e-long-00");
  await page.getByRole("link", { name: /^Match 2,/ }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\/match\/e2e-long-01(\?filter=classic)?$/);
  await scoreboardLoaded(page);

  await page.goBack();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00(\?filter=classic)?$/);
  // The last mark is drawn on top: the seed's goals share a spot, and the first is covered.
  const dot = page.locator("svg a").last();
  await expect(dot).toHaveAttribute("tabindex", "-1");
  await dot.click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\/match\/e2e-long-\d\d(\?filter=classic)?$/);
  await expect(rail(page)).toBeVisible();
});

test("a match outside the view: under another filter, in another session, or gone", async ({ page }) => {
  // Only match 3 is on Ranked Doubles.
  await page.goto("/recap/e2e-long-00/match/e2e-long-05?filter=11");
  await expect(page.getByRole("heading", { name: "This match isn't in this view." })).toBeVisible();
  // Only the playlist pick leaves it out, so the link opens its own playlist (the seed default, Ranked Standard),
  // where it is match 5: the Ranked Doubles match before it drops out.
  await page.getByRole("link", { name: "Show it under Ranked Standard" }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-long-00\/match\/e2e-long-05\?filter=13$/);
  await expect(page.getByRole("heading", { name: /^Match 5:/ })).toBeVisible();

  await page.goto("/recap/e2e-long-00/match/e2e-first-c");
  await page.getByRole("link", { name: "Open it in its own session" }).click();
  await expect(page).toHaveURL(/\/recap\/e2e-first-a\/match\/e2e-first-c(\?filter=classic)?$/);
  await expect(page.getByRole("note")).toBeVisible();

  await page.goto("/recap/e2e-long-00/match/no-such-match");
  await expect(page.getByRole("heading", { name: "This match isn't here any more." })).toBeVisible();
});

const timeline = (page: Page) => page.getByRole("group", { name: "Each player's goals, saves, assists and shots along the match clock" });

for (const width of [1024, 320]) {
  test(`goal timeline at ${String(width)}px: a mark per goal, uncounted shot and save, and no count note`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/recap/e2e-first-a/match/e2e-first-a");
    await scoreboardLoaded(page);
    const tl = timeline(page);
    await expect(page.getByRole("heading", { name: "How the match went" })).toBeVisible();
    // The read-out, in clock order: three shots became goals, so they show only as those goals.
    await expect(tl.getByRole("listitem")).toHaveText([
      "4:40 · Goal · Epic|them|0 · 0–1",
      "3:40 · Goal · Epic|them|0 · 0–2",
      "2:30 · Goal · Epic|me|0 · 1–2",
      "1:30 · Goal · Epic|me|0 · 2–2 · Not counted as a shot",
      "1:00 · Shot · Epic|me|0",
      "0:59 · Save · Epic|them|0",
      "0:20 · Goal · Epic|me|0 · 3–2 · Not counted as a shot",
    ]);
    // Drawn: an icon per goal and the save, a dot for the shot (each mark has its hover circle too).
    const svg = tl.locator("svg[width]").first();
    await expect(svg.locator("foreignObject")).toHaveCount(6);
    // Not the icons' own circles.
    await expect(svg.locator("circle:not(foreignObject *)")).toHaveCount(6 + 2);
    await expect(page.getByText(/^The scoreboard has/)).toHaveCount(0);
    const box = await svg.boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBe(0);
  });
}

test("no goal timeline on a Private match", async ({ page }) => {
  await page.goto("/recap/e2e-private/match/e2e-private?filter=private");
  await scoreboardLoaded(page);
  await expect(page.getByRole("heading", { name: "How the match went" })).toHaveCount(0);
  await expect(timeline(page)).toHaveCount(0);
});

test("at 320px the new pages fit without a sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ["/recap/e2e-long-00/matches", "/recap/e2e-long-00/match/e2e-long-01"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (path.includes("/match/")) await scoreboardLoaded(page);
    else await expect(page.getByRole("table")).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"), path).toBe(0);
  }
});

// One test per page: 24 scans in one test outgrew the 30s timeout.
for (const path of [
  "/recap/e2e-long-00",
  "/recap/e2e-long-00/matches",
  "/recap/e2e-long-00/match/e2e-long-01",
  "/recap/e2e-first-a/match/e2e-first-c",
  "/recap/e2e-first-a/match/e2e-first-a",
  "/recap/e2e-old",
  "/recap/e2e-seed-won?filter=private",
  "/recap?filter=17",
  "/recap/no-such-session",
]) {
  const withPicker = path === "/recap/e2e-long-00";
  test(`axe: ${path}${withPicker ? " with its picker open" : ""} in every theme`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (withPicker) {
      await picker(page).click();
      await expect(page.locator("a[aria-current=true]")).toBeFocused();
    }
    if (path.includes("/match/")) await scoreboardLoaded(page);
    for (const theme of THEMES) {
      // A string expression: the root tsconfig has no DOM lib for a page-side function.
      await page.evaluate(`document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)})`);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${path} ${theme}: ${v.id} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`)).toEqual([]);
    }
  });
}
