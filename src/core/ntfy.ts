// Sends messages to a topic of ntfy.
import { AppError } from './errors.ts';
import type { Found } from './checker.ts';
import type { NotifySettings } from './types.ts';

const MAX_NAMED = 20; // ntfy turns a message over 4096 bytes into an attachment

// The address with its topic, as entered; throws what is wrong with it.
export function ntfyAddress(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new AppError('ntfyAddress');
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash) throw new AppError('ntfyAddress');
  const topic = url.pathname.replace(/^\/|\/$/g, '');
  if (!topic) throw new AppError('ntfyTopic');
  if (!/^[-\w]{1,64}$/.test(topic)) throw new AppError('ntfyAddress');
  return `${url.origin}/${topic}`;
}

const TEXTS = {
  en: {
    one: '1 repo with a new release',
    many: (n: number) => `${n} repos with new releases`,
    more: (n: number) => `${n} more`,
    test: 'Test message. The app reports new releases here.',
  },
  de: {
    one: '1 Repo mit neuem Release',
    many: (n: number) => `${n} Repos mit neuen Releases`,
    more: (n: number) => `${n} weitere`,
    test: 'Testmeldung. Hier meldet die App neue Releases.',
  },
};

export function foundText(found: Found[], lang: 'en' | 'de'): string {
  const t = TEXTS[lang];
  const names = found.slice(0, MAX_NAMED).map((f) => `${f.repo.name} ${f.release.tag}`);
  if (found.length > MAX_NAMED) names.push(t.more(found.length - MAX_NAMED));
  return `${found.length === 1 ? t.one : t.many(found.length)}: ${names.join(', ')}`;
}

export const testText = (lang: 'en' | 'de') => TEXTS[lang].test;

export type Delivery = { reason: 'unreachable' | 'rejected'; status?: number } | null; // null: delivered

export async function sendNtfy(to: Pick<NotifySettings, 'url' | 'appUrl'>, message: string, token?: string, timeout = 10_000): Promise<Delivery> {
  try {
    const res = await fetch(to.url, {
      method: 'POST',
      body: message,
      // a redirect could carry the token to another address
      redirect: 'manual',
      headers: {
        Title: 'Repo Release Spotter',
        ...(to.appUrl ? { Click: to.appUrl } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(timeout),
    });
    await res.body?.cancel();
    return res.ok ? null : { reason: 'rejected', ...(res.status ? { status: res.status } : {}) };
  } catch {
    return { reason: 'unreachable' };
  }
}
