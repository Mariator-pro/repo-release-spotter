// Repos, their releases, groups and settings: every rule about what is new and what shows.
import type { DatabaseSync } from 'node:sqlite';
import { transaction } from './database.ts';
import { AppError } from './errors.ts';
import { groupKey, groupName, type RepoEntry } from './links.ts';
import { isInterval, toKinds } from './kinds.ts';
import type { Group, NotifySettings, Release, ReleaseInfo, Repo, RepoError, Settings } from './types.ts';

const DEFAULTS: Settings = { interval: 60, kinds: ['stable'] };
const NOTIFY_DEFAULTS: NotifySettings = { on: false, url: '', appUrl: '', lang: 'en', error: null };

// UTC without milliseconds, as GitHub writes it, so the texts compare like the times.
export const utc = (ms = Date.now()) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

const REPO_COLUMNS = 'id, owner, name, etag, checked_at AS checkedAt, error, error_status AS errorStatus, kinds, seen_until AS seenUntil';
const INFO_COLUMNS = 'github_id AS id, tag, name, url, published_at AS at, kind';

export class Store {
  #db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  // ---- settings

  #read<T extends object>(key: string, defaults: T): T {
    const row = this.#db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? { ...defaults, ...(JSON.parse(row.value) as T) } : { ...defaults };
  }
  #write(key: string, value: object): void {
    this.#db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
  }

  settings(): Settings {
    return this.#read('app', DEFAULTS);
  }

  setInterval(interval: unknown): void {
    if (!isInterval(interval)) throw new AppError('invalidRequest');
    this.#write('app', { ...this.settings(), interval });
  }

  // The kinds for all repos. What becomes visible by that is not new.
  setKinds(value: unknown): void {
    const kinds = toKinds(value);
    if (!kinds.length) throw new AppError('noKind');
    transaction(this.#db, () => {
      this.#keepSeen(this.repos().filter((r) => !r.kinds));
      this.#write('app', { ...this.settings(), kinds });
    });
  }

  notify(): NotifySettings {
    return this.#read('notify', NOTIFY_DEFAULTS);
  }
  setNotify(change: Partial<NotifySettings>): void {
    this.#write('notify', { ...this.notify(), ...change });
  }

  lastCheck(): string | null {
    return this.#read<{ at: string | null }>('lastCheck', { at: null }).at;
  }
  setLastCheck(at: string): void {
    this.#write('lastCheck', { at });
  }

  // ---- repos

  repos(): Repo[] {
    return (this.#db.prepare(`SELECT ${REPO_COLUMNS} FROM repos ORDER BY id`).all() as unknown as RepoRow[]).map(toRepo);
  }

  repo(id: number): Repo | undefined {
    const row = this.#db.prepare(`SELECT ${REPO_COLUMNS} FROM repos WHERE id = ?`).get(id) as RepoRow | undefined;
    return row && toRepo(row);
  }

  #need(id: number): Repo {
    const repo = this.repo(id);
    if (!repo) throw new AppError('notFound');
    return repo;
  }

  // Adds the repos that are missing; those on the list stay as they are, with their groups. Returns the new ids.
  addRepos(entries: RepoEntry[]): number[] {
    return transaction(this.#db, () => {
      const added: number[] = [];
      for (const e of entries) {
        const { changes, lastInsertRowid } = this.#db
          .prepare('INSERT INTO repos (owner, name, added_at, kinds) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
          .run(e.owner, e.name, utc(), e.kinds ? e.kinds.join(',') : null);
        if (!changes) continue;
        const id = Number(lastInsertRowid);
        added.push(id);
        this.#setGroups(id, e.groups);
      }
      return added;
    });
  }

  // Changes groups (by name, missing ones are made) and own kinds (null: like all repos) of one repo.
  changeRepo(id: number, change: { groups?: unknown; kinds?: unknown }): void {
    transaction(this.#db, () => {
      const repo = this.#need(id);
      if (change.groups !== undefined) {
        if (!Array.isArray(change.groups)) throw new AppError('invalidRequest');
        this.#setGroups(id, change.groups);
      }
      if (change.kinds !== undefined) {
        const kinds = change.kinds === null ? null : toKinds(change.kinds);
        if (kinds && !kinds.length) throw new AppError('noKind');
        if ((kinds?.join() ?? null) === (repo.kinds?.join() ?? null)) return;
        this.#keepSeen([repo]);
        this.#db.prepare('UPDATE repos SET kinds = ? WHERE id = ?').run(kinds ? kinds.join(',') : null, id);
      }
    });
  }

  removeRepo(id: number): void {
    if (!this.#db.prepare('DELETE FROM repos WHERE id = ?').run(id).changes) throw new AppError('notFound');
  }

  // ---- groups

  groups(): Group[] {
    const all = this.#db.prepare('SELECT id, name FROM groups').all() as unknown as Group[];
    return all.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  }

  groupsOf(): Map<number, number[]> {
    const map = new Map<number, number[]>();
    for (const r of this.#db.prepare('SELECT repo_id AS repo, group_id AS "group" FROM repo_groups').all() as { repo: number; group: number }[]) {
      map.set(r.repo, [...(map.get(r.repo) ?? []), r.group]);
    }
    return map;
  }

  #groupId(name: string): number | undefined {
    return (this.#db.prepare('SELECT id FROM groups WHERE key = ?').get(groupKey(name)) as { id: number } | undefined)?.id;
  }

  #setGroups(repo: number, names: unknown[]): void {
    this.#db.prepare('DELETE FROM repo_groups WHERE repo_id = ?').run(repo);
    for (const v of names) {
      const name = groupName(v);
      if (!name) throw new AppError('groupName');
      const id = this.#groupId(name) ?? this.#insertGroup(name);
      this.#db.prepare('INSERT OR IGNORE INTO repo_groups (repo_id, group_id) VALUES (?, ?)').run(repo, id);
    }
  }

  #insertGroup(name: string): number {
    return Number(this.#db.prepare('INSERT INTO groups (name, key) VALUES (?, ?)').run(name, groupKey(name)).lastInsertRowid);
  }

  addGroup(value: unknown): number {
    const name = groupName(value);
    if (!name) throw new AppError('groupName');
    if (this.#groupId(name) !== undefined) throw new AppError('groupExists');
    return this.#insertGroup(name);
  }

  renameGroup(id: number, value: unknown): void {
    const name = groupName(value);
    if (!name) throw new AppError('groupName');
    const other = this.#groupId(name);
    if (other !== undefined && other !== id) throw new AppError('groupExists');
    if (!this.#db.prepare('UPDATE groups SET name = ?, key = ? WHERE id = ?').run(name, groupKey(name), id).changes) throw new AppError('notFound');
  }

  removeGroup(id: number): void {
    if (!this.#db.prepare('DELETE FROM groups WHERE id = ?').run(id).changes) throw new AppError('notFound');
  }

  // Puts one repo into a group or takes it out, without touching its other groups.
  setInGroup(group: number, repo: number, inside: boolean): void {
    this.#need(repo);
    if (!this.#db.prepare('SELECT 1 FROM groups WHERE id = ?').get(group)) throw new AppError('notFound');
    if (inside) this.#db.prepare('INSERT OR IGNORE INTO repo_groups (repo_id, group_id) VALUES (?, ?)').run(repo, group);
    else this.#db.prepare('DELETE FROM repo_groups WHERE repo_id = ? AND group_id = ?').run(repo, group);
  }

  // ---- releases

  // The kept releases of a repo, all kinds, newest first.
  releases(repo: number): Release[] {
    return this.#db.prepare(`SELECT ${INFO_COLUMNS}, notes FROM releases WHERE repo_id = ? ORDER BY published_at DESC, github_id DESC`).all(repo) as unknown as Release[];
  }

  // The same without the notes.
  infos(repo: number): ReleaseInfo[] {
    return this.#db.prepare(`SELECT ${INFO_COLUMNS} FROM releases WHERE repo_id = ? ORDER BY published_at DESC, github_id DESC`).all(repo) as unknown as ReleaseInfo[];
  }

  notes(repo: number, release: number): string {
    return (this.#db.prepare('SELECT notes FROM releases WHERE repo_id = ? AND github_id = ?').get(repo, release) as { notes: string } | undefined)?.notes ?? '';
  }

  // The releases that show: only the chosen kinds.
  shown(repo: Repo, settings = this.settings()): ReleaseInfo[] {
    const kinds = repo.kinds ?? settings.kinds;
    return this.infos(repo.id).filter((r) => kinds.includes(r.kind));
  }

  isNew(repo: Repo, settings = this.settings()): boolean {
    const newest = this.shown(repo, settings)[0];
    return newest !== undefined && repo.seenUntil !== null && newest.at > repo.seenUntil;
  }

  // Replaces the releases of a repo with what GitHub sent. Returns the newest release if it is to be reported:
  // it shows, was not seen and is newer than what showed before.
  saveReleases(id: number, releases: Release[], etag: string | null): ReleaseInfo | undefined {
    return transaction(this.#db, () => {
      const repo = this.repo(id);
      if (!repo) return undefined; // removed while GitHub answered
      const before = this.shown(repo)[0];
      const hidden = new Set(this.infos(id).map((r) => r.id));
      for (const r of this.shown(repo)) hidden.delete(r.id);
      this.#db.prepare('DELETE FROM releases WHERE repo_id = ?').run(id);
      const insert = this.#db.prepare('INSERT OR REPLACE INTO releases (repo_id, github_id, tag, name, notes, url, published_at, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of releases) insert.run(id, r.id, r.tag, r.name, r.notes, r.url, r.at, r.kind);
      // at the first check nothing is new; without any release yet, the first one will be
      let seen = repo.seenUntil ?? this.infos(id)[0]?.at ?? utc();
      const now = this.shown(repo)[0];
      // a pre-release that became a stable release keeps its old date; it shows for the first time, so it is new
      if (now && hidden.has(now.id) && now.at <= seen && (!before || now.at > before.at)) seen = utc(Date.parse(now.at) - 1000);
      this.#db.prepare('UPDATE repos SET etag = ?, checked_at = ?, error = NULL, error_status = NULL, seen_until = ? WHERE id = ?').run(etag, utc(), seen, id);
      return now && now.at > seen && (!before || now.at > before.at) ? now : undefined;
    });
  }

  saveUnchanged(id: number): void {
    this.#db.prepare('UPDATE repos SET checked_at = ?, error = NULL, error_status = NULL WHERE id = ?').run(utc(), id);
  }

  saveError(id: number, error: RepoError, status?: number): void {
    this.#db.prepare('UPDATE repos SET checked_at = ?, error = ?, error_status = ? WHERE id = ?').run(utc(), error, status ?? null, id);
  }

  // ---- seen

  // Marks the new ones among these repos (all without ids) as seen; returns what undoes it.
  markSeen(ids?: number[]): { id: number; seenUntil: string }[] {
    return transaction(this.#db, () => {
      const settings = this.settings();
      const news = this.repos().filter((r) => (!ids || ids.includes(r.id)) && this.isNew(r, settings));
      this.#seeAll(news);
      return news.map((r) => ({ id: r.id, seenUntil: r.seenUntil! }));
    });
  }

  undoSeen(repos: { id: number; seenUntil: string }[]): void {
    transaction(this.#db, () => {
      // only back, never forward: a time after the current one would hide releases
      const set = this.#db.prepare('UPDATE repos SET seen_until = ? WHERE id = ? AND seen_until > ?');
      for (const r of repos) set.run(r.seenUntil, r.id, r.seenUntil);
    });
  }

  #seeAll(repos: Repo[]): void {
    const set = this.#db.prepare('UPDATE repos SET seen_until = max(seen_until, (SELECT max(published_at) FROM releases WHERE repo_id = repos.id)) WHERE id = ? AND EXISTS (SELECT 1 FROM releases WHERE repo_id = repos.id)');
    for (const r of repos) set.run(r.id);
  }

  // Before the kinds change: repos that are not new now don't become new by it.
  #keepSeen(repos: Repo[]): void {
    const settings = this.settings();
    this.#seeAll(repos.filter((r) => r.seenUntil !== null && !this.isNew(r, settings)));
  }

  summary(): { monitoring: number; updates: number } {
    const repos = this.repos();
    const settings = this.settings();
    return { monitoring: repos.length, updates: repos.filter((r) => this.isNew(r, settings)).length };
  }

  // The list for the export, with group names.
  entries(): RepoEntry[] {
    const names = new Map(this.groups().map((g) => [g.id, g.name]));
    const groups = this.groupsOf();
    return this.repos().map((r) => ({
      owner: r.owner,
      name: r.name,
      groups: [...names].filter(([id]) => groups.get(r.id)?.includes(id)).map(([, name]) => name),
      kinds: r.kinds,
    }));
  }
}

type RepoRow = Omit<Repo, 'kinds'> & { kinds: string | null };
const toRepo = (r: RepoRow): Repo => ({ ...r, kinds: r.kinds ? toKinds(r.kinds.split(',')) : null });
