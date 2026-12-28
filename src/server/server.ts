// The web server: the page, the API and the live connection. Who may do what is decided in one place, `access`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SESSION_MS } from '../core/account.ts';
import { AppError, ERRORS } from '../core/errors.ts';
import type { ErrorView } from './api.ts';
import type { App } from './app.ts';
import { findRoute, ROUTES, type Right, type Route } from './routes.ts';

export interface ServerOptions {
  app: App;
  port: number;
  host?: string;
  staticDir?: string; // the built page; without it only the API answers (Vite serves the page)
  licensesFile?: string;
  heartbeat?: number; // ms, shorter in tests
  routes?: Route[]; // replaced in tests
  log?: (line: string) => void;
}

export const COOKIE = '__Host-spotter';
const MAX_BODY = 1024 * 1024;

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

interface StaticFile {
  type: string;
  plain: Buffer;
  gzip: Buffer;
  keep: boolean; // its name changes with its content
}

// All files of the page in memory, by their path; nothing else can be asked for.
function readStatic(dir: string): Map<string, StaticFile> {
  const files = new Map<string, StaticFile>();
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const type = TYPES[extname(e.name)];
    if (!e.isFile() || !type) continue;
    const file = join(e.parentPath, e.name);
    const path = `/${relative(dir, file).split(sep).join('/')}`;
    const plain = readFileSync(file);
    files.set(path, { type, plain, gzip: gzipSync(plain), keep: path.startsWith('/assets/') });
  }
  return files;
}

type Who = { kind: 'login'; session: string } | { kind: 'key'; key: string; write: boolean } | { kind: 'nobody' };

function whoAsks(app: App, req: IncomingMessage): Who {
  const auth = req.headers.authorization;
  if (auth !== undefined) {
    const key = /^Bearer (\S+)$/i.exec(auth)?.[1];
    const found = key ? app.keys.find(key) : undefined;
    return found ? { kind: 'key', key: key!, write: found.write } : { kind: 'nobody' };
  }
  const session = req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return session && app.account.isLoggedIn(session) ? { kind: 'login', session } : { kind: 'nobody' };
}

// A changing request of a browser must come from the page itself; other services on the same domain count as
// "same site" for its cookies.
function fromOwnPage(req: IncomingMessage): boolean {
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined) return site === 'same-origin';
  try {
    return new URL(req.headers.origin ?? '').host === req.headers.host;
  } catch {
    return false;
  }
}

// The one place that decides whether a request may use a route.
function access(right: Right | undefined, who: Who, req: IncomingMessage): void {
  const changes = req.method !== 'GET';
  if (right === undefined) throw new AppError('notAllowed');
  if (right !== 'public' && who.kind === 'nobody') throw new AppError('notLoggedIn');
  if (who.kind === 'key') {
    if (right === 'login') throw new AppError('loginNeeded');
    if (right === 'write' && !who.write) throw new AppError('notAllowed');
  } else if (changes && !fromOwnPage(req)) throw new AppError('foreignSite');
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new AppError('tooLarge');
    chunks.push(c as Buffer);
  }
  if (!size) return {};
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    // answered below
  }
  throw new AppError('invalidRequest');
}

export interface RunningServer {
  port: number;
  close: () => Promise<void>;
}

