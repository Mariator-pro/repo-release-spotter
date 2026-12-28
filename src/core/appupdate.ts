// Looks for a newer version of the app itself, by the redirect of its latest release: no API, no token.
import type { AppUpdateView } from './types.ts';
import { isNewer } from './version.ts';

export const APP_REPO = 'https://github.com/Mariator-pro/repo-release-spotter';
const DAY = 24 * 3600_000;

export async function newerVersion(current: string, repo = APP_REPO): Promise<AppUpdateView | undefined> {
  try {
    const res = await fetch(`${repo}/releases/latest`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(15_000) });
    const tag = /\/releases\/tag\/(v?\d+(?:\.\d+)*)$/.exec(res.headers.get('location') ?? '')?.[1];
    return tag && isNewer(tag, current) ? { version: tag.replace(/^v/, ''), url: `${repo}/releases/tag/${tag}` } : undefined;
  } catch {
    return undefined; // offline: the next day tries again
  }
}

// Looks now and once a day; tells when there is something newer. Returns what ends it.
export function watchVersion(current: string, onNewer: (u: AppUpdateView) => void, repo = APP_REPO): () => void {
  const look = () => void newerVersion(current, repo).then((u) => u && onNewer(u));
  look();
  const timer = setInterval(look, DAY);
  return () => clearInterval(timer);
}
