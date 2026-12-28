import { Button, buttonVariants, Card, ListBox } from '@heroui/react';
import { useState, type CSSProperties } from 'react';
import type { RepoView } from '../../server/api.ts';
import type { ListPrefs, SortKey } from '../listView.ts';
import { date } from '../dates.ts';
import { groupNames, startsDescending } from '../listView.ts';
import { repoError, useReleases } from '../releases.ts';
import { useNarrow } from '../useNarrow.ts';
import { usePrefs } from '../usePrefs.ts';
import { ChevronIcon, OutIcon } from './icons.tsx';
import { Dialog } from './Dialog.tsx';
import { Pick } from './Fields.tsx';
import { GearButton, GroupChips, KindChip, Notes, ReleaseDate, RepoName, RepoTitle, SeenButton, StatusChips, TagLink, Waiting, NewChip } from './RepoParts.tsx';

export interface RepoActions {
  names: Map<number, string>; // of the groups
  onSeen: (repo: RepoView) => void;
  onSettings: (repo: RepoView) => void;
  onMore: (repo: RepoView) => void;
}

export const ErrorText = ({ repo }: { repo: RepoView }) => {
  const { t } = usePrefs();
  return repo.error && <p className="m-0 text-[13px] text-danger">{repoError(t, repo.error)}</p>;
};

// Why there is no release; after a failed first check the error says it.
export const EmptyText = ({ repo }: { repo: RepoView }) => {
  const { t } = usePrefs();
  return repo.empty && !(repo.error && repo.empty === 'unchecked') && <span className="text-[13px] text-muted">{t.empty[repo.empty]}</span>;
};

// One line of groups: what doesn't fit wraps out of sight, the tooltip names all.
const TileGroups = ({ names }: { names: string[] }) => (
  <span className={`flex h-5 flex-1 flex-wrap justify-end gap-1 overflow-hidden ${names.length ? 'min-w-[92px]' : 'min-w-0'}`} title={names.join(', ')}>
    <GroupChips names={names} />
  </span>
);

