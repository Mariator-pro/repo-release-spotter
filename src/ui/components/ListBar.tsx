import { Button, Chip, Dropdown, Header, Label, SearchField, ToggleButton, ToggleButtonGroup } from '@heroui/react';
import { KINDS } from '../../core/kinds.ts';
import type { StateView } from '../../server/api.ts';
import { activeGroups, DEFAULT_LIST, inGroup, NO_GROUP, OPTIONAL_COLUMNS, SORT_KEYS, startsDescending, type ListPrefs, type SortKey } from '../listView.ts';
import { usePrefs, type Look } from '../usePrefs.ts';
import { ColumnsIcon, ListIcon, SlidersIcon, SortIcon, TilesIcon } from './icons.tsx';

type Keys = 'all' | Set<string | number>;
const chosen = (keys: Keys): string[] => (keys === 'all' ? [] : [...keys].map(String));

// Filter, order, columns, search and the switch between tiles and list, above the repos.
// Without room for the list there are only tiles, and nothing to switch.
export function ListBar({ state, listFits, search, onSearch }: { state: StateView; listFits: boolean; search: string; onSearch: (text: string) => void }) {
  const { t, list, setList, look: chosenLook, setLook } = usePrefs();
  const look = listFits ? chosenLook : 'tiles';
  const change = (c: Partial<ListPrefs>) => setList({ ...list, ...c });
  const groups = activeGroups(list, state.groups);
  const filters = groups.length + list.kinds.length + (list.errors ? 1 : 0);
  const sorted = list.sort !== DEFAULT_LIST.sort || list.descending !== DEFAULT_LIST.descending;
  const options = [...state.groups, ...(state.repos.some((r) => !r.groups.length) ? [{ id: NO_GROUP, name: t.noGroup }] : [])];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dropdown>
        <Button variant="tertiary">
          <SlidersIcon size={16} />
          {t.filter}
          {filters > 0 && (
            <Chip size="sm" variant="soft" color="accent" aria-label={t.filterCount(filters)}>
              {filters}
            </Chip>
          )}
        </Button>
        <Dropdown.Popover className="field-list" placement="bottom start">
          <Dropdown.Menu aria-label={t.filter}>
            <Dropdown.Section selectionMode="multiple" selectedKeys={groups.map(String)} onSelectionChange={(k) => change({ groups: chosen(k as Keys).map(Number) })}>
              <Header>{t.groups}</Header>
              {options.map((g) => {
                const news = state.repos.some((r) => r.isNew && inGroup(r, g.id));
                return (
                  <Dropdown.Item key={g.id} id={String(g.id)} textValue={g.name}>
                    <Label>{g.name}</Label>
                    {news && <span role="img" aria-label={t.hasNew} title={t.hasNew} className="size-[7px] rounded-full bg-warning" />}
                    <Dropdown.ItemIndicator />
                  </Dropdown.Item>
                );
              })}
            </Dropdown.Section>
            <Dropdown.Section selectionMode="multiple" selectedKeys={list.kinds} onSelectionChange={(k) => change({ kinds: KINDS.filter((x) => chosen(k as Keys).includes(x)) })}>
              <Header>{t.latestKind}</Header>
              {KINDS.map((k) => (
                <Dropdown.Item key={k} id={k} textValue={t.kind[k]}>
                  <Label>{t.kind[k]}</Label>
                  <Dropdown.ItemIndicator />
                </Dropdown.Item>
              ))}
            </Dropdown.Section>
            {(list.errors || state.repos.some((r) => r.error)) && (
              <Dropdown.Section selectionMode="multiple" selectedKeys={list.errors ? ['errors'] : []} onSelectionChange={(k) => change({ errors: chosen(k as Keys).includes('errors') })}>
                <Header>{t.lastCheck}</Header>
                <Dropdown.Item id="errors" textValue={t.failed}>
                  <Label>{t.failed}</Label>
                  <Dropdown.ItemIndicator />
                </Dropdown.Item>
              </Dropdown.Section>
            )}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
      <Dropdown>
        <Button variant="tertiary">
          <SortIcon size={16} />
          {t.sort}
        </Button>
        <Dropdown.Popover className="field-list" placement="bottom start">
          <Dropdown.Menu aria-label={t.sort}>
            <Dropdown.Section
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[list.sort]}
              onSelectionChange={(k) => {
                const sort = chosen(k as Keys)[0] as SortKey | undefined;
                if (sort && sort !== list.sort) change({ sort, descending: startsDescending(sort) });
              }}
            >
              <Header>{t.sortBy}</Header>
              {SORT_KEYS.map((k) => (
                <Dropdown.Item key={k} id={k} textValue={t.column[k]}>
                  <Label>{t.column[k]}</Label>
                  <Dropdown.ItemIndicator />
                </Dropdown.Item>
              ))}
            </Dropdown.Section>
            <Dropdown.Section
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[list.descending ? 'descending' : 'ascending']}
              onSelectionChange={(k) => change({ descending: chosen(k as Keys)[0] === 'descending' })}
            >
              <Header>{t.order}</Header>
              {(['ascending', 'descending'] as const).map((k, i) => (
                <Dropdown.Item key={k} id={k} textValue={t.orders[list.sort][i]!}>
                  <Label>{t.orders[list.sort][i]}</Label>
                  <Dropdown.ItemIndicator />
                </Dropdown.Item>
              ))}
            </Dropdown.Section>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
      {look === 'list' && (
        <Dropdown>
          <Button variant="tertiary">
            <ColumnsIcon size={16} />
            {t.columns}
          </Button>
          <Dropdown.Popover className="field-list" placement="bottom start">
            <Dropdown.Menu
              aria-label={t.columns}
              selectionMode="multiple"
              selectedKeys={OPTIONAL_COLUMNS.filter((c) => !list.hidden.includes(c))}
              onSelectionChange={(k) => change({ hidden: OPTIONAL_COLUMNS.filter((c) => !chosen(k as Keys).includes(c)) })}
            >
              {OPTIONAL_COLUMNS.map((c) => (
                <Dropdown.Item key={c} id={c} textValue={t.column[c]}>
                  <Label>{t.column[c]}</Label>
                  <Dropdown.ItemIndicator />
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
      )}
      {(filters > 0 || sorted || (look === 'list' && list.hidden.length > 0)) && (
        <Button variant="ghost" onPress={() => setList(DEFAULT_LIST)}>
          {t.reset}
        </Button>
      )}
      <div className={`ml-auto flex min-w-0 items-center gap-2.5 ${listFits ? 'flex-[0_1_300px]' : 'flex-[1_1_220px]'}`}>
        <SearchField aria-label={t.search} value={search} onChange={onSearch} className="min-w-0 flex-1">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder={t.search} className="min-w-0" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        {listFits && (
          <ToggleButtonGroup
            aria-label={t.view}
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={new Set([look])}
            onSelectionChange={(k) => {
              const v = [...k][0];
              if (v) setLook(String(v) as Look);
            }}
          >
            <ToggleButton id="tiles" isIconOnly aria-label={t.tiles}>
              <TilesIcon size={16} />
            </ToggleButton>
            <ToggleButton id="list" isIconOnly aria-label={t.list}>
              <ListIcon size={16} />
            </ToggleButton>
          </ToggleButtonGroup>
        )}
      </div>
    </div>
  );
}
