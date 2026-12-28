// What the server and the page (or another program) send each other.
import type { ErrorCode } from '../core/errors.ts';
import type { Interval, Kind } from '../core/kinds.ts';
import type { ApiKeyView, AppUpdateView, CheckView, Group, NotifySettings, RepoError } from '../core/types.ts';

export type { ApiKeyView, AppUpdateView, CheckView, ErrorCode, Group, Interval, Kind, RepoError };

export interface ReleaseHead {
  tag: string;
  name: string;
  url: string;
  at: string;
  kind: Kind;
}

// A release with its full notes, from GET /api/repos/:id/releases
export interface ReleaseView extends ReleaseHead {
  notes: string;
  isNew: boolean;
}

export interface RepoView {
  id: number;
  owner: string;
  name: string;
  groups: number[];
  kinds: Kind[] | null; // null: like all repos
  isNew: boolean;
  latest: (ReleaseHead & { excerpt: string }) | null; // newest release of the chosen kinds
  shown: number; // how many releases of the chosen kinds there are
  empty: 'unchecked' | 'noReleases' | 'noMatch' | null; // why there is no latest release
  error: { reason: RepoError; status: number | null } | null;
}

export interface NotifyView {
  on: boolean;
  url: string;
  error: NotifySettings['error'];
  hasToken: boolean;
}

export interface StateView {
  repos: RepoView[];
  groups: Group[];
  check: CheckView;
  lastCheck: string | null;
  interval: Interval;
  kinds: Kind[];
  hasToken: boolean; // GITHUB_TOKEN is set
  appUpdate: AppUpdateView | null;
  login: { user: string; notify: NotifyView } | null; // only for a logged-in browser
}

export interface AddedView {
  added: number;
  existing: number;
  invalid: number;
}

export type SeenView = { id: number; seenUntil: string }[]; // sent back to undo it

export interface ErrorView {
  code: ErrorCode;
  error: string;
  until?: string; // locked
  reason?: string; // ntfyFailed
  status?: number; // ntfyFailed
}