export function Tiles({ repos, ...a }: { repos: RepoView[] } & RepoActions) {
  const { t } = usePrefs();
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(330px,100%),1fr))] gap-4 p-0">
      {repos.map((r) => (
        <li key={r.id} className="flex min-w-0">
          <Card className="w-full gap-0 px-5 pt-4 pb-4">
            <div className="flex min-h-6 items-center gap-2">
              <RepoTitle repo={r} />
              <TileGroups names={groupNames(r, a.names)} />
              {(r.error || r.isNew) && (
                <span className="flex shrink-0 gap-1">
                  <StatusChips repo={r} />
                </span>
              )}
            </div>
            <div className="mt-1 flex min-h-6 min-w-0 items-center gap-2.5">
              {r.latest ? (
                <>
                  <TagLink release={r.latest} />
                  <ReleaseDate at={r.latest.at} />
                  <KindChip kind={r.latest.kind} />
                </>
              ) : (
                <EmptyText repo={r} />
              )}
            </div>
            <div className="mt-3 h-[108px] overflow-hidden">
              {r.error ? <ErrorText repo={r} /> : null}
              {r.latest ? <Notes short repo={r} markdown={r.latest.excerpt} /> : !r.error && <p className="m-0 text-[13px] text-muted">{t.emptyText[r.empty ?? 'unchecked']}</p>}
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 border-t border-separator pt-3">
              <span className="mr-auto">
                <GearButton repo={r} onPress={() => a.onSettings(r)} />
              </span>
              {r.latest && (
                <Button size="sm" variant="outline" aria-label={t.showMoreOf(r.name)} onPress={() => a.onMore(r)}>
                  {t.showMore}
                </Button>
              )}
              {r.isNew && <SeenButton size="tile" repo={r} onSeen={() => a.onSeen(r)} />}
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

const COLUMNS = [
  { id: 'name', width: 'minmax(0,2fr)' },
  { id: 'status', width: '104px' },
  { id: 'release', width: 'minmax(0,0.9fr)' },
  { id: 'date', width: '96px' },
  { id: 'kind', width: '100px' },
  { id: 'groups', width: 'minmax(0,1fr)' },
] as const;
const ACTIONS = '104px 32px 32px'; // seen, settings, open

export function List({ repos, prefs, onSort, ...a }: { repos: RepoView[]; prefs: ListPrefs; onSort: (key: SortKey, descending: boolean) => void } & RepoActions) {
  const { t } = usePrefs();
  const columns = COLUMNS.filter((c) => !(prefs.hidden as readonly string[]).includes(c.id));
  const style = { '--cols': `${columns.map((c) => c.width).join(' ')} ${ACTIONS}` } as CSSProperties;
  return (
    <Card className="repo-list gap-0 overflow-hidden p-0" style={style}>
      <div className="repo-head">
        {columns.map(({ id }) =>
          id === 'release' ? (
            <span key={id} className="text-xs font-medium text-muted">
              {t.column.release}
            </span>
          ) : (
            <button
              key={id}
              type="button"
              className="flex cursor-pointer items-center gap-1 rounded text-xs font-medium text-muted hover:text-foreground"
              aria-label={`${t.sortByColumn(t.column[id])}${prefs.sort === id ? `, ${t.orders[id][prefs.descending ? 1 : 0]}` : ''}`}
              onClick={() => onSort(id, prefs.sort === id ? !prefs.descending : startsDescending(id))}
            >
              {t.column[id]}
              {prefs.sort === id && <ChevronIcon size={13} className={prefs.descending ? '' : 'rotate-180'} />}
            </button>
          ),
        )}
      </div>
      <ul className="m-0 list-none divide-y divide-separator p-0">
        {repos.map((r) => {
          const shown = (id: string) => columns.some((c) => c.id === id);
          return (
            <li key={r.id}>
              {/* a click anywhere on the row opens the release notes; the button at its end does the same for the keyboard */}
              <div
                className="repo-row"
                onClick={(e) => {
                  if (!(e.target as Element).closest('a, button') && !getSelection()?.toString()) a.onMore(r);
                }}
              >
                <span className="cell-name max-w-full truncate text-sm">
                  <RepoName repo={r} />
                </span>
                {shown('status') && (
                  <span className="cell-status flex gap-1">
                    <StatusChips repo={r} />
                  </span>
                )}
                <span className="cell-release flex max-w-full min-w-0">{r.latest ? <TagLink release={r.latest} /> : <EmptyText repo={r} />}</span>
                {shown('date') && <span className="cell-date">{r.latest && <ReleaseDate at={r.latest.at} />}</span>}
                {shown('kind') && (
                  <span className="cell-kind">
                    {r.latest && (r.latest.kind === 'stable' ? <span className="only-wide text-[13px] text-muted">{t.kind.stable}</span> : <KindChip kind={r.latest.kind} />)}
                  </span>
                )}
                {shown('groups') && (
                  <span className="cell-groups flex max-w-full min-w-0 flex-wrap gap-1">
                    <GroupChips names={groupNames(r, a.names)} />
                  </span>
                )}
                <span className="cell-seen">{r.isNew && <SeenButton size="row" repo={r} onSeen={() => a.onSeen(r)} />}</span>
                <span className="cell-gear">
                  <GearButton repo={r} onPress={() => a.onSettings(r)} />
                </span>
                <span className="cell-open">
                  <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label={t.showMoreOf(r.name)} onPress={() => a.onMore(r)}>
                    <ChevronIcon size={16} className="-rotate-90" />
                  </Button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// The releases of a repo: all versions on the left (on a phone in a field above), the notes of the chosen one beside.
export function NotesDialog({ repo, names, onSeen, onSettings, onClose }: { repo: RepoView; names: Map<number, string>; onSeen: (repo: RepoView) => void; onSettings: (repo: RepoView) => void; onClose: () => void }) {
  const { t } = usePrefs();
  const narrow = useNarrow();
  const { releases, error } = useReleases(repo);
  const [tag, setTag] = useState<string>(); // none chosen: the newest, also when a newer one appears
  const release = releases?.find((r) => r.tag === tag) ?? releases?.[0];
  const several = releases !== undefined && releases.length > 1;
  return (
    <Dialog
      size="lg"
      page
      className="sm:max-w-[980px]"
      action={<GearButton repo={repo} onPress={() => onSettings(repo)} />}
      onClose={onClose}
      title={
        narrow ? (
          <RepoTitle repo={repo} />
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <RepoName repo={repo} className="text-[17px]" />
            <GroupChips names={groupNames(repo, names)} />
          </span>
        )
      }
      footer={
        !narrow
          ? repo.isNew && <Button onPress={() => onSeen(repo)}>{t.markSeen}</Button>
          : release && (
              <>
                <a href={release.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'outline' })}>
                  {t.openOnGitHub}
                  <OutIcon size={12} />
                </a>
                {repo.isNew && <SeenButton size="tile" repo={repo} onSeen={() => onSeen(repo)} />}
              </>
            )
      }
    >
      <ErrorText repo={repo} />
      {!releases ? (
        <Waiting error={error} />
      ) : !release ? (
        !(repo.error && repo.empty === 'unchecked') && <p className="m-0 text-sm text-muted">{t.emptyText[repo.empty ?? 'noMatch']}</p>
      ) : (
        <div className={several ? 'flex flex-col gap-4 md:h-[min(62vh,640px)] md:flex-row md:gap-6' : ''}>
          {several && (
            <>
              <Pick
                className="w-full md:hidden"
                label={t.versions}
                value={release.tag}
                options={releases.map((r) => ({ id: r.tag, name: [r.tag, date(r.at, t.locale), ...(r.isNew ? [t.isNew] : [])].join(', ') }))}
                onChange={setTag}
              />
              <ListBox
                aria-label={t.versions}
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={[release.tag]}
                onSelectionChange={(k) => setTag(String([...(k as Set<string>)][0]))}
                className="hidden w-56 shrink-0 overflow-y-auto border-r border-separator pr-3 md:block"
              >
                {releases.map((r) => (
                  <ListBox.Item key={r.tag} id={r.tag} textValue={r.tag} className="shrink-0 data-[selected=true]:bg-default">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 truncate font-mono text-[13px] font-medium" title={r.tag}>
                          {r.tag}
                        </span>
                        {r.isNew && <NewChip />}
                      </span>
                      <span className="text-xs text-muted">
                        {date(r.at, t.locale)}
                        {r.kind !== 'stable' && `, ${t.kind[r.kind]}`}
                      </span>
                    </span>
                  </ListBox.Item>
                ))}
              </ListBox>
            </>
          )}
          {/* the key starts every version at its top */}
          <section key={release.tag} tabIndex={several ? 0 : undefined} aria-label={release.tag} className={several ? 'min-w-0 flex-1 rounded-lg md:overflow-y-auto md:pr-2' : ''}>
            <h3 className="m-0 mb-3 flex flex-wrap items-center gap-2.5 font-normal">
              {/* on a phone the field above names the version and the button below opens it */}
              {!(narrow && several) && <TagLink release={release} className="text-[15px]! font-semibold!" />}
              <ReleaseDate at={release.at} />
              <KindChip kind={release.kind} />
              {release.isNew && <NewChip />}
              {narrow && <GroupChips names={groupNames(repo, names)} />}
            </h3>
            <Notes repo={repo} markdown={release.notes} />
          </section>
        </div>
      )}
    </Dialog>
  );
}
