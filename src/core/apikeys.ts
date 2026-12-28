// API keys of other programs. Only their hash is kept; the key itself shows once, when it is made.
import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { AppError } from './errors.ts';
import type { ApiKeyView } from './types.ts';

export const KEY_PREFIX = 'rrs_';
export const KEY_DAYS = [30, 90, 365] as const;
const DAY = 24 * 3600_000;

interface Row {
  id: number;
  name: string;
  can_write: number;
  expires_at: number | null;
  used_at: number | null;
}

const hashOf = (key: string) => createHash('sha256').update(key).digest('base64url');
const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

export class ApiKeys {
  #db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  list(): ApiKeyView[] {
    return (this.#db.prepare('SELECT * FROM api_keys ORDER BY id').all() as unknown as Row[]).map((k) => ({
      id: k.id,
      name: k.name,
      write: k.can_write === 1,
      expiresAt: iso(k.expires_at),
      usedAt: iso(k.used_at),
    }));
  }

  create(o: { name?: unknown; write?: unknown; days?: unknown }): string {
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name || name.length > 50) throw new AppError('keyName');
    const days = o.days ?? null;
    if (days !== null && !(KEY_DAYS as readonly unknown[]).includes(days)) throw new AppError('invalidRequest');
    if (o.write !== undefined && typeof o.write !== 'boolean') throw new AppError('invalidRequest');
    const key = KEY_PREFIX + randomBytes(32).toString('base64url');
    this.#db
      .prepare('INSERT INTO api_keys (name, hash, can_write, expires_at) VALUES (?, ?, ?, ?)')
      .run(name, hashOf(key), o.write ? 1 : 0, days === null ? null : Date.now() + (days as number) * DAY);
    return key;
  }

  // The key and its right, undefined if it is unknown or expired. Remembers the use, at most once a minute.
  find(key: string): { id: number; write: boolean } | undefined {
    const row = this.#db.prepare('SELECT * FROM api_keys WHERE hash = ?').get(hashOf(key)) as Row | undefined;
    const now = Date.now();
    if (!row || (row.expires_at !== null && row.expires_at <= now)) return undefined;
    if (row.used_at === null || now - row.used_at >= 60_000) this.#db.prepare('UPDATE api_keys SET used_at = ? WHERE id = ?').run(now, row.id);
    return { id: row.id, write: row.can_write === 1 };
  }

  remove(id: number): void {
    if (!this.#db.prepare('DELETE FROM api_keys WHERE id = ?').run(id).changes) throw new AppError('notFound');
  }

  removeAll(): void {
    this.#db.exec('DELETE FROM api_keys');
  }
}
