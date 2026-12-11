// The Trends "Demos" section: how often your demos, and the times you were demoed, came just before a goal.
// It follows the period and both filters; the counts come with the period (shared/demos.ts) and the text
// from logic/demos.ts. Hidden when you have no demo either way in the period.
import { DEMO_NEAR_SECONDS } from "../../../shared/demos";
import type { PeriodView } from "../../../shared/schemas/responses";
import { Section } from "../../components/Section";
import { TierPill } from "../../components/TierPill";
import { Tile, Tiles } from "../../components/Tile";
import { demoTiles } from "../../logic/demos";

const INTRO = `How often your demos came just before your team scored, and how often being demoed came just before they did: in live play, within ${String(DEMO_NEAR_SECONDS)} s of game clock. Near, not necessarily the cause. Matches where you switched teams, or whose goals or goal clocks are incomplete, aren't counted.`;

export function Demos({ view }: { view: PeriodView }) {
  const d = view.demos;
  if (d === null) return null;
  return (
    <Section level={3} title="Demos" intro={INTRO}>
      <Tiles>
        {demoTiles(d).map((t) => <Tile key={t.label} label={t.label} icon={t.icon} value={t.value} note={t.note} pill={t.few && <TierPill j={t.few} placement="edge" />} />)}
      </Tiles>
    </Section>
  );
}
