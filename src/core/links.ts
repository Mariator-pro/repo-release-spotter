// GitHub links and the JSON file with a list of repos. Runs in the page (preview) and on the server.
import { toKinds, type Kind } from './kinds.ts';

export interface RepoEntry {
  owner: string;
  name: string;
  groups: string[];
  kinds: Kind[] | null; // null: like all repos
}

export const MAX_GROUP_NAME = 50;

// A group name as it is stored: trimmed, single spaces; empty if it can't be used.
export function groupName(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length <= MAX_GROUP_NAME ? s : '';
}

// Two names that differ only in upper and lower case are the same group.
export const groupKey = (name: string) => name.normalize('NFC').toLowerCase();

const LINK = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-z\d](?:[a-z\d-]{0,38}))\/([\w.-]{1,100})(?:[/?#].*)?$/i;

// "https://github.com/owner/repo", also without https://, with .git or a longer path behind it.
export function parseLink(link: unknown): { owner: string; name: string } | undefined {
  if (typeof link !== 'string') return undefined;
  const m = LINK.exec(link.trim());
  const name = m?.[2]!.replace(/\.git$/i, '');
  if (!m || !name || name === '.' || name === '..') return undefined;
  return { owner: m[1]!, name };
}

export const repoKey = (r: { owner: string; name: string }) => `${r.owner}/${r.name}`.toLowerCase();
export const repoUrl = (r: { owner: string; name: string }) => `https://github.com/${r.owner}/${r.name}`;

// One entry of the file: a link, or an object with "url", "groups" and "kinds". `text` is what to show when it is no repo.
export function parseEntry(v: unknown): { entry?: RepoEntry; text: string } {
  const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : { url: v };
  const link = parseLink(o.url);
  if (!link) return { text: typeof o.url === 'string' ? o.url.slice(0, 200) : '' };
  const names = new Map<string, string>();
  for (const g of Array.isArray(o.groups) ? o.groups : []) {
    const name = groupName(g);
    if (name && !names.has(groupKey(name))) names.set(groupKey(name), name);
  }
  const kinds = toKinds(o.kinds);
  return { entry: { ...link, groups: [...names.values()], kinds: kinds.length ? kinds : null }, text: o.url as string };
}

// The entries of a file; undefined if it is no list.
export function parseFile(text: string): unknown[] | undefined {
  try {
    const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    return Array.isArray(data) ? data : undefined;
  } catch {
    return undefined;
  }
}

// The list in the format of the import.
export const toFile = (repos: RepoEntry[]) =>
  repos.map((r) => ({ url: repoUrl(r), ...(r.groups.length ? { groups: r.groups } : {}), ...(r.kinds ? { kinds: r.kinds } : {}) }));
