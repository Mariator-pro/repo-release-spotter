// Every route of the API with the right it needs. A route without a right stays closed.
import { AppError } from '../core/errors.ts';
import { parseEntry, repoKey, toFile, type RepoEntry } from '../core/links.ts';
import { ntfyAddress, sendNtfy, testText } from '../core/ntfy.ts';
import type { AddedView, SeenView } from './api.ts';
import type { App } from './app.ts';

// public: anybody; read, write: login or an API key with that right; login: only a logged-in browser
export type Right = 'public' | 'read' | 'write' | 'login';

export interface Call {
  app: App;
  id: number; // the number in the path
  body: Record<string, unknown>;
  origin: string | undefined; // address of the page that asks
  session: string | undefined;
  setSession: (value: string | null) => void;
  dropped: () => void; // logins or keys ended: close their live connections
}

export interface Route {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string; // ":id" stands for a number
  right?: Right;
  run: (c: Call) => unknown;
}

const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const toLang = (v: unknown) => (v === 'de' ? 'de' : 'en');

export const ROUTES: Route[] = [
  { method: 'GET', path: '/api/health', right: 'public', run: ({ app }) => ({ ok: app.store.settings() !== undefined }) },
  {
    method: 'POST',
    path: '/api/login',
    right: 'public',
    run: async ({ app, body, setSession }) => setSession(await app.account.logIn(body.user, body.password)),
  },
  {
    method: 'POST',
    path: '/api/logout',
    right: 'login',
    run: ({ app, session, setSession, dropped }) => {
      app.account.logOut(session!);
      setSession(null);
      dropped();
    },
  },
  {
    method: 'POST',
    path: '/api/password',
    right: 'login',
    run: async ({ app, body, setSession, dropped }) => {
      await app.account.changePassword(body.current, body.next);
      setSession(null);
      dropped();
    },
  },

  { method: 'GET', path: '/api/summary', right: 'read', run: ({ app }) => app.store.summary() },
  { method: 'GET', path: '/api/export', right: 'read', run: ({ app }) => toFile(app.store.entries()) },

  {
    method: 'POST',
    path: '/api/repos',
    right: 'write',
    // {"repos": [...]} with entries as in the JSON file
    run: ({ app, body }): AddedView => {
      if (!Array.isArray(body.repos)) throw new AppError('invalidRequest');
      const entries = new Map<string, RepoEntry>();
      let invalid = 0;
      for (const v of body.repos) {
        const { entry } = parseEntry(v);
        if (!entry) invalid++;
        else if (!entries.has(repoKey(entry))) entries.set(repoKey(entry), entry);
      }
      const added = app.store.addRepos([...entries.values()]);
      if (added.length) {
        app.onState();
        app.checker.check(added);
      }
      return { added: added.length, existing: entries.size - added.length, invalid };
    },
  },
  {
    method: 'GET',
    path: '/api/repos/:id/releases',
    right: 'read',
    run: ({ app, id }) => {
      const repo = app.store.repo(id);
      if (!repo) throw new AppError('notFound');
      return app.releases(repo);
    },
  },
  {
    method: 'PATCH',
    path: '/api/repos/:id',
    right: 'write',
    run: ({ app, id, body }) => {
      app.store.changeRepo(id, body);
      app.onState();
    },
  },
  {
    method: 'DELETE',
    path: '/api/repos/:id',
    right: 'write',
    run: ({ app, id }) => {
      app.store.removeRepo(id);
      app.onState();
    },
  },

  {
    method: 'POST',
    path: '/api/check',
    right: 'write',
    run: ({ app }) => ({ started: app.checker.checkAll() }),
  },
  {
    method: 'POST',
    path: '/api/seen',
    right: 'write',
    // {"repos": [ids]}, or {} for all
    run: ({ app, body }): SeenView => {
      if (body.repos !== undefined && !(Array.isArray(body.repos) && body.repos.every(isId))) throw new AppError('invalidRequest');
      const seen = app.store.markSeen(body.repos as number[] | undefined);
      if (seen.length) app.onState();
      return seen;
    },
  },
  {
    method: 'POST',
    path: '/api/seen/undo',
    right: 'write',
    run: ({ app, body }) => {
      const repos = Array.isArray(body.repos) ? (body.repos as Partial<SeenView[number]>[]) : [];
      const good = repos.filter((r) => isId(r?.id) && typeof r.seenUntil === 'string' && /^\d{4}-\d\d-\d\dT[\d:]{8}Z$/.test(r.seenUntil));
      if (!good.length || good.length < repos.length) throw new AppError('invalidRequest');
      app.store.undoSeen(good as SeenView);
      app.onState();
    },
  },

  {
    method: 'POST',
    path: '/api/groups',
    right: 'write',
    run: ({ app, body }) => {
      const id = app.store.addGroup(body.name);
      app.onState();
      return { id };
    },
  },
  {
    method: 'PATCH',
    path: '/api/groups/:id',
    right: 'write',
    run: ({ app, id, body }) => {
      app.store.renameGroup(id, body.name);
      app.onState();
    },
  },
  {
    method: 'DELETE',
    path: '/api/groups/:id',
    right: 'write',
    run: ({ app, id }) => {
      app.store.removeGroup(id);
      app.onState();
    },
  },
  {
    method: 'POST',
    path: '/api/groups/:id/repos',
    right: 'write',
    // {"repo": id, "inside": true}
    run: ({ app, id, body }) => {
      if (!isId(body.repo) || typeof body.inside !== 'boolean') throw new AppError('invalidRequest');
      app.store.setInGroup(id, body.repo, body.inside);
      app.onState();
    },
  },

  {
    method: 'PATCH',
    path: '/api/settings',
    right: 'write',
    run: ({ app, body }) => {
      if (body.kinds !== undefined) app.store.setKinds(body.kinds);
      if (body.interval !== undefined) {
        app.store.setInterval(body.interval);
        app.checker.schedule();
      }
      app.onState();
    },
  },

  // The address gets the token of ntfy, so an API key must not change it.
  {
    method: 'PATCH',
    path: '/api/notifications',
    right: 'login',
    run: ({ app, body, origin }) => {
      if (body.on !== undefined && typeof body.on !== 'boolean') throw new AppError('invalidRequest');
      app.store.setNotify({
        ...(body.on !== undefined ? { on: body.on } : {}),
        ...(body.url !== undefined ? { url: ntfyAddress(body.url), error: null } : {}),
        lang: toLang(body.lang),
        ...(origin ? { appUrl: origin } : {}),
      });
      app.onState();
    },
  },
  {
    method: 'POST',
    path: '/api/notifications/test',
    right: 'login',
    run: async ({ app, body }) => {
      const n = app.store.notify();
      if (!n.url) throw new AppError('ntfyAddress');
      const failed = await sendNtfy(n, testText(toLang(body.lang)), app.ntfyToken);
      app.saveDelivery(failed);
      if (failed) throw new AppError('ntfyFailed', { ...failed });
    },
  },

  { method: 'GET', path: '/api/keys', right: 'login', run: ({ app }) => app.keys.list() },
  { method: 'POST', path: '/api/keys', right: 'login', run: ({ app, body }) => ({ key: app.keys.create(body) }) },
  {
    method: 'DELETE',
    path: '/api/keys',
    right: 'login',
    run: ({ app, dropped }) => {
      app.keys.removeAll();
      dropped();
    },
  },
  {
    method: 'DELETE',
    path: '/api/keys/:id',
    right: 'login',
    run: ({ app, id, dropped }) => {
      app.keys.remove(id);
      dropped();
    },
  },
];

export function findRoute(method: string, path: string, routes = ROUTES): { route: Route; id: number } | undefined {
  for (const route of routes) {
    if (route.method !== method) continue;
    if (route.path === path) return { route, id: 0 };
    const [before, after] = route.path.split(':id');
    if (after === undefined || !path.startsWith(before!) || !path.endsWith(after)) continue;
    const id = path.slice(before!.length, path.length - after.length);
    if (/^[1-9]\d{0,14}$/.test(id)) return { route, id: Number(id) };
  }
  return undefined;
}
