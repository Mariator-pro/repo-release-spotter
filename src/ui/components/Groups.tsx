import { Button, Input, Label, TextField } from '@heroui/react';
import { useState } from 'react';
import { MAX_GROUP_NAME } from '../../core/links.ts';
import type { Group, StateView } from '../../server/api.ts';
import { errorText, patch, post, remove } from '../api.ts';
import { useNarrow } from '../useNarrow.ts';
import { usePrefs } from '../usePrefs.ts';
import { Dialog } from './Dialog.tsx';
import { Check, ErrorLine, ReturnButton } from './Fields.tsx';
import { RepoName } from './RepoParts.tsx';

type Mode = { id: number; what: 'repos' | 'rename' | 'delete' };

export function ManageGroups({ state, onClose }: { state: StateView; onClose: () => void }) {
  const { t } = usePrefs();
  const narrow = useNarrow();
  const [name, setName] = useState('');
  const [newName, setNewName] = useState('');
  const [mode, setMode] = useState<Mode>();
  const [back, setBack] = useState<Mode>(); // the button that gets the focus back once its question or field closes
  const [error, setError] = useState<{ at: number; text: string }>(); // at 0: the field for a new group
  const repos = [...state.repos].sort((a, b) => a.name.localeCompare(b.name));
  const run = async (at: number, work: () => Promise<void>) => {
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError({ at, text: errorText(t, e) });
    }
  };
  const switchTo = (next: Mode | undefined) => {
    setError(undefined);
    if (next) setBack(next);
    setMode(next);
  };

  const row = (g: Group) => {
    if (mode?.id === g.id && mode.what === 'delete') {
      return (
        <>
          <span className="min-w-28 flex-1 text-sm">{t.deleteGroup(g.name)}</span>
          <Button size="sm" variant="tertiary" onPress={() => switchTo(undefined)}>
            {t.cancel}
          </Button>
          <Button size="sm" variant="danger" autoFocus onPress={() => void run(g.id, () => remove(`/api/groups/${g.id}`))}>
            {t.delete}
          </Button>
        </>
      );
    }
    if (mode?.id === g.id && mode.what === 'rename') {
      return (
        <form
          className="flex flex-1 gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void run(g.id, async () => {
              await patch(`/api/groups/${g.id}`, { name: newName });
              setMode(undefined);
            });
          }}
        >
          <TextField aria-label={t.groupNameHint} value={newName} onChange={setNewName} autoFocus className="flex-1">
            <Input variant="secondary" maxLength={MAX_GROUP_NAME} />
          </TextField>
          <Button type="submit" size="sm">
            {t.save}
          </Button>
          <Button size="sm" variant="tertiary" onPress={() => switchTo(undefined)}>
            {t.cancel}
          </Button>
        </form>
      );
    }
    const open = mode?.id === g.id && mode.what === 'repos';
    return (
      <>
        <span className="flex min-w-28 flex-1 flex-col">
          <span className="text-sm font-semibold">{g.name}</span>
          <span className="text-[13px] text-muted">{t.repoCount(state.repos.filter((r) => r.groups.includes(g.id)).length)}</span>
        </span>
        <Button size="sm" variant="outline" aria-expanded={open} onPress={() => switchTo(open ? undefined : { id: g.id, what: 'repos' })}>
          {open ? t.done : t.assignRepos}
        </Button>
        <ReturnButton
          size="sm"
          variant="ghost"
          focused={back?.id === g.id && back.what === 'rename'}
          onPress={() => {
            setNewName(g.name);
            switchTo({ id: g.id, what: 'rename' });
          }}
        >
          {t.rename}
        </ReturnButton>
        <ReturnButton size="sm" variant="danger-soft" focused={back?.id === g.id && back.what === 'delete'} onPress={() => switchTo({ id: g.id, what: 'delete' })}>
          {t.delete}
        </ReturnButton>
      </>
    );
  };

  return (
    <Dialog title={narrow ? t.groups : t.manageGroups} size="lg" page onClose={onClose} footer={!narrow && <Button onPress={onClose}>{t.done}</Button>}>
      <form
        className="flex flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          void run(0, async () => {
            const { id } = await post<{ id: number }>('/api/groups', { name });
            setName('');
            setMode({ id, what: 'repos' });
          });
        }}
      >
        <TextField value={name} onChange={setName}>
          <Label>{t.newGroup}</Label>
          <div className="flex gap-2">
            <Input variant="secondary" className="flex-1" placeholder={t.newGroupHint} maxLength={MAX_GROUP_NAME} />
            <Button type="submit" variant="outline">
              {t.create}
            </Button>
          </div>
        </TextField>
        <ErrorLine>{error?.at === 0 && error.text}</ErrorLine>
      </form>
      {state.groups.length > 0 && (
        <ul className="m-0 list-none divide-y divide-separator rounded-2xl border border-border p-0">
          {state.groups.map((g) => (
            <li key={g.id} className="flex flex-col gap-2 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">{row(g)}</div>
              <ErrorLine>{error?.at === g.id && error.text}</ErrorLine>
              {mode?.id === g.id && mode.what === 'repos' && (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-3">
                  {repos.map((r) => (
                    <Check key={r.id} isSelected={r.groups.includes(g.id)} onChange={(inside) => void run(g.id, () => post(`/api/groups/${g.id}/repos`, { repo: r.id, inside }))}>
                      <RepoName repo={r} />
                    </Check>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
