// The app's single-choice dropdown: React Aria's Select, themed. Keyboard, type-ahead, focus return
// and the listbox semantics come from the library.
import { Button, Label, ListBox, ListBoxItem, Popover, Select as RacSelect, SelectValue } from "react-aria-components";
import styles from "./Select.module.css";

/** `label` names it for screen readers only. */
export function Select({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <RacSelect
      className={styles.select}
      value={value}
      // Single mode with a value set never clears, so null doesn't come up; ignoring it keeps the type honest.
      onChange={(k) => { if (k !== null) onChange(String(k)); }}
    >
      <Label className="visually-hidden">{label}</Label>
      <Button className={styles.trigger}><SelectValue /></Button>
      <Popover className={styles.pop} placement="bottom start" offset={6}>
        <ListBox className={styles.list}>
          {options.map((o) => <ListBoxItem key={o.value} id={o.value} textValue={o.label} className={styles.option}>{o.label}</ListBoxItem>)}
        </ListBox>
      </Popover>
    </RacSelect>
  );
}
