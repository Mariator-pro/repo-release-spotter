// Filter, order and columns of the start page: which repos show, and in which order.
import type { Group, Kind, RepoView } from '../server/api.ts';
import { KINDS, toKinds } from '../core/kinds.ts';

export const SORT_KEYS = ['status', 'name', 'date', 'kind', 'groups'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export const OPTIONAL_COLUMNS = ['status', 'date', 'kind', 'groups'] as const;
export type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number];

export const NO_GROUP = 0; // stands for repos without a group

export interface ListPrefs {
  groups: number[];
  kinds: Kind[];
  errors: boolean;
  sort: SortKey;
  descending: boolean;
  hidden: OptionalColumn[];
}

// New repos and new dates come first, names and kinds start at the beginning.
export const startsDescending = (key: SortKey) => key === 'status' || key === 'date';

export const DEFAULT_LIST: ListPrefs = { groups: [], kinds: [], errors: false, sort: 'status', descending: true, hidden: [] };

// What the browser kept, with anything unknown replaced by the default.
export function toListPrefs(v: unknown): ListPrefs {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const sort = SORT_KEYS.find((k) => k === o.sort) ?? DEFAULT_LIST.sort;
  return {
    groups: Array.isArray(o.groups) ? o.groups.filter((g): g is number => Number.isInteger(g)) : [],
    kinds: toKinds(o.kinds),
    errors: o.errors === true,
    sort,
    descending: typeof o.descending === 'boolean' ? o.descending : startsDescending(sort),
    hidden: OPTIONAL_COLUMNS.filter((c) => Array.isArray(o.hidden) && o.hidden.includes(c)),
  };
}

// The chosen groups that still exist.
export const activeGroups = (p: ListPrefs, groups: Group[]) => p.groups.filter((g) => g === NO_GROUP || groups.some((x) => x.id === g));

export const inGroup = (r: RepoView, group: number) => (group === NO_GROUP ? !r.groups.length : r.groups.includes(group));

// The names of a repo's groups; `names` holds those of all groups.
export const groupNames = (r: RepoView, names: Map<number, string>) => [...names].filter(([id]) => r.groups.includes(id)).map(([, name]) => name);

const matches = (r: RepoView, search: string) => `${r.owner}/${r.name}`.toLowerCase().includes(search.trim().toLowerCase().replace(/\s*\/\s*/, '/'));

const kindIndex = (r: RepoView) => (r.latest ? KINDS.indexOf(r.latest.kind) : KINDS.length);
const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
const byDate = (a: RepoView, b: RepoView) => compare(a.latest?.at ?? '', b.latest?.at ?? '');

export function listRepos(repos: RepoView[], groups: Group[], p: ListPrefs, o: { search: string; onlyNew: boolean }): RepoView[] {
  const chosen = activeGroups(p, groups);
  const names = new Map(groups.map((g) => [g.id, g.name]));
  const text = (r: RepoView) =>
    r.groups
      .map((id) => names.get(id) ?? '')
      .sort((a, b) => a.localeCompare(b))
      .join(', ');
  const d = p.descending ? -1 : 1;
  const order: Record<SortKey, (a: RepoView, b: RepoView) => number> = {
    status: (a, b) => d * compare(Number(a.isNew), Number(b.isNew)) || byDate(b, a),
    date: (a, b) => d * byDate(a, b),
    name: (a, b) => d * (a.name.localeCompare(b.name, undefined, { numeric: true }) || a.owner.localeCompare(b.owner)),
    kind: (a, b) => d * compare(kindIndex(a), kindIndex(b)) || byDate(b, a),
    // without a group always at the end
    groups: (a, b) => compare(Number(!a.groups.length), Number(!b.groups.length)) || d * text(a).localeCompare(text(b)) || byDate(b, a),
  };
  return repos
    .filter((r) => !o.onlyNew || r.isNew)
    .filter((r) => !chosen.length || chosen.some((g) => inGroup(r, g)))
    .filter((r) => !p.kinds.length || (r.latest !== null && p.kinds.includes(r.latest.kind)))
    .filter((r) => !p.errors || r.error !== null)
    .filter((r) => matches(r, o.search))
    .sort(order[p.sort]);
}
