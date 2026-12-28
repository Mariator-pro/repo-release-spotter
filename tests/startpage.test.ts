// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, it } from 'vitest';
import type { Kind, RepoView } from '../src/server/api.ts';
import { excerpt } from '../src/server/app.ts';
import { addItems } from '../src/ui/addList.ts';
import { checkResult, newestOf } from '../src/ui/checkResult.ts';
import { DEFAULT_LIST, listRepos, NO_GROUP, toListPrefs, type ListPrefs } from '../src/ui/listView.ts';
import { notesHtml } from '../src/ui/notes.ts';

const GROUPS = [
  { id: 1, name: 'Homelab' },
  { id: 2, name: 'Models' },
];
const REPO = { owner: 'o', name: 'r' };
let id = 0;
const repo = (path: string, day: number | null, o: { isNew?: boolean; kind?: Kind; groups?: number[]; error?: boolean } = {}): RepoView => {
  const [owner, name] = path.split('/') as [string, string];
  return {
    id: ++id,
    owner,
    name,
    groups: o.groups ?? [],
    kinds: null,
    isNew: o.isNew ?? false,
    latest: day === null ? null : { tag: 'v1', name: '', url: '', at: `2026-12-${String(day).padStart(2, '0')}T00:00:00Z`, kind: o.kind ?? 'stable', excerpt: '' },
    shown: day === null ? 0 : 1,
    empty: day === null ? 'noReleases' : null,
    error: o.error ? { reason: 'notFound', status: null } : null,
  };
};
const REPOS = [
  repo('home-assistant/core', 5, { groups: [1] }),
  repo('gethomepage/homepage', 9, { isNew: true, groups: [1, 2] }),
  repo('getwud/wud', 7, { kind: 'prerelease', groups: [2] }),
  repo('own/empty', null, { error: true }),
  repo('own/another', 8, { isNew: true, kind: 'nightly' }),
];
const names = (p: Partial<ListPrefs> = {}, o: { search?: string; onlyNew?: boolean } = {}) =>
  listRepos(REPOS, GROUPS, { ...DEFAULT_LIST, ...p }, { search: o.search ?? '', onlyNew: o.onlyNew ?? false }).map((r) => r.name);

