import { useEffect, useState } from 'react';
import type { ReleaseView, RepoView } from '../server/api.ts';
import { errorText, get } from './api.ts';
import type { Texts } from './texts.ts';
import { usePrefs } from './usePrefs.ts';

export const repoError = (t: Texts, e: NonNullable<RepoView['error']>) => (e.reason === 'github' ? t.repoError.github(e.status) : t.repoError[e.reason]);

// All kept releases of a repo with their full notes, asked for again when the repo changes.
export function useReleases(repo: RepoView): { releases?: ReleaseView[]; error?: string } {
  const { t } = usePrefs();
  const [answer, setAnswer] = useState<{ releases?: ReleaseView[]; error?: unknown }>({});
  const state = [repo.latest?.tag, repo.latest?.at, repo.isNew, repo.shown, repo.kinds?.join()].join(' ');
  useEffect(() => {
    let current = true;
    get<ReleaseView[]>(`/api/repos/${repo.id}/releases`).then(
      (releases) => current && setAnswer({ releases }),
      (error: unknown) => current && setAnswer((a) => ({ ...a, error })),
    );
    return () => {
      current = false;
    };
  }, [repo.id, state]);
  return { ...(answer.releases ? { releases: answer.releases } : {}), ...(answer.error ? { error: errorText(t, answer.error) } : {}) };
}
