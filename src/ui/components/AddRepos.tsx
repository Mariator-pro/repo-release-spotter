import { Button, Chip, Label, TextArea, TextField } from '@heroui/react';
import { useMemo, useRef, useState } from 'react';
import { parseFile, repoKey, repoUrl } from '../../core/links.ts';
import type { AddedView, StateView } from '../../server/api.ts';
import { addItems } from '../addList.ts';
import { errorText, post } from '../api.ts';
import { notifyDone, notifyError } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';
import { Dialog } from './Dialog.tsx';
import { CloseIcon } from './icons.tsx';
import { GroupPicker } from './GroupPicker.tsx';
import { GroupChips, KindChip, RepoName } from './RepoParts.tsx';

export function AddRepos({ state, onAdded, onClose }: { state: StateView; onAdded: () => void; onClose: () => void }) {
  const { t } = usePrefs();
  const [links, setLinks] = useState('');
  const [file, setFile] = useState<{ name: string; list?: unknown[] }>();
  const [chosen, setChosen] = useState<Map<string, string[]>>(new Map());
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => state.groups.map((g) => g.name), [state.groups]);
  const onList = useMemo(() => new Set(state.repos.map(repoKey)), [state.repos]);
  const items = useMemo(() => addItems(links, file?.list ?? [], { onList, groups, chosen }), [links, file, onList, groups, chosen]);
  const fresh = items.flatMap((i) => (i.type === 'new' ? [i.entry] : []));
  const all = [...new Set([...groups, ...fresh.flatMap((e) => e.groups)])];
  const number = (type: string) => items.filter((i) => i.type === type).length;

  const add = async () => {
    setBusy(true);
    try {
      const { added } = await post<AddedView>('/api/repos', { repos: fresh.map((e) => ({ url: repoUrl(e), groups: e.groups, ...(e.kinds ? { kinds: e.kinds } : {}) })) });
      notifyDone(t.added(added));
      onAdded();
    } catch (e) {
      notifyError(errorText(t, e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={t.addRepos}
      size="lg"
      keep
      page
      onClose={onClose}
      footer={
        <>
          <Button variant="tertiary" className="max-md:hidden" onPress={onClose}>
            {t.cancel}
          </Button>
          <Button isDisabled={!fresh.length || busy} onPress={() => void add()}>
            {t.addCount(fresh.length)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        <TextField value={links} onChange={setLinks} autoFocus>
          <Label>{t.links}</Label>
          <TextArea variant="secondary" rows={4} spellCheck={false} placeholder={t.linksHint} />
        </TextField>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button size="sm" variant="outline" onPress={() => input.current?.click()}>
            {t.chooseFile}
          </Button>
          {!file ? (
            <span className="text-[13px] text-muted">{t.fileHint}</span>
          ) : file.list ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-default py-0.5 pr-1 pl-3 text-[13px]">
              {t.fileName(file.name, file.list.length)}
              <Button isIconOnly size="sm" variant="ghost" className="size-6 min-w-6" aria-label={t.removeFile} onPress={() => setFile(undefined)}>
                <CloseIcon size={13} />
              </Button>
            </span>
          ) : (
            <span role="alert" className="text-[13px] text-danger">
              {t.badFile}
            </span>
          )}
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void f?.text().then((text) => {
                const list = parseFile(text);
                setFile({ name: f.name, ...(list ? { list } : {}) });
              });
            }}
          />
        </div>
      </div>
      {items.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border">
          <p role="status" className="m-0 bg-default px-3.5 py-2 text-[13px] font-medium">
            {t.preview(fresh.length, number('existing'), number('bad'))}
          </p>
          <ul className="m-0 max-h-80 list-none divide-y divide-separator overflow-y-auto p-0">
            {items.map((i) => (
              <li key={i.key} className="flex flex-col gap-2 px-3.5 py-2">
                <div className="flex min-h-8 items-center gap-1.5 text-sm">
                  {i.type === 'bad' ? (
                    <>
                      <span className="min-w-0 flex-1 truncate">{i.text || t.noLink}</span>
                      <Chip size="sm" variant="soft" color="danger">
                        {t.noRepo}
                      </Chip>
                    </>
                  ) : (
                    <>
                      <RepoName repo={i.entry} className="min-w-0 flex-1 truncate" />
                      {i.type === 'existing' ? (
                        <span className="text-[13px] text-muted">{t.staysAsIs}</span>
                      ) : (
                        <>
                          <span className="flex max-w-[50%] flex-wrap justify-end gap-1">
                            {i.entry.kinds?.map((k) => (k === 'stable' ? <GroupChips key={k} names={[t.kind.stable]} /> : <KindChip key={k} kind={k} />))}
                            <GroupChips names={i.entry.groups} />
                          </span>
                          <Button size="sm" variant="ghost" aria-label={t.groupsOf(i.entry.name)} aria-expanded={editing === i.key} onPress={() => setEditing(editing === i.key ? undefined : i.key)}>
                            {editing === i.key ? t.done : i.entry.groups.length ? t.change : t.addGroup}
                          </Button>
                        </>
                      )}
                    </>
                  )}
                </div>
                {i.type === 'new' && editing === i.key && <GroupPicker all={all} chosen={i.entry.groups} onChange={(names) => setChosen(new Map(chosen).set(i.key, names))} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