export async function startServer(o: ServerOptions): Promise<RunningServer> {
  const { app } = o;
  const log = o.log ?? (() => {});
  const routes = o.routes ?? ROUTES;
  const files = o.staticDir ? readStatic(o.staticDir) : new Map<string, StaticFile>();

  // ---- live connections

  interface Client {
    res: ServerResponse;
    login: boolean;
    alive: () => boolean; // its login or key is still valid
  }
  const clients = new Set<Client>();
  const event = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  const drop = () => {
    for (const c of clients) if (!c.alive()) c.res.end();
  };
  let pending: ReturnType<typeof setTimeout> | undefined;
  // several changes at once become one message
  app.onState = () => {
    pending ??= setTimeout(() => {
      pending = undefined;
      for (const login of [true, false]) {
        const to = [...clients].filter((c) => c.login === login);
        if (!to.length) continue;
        const message = event('state', app.state(login));
        for (const c of to) c.res.write(message);
      }
    }, 50);
  };
  app.onCheck = () => {
    const message = event('check', app.checker.view());
    for (const c of clients) c.res.write(message);
  };
  const beat = setInterval(() => {
    drop();
    for (const c of clients) c.res.write(': still here\n\n');
  }, o.heartbeat ?? 30_000);

  const live = (res: ServerResponse, who: Who) => {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no', // Nginx passes every message on at once
    });
    const login = who.kind === 'login';
    const client: Client = {
      res,
      login,
      alive: () => (who.kind === 'login' ? app.account.isLoggedIn(who.session) : who.kind === 'key' && app.keys.find(who.key) !== undefined),
    };
    clients.add(client);
    res.on('close', () => clients.delete(client));
    res.on('error', () => clients.delete(client));
    res.write(event('state', app.state(login)));
  };

  // ---- answers

  const json = (res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(data ?? {}));
  };

  const api = async (req: IncomingMessage, res: ServerResponse, path: string) => {
    const who = whoAsks(app, req);
    if (req.method === 'GET' && (path === '/api/events' || path === '/api/state' || path === '/api/licenses')) {
      access('read', who, req);
      if (path === '/api/events') return live(res, who);
      if (path === '/api/state') return json(res, 200, app.state(who.kind === 'login'));
      return json(res, 200, { text: o.licensesFile && existsSync(o.licensesFile) ? readFileSync(o.licensesFile, 'utf8') : '' });
    }
    const found = findRoute(req.method ?? '', path, routes);
    if (!found) throw new AppError(who.kind === 'nobody' ? 'notLoggedIn' : 'notFound');
    access(found.route.right, who, req);
    const headers: Record<string, string> = {};
    const result = await found.route.run({
      app,
      id: found.id,
      body: req.method === 'GET' ? {} : await readBody(req),
      origin: req.headers.origin,
      session: who.kind === 'login' ? who.session : undefined,
      setSession: (value) => {
        headers['Set-Cookie'] = `${COOKIE}=${value ?? ''}; Path=/; Max-Age=${value ? SESSION_MS / 1000 : 0}; HttpOnly; Secure; SameSite=Strict`;
      },
      dropped: drop,
    });
    json(res, 200, result, headers);
  };

  const page = (req: IncomingMessage, res: ServerResponse, path: string) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new AppError('notFound');
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) throw new AppError('notFound');
    const zipped = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? '')) && file.gzip.length < file.plain.length;
    const body = zipped ? file.gzip : file.plain;
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': file.type,
      'Content-Length': body.length,
      'Cache-Control': file.keep ? 'public, max-age=31536000, immutable' : 'no-cache',
      Vary: 'Accept-Encoding',
      ...(zipped ? { 'Content-Encoding': 'gzip' } : {}),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };

  const server = createServer((req, res) => {
    void (async () => {
      const path = (req.url ?? '/').split('?')[0]!;
      if (path.startsWith('/api/')) await api(req, res, path);
      else page(req, res, path);
    })().catch((e: unknown) => {
      const error = e instanceof AppError ? e : new AppError('internal');
      if (error.code === 'internal') log(`${req.method} ${(req.url ?? '').split('?')[0]}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      if (res.headersSent) return void res.destroy();
      const view: ErrorView = { code: error.code, error: error.message, ...error.detail };
      // the rest of a body that is too large is not read
      json(res, ERRORS[error.code][0], view, error.code === 'tooLarge' ? { Connection: 'close' } : {});
    });
  });
  server.requestTimeout = 30_000;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, o.host, resolve);
  });

  return {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      clearInterval(beat);
      clearTimeout(pending);
      app.onState = app.onCheck = () => {};
      for (const c of clients) c.res.end();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    },
  };
}
