// Small stand-ins for GitHub and ntfy, and a running app on an empty data folder.
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import type { Release } from '../src/core/types.ts';
import type { Kind } from '../src/core/kinds.ts';
import { start, type StartOptions } from '../src/server/start.ts';

const cleanups: (() => unknown)[] = [];
export const later = (f: () => unknown) => void cleanups.push(f);
afterEach(async () => {
  for (const f of cleanups.splice(0).reverse()) await f();
});

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'spotter-'));
  later(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export async function serve(handler: (req: IncomingMessage, res: ServerResponse, body: string) => void): Promise<string> {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => handler(req, res, body));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  later(() => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export interface FakeRelease {
  tag: string;
  at: string;
  prerelease?: boolean;
  draft?: boolean;
  name?: string;
  body?: string;
}

// GitHub with the repos given; `answer` can refuse single requests.
export async function fakeGitHub() {
  const repos: Record<string, FakeRelease[]> = {};
  const asked: { repo: string; etag: string | undefined; auth: string | undefined }[] = [];
  const github = {
    url: '',
    repos,
    asked,
    answer: undefined as ((repo: string, res: ServerResponse) => boolean) | undefined,
  };
  github.url = await serve((req, res) => {
    const repo = /^\/repos\/([^/]+\/[^/]+)\/releases\?per_page=30$/.exec(req.url ?? '')?.[1] ?? '';
    asked.push({ repo, etag: req.headers['if-none-match'], auth: req.headers.authorization });
    if (github.answer?.(repo, res)) return;
    const list = repos[repo];
    if (!list) return void res.writeHead(404).end('{}');
    const data = JSON.stringify(
      list.map((r, i) => ({
        id: Number(r.at.replace(/\D/g, '').slice(2, 12)) * 10 + i,
        tag_name: r.tag,
        name: r.name ?? r.tag,
        body: r.body ?? `Notes of ${r.tag}`,
        html_url: `https://github.com/${repo}/releases/tag/${r.tag}`,
        published_at: r.draft ? null : r.at,
        draft: r.draft ?? false,
        prerelease: r.prerelease ?? false,
      })),
    );
    const etag = `"${Buffer.from(data).toString('base64').slice(0, 40)}${data.length}"`;
    if (req.headers['if-none-match'] === etag) return void res.writeHead(304).end();
    res.writeHead(200, { ETag: etag, 'Content-Type': 'application/json' }).end(data);
  });
  return github;
}

export async function fakeNtfy() {
  const ntfy = { url: '', status: 200, messages: [] as { path: string; text: string; title: string; click: string | undefined; auth: string | undefined }[] };
  ntfy.url = await serve((req, res, text) => {
    ntfy.messages.push({ path: req.url!, text, title: String(req.headers.title), click: req.headers.click as string | undefined, auth: req.headers.authorization });
    res.writeHead(ntfy.status, ntfy.status === 302 ? { Location: '/elsewhere' } : {}).end('{}');
  });
  return ntfy;
}

export const release = (tag: string, at: string, kind: Kind = 'stable'): Release => ({ id: Number(at.replace(/\D/g, '')), tag, name: tag, notes: `Notes of ${tag}`, url: `https://github.com/a/b/releases/tag/${tag}`, at, kind });

export const USER = 'admin';
export const PASSWORD = 'a long enough password';

// The app over HTTP. `ask` sends a request like the page does, with the cookie of the last login.
export async function runApp(o: Partial<StartOptions> = {}) {
  const running = await start({ dataDir: tempDir(), port: 0, host: '127.0.0.1', user: USER, password: PASSWORD, githubApi: 'http://127.0.0.1:9', ...o });
  let open = true;
  const close = async () => {
    if (open) await running.close();
    open = false;
  };
  later(close);
  const base = `http://127.0.0.1:${running.port}`;
  let cookie = '';
  const ask = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Sec-Fetch-Site': 'same-origin', ...(cookie ? { Cookie: cookie } : {}), ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0]!;
    const text = await res.text();
    // oxlint-disable-next-line typescript/no-explicit-any
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {
      // the page or a file
    }
    return { status: res.status, data, headers: res.headers };
  };
  const logIn = (password = PASSWORD, user = USER) => ask('POST', '/api/login', { user, password });
  return { ...running, close, base, ask, logIn, cookie: () => cookie, forget: () => (cookie = '') };
}
