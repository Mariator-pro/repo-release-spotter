import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { openDatabase, transaction } from '../src/core/database.ts';
import { AppError } from '../src/core/errors.ts';
import { Store } from '../src/core/store.ts';
import { later, release, tempDir } from './helpers.ts';

function newStore() {
  const db = openDatabase(':memory:');
  later(() => db.close());
  return new Store(db);
}
const entry = (name: string, groups: string[] = [], kinds: ('stable' | 'prerelease' | 'nightly')[] | null = null) => ({ owner: 'own', name, groups, kinds });
const D = (day: number) => `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`;
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof AppError ? e.code : String(e);
  }
  return 'fine';
};

// a store with one repo that has seen v1 of day 1
function withRepo() {
  const s = newStore();
  const [id] = s.addRepos([entry('r')]) as [number];
  s.saveReleases(id, [release('v1', D(1))], 'e1');
  return { s, id, isNew: () => s.isNew(s.repo(id)!), tags: () => s.shown(s.repo(id)!).map((r) => r.tag) };
}

describe('new releases', () => {
  it('a repo just added is not new', () => {
    expect(withRepo().isNew()).toBe(false);
  });

  it('two releases make the repo new once, seen takes both, the next one makes it new again', () => {
    const { s, id, isNew } = withRepo();
    expect(s.saveReleases(id, [release('v3', D(3)), release('v2', D(2)), release('v1', D(1))], 'e2')?.tag).toBe('v3');
    expect(isNew()).toBe(true);
    expect(s.summary()).toEqual({ monitoring: 1, updates: 1 });
    s.markSeen([id]);
    expect(isNew()).toBe(false);
    expect(s.summary()).toEqual({ monitoring: 1, updates: 0 });
    expect(s.saveReleases(id, [release('v4', D(4)), release('v3', D(3))], 'e3')?.tag).toBe('v4');
    expect(isNew()).toBe(true);
  });

  it('are reported once', () => {
    const { s, id } = withRepo();
    const two = [release('v2', D(2)), release('v1', D(1))];
    expect(s.saveReleases(id, two, 'e2')?.tag).toBe('v2');
    expect(s.saveReleases(id, two, 'e3')).toBeUndefined();
    expect(s.saveReleases(id, [release('v3', D(3)), ...two], 'e4')?.tag).toBe('v3');
  });

  it('a pre-release that becomes stable is new, although its date is old', () => {
    const { s, id, isNew, tags } = withRepo();
    const [v1, v2, v3] = [release('v1', D(1)), release('v2', D(2)), release('v3', D(3))];
    expect(s.saveReleases(id, [{ ...v3, kind: 'prerelease' }, v2, v1], 'e2')?.tag).toBe('v2');
    s.markSeen([id]);
    expect([isNew(), tags()]).toEqual([false, ['v2', 'v1']]);
    expect(s.saveReleases(id, [v3, v2, v1], 'e3')?.tag).toBe('v3');
    expect(isNew()).toBe(true);
    s.markSeen([id]);
    expect(isNew()).toBe(false);
    // the other way round nothing is new
    expect(s.saveReleases(id, [{ ...v3, kind: 'prerelease' }, v2, v1], 'e4')).toBeUndefined();
    expect(isNew()).toBe(false);
  });

  it('a deleted release does not make a repo new', () => {
    const { s, id, isNew } = withRepo();
    s.saveReleases(id, [release('v0', '2026-11-01T10:00:00Z')], 'e2');
    expect(isNew()).toBe(false);
  });

  it('the first release of a repo without any is new', () => {
    const s = newStore();
    const [id] = s.addRepos([entry('empty')]) as [number];
    expect(s.saveReleases(id, [], 'e')).toBeUndefined();
    expect(s.saveReleases(id, [release('v1', '2999-01-01T00:00:00Z')], 'e2')?.tag).toBe('v1');
    expect(s.isNew(s.repo(id)!)).toBe(true);
  });

  it('undo brings back exactly the repos that were new', () => {
    const s = newStore();
    const ids = s.addRepos([entry('a'), entry('b'), entry('c')]);
    for (const id of ids) s.saveReleases(id, [release('v1', D(1))], null);
    for (const id of ids.slice(0, 2)) s.saveReleases(id, [release('v2', D(2)), release('v1', D(1))], null);
    const undo = s.markSeen();
    expect(undo.map((u) => u.id)).toEqual(ids.slice(0, 2));
    expect(s.summary().updates).toBe(0);
    s.undoSeen(undo);
    expect(s.repos().map((r) => s.isNew(r))).toEqual([true, true, false]);
    // never forward
    s.undoSeen([{ id: ids[0]!, seenUntil: D(20) }]);
    expect(s.isNew(s.repo(ids[0]!)!)).toBe(true);
  });
});

