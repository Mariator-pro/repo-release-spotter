import { Button, Chip, Spinner, Tooltip } from '@heroui/react';
import { useMemo } from 'react';
import type { Kind, ReleaseHead, RepoView } from '../../server/api.ts';
import { date, dateTime } from '../dates.ts';
import { notesHtml } from '../notes.ts';
import { repoError } from '../releases.ts';
import { usePrefs } from '../usePrefs.ts';
import { CheckIcon, OutIcon, SettingsIcon } from './icons.tsx';

export function RepoName({ repo, className = '' }: { repo: { owner: string; name: string }; className?: string }) {
  return (
    <span className={`font-semibold ${className}`} title={`${repo.owner}/${repo.name}`}>
      <span className="font-normal text-muted">{repo.owner} /</span> {repo.name}
    </span>
  );
}

// For little room: the owner gives way first, the name stays readable.
export function RepoTitle({ repo, className = '' }: { repo: { owner: string; name: string }; className?: string }) {
  return (
    <span className={`flex min-w-0 shrink text-base font-semibold ${className}`} title={`${repo.owner}/${repo.name}`}>
      <span className="min-w-0 truncate font-normal text-muted">{repo.owner}</span>
      <span className="max-w-full min-w-0 shrink-0 truncate whitespace-pre">
        <span className="font-normal text-muted"> / </span>
        {repo.name}
      </span>
    </span>
  );
}

export function StatusChips({ repo }: { repo: RepoView }) {
  const { t } = usePrefs();
  return (
    <>
      {repo.error && (
        <Chip size="sm" variant="soft" color="danger" title={repoError(t, repo.error)}>
          {t.isError}
        </Chip>
      )}
      {repo.isNew && <NewChip />}
    </>
  );
}

export function NewChip() {
  const { t } = usePrefs();
  return (
    <Chip size="sm" variant="soft" color="warning">
      {t.isNew}
    </Chip>
  );
}

export function GroupChips({ names }: { names: string[] }) {
  return names.map((n) => (
    <Chip key={n} size="sm" variant="secondary" className="max-w-40 shrink-0" title={n}>
      <span className="truncate">{n}</span>
    </Chip>
  ));
}

// Stable is the usual case and shows nothing.
export function KindChip({ kind }: { kind: Kind }) {
  const { t } = usePrefs();
  return kind === 'stable' ? null : (
    <Chip size="sm" variant="soft" className="chip-violet">
      {t.kind[kind]}
    </Chip>
  );
}

// The version, a link to the release on GitHub.
export function TagLink({ release, className = '' }: { release: ReleaseHead; className?: string }) {
  const { t } = usePrefs();
  return (
    <a
      href={release.url}
      target="_blank"
      rel="noopener noreferrer"
      title={t.openOnGitHub}
      aria-label={t.openTag(release.tag)}
      className={`group/tag inline-flex max-w-full min-w-0 items-center rounded-md font-mono text-[13px] font-medium text-foreground underline-offset-4 hover:underline ${className}`}
    >
      <span className="truncate">{release.tag}</span>
      <OutIcon size={10} className="ml-1 shrink-0 opacity-55 group-hover/tag:opacity-100" />
    </a>
  );
}

export function ReleaseDate({ at }: { at: string }) {
  const { t } = usePrefs();
  return (
    <time dateTime={at} title={dateTime(at, t.locale)} className="text-[13px] whitespace-nowrap text-muted tabular-nums">
      {date(at, t.locale)}
    </time>
  );
}

export function Notes({ markdown, repo, short = false }: { markdown: string; repo: RepoView; short?: boolean }) {
  const { t } = usePrefs();
  const { owner, name } = repo;
  const html = useMemo(() => notesHtml(markdown, { owner, name }, short), [markdown, owner, name, short]);
  const look = short ? 'notes notes-short' : 'notes';
  if (!html) return <p className={`${look} m-0 text-muted`}>{t.noNotes}</p>;
  return <div className={look} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function SeenButton({ repo, onSeen, size, className = '' }: { repo: RepoView; onSeen: () => void; size: 'row' | 'tile'; className?: string }) {
  const { t } = usePrefs();
  return (
    <Button size="sm" variant={size === 'row' ? 'outline' : 'primary'} className={className} aria-label={t.markSeenOf(repo.name)} onPress={onSeen}>
      <CheckIcon size={16} />
      {t.seen}
    </Button>
  );
}

// The gear of a repo; a dot marks its own selection of kinds.
export function GearButton({ repo, onPress }: { repo: RepoView; onPress: () => void }) {
  const { t } = usePrefs();
  const own = repo.kinds && t.ownKinds(repo.kinds.map((k) => t.kind[k]).join(', '));
  return (
    <Tooltip delay={500} closeDelay={0}>
      <Button isIconOnly size="sm" variant="ghost" className={`relative ${own ? 'text-accent' : 'text-muted'}`} aria-label={`${t.repoSettings(repo.name)}${own ? `, ${own}` : ''}`} onPress={onPress}>
        <SettingsIcon />
        {own && <span aria-hidden="true" className="absolute top-1 right-1 size-2 max-md:top-2 max-md:right-2 rounded-full bg-accent ring-2 ring-surface" />}
      </Button>
      <Tooltip.Content>{own ?? t.repoSettingsHint}</Tooltip.Content>
    </Tooltip>
  );
}

export function Waiting({ error }: { error?: string | undefined }) {
  const { t } = usePrefs();
  return error ? (
    <p className="m-0 text-sm text-danger">{error}</p>
  ) : (
    <p role="status" className="m-0 flex items-center gap-2 text-sm text-muted">
      <Spinner size="sm" />
      {t.loading}
    </p>
  );
}
