import { describe, expect, it, vi, afterEach } from 'vitest';
import { Account, LOCK_MS, SESSION_MS, SetupError } from '../src/core/account.ts';
import { ApiKeys } from '../src/core/apikeys.ts';
import { openDatabase } from '../src/core/database.ts';
import { later, PASSWORD, USER } from './helpers.ts';

afterEach(() => void vi.useRealTimers());

function setUp() {
  const db = openDatabase(':memory:');
  later(() => db.close());
  return { db, account: new Account(db) };
}
const code = (p: Promise<unknown>) => p.then(() => 'fine', (e: { code?: string }) => e.code ?? String(e));

describe('the account', () => {
  it('needs username and a long password for the first start', async () => {
    const { account } = setUp();
    await expect(account.setUp(undefined, PASSWORD)).rejects.toThrow('SPOTTER_USER');
    await expect(account.setUp(USER, undefined)).rejects.toThrow('SPOTTER_PASSWORD');
    await expect(account.setUp(USER, 'fourteen chars')).rejects.toThrow(SetupError);
    await account.setUp(USER, 'fifteen chars!!');
    await account.setUp(undefined, undefined); // later starts need neither
    expect(account.username()).toBe(USER);
  });

  it('keeps no password in plain text', async () => {
    const { db, account } = setUp();
    await account.setUp(USER, PASSWORD);
    const session = await account.logIn(USER, PASSWORD);
    const all = JSON.stringify([db.prepare('SELECT * FROM account').all(), db.prepare('SELECT * FROM sessions').all()]);
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain(session);
    expect(all).toContain('argon2id$19456$2$1$');
  });

  it('a password changed in the app survives a restart, a new one in the environment replaces it', async () => {
    const { account } = setUp();
    await account.setUp(USER, PASSWORD);
    const session = await account.logIn(USER, PASSWORD);
    await account.changePassword(PASSWORD, 'changed in the app');
    expect(account.isLoggedIn(session)).toBe(false);
    await account.setUp(USER, PASSWORD);
    expect(await code(account.logIn(USER, PASSWORD))).toBe('wrongLogin');
    const other = await account.logIn(USER, 'changed in the app');
    await account.setUp(USER, 'new in the environment');
    expect(account.isLoggedIn(other)).toBe(false);
    expect(await code(account.logIn(USER, 'new in the environment'))).toBe('fine');
  });

  it('locks for 15 minutes after 5 wrong attempts, also for the right password; logins go on', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { account } = setUp();
    await account.setUp(USER, PASSWORD);
    const session = await account.logIn(USER, PASSWORD);
    // all at once: none slips past
    const answers = await Promise.all(Array.from({ length: 7 }, (_, i) => code(account.logIn(i % 2 ? USER : 'someone', 'wrong'))));
    expect(answers).toEqual([...Array<string>(4).fill('wrongLogin'), 'locked', 'locked', 'locked']);
    expect(await code(account.logIn(USER, PASSWORD))).toBe('locked');
    expect(account.isLoggedIn(session)).toBe(true);
    vi.setSystemTime(Date.now() + LOCK_MS + 1000);
    expect(await code(account.logIn(USER, 'wrong'))).toBe('wrongLogin');
    expect(await code(account.logIn(USER, PASSWORD))).toBe('fine');
  });

  it('a right login starts the count anew, a wrong username counts', async () => {
    const { account } = setUp();
    await account.setUp(USER, PASSWORD);
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) expect(await code(account.logIn('other', PASSWORD))).toBe('wrongLogin');
      expect(await code(account.logIn(USER, PASSWORD))).toBe('fine');
    }
  });

  it('a login ends after 7 days', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { account } = setUp();
    await account.setUp(USER, PASSWORD);
    const session = await account.logIn(USER, PASSWORD);
    vi.setSystemTime(Date.now() + SESSION_MS - 1000);
    expect(account.isLoggedIn(session)).toBe(true);
    vi.setSystemTime(Date.now() + 1000);
    expect(account.isLoggedIn(session)).toBe(false);
  });

  it('a new password needs the current one and 15 characters', async () => {
    const { account } = setUp();
    await account.setUp(USER, PASSWORD);
    expect(await code(account.changePassword(PASSWORD, 'short'))).toBe('passwordLength');
    expect(await code(account.changePassword('wrong', 'a new long password'))).toBe('wrongPassword');
    expect(await code(account.changePassword(PASSWORD, 'a new long password'))).toBe('fine');
  });
});

describe('API keys', () => {
  it('are kept as a hash, found by their value, gone after their time', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { db } = setUp();
    const keys = new ApiKeys(db);
    const key = keys.create({ name: ' Homepage ', days: 30 });
    expect(key).toMatch(/^rrs_[\w-]{43}$/);
    expect(JSON.stringify(db.prepare('SELECT * FROM api_keys').all())).not.toContain(key);
    expect(keys.list()).toMatchObject([{ name: 'Homepage', write: false, usedAt: null }]);
    expect(keys.find(key)).toMatchObject({ write: false });
    expect(keys.list()[0]!.usedAt).not.toBeNull();
    vi.setSystemTime(Date.now() + 30 * 24 * 3600_000);
    expect(keys.find(key)).toBeUndefined();
    expect(keys.find('rrs_other')).toBeUndefined();
  });

  it('need a name and a known time', () => {
    const keys = new ApiKeys(setUp().db);
    expect(() => keys.create({ name: ' ' })).toThrow('name');
    expect(() => keys.create({ name: 'x', days: 7 })).toThrow('Invalid');
    expect(() => keys.create({ name: 'x', write: 'yes' })).toThrow('Invalid');
  });
});
