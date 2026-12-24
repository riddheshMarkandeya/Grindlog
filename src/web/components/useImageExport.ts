// Copying or saving a card on screen as a 3× PNG: the render, the clipboard write or the download, the status line
// for either, and one log line per export. Shared by the session's share card and the season recap's Type wall.
import { toBlob } from "html-to-image";
import { useState, type RefObject } from "react";

export const errorText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
type ExportKind = "copy" | "download";
const FAILED = { render: "Couldn't make the image", clipboard: "Couldn't copy, try Download", save: "Couldn't save the image" } as const;

interface ImageExport {
  node: RefObject<HTMLElement | null>;
  filename: string;
  /** Fields for both log lines: which card, and what was on it. Never a name itself. */
  log: Readonly<Record<string, string | number | boolean>>;
  /** Styles for the drawn copy, where they differ from the node's own on screen. */
  style?: Partial<CSSStyleDeclaration>;
}

export function useImageExport({ node, filename, log, style }: ImageExport) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  // Always 3×, whatever the screen's own pixel ratio.
  const render = async (): Promise<Blob> => {
    if (!node.current) throw new Error("no card");
    const blob = await toBlob(node.current, { pixelRatio: 3, ...(style ? { style } : {}) });
    if (!blob) throw new Error("empty blob");
    return blob;
  };

  const run = async (kind: ExportKind) => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    const t0 = performance.now();
    const png = render();
    // Marked as handled now: on a failure it's read again below, since a denied copy can throw
    // before the render has settled, and only the render's outcome tells which step failed.
    png.catch(() => undefined);
    try {
      if (kind === "copy") {
        // The promise goes in as is, so Chrome still counts the write as part of the click.
        await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      } else {
        const url = URL.createObjectURL(await png);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
      }
      console.info("[grindlog] share/export", { ...log, kind, ms: Math.round(performance.now() - t0), bytes: (await png).size });
      setStatus(kind === "copy" ? "Copied" : "Saved");
    } catch (e) {
      const [step, error] = await png.then(() => [kind === "copy" ? "clipboard" : "save", e] as const, (r: unknown) => ["render", r] as const);
      console.warn("[grindlog] share/export_failed", { ...log, kind, step, error: errorText(error), ms: Math.round(performance.now() - t0) });
      setStatus(FAILED[step]);
    } finally {
      setBusy(false);
    }
  };

  /** Drops the status line once the card it described has changed. */
  const clear = () => { setStatus(""); };

  return { busy, status, run, clear };
}
