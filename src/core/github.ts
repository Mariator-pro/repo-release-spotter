// Asks GitHub for the newest releases of one repo.
import { kindOf } from './kinds.ts';
import type { Release, RepoError } from './types.ts';

export const GITHUB_API = 'https://api.github.com';
export const PAGE_SIZE = 30;

export type Answer =
  | { type: 'releases'; releases: Release[]; etag: string | null }
  | { type: 'unchanged' }
  | { type: 'limit'; until: number } // ms; GitHub takes no requests before
  | { type: 'badToken' }
  | { type: 'error'; error: RepoError; status?: number };

export interface GitHubOptions {
  api?: string;
  token?: string;
  timeout?: number; // ms
}

const MINUTE = 60_000;

// Until when to wait after an answer that names the limit; undefined if it is another refusal.
async function limitOf(res: Response): Promise<number | undefined> {
  if (res.status !== 403 && res.status !== 429) return undefined;
  const now = Date.now();
  const seconds = Number(res.headers.get('retry-after'));
  const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
  let until: number | undefined;
  if (seconds > 0) until = now + seconds * 1000;
  else if (res.headers.get('x-ratelimit-remaining') === '0' && reset > 0) until = reset + 1000;
  else if (res.status === 429 || /rate limit/i.test(await res.text().catch(() => ''))) until = now + MINUTE;
  if (until === undefined) return undefined;
  // a wrong clock here must not stop the checks for days; the limit starts anew every hour
  return Math.min(Math.max(until, now + 10_000), now + 65 * MINUTE);
}

interface GitHubRelease {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string | null;
  draft: boolean;
  prerelease: boolean;
}

const isWebLink = (s: unknown): s is string => typeof s === 'string' && /^https:\/\//i.test(s);

function toReleases(data: unknown): Release[] {
  if (!Array.isArray(data)) throw new Error('not a list');
  return (data as GitHubRelease[])
    .filter((r) => Number.isSafeInteger(r.id) && !r.draft && typeof r.published_at === 'string' && isWebLink(r.html_url))
    .map((r) => ({
      id: r.id,
      tag: String(r.tag_name),
      name: String(r.name ?? ''),
      notes: String(r.body ?? ''),
      url: r.html_url,
      at: r.published_at!,
      kind: kindOf({ tag: String(r.tag_name), name: String(r.name ?? ''), prerelease: r.prerelease }),
    }));
}

export async function fetchReleases(repo: { owner: string; name: string; etag: string | null }, o: GitHubOptions = {}, stop?: AbortSignal): Promise<Answer> {
  const timeout = AbortSignal.timeout(o.timeout ?? 20_000);
  try {
    const res = await fetch(`${o.api ?? GITHUB_API}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/releases?per_page=${PAGE_SIZE}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'repo-release-spotter',
        ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}),
        ...(repo.etag ? { 'If-None-Match': repo.etag } : {}),
      },
      signal: stop ? AbortSignal.any([timeout, stop]) : timeout,
    });
    if (res.status === 304) return { type: 'unchanged' };
    if (res.status === 401) return { type: 'badToken' };
    if (res.status === 404) return { type: 'error', error: 'notFound' };
    const until = await limitOf(res);
    if (until !== undefined) return { type: 'limit', until };
    if (!res.ok) return { type: 'error', error: 'github', status: res.status };
    return { type: 'releases', releases: toReleases(await res.json()), etag: res.headers.get('etag') };
  } catch (e) {
    // an answer that is no list of releases is GitHub's fault, the rest is the connection's
    const wrongAnswer = e instanceof SyntaxError || (e instanceof Error && e.message === 'not a list');
    return { type: 'error', error: wrongAnswer ? 'github' : 'network' };
  }
}