describe('the start page', () => {
  it('shows new repos first, each part with the latest release on top', () => {
    expect(names()).toEqual(['homepage', 'another', 'wud', 'core', 'empty']);
    expect(names({}, { onlyNew: true })).toEqual(['homepage', 'another']);
  });

  it('searches owner and name', () => {
    expect(names({}, { search: ' HOME' })).toEqual(['homepage', 'core']);
    expect(names({}, { search: 'getwud / w' })).toEqual(['wud']);
    expect(names({}, { search: 'nothing' })).toEqual([]);
  });

  it('a repo must match every filter, one value of each is enough', () => {
    expect(names({ groups: [1, 2] })).toEqual(['homepage', 'wud', 'core']);
    expect(names({ groups: [1, 2], kinds: ['prerelease'] })).toEqual(['wud']);
    expect(names({ groups: [NO_GROUP] })).toEqual(['another', 'empty']);
    expect(names({ errors: true })).toEqual(['empty']);
    // a group deleted meanwhile no longer counts
    expect(names({ groups: [99] })).toHaveLength(5);
  });

  it('sorts by every column, both ways', () => {
    expect(names({ sort: 'name', descending: false })).toEqual(['another', 'core', 'empty', 'homepage', 'wud']);
    expect(names({ sort: 'name', descending: true })).toEqual(['wud', 'homepage', 'empty', 'core', 'another']);
    expect(names({ sort: 'date', descending: false })).toEqual(['empty', 'core', 'wud', 'another', 'homepage']);
    expect(names({ sort: 'kind', descending: false })).toEqual(['homepage', 'core', 'wud', 'another', 'empty']);
    // without a group last, whatever the order
    expect(names({ sort: 'groups', descending: false })).toEqual(['core', 'homepage', 'wud', 'another', 'empty']);
    expect(names({ sort: 'groups', descending: true })).toEqual(['wud', 'homepage', 'core', 'another', 'empty']);
    expect(names({ sort: 'status', descending: false })).toEqual(['wud', 'core', 'empty', 'homepage', 'another']);
  });

  it('reads what the browser kept, whatever it is', () => {
    for (const v of [null, 'x', 5, {}, { sort: 'x', groups: 'x', hidden: ['name'] }]) expect(toListPrefs(v)).toEqual(DEFAULT_LIST);
    const kept: ListPrefs = { groups: [1, 0], kinds: ['nightly'], errors: true, sort: 'name', descending: false, hidden: ['date'] };
    expect(toListPrefs(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
  });
});

describe('the preview when adding', () => {
  const items = (links: string, file: unknown[] = [], chosen = new Map<string, string[]>()) => addItems(links, file, { onList: new Set(['a/old']), groups: ['Homelab'], chosen });

  it('sorts links and file into new, on the list and invalid, each once', () => {
    const found = items('https://github.com/a/new\n\n https://github.com/A/Old \nnonsense\nhttps://github.com/A/NEW', ['https://github.com/a/new', { url: 'https://github.com/b/x' }, {}]);
    expect(found.map((i) => [i.type, i.type === 'bad' ? i.text : i.entry.name])).toEqual([['new', 'new'], ['existing', 'Old'], ['bad', 'nonsense'], ['new', 'x'], ['bad', '']]);
  });

  it('takes groups from the file in the spelling of the list, a choice in the preview wins', () => {
    const file = [{ url: 'https://github.com/a/x', groups: ['HOMELAB', 'Other'] }, { url: 'https://github.com/a/y', groups: ['Other'] }];
    const groups = items('', file, new Map([['a/y', []]])).map((i) => (i.type === 'new' ? i.entry.groups : null));
    expect(groups).toEqual([['Homelab', 'Other'], []]);
  });
});

describe('release notes', () => {
  it('become HTML with links in a new tab', () => {
    expect(notesHtml('## New\n\n- **a** [x](https://example.com)', REPO)).toBe('<h2>New</h2>\n<ul>\n<li><strong>a</strong> <a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a></li>\n</ul>');
  });

  it('bring no script, picture, form or foreign style along', () => {
    const bad = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '![p](https://example.com/p.png)',
      '<a href="javascript:alert(1)">x</a>',
      '[x](javascript:alert(1))',
      '<div style="position:fixed" class="fixed" id="root" onclick="alert(1)">x</div>',
      '<iframe src="https://example.com"></iframe>',
      '<form action="https://example.com"><input name="password"><button>Log in</button></form>',
      '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
      '<style>body{display:none}</style>',
    ];
    for (const md of bad) expect(notesHtml(md, REPO), md).not.toMatch(/<(script|img|iframe|form|input|button|svg|style)|javascript:|style=|class=|id=|\son\w+=/i);
  });

  it('on a tile have no links', () => {
    expect(notesHtml('[x](https://example.com)', REPO, true)).toBe('<p>x</p>');
    expect(notesHtml('', REPO)).toBe('');
  });

  it('on a tile keep the names of links whose targets stand at the end', () => {
    const start = excerpt(`<!-- hint -->- Fix ([@a] - [#1])\n\n${'x '.repeat(3000)}\n\n[@a]: https://github.com/a\n[#1]: https://github.com/o/r/pull/1\n[#2]: https://github.com/o/r/pull/2`);
    expect(start).not.toContain('#2');
    expect(notesHtml(start, REPO, true)).toMatch(/^<ul>\n<li>Fix \(@a - #1\)<\/li>/);
  });

  it('shorten addresses and link numbers as on GitHub', () => {
    const link = (url: string, text: string) => `<a href="https://github.com/${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    const html = (md: string) => notesHtml(md, REPO).replace(/<\/?p>/g, '').replace(/<a [^>]*>/g, (tag) => `<a href="${/href="([^"]*)"/.exec(tag)![1]}" target="_blank" rel="noopener noreferrer">`);
    expect(html('by @a in https://github.com/o/r/pull/12')).toBe(`by @a in ${link('o/r/pull/12', '#12')}`);
    expect(html('https://github.com/x/y/issues/3')).toBe(link('x/y/issues/3', 'x/y#3'));
    expect(html('https://github.com/o/r/compare/v1.0...v1.1')).toBe(link('o/r/compare/v1.0...v1.1', 'v1.0...v1.1'));
    expect(html('Fix (#4) (x/y#5)')).toBe(`Fix (${link('o/r/issues/4', '#4')}) (${link('x/y/issues/5', 'x/y#5')})`);
    expect(notesHtml('Fix #4', REPO)).toContain('rel="noopener noreferrer"');
  });

  it('leave code, colors, own link texts and other addresses alone', () => {
    expect(notesHtml('`#4` #12ab a#5', REPO)).toBe('<p><code>#4</code> #12ab a#5</p>');
    expect(notesHtml('[#4](https://example.com/4)', REPO)).toContain('href="https://example.com/4"');
    expect(notesHtml('https://github.com/o/r/pull/12/files', REPO)).toContain('>https://github.com/o/r/pull/12/files<');
    expect(notesHtml('https://github.com/o/r/pull/12 #4', REPO, true)).toBe('<p>#12 #4</p>');
  });
});

describe('check now', () => {
  it('counts repos with a newer release than before, and errors', () => {
    const [a, b, c] = [repo('o/a', 1, { isNew: true }), repo('o/b', 1), repo('o/c', null)];
    const before = newestOf([a, b, c]);
    expect(checkResult(before, [a, b, c])).toEqual({ found: 0, failed: 0 });
    const newer = { ...b, isNew: true, latest: { ...b.latest!, at: '2026-12-09T00:00:00Z' } };
    expect(checkResult(before, [a, newer, { ...c, error: { reason: 'notFound', status: null } }])).toEqual({ found: 1, failed: 1 });
  });
});
