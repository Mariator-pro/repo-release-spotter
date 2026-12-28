import { Button, Card } from '@heroui/react';
import type { RepoView } from '../../server/api.ts';
import { groupNames } from '../listView.ts';
import { repoError } from '../releases.ts';
import { usePrefs } from '../usePrefs.ts';
import { GearButton, GroupChips, KindChip, Notes, ReleaseDate, RepoTitle, SeenButton, StatusChips } from './RepoParts.tsx';
import { EmptyText, ErrorText, type RepoActions } from './RepoViews.tsx';

// On phones only new releases show the start of their notes; every other repo is a short tile that opens them.
export function PhoneTiles({ repos, ...a }: { repos: RepoView[] } & RepoActions) {
  const { t } = usePrefs();
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {repos.map((r) => {
        const head = (
          <>
            <span className="flex w-full min-w-0 items-center gap-2">
              <RepoTitle repo={r} className="flex-1" />
              <StatusChips repo={r} />
            </span>
            <span className="flex h-6 w-full min-w-0 items-center gap-2.5 overflow-hidden">
              {r.latest ? (
                <>
                  <span className="min-w-0 truncate font-mono text-[13px] font-medium">{r.latest.tag}</span>
                  <ReleaseDate at={r.latest.at} />
                  <KindChip kind={r.latest.kind} />
                </>
              ) : r.error ? (
                <span className="truncate text-[13px] text-danger">{repoError(t, r.error)}</span>
              ) : (
                <EmptyText repo={r} />
              )}
              <span className="flex h-5 min-w-0 flex-1 flex-wrap gap-1 overflow-hidden">
                <GroupChips names={groupNames(r, a.names)} />
              </span>
            </span>
          </>
        );
        return (
          <li key={r.id}>
            {r.isNew && r.latest ? (
              <Card className="gap-1 p-4">
                {head}
                <div className="mt-2 max-h-[108px] overflow-hidden">
                  {r.error && <ErrorText repo={r} />}
                  <Notes short repo={r} markdown={r.latest.excerpt} />
                </div>
                <div className="mt-2 flex items-center gap-2 border-t border-separator pt-3">
                  <span className="-ml-3">
                    <GearButton repo={r} onPress={() => a.onSettings(r)} />
                  </span>
                  <Button size="sm" variant="outline" className="flex-1 px-2" aria-label={t.showMoreOf(r.name)} onPress={() => a.onMore(r)}>
                    {t.showMore}
                  </Button>
                  <SeenButton size="tile" className="flex-1 px-2" repo={r} onSeen={() => a.onSeen(r)} />
                </div>
              </Card>
            ) : (
              <button type="button" className="card card--default w-full cursor-pointer gap-1 px-4 py-3 text-left active:bg-default" onClick={() => a.onMore(r)}>
                {head}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
