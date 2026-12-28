// Starts the app. All settings come from environment variables, see README.md.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SetupError } from '../core/account.ts';
import { start } from './start.ts';

const root = resolve(import.meta.dirname, '..', '..');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string };
const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

// an empty variable counts as not set, as Docker Compose passes missing ones on
const env = (name: string) => process.env[name]?.trim() || undefined;
const optional = <K extends string>(key: K, value: string | undefined) => (value ? ({ [key]: value } as Record<K, string>) : {});

try {
  const running = await start({
    dataDir: env('SPOTTER_DATA') ?? resolve(root, 'data'),
    port: Number(env('SPOTTER_PORT') ?? 3000),
    ...optional('user', env('SPOTTER_USER')),
    ...optional('password', process.env.SPOTTER_PASSWORD),
    ...optional('githubToken', env('GITHUB_TOKEN')),
    ...optional('ntfyToken', env('NTFY_TOKEN')),
    staticDir: resolve(root, 'dist', 'ui'),
    licensesFile: resolve(root, 'dist', 'THIRD_PARTY_LICENSES.txt'),
    version,
    log,
  });
  log(`Repo Release Spotter ${version} listens on port ${running.port}`);
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    void running.close().then(() => process.exit(0));
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
} catch (e) {
  console.error(e instanceof SetupError ? e.message : e);
  process.exit(1);
}
