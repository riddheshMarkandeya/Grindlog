// The Trends Demos section's text: the two near-a-goal tiles. The counts come from the server (shared/demos.ts).
import type { NearCountsView } from "../../shared/schemas/responses";
import { plural, whole } from "./format";
import { winPctText } from "./friends";
import type { IconKey } from "./icons";
import { fewJudged, type Judged } from "./tiers";

export interface DemoTile {
  label: string;
  icon: IconKey;
  value: string;
  note: string | undefined;
  /** "Too few to tell" on 1–9 demos; null at 0 (the tile shows –) and from 10. */
  few: Judged | null;
}

/** The share of each side's demos that came just before a goal (the section intro gives the window); a side with no demos shows – and no note. */
export function demoTiles(d: NearCountsView): DemoTile[] {
  const tile = (label: string, icon: IconKey, near: number, of: number, note: string): DemoTile =>
    of === 0 ? { label, icon, value: "–", note: undefined, few: null } : { label, icon, value: winPctText({ w: near, l: of - near }), note, few: fewJudged(of, "demo") };
  return [
    tile("Demo, then a goal", "goal", d.nearScored, d.yourDemos, `${whole(d.nearScored)} of your ${plural(d.yourDemos, "demo")}`),
    tile("Demoed, then conceded", "concededBack", d.nearConceded, d.demoed, `${whole(d.nearConceded)} of ${plural(d.demoed, "time")} demoed`),
  ];
}
