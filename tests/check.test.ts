import { afterEach, describe, expect, it, vi } from 'vitest';
import { Checker, type Found } from '../src/core/checker.ts';
import { openDatabase } from '../src/core/database.ts';
import { fetchReleases, type Answer } from '../src/core/github.ts';
import { Store } from '../src/core/store.ts';
import type { Repo } from '../src/core/types.ts';
import { fakeGitHub, later, release, serve } from './helpers.ts';

const MIN = 60_000;
afterEach(() => void vi.useRealTimers());

function setUp(names: string[], ask: (repo: Repo) => Answer | Promise<Answer>) {
  const db = openDatabase(':memory:');
  const store = new Store(db);
  store.addRepos(names.map((name) => ({ owner: 'o', name, groups: [], kinds: null })));
  const asked: string[] = [];
  const reports: Found[][] = [];
  const checker = new Checker({
    store,
    ask: async (repo) => {
      asked.push(repo.name);
      return ask(repo);
    },
    onProgress: () => {},
    onChange: () => {},
    onFound: (f) => void reports.push(f),
  });
  later(async () => {
    await checker.close();
    db.close();
  });
  return { store, checker, asked, reports };
}
const one = (tag = 'v1', at = '2026-12-01T10:00:00Z'): Answer => ({ type: 'releases', releases: [release(tag, at)], etag: 'e' });

