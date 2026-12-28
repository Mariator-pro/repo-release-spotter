import { describe, expect, it } from 'vitest';
import { groupName, parseEntry, parseFile, parseLink, toFile } from '../src/core/links.ts';
import { kindOf } from '../src/core/kinds.ts';
import { isNewer } from '../src/core/version.ts';

describe('links', () => {
  it('read a repo from the usual forms', () => {
    for (const link of ['https://github.com/EdgeTX/edgetx', 'http://www.github.com/EdgeTX/edgetx/', 'github.com/EdgeTX/edgetx.git', ' https://github.com/EdgeTX/edgetx/releases/tag/v1?x=1#y ']) {
      expect(parseLink(link), link).toEqual({ owner: 'EdgeTX', name: 'edgetx' });
    }
    expect(parseLink('https://github.com/a/b.github.io')).toEqual({ owner: 'a', name: 'b.github.io' });
  });

  it('refuse everything else', () => {
    for (const link of ['', 'EdgeTX/edgetx', 'https://gitlab.com/a/b', 'https://github.com/a', 'https://github.com/a/..', 'https://github.com/a/.git', 'https://github.com.evil.org/a/b', 'https://evil.org/github.com/a/b', 'https://github.com/a b/c', 5, null]) {
      expect(parseLink(link), String(link)).toBeUndefined();
    }
  });
});

describe('the JSON file', () => {
  it('takes links and objects with groups and kinds', () => {
    expect(parseEntry('https://github.com/a/b').entry).toEqual({ owner: 'a', name: 'b', groups: [], kinds: null });
    expect(parseEntry({ url: 'https://github.com/a/b', groups: [' Smart  Home ', 'smart home', '', 7], kinds: ['prerelease', 'stable', 'x'] }).entry).toEqual({
      owner: 'a',
      name: 'b',
      groups: ['Smart Home'],
      kinds: ['stable', 'prerelease'],
    });
    expect(parseEntry({ url: 'https://github.com/a/b', kinds: ['x'] }).entry?.kinds).toBeNull();
  });

  it('names what is no repo', () => {
    expect(parseEntry('https://example.com/x')).toEqual({ text: 'https://example.com/x' });
    expect(parseEntry({ groups: [] })).toEqual({ text: '' });
    expect(parseEntry(null)).toEqual({ text: '' });
  });

  it('must be a list', () => {
    expect(parseFile('\uFEFF["x"]')).toEqual(['x']);
    expect(parseFile('{"a":1}')).toBeUndefined();
    expect(parseFile('nonsense')).toBeUndefined();
  });

  it('comes out as it goes in', () => {
    const file = [{ url: 'https://github.com/a/b', groups: ['G'], kinds: ['nightly'] }, { url: 'https://github.com/c/d' }];
    expect(toFile(file.map((e) => parseEntry(e).entry!))).toEqual(file);
  });
});

it('group names are trimmed and limited', () => {
  expect(groupName('  a \n b ')).toBe('a b');
  expect(groupName('x'.repeat(51))).toBe('');
  expect(groupName(3)).toBe('');
});

it('tells the kinds apart', () => {
  const kind = (tag: string, prerelease = false, name = '') => kindOf({ tag, name, prerelease });
  expect([kind('v1.0'), kind('v1.0-rc1', true), kind('nightly', true), kind('v2-nightly.3'), kind('v1', false, 'Canary build'), kind('1.0-SNAPSHOT')]).toEqual(['stable', 'prerelease', 'nightly', 'nightly', 'nightly', 'nightly']);
  // part of another word
  expect(kind('fortnightly-fix')).toBe('stable');
});

it('compares versions', () => {
  expect([isNewer('v0.2.0', '0.1.0'), isNewer('0.1.0', '0.1.0'), isNewer('0.1.0', '0.10.0')]).toEqual([true, false, false]);
});
