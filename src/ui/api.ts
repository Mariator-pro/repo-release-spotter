import { useEffect, useState } from 'react';
import type { CheckView, ErrorView, StateView } from '../server/api.ts';
import type { Texts } from './texts.ts';
import { time } from './dates.ts';

// A request the server refused, with its answer.
export class ApiError extends Error {
  view: ErrorView;
  constructor(view: ErrorView) {
    super(view.error);
    this.view = view;
  }
}

let loggedOut = () => {}; // the page shows the login

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, { method, ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = (await res.json().catch(() => undefined)) as unknown;
  if (res.ok) return data as T;
  const view = (data as ErrorView | undefined)?.code ? (data as ErrorView) : ({ code: 'internal', error: res.statusText } as ErrorView);
  if (view.code === 'notLoggedIn') loggedOut();
  throw new ApiError(view);
}

export const get = <T>(path: string) => request<T>('GET', path);
export const post = <T = void>(path: string, body: unknown = {}) => request<T>('POST', path, body);
export const patch = <T = void>(path: string, body: unknown) => request<T>('PATCH', path, body);
export const remove = <T = void>(path: string) => request<T>('DELETE', path, {});

// The error in the interface language; anything but an answer of the server is a lost connection.
export function errorText(t: Texts, e: unknown): string {
  if (!(e instanceof ApiError)) return t.noConnection;
  const text = t.errors[e.view.code];
  return typeof text === 'string' ? text : (text as (p: object) => string)({ ...e.view, time: (iso: string) => time(iso, t.locale) });
}

export type Connection = { login: 'unknown' | 'out' | 'in'; state?: StateView; connected: boolean };

// The live state over one connection that the browser opens again by itself; `logIn` starts it after the login.
export function useServer(): Connection & { logIn: () => void; logOut: () => void } {
  const [login, setLogin] = useState<Connection['login']>('unknown');
  const [state, setState] = useState<StateView>();
  const [connected, setConnected] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const out = login === 'out';
  useEffect(() => {
    loggedOut = () => {
      setLogin('out');
      setState(undefined);
    };
  }, []);
  useEffect(() => {
    if (out) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const events = new EventSource('/api/events');
    events.addEventListener('state', (e) => {
      setState(JSON.parse((e as MessageEvent<string>).data) as StateView);
      setLogin('in');
      setConnected(true);
    });
    events.addEventListener('check', (e) => {
      const check = JSON.parse((e as MessageEvent<string>).data) as CheckView;
      setState((s) => s && { ...s, check });
    });
    events.onerror = () => {
      setConnected(false);
      // closed for good: the login ended (asking shows the login page), or a proxy answered for the app
      if (events.readyState !== EventSource.CLOSED) return;
      void get('/api/state').catch(() => {});
      retry = setTimeout(() => setAttempt((n) => n + 1), 5000);
    };
    return () => {
      clearTimeout(retry);
      events.close();
    };
  }, [out, attempt]);
  return { login, state, connected, logIn: () => setLogin('unknown'), logOut: () => loggedOut() };
}
