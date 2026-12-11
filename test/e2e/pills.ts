// Checks on the tier pills that sit on a card's top border, shared by the Recap and Trends specs.
import type { Page } from "@playwright/test";

/**
 * Every edge pill on the page: how many there are, and each one that's off-screen or over a word in its card.
 * Glyph boxes, not line boxes: the pill may sit in a line's leading but never on a word.
 */
export function pillClashes(page: Page): Promise<{ n: number; out: string[] }> {
  return page.evaluate<{ n: number; out: string[] }>(`(() => {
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
}
