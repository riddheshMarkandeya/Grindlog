// Shared by the share-card specs: opening the card, and measuring how its content fits.
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

export const shareButton = (page: Page) => page.getByRole("button", { name: "Share", exact: true });
export const shareDialog = (page: Page) => page.getByRole("dialog", { name: "Share this session" });

/** For a wait on an export's result: Chrome encodes the PNG in idle time, and now and then takes about 7 s. */
export const EXPORTED = { timeout: 15_000 };

/** Stands in for the clipboard, so a test never touches the machine's real one: `write` keeps the
 * PNG on `window.__clip`, or rejects as a denied permission would. */
export const stubClipboard = (page: Page, deny: boolean) =>
  page.addInitScript(`navigator.clipboard.write = ${deny
    ? `() => Promise.reject(new DOMException("Write permission denied.", "NotAllowedError"))`
    : `async (items) => { window.__clip = await items[0].getType("image/png"); }`};`);

/** Opens the card and waits until it can be exported. */
export async function openCard(page: Page): Promise<void> {
  await shareButton(page).click();
  await expect(shareDialog(page)).toBeVisible();
  await expect(shareDialog(page).locator("[data-part=footer]")).toBeVisible();
  await expect(shareDialog(page).getByRole("button", { name: "Download PNG" })).toHaveAttribute("aria-disabled", "false");
}

export interface CardFit {
  /** Content past the card's own height; 0 when it fits. */
  overflow: number;
  /** Room between the footer and the card's inner bottom edge; negative when it runs over. */
  footerRoom: number;
  lineHeight: number;
  /** null without a name line. */
  nameCut: boolean | null;
  nameInside: boolean | null;
  /** The card always names the filter. */
  filterInside: boolean;
}

// A string expression: the root tsconfig has no DOM lib for a page-side function.
const MEASURE = `(() => {
  const card = document.querySelector("dialog[open] [data-part=footer]").closest("[role=img]");
  const box = card.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(card).paddingBottom);
  const part = (p) => card.querySelector("[data-part=" + p + "]");
  const name = part("name");
  const inside = (r) => r.left >= box.left + pad - 0.5 && r.right <= box.right - pad + 0.5 && r.top >= box.top + pad - 0.5;
  return {
    overflow: card.scrollHeight - card.clientHeight,
    footerRoom: box.bottom - pad - part("footer").getBoundingClientRect().bottom,
    lineHeight: part("line").getBoundingClientRect().height,
    nameCut: name ? name.scrollWidth > name.clientWidth : null,
    nameInside: name ? name.getBoundingClientRect().right <= box.right - pad + 0.5 : null,
    filterInside: inside(part("filter").getBoundingClientRect()),
  };
})()`;

export const measureCard = (page: Page) => page.evaluate<CardFit>(MEASURE);

/** Lines of text in a tile's label. */
export const labelLines = (page: Page, tile: string) =>
  page.evaluate<number>(`(() => {
    const k = document.querySelector("dialog[open] [data-tile=${tile}] > :nth-child(2)");
    return Math.round(k.getBoundingClientRect().height / parseFloat(getComputedStyle(k).lineHeight));
  })()`);

/** Lines of text in the filter label. Dividing by the computed line-height only works while it's a
 * length, so no rule may set the label's line-height to normal. */
export const filterLines = (page: Page) =>
  page.evaluate<number>(`(() => {
    const p = document.querySelector("dialog[open] [data-part=filter]");
    return Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight));
  })()`);
