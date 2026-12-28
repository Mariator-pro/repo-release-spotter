// Everything behind the routes: core, live connections and what a client gets to see.
import type { DatabaseSync } from 'node:sqlite';
import { Account } from '../core/account.ts';
import { ApiKeys } from '../core/apikeys.ts';
import { Checker, type Found } from '../core/checker.ts';
import { fetchReleases } from '../core/github.ts';
import { foundText, sendNtfy } from '../core/ntfy.ts';
import { Store, utc } from '../core/store.ts';
import type { AppUpdateView, ReleaseInfo, Repo } from '../core/types.ts';
import type { ReleaseHead, ReleaseView, RepoView, StateView } from './api.ts';

export interface AppOptions {
  db: DatabaseSync;
  githubToken?: string;
  githubApi?: string; // replaced in tests
  ntfyToken?: string;
  log?: (line: string) => void;
}

const EXCERPT = 1200; // characters; a tile shows about five lines
// The start of the release notes, together with the targets of its links like [#12], which often stand at the very end.
export function excerpt(notes: string): string {
  const start = notes.slice(0, EXCERPT * 4).replace(/<!--[\s\S]*?-->/g, '').trim().slice(0, EXCERPT);
  const targets = [...notes.matchAll(/^ {0,3}\[([^\]\n]+)\]:[ \t]*\S.*$/gm)].filter((m) => start.includes(`[${m[1]}]`) && !start.includes(m[0]));
  return [start, targets.map((m) => m[0].trim()).join('\n')].filter(Boolean).join('\n\n');
}

const head = (r: ReleaseInfo): ReleaseHead => ({ tag: r.tag, name: r.name, url: r.url, at: r.at, kind: r.kind });

export class App {
  readonly store: Store;
  readonly account: Account;
  readonly keys: ApiKeys;
  readonly checker: Checker;
  readonly ntfyToken: string | undefined;
  onState: () => void = () => {};
  onCheck: () => void = () => {};
  appUpdate: AppUpdateView | null = null;
  #hasToken: boolean;
  #log: (line: string) => void;

  constructor(o: AppOptions) {
    this.store = new Store(o.db);
    this.account = new Account(o.db);
    this.keys = new ApiKeys(o.db);
    this.ntfyToken = o.ntfyToken;
    this.#hasToken = !!o.githubToken;
    this.#log = o.log ?? (() => {});
    this.checker = new Checker({
      store: this.store,
      ask: (repo, stop) => fetchReleases(repo, { ...(o.githubApi ? { api: o.githubApi } : {}), ...(o.githubToken ? { token: o.githubToken } : {}) }, stop),
      onProgress: () => this.onCheck(),
      onChange: () => this.onState(),
      onFound: (found) => this.#report(found),
      onFail: (e) => this.#log(`The check failed: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`),
    });
  }

  async #report(found: Found[]): Promise<void> {
    const n = this.store.notify();
    if (!n.on || !n.url) return;
    const failed = await sendNtfy(n, foundText(found, n.lang), this.ntfyToken);
    this.saveDelivery(failed);
    if (failed) this.#log(`ntfy did not take the message: ${failed.reason}${failed.status ? ` (${failed.status})` : ''}`);
  }

  saveDelivery(failed: Awaited<ReturnType<typeof sendNtfy>>): void {
    this.store.setNotify({ error: failed ? { at: utc(), ...failed } : null });
    this.onState();
  }

  #repoView(r: Repo, groups: number[], settings: ReturnType<Store['settings']>): RepoView {
    const all = this.store.infos(r.id);
    const kinds = r.kinds ?? settings.kinds;
    const shown = all.filter((x) => kinds.includes(x.kind));
    const latest = shown[0];
    return {
      id: r.id,
      owner: r.owner,
      name: r.name,
      groups,
      kinds: r.kinds,
      isNew: latest !== undefined && r.seenUntil !== null && latest.at > r.seenUntil,
      latest: latest ? { ...head(latest), excerpt: excerpt(this.store.notes(r.id, latest.id)) } : null,
      shown: shown.length,
      empty: latest ? null : r.seenUntil === null ? 'unchecked' : all.length ? 'noMatch' : 'noReleases',
      error: r.error ? { reason: r.error, status: r.errorStatus } : null,
    };
  }

  state(loggedIn: boolean): StateView {
    const settings = this.store.settings();
    const groups = this.store.groupsOf();
    const n = this.store.notify();
    return {
      repos: this.store.repos().map((r) => this.#repoView(r, groups.get(r.id) ?? [], settings)),
      groups: this.store.groups(),
      check: this.checker.view(),
      lastCheck: this.store.lastCheck(),
      interval: settings.interval,
      kinds: settings.kinds,
      hasToken: this.#hasToken,
      appUpdate: this.appUpdate,
      login: loggedIn ? { user: this.account.username(), notify: { on: n.on, url: n.url, error: n.error, hasToken: !!this.ntfyToken } } : null,
    };
  }

  releases(repo: Repo): ReleaseView[] {
    const kinds = repo.kinds ?? this.store.settings().kinds;
    const shown = this.store.releases(repo.id).filter((r) => kinds.includes(r.kind));
    return shown.map((r) => ({ ...head(r), notes: r.notes, isNew: repo.seenUntil !== null && r.at > repo.seenUntil }));
  }
}
