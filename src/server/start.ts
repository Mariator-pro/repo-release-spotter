// Puts database, core and web server together; used by main.ts, by Vite in development and in tests.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { watchVersion } from '../core/appupdate.ts';
import { openDatabase } from '../core/database.ts';
import { App } from './app.ts';
import { startServer } from './server.ts';

export interface StartOptions {
  dataDir: string;
  port: number;
  host?: string;
  user?: string;
  password?: string;
  githubToken?: string;
  githubApi?: string;
  ntfyToken?: string;
  staticDir?: string;
  licensesFile?: string;
  version?: string; // with it, the app looks for a newer version of itself
  appRepo?: string;
  log?: (line: string) => void;
}

export async function start(o: StartOptions) {
  mkdirSync(o.dataDir, { recursive: true });
  const db = openDatabase(join(o.dataDir, 'spotter.db'));
  try {
    const app = new App({ ...o, db });
    await app.account.setUp(o.user, o.password);
    const server = await startServer({ ...o, app });
    const stopWatching = o.version
      ? watchVersion(
          o.version,
          (u) => {
            app.appUpdate = u;
            app.onState();
          },
          o.appRepo,
        )
      : () => {};
    app.checker.checkAll();
    return {
      app,
      port: server.port,
      close: async () => {
        stopWatching();
        await app.checker.close();
        await server.close();
        db.close();
      },
    };
  } catch (e) {
    db.close();
    throw e;
  }
}
