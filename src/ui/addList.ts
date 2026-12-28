// The preview when repos are added: every line and every entry of the file once, new, on the list or no repo.
import { groupKey, parseEntry, repoKey, type RepoEntry } from '../core/links.ts';

export type AddItem = { key: string; type: 'bad'; text: string } | { key: string; type: 'existing'; entry: RepoEntry } | { key: string; type: 'new'; entry: RepoEntry };

export function addItems(links: string, file: unknown[], o: { onList: Set<string>; groups: string[]; chosen: Map<string, string[]> }): AddItem[] {
  const known = new Map(o.groups.map((g) => [groupKey(g), g]));
  const items = new Map<string, AddItem>();
  const lines = links.split('\n').map((l) => l.trim());
  for (const v of [...lines.filter(Boolean), ...file]) {
    const { entry, text } = parseEntry(v);
    const key = entry ? repoKey(entry) : `bad ${text.toLowerCase()}`;
    if (items.has(key)) continue;
    if (!entry) items.set(key, { key, type: 'bad', text });
    else if (o.onList.has(key)) items.set(key, { key, type: 'existing', entry });
    else items.set(key, { key, type: 'new', entry: { ...entry, groups: o.chosen.get(key) ?? entry.groups.map((g) => known.get(groupKey(g)) ?? g) } });
  }
  return [...items.values()];
}
