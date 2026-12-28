// The one account: its password (Argon2id), the logins of browsers and the lock after wrong passwords.
import { argon2, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { transaction } from './database.ts';
import { AppError } from './errors.ts';

const derive = promisify(argon2);

export const MIN_PASSWORD = 15;
const MAX_PASSWORD = 1000;
export const SESSION_MS = 7 * 24 * 3600_000;
export const MAX_FAILURES = 5;
export const LOCK_MS = 15 * 60_000;
const COST = { memory: 19_456, passes: 2, parallelism: 1 }; // KiB

const hashOf = (value: string) => createHash('sha256').update(value).digest('base64url');

const goodPassword = (p: unknown): p is string => typeof p === 'string' && [...p].length >= MIN_PASSWORD && p.length <= MAX_PASSWORD;

async function hashPassword(password: string, salt = randomBytes(16), cost = COST): Promise<string> {
  const key = await derive('argon2id', { message: password.normalize('NFKC'), nonce: salt, tagLength: 32, ...cost });
  return ['argon2id', cost.memory, cost.passes, cost.parallelism, salt.toString('base64url'), key.toString('base64url')].join('$');
}

async function matches(password: string, stored: string): Promise<boolean> {
  const [, memory, passes, parallelism, salt, key] = stored.split('$');
  const again = await hashPassword(password, Buffer.from(salt!, 'base64url'), { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) });
  return timingSafeEqual(Buffer.from(again.split('$')[5]!), Buffer.from(key!));
}

interface Row {
  username: string;
  password_hash: string;
  env_hash: string;
  failures: number;
  locked_until: number;
}

export class SetupError extends Error {}

export class Account {
  #db: DatabaseSync;
  #turn: Promise<unknown> = Promise.resolve(); // password checks one after the other, so none slips past the lock

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  #row(): Row | undefined {
    return this.#db.prepare('SELECT * FROM account').get() as Row | undefined;
  }

  // Takes username and password from the environment: at the first start, and whenever the password there differs
  // from the one last taken.
  async setUp(user: string | undefined, password: string | undefined): Promise<void> {
    const name = user?.trim();
    const row = this.#row();
    if (!row && !name) throw new SetupError('SPOTTER_USER is missing. Set the username for the first start.');
    if (!row && !password) throw new SetupError('SPOTTER_PASSWORD is missing. Set the password for the first start.');
    if (row && name && name !== row.username) this.#db.prepare('UPDATE account SET username = ?').run(name);
    if (!password || (row && (await matches(password, row.env_hash)))) return;
    if (!goodPassword(password)) throw new SetupError(`SPOTTER_PASSWORD needs ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.`);
    const hash = await hashPassword(password);
    transaction(this.#db, () => {
      this.#db
        .prepare(
          `INSERT INTO account (id, username, password_hash, env_hash) VALUES (1, ?1, ?2, ?2)
           ON CONFLICT (id) DO UPDATE SET password_hash = ?2, env_hash = ?2, failures = 0, locked_until = 0`,
        )
        .run(name ?? row!.username, hash);
      this.#db.exec('DELETE FROM sessions');
    });
  }

  username(): string {
    return this.#row()!.username;
  }

  // Checks a password; wrong ones count, whoever sends them.
  #check(password: unknown, user: unknown, wrong: 'wrongLogin' | 'wrongPassword'): Promise<void> {
    const work = this.#turn.then(async () => {
      const row = this.#row()!;
      if (row.locked_until > Date.now()) throw new AppError('locked', { until: new Date(row.locked_until).toISOString() });
      const known = typeof password === 'string' && password.length <= MAX_PASSWORD ? password : '';
      const right = (await matches(known, row.password_hash)) && (user === undefined || (typeof user === 'string' && user.trim() === row.username));
      if (right) {
        this.#db.exec('UPDATE account SET failures = 0, locked_until = 0');
        return;
      }
      const failures = row.failures + 1;
      const until = failures >= MAX_FAILURES ? Date.now() + LOCK_MS : 0;
      this.#db.prepare('UPDATE account SET failures = ?, locked_until = ?').run(until ? 0 : failures, until);
      if (until) throw new AppError('locked', { until: new Date(until).toISOString() });
      throw new AppError(wrong);
    });
    this.#turn = work.catch(() => {});
    return work;
  }

  // Logs a browser in; returns the value for its cookie.
  async logIn(user: unknown, password: unknown): Promise<string> {
    await this.#check(password, typeof user === 'string' ? user : '', 'wrongLogin');
    const session = randomBytes(32).toString('base64url');
    this.#db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    this.#db.prepare('INSERT INTO sessions (hash, expires_at) VALUES (?, ?)').run(hashOf(session), Date.now() + SESSION_MS);
    return session;
  }

  isLoggedIn(session: string): boolean {
    const row = this.#db.prepare('SELECT expires_at FROM sessions WHERE hash = ?').get(hashOf(session)) as { expires_at: number } | undefined;
    return row !== undefined && row.expires_at > Date.now();
  }

  logOut(session: string): void {
    this.#db.prepare('DELETE FROM sessions WHERE hash = ?').run(hashOf(session));
  }

  // Changes the password and logs every browser out.
  async changePassword(current: unknown, next: unknown): Promise<void> {
    if (!goodPassword(next)) throw new AppError('passwordLength');
    await this.#check(current, undefined, 'wrongPassword');
    const hash = await hashPassword(next);
    transaction(this.#db, () => {
      this.#db.prepare('UPDATE account SET password_hash = ?').run(hash);
      this.#db.exec('DELETE FROM sessions');
    });
  }
}
