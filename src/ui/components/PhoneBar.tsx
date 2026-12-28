import { Button, SearchField, ToggleButton } from '@heroui/react';
import { useState, type ReactNode } from 'react';
import { KINDS } from '../../core/kinds.ts';
import type { StateView } from '../../server/api.ts';
import { activeGroups, DEFAULT_LIST, inGroup, NO_GROUP, SORT_KEYS, startsDescending, type ListPrefs } from '../listView.ts';
import { usePrefs } from '../usePrefs.ts';
import { CheckIcon, SlidersIcon } from './icons.tsx';
import { Sheet } from './Sheet.tsx';

// Search, and one button for filter and order: what ListBar offers on wide screens, without columns and the list.
export function PhoneBar({ state, search, onSearch }: { state: StateView; search: string; onSearch: (text: string) => void }) {
  const { t, list, setList } = usePrefs();
  const [open, setOpen] = useState(false);
  const change = (c: Partial<ListPrefs>) => setList({ ...list, ...c });
  const groups = activeGroups(list, state.groups);
  const filters = groups.length + list.kinds.length + (list.errors ? 1 : 0);
  const changed = filters > 0 || list.sort !== DEFAULT_LIST.sort || list.descending !== DEFAULT_LIST.descending;
  const options = [...state.groups, ...(state.repos.some((r) => !r.groups.length) ? [{ id: NO_GROUP, name: t.noGroup }] : [])];
  const toggled = <T,>(all: T[], one: T, on: boolean) => (on ? [...all, one] : all.filter((x) => x !== one));
  return (
    <div className="flex items-center gap-2">
      <SearchField aria-label={t.search} value={search} onChange={onSearch} className="min-w-0 flex-1">
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder={t.search} className="min-w-0" />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      <Button isIconOnly variant="tertiary" className="relative" aria-label={`${t.filterAndSort}${filters ? `, ${t.filterCount(filters)}` : ''}`} onPress={() => setOpen(true)}>
        <SlidersIcon size={20} />
        {changed && <span className="absolute top-2 right-2 size-2 rounded-full bg-accent" />}
      </Button>
      {open && (
        <Sheet
          label={t.filterAndSort}
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="ghost" className="flex-1" isDisabled={!changed} onPress={() => setList({ ...DEFAULT_LIST, hidden: list.hidden })}>
                {t.reset}
              </Button>
              <Button className="flex-1" onPress={() => setOpen(false)}>
                {t.done}
              </Button>
            </>
          }
        >
          {options.length > 0 && (
            <Choices title={t.groups}>
              {options.map((g) => (
                <Option key={g.id} on={groups.includes(g.id)} onChange={(on) => change({ groups: toggled(groups, g.id, on) })}>
                  {g.name}
                  {state.repos.some((r) => r.isNew && inGroup(r, g.id)) && <span role="img" aria-label={t.hasNew} className="size-[7px] rounded-full bg-warning" />}
                </Option>
              ))}
            </Choices>
          )}
          <Choices title={t.latestKind}>
            {KINDS.map((k) => (
              <Option key={k} on={list.kinds.includes(k)} onChange={(on) => change({ kinds: KINDS.filter((x) => (x === k ? on : list.kinds.includes(x))) })}>
                {t.kind[k]}
              </Option>
            ))}
          </Choices>
          {(list.errors || state.repos.some((r) => r.error)) && (
            <Choices title={t.lastCheck}>
              <Option on={list.errors} onChange={(errors) => change({ errors })}>
                {t.failed}
              </Option>
            </Choices>
          )}
          <Choices title={t.sortBy}>
            {SORT_KEYS.map((k) => (
              <Option key={k} on={list.sort === k} onChange={() => list.sort !== k && change({ sort: k, descending: startsDescending(k) })}>
                {t.column[k]}
              </Option>
            ))}
          </Choices>
          <Choices title={t.order}>
            {[false, true].map((descending) => (
              <Option key={String(descending)} on={list.descending === descending} onChange={() => change({ descending })}>
                {t.orders[list.sort][descending ? 1 : 0]}
              </Option>
            ))}
          </Choices>
        </Sheet>
      )}
    </div>
  );
}

const Choices = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="flex flex-col gap-2">
    <span className="text-sm font-medium">{title}</span>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

const Option = ({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) => (
  <ToggleButton isSelected={on} onChange={onChange}>
    {on && <CheckIcon size={14} />}
    {children}
  </ToggleButton>
);
