// The data of the app, without any code, so the page can use the types too.
import type { Interval, Kind } from './kinds.ts';

export interface Release {
  id: number; // GitHub's
  tag: string;
  name: string;
  notes: string;
  url: string;
  at: string; // published, UTC
  kind: Kind;
}

// A release without its notes, which can be long; enough for everything but showing them.
export type ReleaseInfo = Omit<Release, 'notes'>;

export type RepoError = 'notFound' | 'network' | 'github';

export interface Repo {
  id: number;
  owner: string;
  name: string;
  etag: string | null;
  checkedAt: string | null;
  error: RepoError | null;
  errorStatus: number | null;
  kinds: Kind[] | null; // null: like all repos
  seenUntil: string | null; // null: never checked
}

export interface Group {
  id: number;
  name: string;
}

export interface Settings {
  interval: Interval;
  kinds: Kind[];
}

export interface NotifySettings {
  on: boolean;
  url: string;
  appUrl: string; // where a tap on the message leads
  lang: 'en' | 'de';
  error: { at: string; reason: 'unreachable' | 'rejected'; status?: number } | null;
}

export interface ApiKeyView {
  id: number;
  name: string;
  write: boolean;
  expiresAt: string | null;
  usedAt: string | null;
}

export interface CheckView {
  running: boolean;
  done: number;
  total: number;
  pausedUntil: string | null; // GitHub's limit is reached
  badToken: boolean; // GitHub refuses the token
  failed: boolean; // the last check could not save everything; the log says why
}

export interface AppUpdateView {
  version: string;
  url: string;
}
