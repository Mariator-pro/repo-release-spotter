import { mkdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { newerVersion } from '../src/core/appupdate.ts';
import { foundText, ntfyAddress } from '../src/core/ntfy.ts';
import type { StateView } from '../src/server/api.ts';
import { App } from '../src/server/app.ts';
import { ROUTES } from '../src/server/routes.ts';
import { startServer } from '../src/server/server.ts';
import { openDatabase } from '../src/core/database.ts';
import { fakeGitHub, fakeNtfy, later, PASSWORD, release, runApp, serve, tempDir } from './helpers.ts';

const link = (name: string) => `https://github.com/${name}`;

async function keysOf(app: Awaited<ReturnType<typeof runApp>>) {
  await app.logIn();
  const read = (await app.ask('POST', '/api/keys', { name: 'read' })).data.key as string;
  const write = (await app.ask('POST', '/api/keys', { name: 'write', write: true })).data.key as string;
  return { read: { Authorization: `Bearer ${read}` }, write: { Authorization: `Bearer ${write}` } };
}

describe('access', () => {
  it('without login there is no data, on no route', async () => {
    const app = await runApp();
    for (const r of [...ROUTES.filter((x) => x.right !== 'public'), { method: 'GET', path: '/api/state' }, { method: 'GET', path: '/api/events' }, { method: 'GET', path: '/api/licenses' }, { method: 'GET', path: '/api/nothing' }]) {
      const { status, data } = await app.ask(r.method, r.path.replace(':id', '1'), r.method === 'GET' ? undefined : {});
      expect([r.method, r.path, status, data.code]).toEqual([r.method, r.path, 401, 'notLoggedIn']);
    }
    expect((await app.ask('GET', '/api/health')).data).toEqual({ ok: true });
  });

  it('every route has a right', () => {
    expect(ROUTES.filter((r) => !r.right)).toEqual([]);
  });

  it('a key with "read" can only read, one with "read and write" not manage keys, password or notifications', async () => {
    const app = await runApp();
    const { read, write } = await keysOf(app);
    app.forget();
    for (const r of ROUTES) {
      if (r.right === 'public') continue;
      const path = r.path.replace(':id', '99');
      const body = r.method === 'GET' ? undefined : {};
      const withRead = await app.ask(r.method, path, body, read);
      expect([r.path, withRead.status === 403], r.path).toEqual([r.path, r.right !== 'read']);
      const withWrite = await app.ask(r.method, path, body, write);
      expect([r.path, withWrite.status === 403], r.path).toEqual([r.path, r.right === 'login']);
    }
    expect((await app.ask('GET', '/api/state', undefined, read)).data.login).toBeNull();
    expect((await app.ask('GET', '/api/summary', undefined, { Authorization: 'Bearer rrs_wrong' })).status).toBe(401);
    expect((await app.ask('GET', `/api/summary?key=${read.Authorization.slice(7)}`)).status).toBe(401);
  });

  it('a wrong key does not fall back to the login', async () => {
    const app = await runApp();
    await app.logIn();
    expect((await app.ask('GET', '/api/state', undefined, { Authorization: 'Bearer x' })).status).toBe(401);
  });

  it('a deleted key is refused', async () => {
    const app = await runApp();
    const { read, write } = await keysOf(app);
    const [first] = (await app.ask('GET', '/api/keys')).data;
    await app.ask('DELETE', `/api/keys/${first.id}`);
    expect((await app.ask('GET', '/api/summary', undefined, read)).status).toBe(401);
    expect((await app.ask('GET', '/api/summary', undefined, write)).status).toBe(200);
    await app.ask('DELETE', '/api/keys');
    expect((await app.ask('GET', '/api/summary', undefined, write)).status).toBe(401);
  });

  it('a route without a right stays closed', async () => {
    const app = new App({ db: openDatabase(':memory:') });
    const server = await startServer({ app, port: 0, host: '127.0.0.1', routes: [{ method: 'GET', path: '/api/forgotten', run: () => 'secret' }] });
    later(server.close);
    expect((await fetch(`http://127.0.0.1:${server.port}/api/forgotten`)).status).toBe(403);
  });

  it('changes only from the own page', async () => {
    const app = await runApp();
    await app.logIn();
    const post = (headers: Record<string, string>) => app.ask('POST', '/api/check', {}, headers).then((r) => r.status);
    expect(await post({ 'Sec-Fetch-Site': 'same-site' })).toBe(403);
    expect(await post({ 'Sec-Fetch-Site': 'cross-site' })).toBe(403);
    expect((await app.ask('POST', '/api/login', {}, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    // without Sec-Fetch-Site the origin decides
    const raw = (headers: Record<string, string>) =>
      new Promise<number>((ok) => {
        const r = request(`${app.base}/api/check`, { method: 'POST', headers: { Cookie: app.cookie(), ...headers } }, (res) => {
          res.resume();
          ok(res.statusCode!);
        });
        r.end();
      });
    expect([await raw({}), await raw({ Origin: 'https://other.example' }), await raw({ Origin: 'null' }), await raw({ Origin: app.base })]).toEqual([403, 403, 403, 200]);
  });
});

describe('login', () => {
  it('sets a safe cookie, logging out ends it on the server too', async () => {
    const app = await runApp();
    const { headers } = await app.logIn();
    expect(headers.get('set-cookie')).toMatch(/^__Host-spotter=[\w-]{43}; Path=\/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict$/);
    const old = app.cookie();
    expect((await app.ask('GET', '/api/state')).data.login.user).toBe('admin');
    await app.ask('POST', '/api/logout', {});
    expect((await app.ask('GET', '/api/state', undefined, { Cookie: old })).status).toBe(401);
  });

  it('does not tell what was wrong, then names the end of the lock', async () => {
    const app = await runApp();
    const a = await app.logIn('wrong password here');
    const b = await app.logIn(PASSWORD, 'nobody');
    expect([a.status, a.data]).toEqual([b.status, b.data]);
    for (let i = 0; i < 2; i++) await app.logIn('wrong');
    const locked = await app.logIn('wrong');
    expect([locked.status, locked.data.code]).toEqual([429, 'locked']);
    expect(Date.parse(locked.data.until) - Date.now()).toBeGreaterThan(14 * 60_000);
  });

  it('a changed password logs out and is the only one that counts', async () => {
    const app = await runApp();
    await app.logIn();
    expect((await app.ask('POST', '/api/password', { current: PASSWORD, next: 'the next long password' })).status).toBe(200);
    expect((await app.ask('GET', '/api/state')).status).toBe(401);
    expect((await app.logIn()).status).toBe(401);
    expect((await app.logIn('the next long password')).status).toBe(200);
  });
});

describe('repos over the API', () => {
  it('adds, checks at once, shows, changes, exports and removes', async () => {
    const github = await fakeGitHub();
    github.repos['a/b'] = [
      { tag: 'v2-rc', at: '2026-12-02T10:00:00Z', prerelease: true },
      { tag: 'v1', at: '2026-12-01T10:00:00Z', body: `<!-- hidden -->\nHello ${'x'.repeat(9000)}` },
    ];
    github.repos['a/none'] = [];
    github.repos['a/pre'] = [{ tag: 'v1-rc', at: '2026-12-01T10:00:00Z', prerelease: true }];
    const app = await runApp({ githubApi: github.url });
    await app.logIn();
    const added = await app.ask('POST', '/api/repos', { repos: [{ url: link('a/b'), groups: ['X'] }, link('A/B'), link('a/none'), link('a/pre'), link('a/gone'), 'nonsense'] });
    expect(added.data).toEqual({ added: 4, existing: 0, invalid: 1 });
    await app.app.checker.idle();
    let state = (await app.ask('GET', '/api/state')).data as StateView;
    expect(state.repos.map((r) => [r.name, r.latest?.tag ?? r.empty, r.error?.reason ?? null, r.isNew])).toEqual([
      ['b', 'v1', null, false],
      ['none', 'noReleases', null, false],
      ['pre', 'noMatch', null, false],
      ['gone', 'unchecked', 'notFound', false],
    ]);
    expect(state.repos[0]!.latest!.excerpt).toMatch(/^Hello x+$/);
    expect(state.repos[0]!.latest!.excerpt).toHaveLength(1200);

    const id = state.repos[0]!.id;
    await app.ask('PATCH', `/api/repos/${id}`, { groups: ['x', 'New'], kinds: ['stable', 'prerelease'] });
    const releases = (await app.ask('GET', `/api/repos/${id}/releases`)).data;
    expect(releases.map((r: { tag: string; isNew: boolean }) => [r.tag, r.isNew])).toEqual([['v2-rc', false], ['v1', false]]);
    expect((await app.ask('GET', '/api/export')).data[0]).toEqual({ url: link('a/b'), groups: ['New', 'X'], kinds: ['stable', 'prerelease'] });

    github.repos['a/b'].unshift({ tag: 'v2', at: '2026-12-03T10:00:00Z' });
    await app.ask('POST', '/api/check', {});
    await app.app.checker.idle();
    expect((await app.ask('GET', '/api/summary')).data).toEqual({ monitoring: 4, updates: 1 });
    const undo = (await app.ask('POST', '/api/seen', {})).data;
    expect((await app.ask('GET', '/api/summary')).data.updates).toBe(0);
    expect((await app.ask('POST', '/api/seen/undo', { repos: undo })).status).toBe(200);
    expect((await app.ask('GET', '/api/summary')).data.updates).toBe(1);
    expect((await app.ask('POST', '/api/seen/undo', { repos: [{ id, seenUntil: 'yesterday' }] })).status).toBe(400);

    await app.ask('DELETE', `/api/repos/${id}`);
    state = (await app.ask('GET', '/api/state')).data as StateView;
    expect([state.repos.length, state.groups.length]).toEqual([3, 2]);
    expect((await app.ask('GET', `/api/repos/${id}/releases`)).status).toBe(404);
  });

  it('refuses nonsense', async () => {
    const app = await runApp();
    await app.logIn();
    expect((await app.ask('POST', '/api/repos', { repos: 'x' })).status).toBe(400);
    expect((await app.ask('POST', '/api/seen', { repos: ['1'] })).status).toBe(400);
    expect((await app.ask('PATCH', '/api/settings', { interval: 5 })).status).toBe(400);
    expect((await app.ask('PATCH', '/api/settings', { kinds: [] })).data.code).toBe('noKind');
    expect((await app.ask('POST', '/api/repos', [1])).status).toBe(400);
    expect((await app.ask('DELETE', '/api/repos/0')).status).toBe(404);
    expect((await app.ask('POST', '/api/repos', { repos: ['x'.repeat(1024 * 1024)] })).status).toBe(413);
  });

  it('checks after every start and keeps everything', async () => {
    const github = await fakeGitHub();
    github.repos['a/b'] = [{ tag: 'v1', at: '2026-12-01T10:00:00Z' }];
    const dataDir = tempDir();
    const first = await runApp({ githubApi: github.url, dataDir });
    await first.logIn();
    await first.ask('POST', '/api/repos', { repos: [link('a/b')] });
    await first.app.checker.idle();
    await first.close();
    const second = await runApp({ githubApi: github.url, dataDir });
    await second.app.checker.idle();
    expect(github.asked.map((a) => a.etag !== undefined)).toEqual([false, true]);
    expect(second.app.store.entries()).toHaveLength(1);
  });
});

describe('the live connection', () => {
  async function listen(app: Awaited<ReturnType<typeof runApp>>, headers: Record<string, string> = {}) {
    const res = await fetch(`${app.base}/api/events`, { headers: { Cookie: app.cookie(), ...headers } });
    const seen = { text: '', ended: false };
    void (async () => {
      const decoder = new TextDecoder();
      for await (const c of res.body!) seen.text += decoder.decode(c as Uint8Array, { stream: true });
    })().then(
      () => (seen.ended = true),
      () => (seen.ended = true),
    );
    return seen;
  }

  it('sends the state at once and with every change', async () => {
    const app = await runApp();
    await app.logIn();
    const seen = await listen(app);
    await vi.waitFor(() => expect(seen.text).toContain('event: state'));
    await app.ask('POST', '/api/groups', { name: 'Garden' });
    await vi.waitFor(() => expect(seen.text).toContain('Garden'));
  });

  it('ends with the login and with the key', async () => {
    const app = await runApp();
    const { read } = await keysOf(app);
    const byLogin = await listen(app);
    const byKey = await listen(app, { Cookie: '', ...read });
    await app.ask('DELETE', '/api/keys');
    await vi.waitFor(() => expect(byKey.ended).toBe(true));
    expect(byLogin.ended).toBe(false);
    await app.ask('POST', '/api/logout', {});
    await vi.waitFor(() => expect(byLogin.ended).toBe(true));
  });
});

describe('notifications', () => {
  it('one message per check, never twice, none for undone "seen"', async () => {
    const [github, ntfy] = [await fakeGitHub(), await fakeNtfy()];
    const v1 = { tag: 'v1', at: '2026-12-01T10:00:00Z' };
    for (const r of ['a/one', 'a/two', 'a/three']) github.repos[r] = [v1];
    const app = await runApp({ githubApi: github.url, ntfyToken: 'tk' });
    await app.logIn();
    await app.ask('POST', '/api/repos', { repos: Object.keys(github.repos).map(link) });
    await app.app.checker.idle();
    expect((await app.ask('PATCH', '/api/notifications', { on: true, url: `${ntfy.url}/topic`, lang: 'de' }, { Origin: 'https://spotter.example' })).status).toBe(200);
    for (const r of ['a/one', 'a/two']) github.repos[r]!.unshift({ tag: 'v2', at: '2026-12-02T10:00:00Z' });
    const check = async () => {
      await app.ask('POST', '/api/check', {});
      await app.app.checker.idle();
    };
    await check();
    await check();
    const undo = (await app.ask('POST', '/api/seen', {})).data;
    await app.ask('POST', '/api/seen/undo', { repos: undo });
    await check();
    expect(ntfy.messages).toEqual([{ path: '/topic', text: '2 Repos mit neuen Releases: one v2, two v2', title: 'Repo Release Spotter', click: 'https://spotter.example', auth: 'Bearer tk' }]);
  });

  it('a refused message shows in the state, the repos stay new', async () => {
    const [github, ntfy] = [await fakeGitHub(), await fakeNtfy()];
    github.repos['a/b'] = [{ tag: 'v1', at: '2026-12-01T10:00:00Z' }];
    const app = await runApp({ githubApi: github.url });
    await app.logIn();
    await app.ask('POST', '/api/repos', { repos: [link('a/b')] });
    await app.app.checker.idle();
    await app.ask('PATCH', '/api/notifications', { on: true, url: `${ntfy.url}/t` });
    ntfy.status = 403;
    github.repos['a/b'].unshift({ tag: 'v2', at: '2026-12-02T10:00:00Z' });
    await app.ask('POST', '/api/check', {});
    await app.app.checker.idle();
    const state = (await app.ask('GET', '/api/state')).data as StateView;
    expect(state.login!.notify.error).toMatchObject({ reason: 'rejected', status: 403 });
    expect(state.repos[0]!.isNew).toBe(true);
    // a redirect is not followed
    ntfy.status = 302;
    const test = await app.ask('POST', '/api/notifications/test', {});
    expect([test.status, test.data.reason, ntfy.messages.length]).toEqual([502, 'rejected', 2]);
    ntfy.status = 200;
    expect((await app.ask('POST', '/api/notifications/test', {})).status).toBe(200);
    expect(((await app.ask('GET', '/api/state')).data as StateView).login!.notify.error).toBeNull();
  });

  it('checks the address', async () => {
    const app = await runApp();
    await app.logIn();
    const wrong = await app.ask('PATCH', '/api/notifications', { url: 'https://ntfy.example.com' });
    expect([wrong.status, wrong.data.code]).toEqual([400, 'ntfyTopic']);
    expect(((await app.ask('GET', '/api/state')).data as StateView).login!.notify.url).toBe('');
    expect(ntfyAddress(' https://ntfy.example.com/releases/ ')).toBe('https://ntfy.example.com/releases');
    for (const bad of ['', 'ntfy.example.com/x', 'ftp://a/b', 'https://u:p@a.de/b', 'https://a.de/b/c', 'https://a.de/b?auth=x']) expect(() => ntfyAddress(bad), bad).toThrow('Not an address');
  });

  it('names at most 20 repos', () => {
    const found = Array.from({ length: 23 }, (_, i) => ({ repo: { owner: 'a', name: `r${i}` }, release: release('v1', '2026-12-01T10:00:00Z') }));
    expect(foundText(found, 'en')).toMatch(/^23 repos with new releases: r0 v1, .*r19 v1, 3 more$/);
    expect(foundText(found.slice(0, 1), 'de')).toBe('1 Repo mit neuem Release: r0 v1');
  });
});

describe('the page', () => {
  it('comes with security headers, zipped, and nothing outside its folder', async () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'ui', 'assets'), { recursive: true });
    writeFileSync(join(dir, 'ui', 'index.html'), `<!doctype html>${'x'.repeat(500)}`);
    writeFileSync(join(dir, 'ui', 'assets', 'a.js'), 'let a;');
    writeFileSync(join(dir, 'ui', 'app.webmanifest'), '{}');
    writeFileSync(join(dir, 'secret.html'), 'secret');
    const app = await runApp({ staticDir: join(dir, 'ui') });
    const page = await app.ask('GET', '/?x=1');
    expect(page.data).toContain('<!doctype html>');
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect([page.headers.get('x-frame-options'), page.headers.get('cache-control'), page.headers.get('content-encoding')]).toEqual(['DENY', 'no-cache', 'gzip']);
    expect((await app.ask('GET', '/assets/a.js')).headers.get('cache-control')).toContain('immutable');
    // a phone reads it for the icon on the home screen
    expect(page.headers.get('content-security-policy')).toContain("manifest-src 'self'");
    expect((await app.ask('GET', '/app.webmanifest')).headers.get('content-type')).toBe('application/manifest+json');
    const raw = (path: string) => new Promise<number>((ok) => request({ host: '127.0.0.1', port: app.port, path }, (r) => (r.resume(), ok(r.statusCode!))).end());
    expect([await raw('/../secret.html'), await raw('/%2e%2e/secret.html'), await raw('/nothing')]).toEqual([404, 404, 404]);
  });
});

describe('a newer version of the app', () => {
  it('comes from the redirect of the latest release', async () => {
    let to = '/r/releases/tag/v0.2.0';
    const url = await serve((req, res) => void res.writeHead(302, { Location: `http://x${to}` }).end(req.url));
    expect(await newerVersion('0.1.0', `${url}/r`)).toEqual({ version: '0.2.0', url: `${url}/r/releases/tag/v0.2.0` });
    expect(await newerVersion('0.2.0', `${url}/r`)).toBeUndefined();
    to = '/r/releases'; // no release yet
    expect(await newerVersion('0.1.0', `${url}/r`)).toBeUndefined();
    expect(await newerVersion('0.1.0', 'http://127.0.0.1:9')).toBeUndefined();
  });

  it('shows in the state', async () => {
    const url = await serve((_req, res) => void res.writeHead(302, { Location: '/r/releases/tag/v9.0.0' }).end());
    const app = await runApp({ version: '0.1.0', appRepo: `${url}/r` });
    await app.logIn();
    await vi.waitFor(async () => expect((await app.ask('GET', '/api/state')).data.appUpdate?.version).toBe('9.0.0'));
  });
});
