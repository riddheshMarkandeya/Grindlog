import { useState, type Key, type RefObject } from "react";
import { Button, Header, Label, ListBox, ListBoxItem, ListBoxSection, Popover, Select, SelectValue, Text } from "react-aria-components";
import { filterValue, picksOf, type ModePick, type PlaylistFilter as Filter } from "../../shared/playlist-filter";
import { filterLabel, modeChoices, NOT_HERE, togglePick, type FilterPage, type ModeChoice } from "../logic/filter-options";
import { useEverPlayed } from "../queries";
import { cx } from "./cx";
import styles from "./Select.module.css";
import { toggledKey, useTicks } from "./useTicks";

const ALL = "everything";
/** The modes outside the Classic section, under it. */
const APART: readonly ModePick[] = ["extra", "private"];

/**
 * The playlist dropdown: one fixed list of modes, any number ticked, no counts. A tick applies at once and the list
 * stays open for the next. Recap adds Everything, which clears the ticks and closes. A mode with nothing `here` is
 * dimmed but can be ticked; one never played can't be.
 */
export function PlaylistFilter({ page, value: shown, here, onChange, selectRef }: {
  page: FilterPage;
  value: Filter;
  here: (pick: ModePick) => boolean;
  onChange: (f: Filter) => void;
  selectRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [value, change] = useTicks(shown, onChange);
  const choices = modeChoices(value, useEverPlayed().data?.playlistsPresent, here);
  const keys: readonly string[] = value === ALL ? [ALL] : picksOf(value);

  const onKeys = (next: Key[]) => {
    const picked = toggledKey(keys, next);
    if (picked === ALL) {
      // Clicking it while it's set deselects it in multiple mode; that's no change, so just close.
      if (value !== ALL) change(ALL);
      setOpen(false);
      return;
    }
    const mode = choices.find((c) => c.pick === picked);
    if (mode === undefined) return;
    const to = togglePick(value, mode.pick, page);
    console.debug("[grindlog] playlist/toggle", { page, from: filterValue(value), to: filterValue(to) });
    if (to !== value) change(to);
  };

  const item = ({ pick, label, dimmed, never }: ModeChoice) => (
    <ListBoxItem key={pick} id={pick} textValue={label} className={cx(styles.option, dimmed && styles.dimmed)}>
      <Text slot="label">{label}</Text>
      {never ? <Text slot="description" className={styles.tag}>Never played</Text> : dimmed && <Text slot="description" className="visually-hidden">{NOT_HERE[page]}</Text>}
    </ListBoxItem>
  );

  return (
    <Select
      className={styles.select}
      selectionMode="multiple"
      value={keys}
      onChange={onKeys}
      isOpen={open}
      onOpenChange={setOpen}
      disabledKeys={choices.filter((c) => c.never).map((c) => c.pick)}
    >
      <Label className={styles.label}>Playlist</Label>
      <Button ref={selectRef} className={styles.trigger}><SelectValue>{filterLabel(value)}</SelectValue></Button>
      <Popover className={styles.pop} placement="bottom start" offset={6}>
        <ListBox className={styles.list}>
          {page === "recap" && <ListBoxItem id={ALL} textValue="Everything" className={styles.option}>Everything</ListBoxItem>}
          <ListBoxSection className={styles.section}>
            <Header className={styles.groupHead}>Classic</Header>
            {choices.filter((c) => !APART.includes(c.pick)).map(item)}
          </ListBoxSection>
          {choices.filter((c) => APART.includes(c.pick)).map(item)}
        </ListBox>
      </Popover>
    </Select>
  );
}
