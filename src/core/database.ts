import { DatabaseSync } from 'node:sqlite';

// Each entry brings the database from one version to the next; PRAGMA user_version counts them. Never change an
// entry that was released, add a new one.
const MIGRATIONS = [
  `CREATE TABLE repos (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     owner TEXT NOT NULL COLLATE NOCASE,
     name TEXT NOT NULL COLLATE NOCASE,
     added_at TEXT NOT NULL,
     etag TEXT,
     checked_at TEXT,
     error TEXT,
     error_status INTEGER,
     kinds TEXT,
     seen_until TEXT,
     UNIQUE (owner, name)
   ) STRICT;
   CREATE TABLE releases (
     repo_id INTEGER NOT NULL REFERENCES repos (id) ON DELETE CASCADE,
     github_id INTEGER NOT NULL,
     tag TEXT NOT NULL,
     name TEXT NOT NULL,
     url TEXT NOT NULL,
     published_at TEXT NOT NULL,
     kind TEXT NOT NULL,
     notes TEXT NOT NULL,
     PRIMARY KEY (repo_id, github_id)
   ) STRICT;
   CREATE TABLE groups (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     key TEXT NOT NULL UNIQUE
   ) STRICT;
   CREATE TABLE repo_groups (
     repo_id INTEGER NOT NULL REFERENCES repos (id) ON DELETE CASCADE,
     group_id INTEGER NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
     PRIMARY KEY (repo_id, group_id)
   ) STRICT, WITHOUT ROWID;
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
   CREATE TABLE account (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     username TEXT NOT NULL,
     password_hash TEXT NOT NULL,
     env_hash TEXT NOT NULL,
     failures INTEGER NOT NULL DEFAULT 0,
     locked_until INTEGER NOT NULL DEFAULT 0
   ) STRICT;
   CREATE TABLE sessions (hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) STRICT, WITHOUT ROWID;
   CREATE TABLE api_keys (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     hash TEXT NOT NULL UNIQUE,
     can_write INTEGER NOT NULL,
     expires_at INTEGER,
     used_at INTEGER
   ) STRICT;`,
];

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  // temp_store: long release notes make SQLite write a temporary file, which a read-only container does not allow
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA temp_store = MEMORY;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version > MIGRATIONS.length) {
    db.close();
    throw new Error('The database was written by a newer version of the app. Start that version again.');
  }
  for (let v = version; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return db;
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    // after some errors, such as a full disk, SQLite has rolled back by itself; a second try would hide the error
    if (db.isTransaction) db.exec('ROLLBACK');
    throw e;
  }
}