describe('kinds', () => {
  it('a kind not chosen neither shows nor makes new', () => {
    const { s, id, isNew, tags } = withRepo();
    expect(s.saveReleases(id, [release('v2-rc', D(2), 'prerelease'), release('v1', D(1))], null)).toBeUndefined();
    expect([isNew(), tags()]).toEqual([false, ['v1']]);
  });

  it('one more kind shows more, but makes nothing new', () => {
    const { s, id, isNew, tags } = withRepo();
    s.saveReleases(id, [release('v2-rc', D(2), 'prerelease'), release('v1', D(1))], null);
    s.setKinds(['prerelease', 'stable']);
    expect([isNew(), tags()]).toEqual([false, ['v2-rc', 'v1']]);
    expect(s.saveReleases(id, [release('v3-rc', D(3), 'prerelease'), release('v1', D(1))], null)?.tag).toBe('v3-rc');
  });

  it('a new repo stays new when the kinds change', () => {
    const { s, id, isNew } = withRepo();
    s.saveReleases(id, [release('v2', D(2)), release('v1', D(1))], null);
    s.changeRepo(id, { kinds: ['stable', 'nightly'] });
    expect(isNew()).toBe(true);
  });

  it('own kinds stay when those for all change, and can be taken back', () => {
    const s = newStore();
    const [own, all] = s.addRepos([entry('own', [], ['nightly']), entry('all')]) as [number, number];
    s.setKinds(['prerelease']);
    expect([s.repo(own)!.kinds, s.repo(all)!.kinds]).toEqual([['nightly'], null]);
    s.changeRepo(own, { kinds: null });
    expect(s.repo(own)!.kinds).toBeNull();
  });

  it('at least one kind', () => {
    const { s, id } = withRepo();
    expect([code(() => s.setKinds([])), code(() => s.setKinds(['x'])), code(() => s.changeRepo(id, { kinds: [] }))]).toEqual(['noKind', 'noKind', 'noKind']);
  });
});

describe('repos and groups', () => {
  it('a repo on the list stays as it is, also in other upper and lower case', () => {
    const s = newStore();
    s.addRepos([entry('Name', ['Homelab'])]);
    expect(s.addRepos([{ ...entry('name', ['Other']), owner: 'OWN' }, entry('two', ['Smart Home'])])).toHaveLength(1);
    expect(s.entries()).toEqual([entry('Name', ['Homelab']), entry('two', ['Smart Home'])]);
    expect(s.groups().map((g) => g.name)).toEqual(['Homelab', 'Smart Home']);
  });

  it('a group in other upper and lower case is the same, also with umlauts', () => {
    const s = newStore();
    s.addRepos([entry('a', ['Büro']), entry('b', ['BÜRO'])]);
    expect(s.groups().map((g) => g.name)).toEqual(['Büro']);
    expect(code(() => s.addGroup('büro'))).toBe('groupExists');
    const id = s.addGroup('Garten');
    expect(code(() => s.renameGroup(id, 'BÜRO'))).toBe('groupExists');
    s.renameGroup(id, 'GARTEN');
    expect(s.groups().map((g) => g.name)).toEqual(['Büro', 'GARTEN']);
    expect(code(() => s.addGroup(' '))).toBe('groupName');
  });

  it('a deleted group leaves its repos, a deleted repo its groups', () => {
    const s = newStore();
    const [a] = s.addRepos([entry('a', ['X', 'Y'])]) as [number];
    s.removeGroup(s.groups()[0]!.id);
    expect(s.entries()[0]!.groups).toEqual(['Y']);
    s.saveReleases(a, [release('v1', D(1))], null);
    s.removeRepo(a);
    expect([s.repos(), s.releases(a), s.groups().length]).toEqual([[], [], 1]);
    expect([code(() => s.removeRepo(a)), code(() => s.removeGroup(99))]).toEqual(['notFound', 'notFound']);
  });

  it('puts one repo into a group and takes it out', () => {
    const s = newStore();
    const [a] = s.addRepos([entry('a', ['X'])]) as [number];
    const g = s.addGroup('Y');
    s.setInGroup(g, a, true);
    s.setInGroup(g, a, true);
    expect(s.entries()[0]!.groups).toEqual(['X', 'Y']);
    s.setInGroup(g, a, false);
    expect(s.entries()[0]!.groups).toEqual(['X']);
    expect(code(() => s.setInGroup(99, a, true))).toBe('notFound');
  });

  it('a change with a wrong group changes nothing', () => {
    const s = newStore();
    const [a] = s.addRepos([entry('a', ['X'])]) as [number];
    expect(code(() => s.changeRepo(a, { groups: ['Y', ' '] }))).toBe('groupName');
    expect(s.entries()[0]!.groups).toEqual(['X']);
  });
});

it('everything is there after a restart; a database of a newer version is refused', () => {
  const file = join(tempDir(), 'spotter.db');
  const first = openDatabase(file);
  new Store(first).addRepos([entry('a', ['X'], ['nightly'])]);
  new Store(first).setInterval(180);
  first.close();
  const second = openDatabase(file);
  expect(new Store(second).entries()).toEqual([entry('a', ['X'], ['nightly'])]);
  expect(new Store(second).settings().interval).toBe(180);
  second.exec('PRAGMA user_version = 99');
  second.close();
  expect(() => openDatabase(file)).toThrow('newer version');
});

it('needs no temporary files, which a read-only container does not allow', () => {
  const db = openDatabase(':memory:');
  later(() => db.close());
  expect(db.prepare('PRAGMA temp_store').get()).toEqual({ temp_store: 2 }); // 2: memory
});

it('an error after which SQLite rolled back by itself is not hidden', () => {
  const db = openDatabase(':memory:');
  later(() => db.close());
  const work = () => {
    db.exec('ROLLBACK');
    throw new Error('disk I/O error');
  };
  expect(() => transaction(db, work)).toThrow('disk I/O error');
});
