import { describe, expect, it } from 'vitest';
import { ERRORS } from '../src/core/errors.ts';
import { TEXTS } from '../src/ui/texts.ts';

// Every text of the English interface in every language, functions where English has functions.
function shape(v: unknown): unknown {
  if (typeof v === 'function') return 'fn';
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]).sort(([a], [b]) => String(a).localeCompare(String(b))));
  return typeof v;
}

describe('texts', () => {
  it('German has all texts of English', () => {
    expect(shape(TEXTS.de)).toEqual(shape(TEXTS.en));
  });

  it('every error of the server has a text', () => {
    expect(Object.keys(TEXTS.de.errors).sort()).toEqual(Object.keys(ERRORS).sort());
  });

  it('counts in English and German', () => {
    expect([1, 3].flatMap((n) => [TEXTS.en.newCount(n), TEXTS.de.newCount(n)])).toEqual(['1 repo with new releases', '1 Repo mit neuen Releases', '3 repos with new releases', '3 Repos mit neuen Releases']);
    expect(TEXTS.de.preview(1, 2, 0)).toBe('1 neues Repo, 2 schon vorhanden');
  });

  it('names the time a locked login ends', () => {
    expect(TEXTS.de.errors.locked({ until: 'x', time: () => '12:30' })).toBe('Zu viele falsche Versuche. Ab 12:30 Uhr kannst du es wieder versuchen.');
  });
});