describe('the check', () => {
  it('asks for all repos one after the other, again after the interval', async () => {
    vi.useFakeTimers();
    const { checker, asked, store } = setUp(['a', 'b'], () => one());
    expect(checker.checkAll()).toBe(true);
    expect(checker.checkAll()).toBe(false);
    await checker.idle();
    expect(asked).toEqual(['a', 'b']);
    expect(store.lastCheck()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(59 * MIN);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(MIN);
    expect(asked).toHaveLength(4);
  });

  it('a shorter interval counts from the last check', async () => {
    vi.useFakeTimers();
    const { checker, asked, store } = setUp(['a'], () => one());
    store.setInterval(360);
    checker.checkAll();
    await checker.idle();
    await vi.advanceTimersByTimeAsync(120 * MIN);
    store.setInterval(60);
    checker.schedule();
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveLength(2);
  });

  it('pauses at the limit and goes on by itself with the rest', async () => {
    vi.useFakeTimers();
    let limited = true;
    const { checker, asked, store } = setUp(['a', 'b', 'c'], (r) => (r.name === 'b' && limited ? { type: 'limit', until: Date.now() + 20 * MIN } : one()));
    checker.checkAll();
    await checker.idle();
    expect(asked).toEqual(['a', 'b']);
    expect(checker.view()).toMatchObject({ running: false, done: 1, total: 3, pausedUntil: expect.any(String) });
    expect(store.repos().map((r) => r.error)).toEqual([null, null, null]);
    expect(checker.checkAll()).toBe(false);
    limited = false;
    await vi.advanceTimersByTimeAsync(20 * MIN);
    await checker.idle();
    expect(asked).toEqual(['a', 'b', 'b', 'c']);
    expect(checker.view()).toMatchObject({ done: 3, total: 3, pausedUntil: null });
  });

  it('stops at a refused token without blaming the repos, and recovers', async () => {
    let bad = true;
    const { checker, asked, store } = setUp(['a', 'b'], () => (bad ? { type: 'badToken' } : one()));
    checker.checkAll();
    await checker.idle();
    expect([asked, checker.view().badToken, store.repos()[0]!.error, store.lastCheck()]).toEqual([['a'], true, null, null]);
    bad = false;
    expect(checker.checkAll()).toBe(true);
    await checker.idle();
    expect([asked.length, checker.view().badToken]).toEqual([3, false]);
  });

  it('an error of one repo stays with it, its releases stay, the others go on', async () => {
    let gone = false;
    const { checker, store } = setUp(['a', 'b'], (r) => (gone && r.name === 'a' ? { type: 'error', error: 'notFound' } : one()));
    checker.checkAll();
    await checker.idle();
    gone = true;
    checker.checkAll();
    await checker.idle();
    const [a, b] = store.repos();
    expect([a!.error, b!.error, store.releases(a!.id).length]).toEqual(['notFound', null, 1]);
    gone = false;
    checker.checkAll();
    await checker.idle();
    expect(store.repos()[0]!.error).toBeNull();
  });

  it('reports what it found once, at the end', async () => {
    let tag = ['v1', '2026-12-01T10:00:00Z'] as [string, string];
    const { checker, reports } = setUp(['a', 'b'], () => one(...tag));
    checker.checkAll();
    await checker.idle();
    expect(reports).toEqual([]);
    tag = ['v2', '2026-12-02T10:00:00Z'];
    for (let i = 0; i < 2; i++) {
      checker.checkAll();
      await checker.idle();
    }
    expect(reports.map((r) => r.map((f) => `${f.repo.name} ${f.release.tag}`))).toEqual([['a v2', 'b v2']]);
  });

  it('a repo that cannot be saved holds up neither the others nor the report, also across a pause', async () => {
    vi.useFakeTimers();
    let tag = ['v1', '2026-12-01T10:00:00Z'] as [string, string];
    let limited = false;
    const { store, checker, asked, reports } = setUp(['a', 'b', 'c'], (r) => {
      if (limited && r.name === 'c') {
        limited = false;
        return { type: 'limit', until: Date.now() + 20 * MIN };
      }
      return one(...tag);
    });
    checker.checkAll();
    await checker.idle();
    const before = store.lastCheck();
    await vi.advanceTimersByTimeAsync(MIN);

    tag = ['v2', '2026-12-02T10:00:00Z'];
    limited = true;
    asked.length = 0;
    const save = store.saveReleases.bind(store);
    const broken = vi.spyOn(store, 'saveReleases').mockImplementation((id, ...rest) => {
      if (id === 2) throw new Error('disk I/O error');
      return save(id, ...rest);
    });
    checker.checkAll();
    await checker.idle();
    await vi.advanceTimersByTimeAsync(20 * MIN);
    await checker.idle();
    const names = () => reports.flat().map((f) => `${f.repo.name} ${f.release.tag}`);
    expect([asked, names(), checker.view().failed, store.lastCheck()]).toEqual([['a', 'b', 'c', 'c'], ['a v2', 'c v2'], true, before]);

    broken.mockRestore();
    checker.checkAll();
    await checker.idle();
    expect([names(), checker.view().failed]).toEqual([['a v2', 'c v2', 'b v2'], false]);
    expect(store.lastCheck()).not.toBe(before);
  });

  it('survives an unexpected failure and checks again after the interval', async () => {
    vi.useFakeTimers();
    let broken = true;
    const { checker, asked } = setUp(['a', 'b'], () => {
      if (broken) throw new Error('disk full');
      return one();
    });
    checker.checkAll();
    await checker.idle();
    expect([checker.view().running, checker.view().failed, asked]).toEqual([false, true, ['a', 'b']]);
    broken = false;
    await vi.advanceTimersByTimeAsync(60 * MIN);
    await checker.idle();
    expect([checker.view().failed, asked]).toEqual([false, ['a', 'b', 'a', 'b']]);
  });

  it('new repos join a running check', async () => {
    let go = () => {};
    const { checker, asked, store } = setUp(['a'], (r) => (r.name === 'a' ? new Promise<Answer>((ok) => (go = () => ok(one()))) : one()));
    checker.checkAll();
    checker.check(store.addRepos([{ owner: 'o', name: 'b', groups: [], kinds: null }]));
    await vi.waitFor(() => expect(asked).toEqual(['a']));
    go();
    await checker.idle();
    expect(asked).toEqual(['a', 'b']);
    expect(checker.view()).toMatchObject({ done: 2, total: 2 });
  });

  it('a repo removed meanwhile is skipped', async () => {
    const { checker, asked, store } = setUp(['a', 'b'], (r) => {
      if (r.name === 'a') store.removeRepo(2);
      return one();
    });
    checker.checkAll();
    await checker.idle();
    expect([asked, store.repos().length]).toEqual([['a'], 1]);
  });
});

describe('asking GitHub', () => {
  const repo = { owner: 'a', name: 'b', etag: null as string | null };

  it('reads releases, leaves drafts out, sends token and ETag', async () => {
    const github = await fakeGitHub();
    github.repos['a/b'] = [
      { tag: 'v2-rc1', at: '2026-12-02T10:00:00Z', prerelease: true },
      { tag: 'draft', at: '2026-12-02T10:00:00Z', draft: true },
      { tag: 'v1', at: '2026-12-01T10:00:00Z' },
    ];
    const first = await fetchReleases(repo, { api: github.url, token: 'secret' });
    expect(first).toMatchObject({ type: 'releases', releases: [{ tag: 'v2-rc1', kind: 'prerelease' }, { tag: 'v1', kind: 'stable', notes: 'Notes of v1' }] });
    const etag = first.type === 'releases' ? first.etag : null;
    expect(await fetchReleases({ ...repo, etag }, { api: github.url })).toEqual({ type: 'unchanged' });
    expect(github.asked.map((a) => a.auth)).toEqual(['Bearer secret', undefined]);
  });

  it('tells limit, bad token and errors apart', async () => {
    let status = 0;
    let headers: Record<string, string> = {};
    let body = '{}';
    const api = await serve((_req, res) => void res.writeHead(status, headers).end(body));
    const answer = (s: number, h: Record<string, string> = {}, b = '{}') => {
      [status, headers, body] = [s, h, b];
      return fetchReleases(repo, { api });
    };
    const reset = Math.floor(Date.now() / 1000) + 600;
    expect(await answer(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) })).toEqual({ type: 'limit', until: reset * 1000 + 1000 });
    expect(await answer(429, { 'retry-after': '120' })).toMatchObject({ type: 'limit' });
    expect(await answer(403, {}, '{"message":"You have exceeded a secondary rate limit"}')).toMatchObject({ type: 'limit' });
    // a clock that is off never stops the checks for days
    const far = await answer(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '9999999999' });
    expect(far.type === 'limit' && far.until < Date.now() + 66 * MIN).toBe(true);
    expect(await answer(403, { 'x-ratelimit-remaining': '9' }, '{"message":"Blocked"}')).toEqual({ type: 'error', error: 'github', status: 403 });
    expect(await answer(401)).toEqual({ type: 'badToken' });
    expect(await answer(404)).toEqual({ type: 'error', error: 'notFound' });
    expect(await answer(500)).toEqual({ type: 'error', error: 'github', status: 500 });
    expect(await answer(200, {}, 'not json')).toEqual({ type: 'error', error: 'github' });
    expect(await answer(200, {}, '{"no":"list"}')).toEqual({ type: 'error', error: 'github' });
    expect(await fetchReleases(repo, { api: 'http://127.0.0.1:9' })).toEqual({ type: 'error', error: 'network' });
  });
});
