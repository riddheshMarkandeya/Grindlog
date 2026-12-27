import { useState, type Key, type RefObject } from "react";
import { Button, Header, Label, ListBox, ListBoxItem, ListBoxSection, Popover, Select, SelectValue, Text } from "react-aria-components";
import type { TeammateFilter as Filter } from "../../shared/teammate-filter";
import { friendChoices, NOT_HERE, teammateLabel, toggleFriend, type FilterPage, type Together } from "../logic/filter-options";
import { cx } from "./cx";
import styles from "./Select.module.css";
import { toggledKey, useTicks } from "./useTicks";

const ANYONE = "anyone";
const SOLO = "solo";

/**
 * The "with teammate" dropdown: Anyone, Soloqueue, then up to two friends ticked, no counts. A tick
 * applies at once and the list stays open for the second; Anyone or Soloqueue clears the ticks and
 * closes. Friends who can't join the ticked one are greyed with the reason; a choice that `shows` nothing
 * here is dimmed but can be picked. Disabled with no friend to offer, unless it's set, so it can go back
 * to Anyone.
 */
export function TeammateFilter({ value: shown, friends, together, page, shows = () => true, onChange, selectRef }: {
  value: Filter;
  friends: readonly { id: string; name: string }[];
  together: Together;
  page: FilterPage;
  shows?: (t: Filter) => boolean;
  onChange: (f: Filter) => void;
  selectRef?: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [value, change] = useTicks(shown, onChange);
  const choices = friendChoices(value, friends, together, page, shows);
  const dimmedNote = <Text slot="description" className="visually-hidden">{NOT_HERE[page]}</Text>;
  const soloDimmed = !shows(SOLO);
  // Anyone and Soloqueue's keys are the filter values themselves.
  const keys = typeof value === "object" ? [...value.friends] : [value];

  const onKeys = (next: Key[]) => {
    const picked = toggledKey(keys, next);
    if (picked === undefined) return;
    if (picked === ANYONE || picked === SOLO) {
      // Clicking the one already set deselects it in multiple mode; that's no change, so just close.
      const to = picked === ANYONE ? "anyone" : "solo";
      if (to !== value) change(to);
      setOpen(false);
      return;
    }
    const to = toggleFriend(value, picked);
    console.debug("[grindlog] with/toggle", { from: value, to, disabledCount: friendChoices(to, friends, together, page).filter((c) => c.disabled).length });
    change(to);
  };

  return (
    <Select
      className={styles.select}
      selectionMode="multiple"
      value={keys}
      onChange={onKeys}
      isOpen={open}
      onOpenChange={setOpen}
      isDisabled={friends.length === 0 && value === "anyone"}
      disabledKeys={choices.filter((c) => c.disabled).map((c) => c.id)}
    >
      <Label className={styles.label}>With</Label>
      {/* SelectValue carries the id the button's name points at, so the name reads "Kim + Lee With". */}
      <Button ref={selectRef} className={styles.trigger}><SelectValue>{teammateLabel(value, friends)}</SelectValue></Button>
      <Popover className={styles.pop} placement="bottom start" offset={6}>
        <ListBox className={styles.list}>
          <ListBoxItem id={ANYONE} textValue="Anyone" className={styles.option}>Anyone</ListBoxItem>
          <ListBoxItem id={SOLO} textValue="Soloqueue" className={cx(styles.option, soloDimmed && styles.dimmed)}><Text slot="label">Soloqueue</Text>{soloDimmed && dimmedNote}</ListBoxItem>
          {choices.length > 0 && (
            <ListBoxSection className={styles.section}>
              <Header className={styles.groupHead}>Friends</Header>
              {choices.map((c) => (
                <ListBoxItem key={c.id} id={c.id} textValue={c.name} className={cx(styles.option, c.dimmed && styles.dimmed)}>
                  <Text slot="label">{c.name}</Text>
                  {c.reason !== null ? <Text slot="description" className={styles.reason}>{c.reason}</Text> : c.dimmed && dimmedNote}
                </ListBoxItem>
              ))}
            </ListBoxSection>
          )}
        </ListBox>
      </Popover>
    </Select>
  );
}
