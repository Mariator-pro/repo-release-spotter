import { Button, Input, TextField, ToggleButton } from '@heroui/react';
import { useState } from 'react';
import { groupKey, groupName, MAX_GROUP_NAME } from '../../core/links.ts';
import { usePrefs } from '../usePrefs.ts';
import { ReturnButton } from './Fields.tsx';
import { CheckIcon, PlusIcon } from './icons.tsx';

// Groups to switch on and off, and a field for a new one. `all` and `chosen` are names.
export function GroupPicker({ all, chosen, onChange }: { all: string[]; chosen: string[]; onChange: (names: string[]) => void }) {
  const { t } = usePrefs();
  const [name, setName] = useState<string>();
  const [opened, setOpened] = useState(false); // once the field was open, closing it gives the focus back to its button
  const add = () => {
    const clean = groupName(name);
    if (!clean) return;
    const known = all.find((g) => groupKey(g) === groupKey(clean)) ?? clean;
    if (!chosen.includes(known)) onChange([...chosen, known]);
    setName(undefined);
  };
  return (
    <div role="group" aria-label={t.groups} className="flex flex-wrap items-center gap-2">
      {all.map((g) => (
        <ToggleButton key={g} size="sm" isSelected={chosen.includes(g)} onChange={(on) => onChange(on ? [...chosen, g] : chosen.filter((x) => x !== g))}>
          {chosen.includes(g) && <CheckIcon size={14} />}
          {g}
        </ToggleButton>
      ))}
      {name === undefined ? (
        <ReturnButton
          size="sm"
          variant="ghost"
          className="border border-dashed border-border text-muted"
          focused={opened}
          onPress={() => {
            setName('');
            setOpened(true);
          }}
        >
          <PlusIcon size={14} />
          {t.newGroup}
        </ReturnButton>
      ) : (
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            add();
          }}
          // Escape closes the field, not the dialog around it
          onKeyDownCapture={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            setName(undefined);
          }}
        >
          <TextField aria-label={t.newGroupName} value={name} onChange={setName} autoFocus>
            <Input variant="secondary" className="h-8 w-40 py-1 text-[13px]" placeholder={t.groupNameHint} maxLength={MAX_GROUP_NAME} />
          </TextField>
          <Button type="submit" size="sm" variant="outline">
            {t.create}
          </Button>
        </form>
      )}
    </div>
  );
}
