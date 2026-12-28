import { Button, RadioGroup } from '@heroui/react';
import { useState } from 'react';
import { KINDS, toKinds, type Kind } from '../../core/kinds.ts';
import type { Group, RepoView } from '../../server/api.ts';
import { errorText, patch, remove } from '../api.ts';
import { notifyDone, notifyError } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';
import { Confirm } from './Confirm.tsx';
import { Dialog } from './Dialog.tsx';
import { Check, Choice } from './Fields.tsx';
import { GroupPicker } from './GroupPicker.tsx';
import { RepoName } from './RepoParts.tsx';

export function RepoSettings({ repo, groups, kindsForAll, onClose }: { repo: RepoView; groups: Group[]; kindsForAll: Kind[]; onClose: () => void }) {
  const { t } = usePrefs();
  const [chosen, setChosen] = useState(() => groups.filter((g) => repo.groups.includes(g.id)).map((g) => g.name));
  const [kinds, setKinds] = useState(repo.kinds);
  const [removing, setRemoving] = useState(false);
  const all = [...new Set([...groups.map((g) => g.name), ...chosen])];
  const run = (work: Promise<unknown>, done: string) =>
    work.then(
      () => {
        notifyDone(done);
        onClose();
      },
      (e: unknown) => notifyError(errorText(t, e)),
    );
  if (removing) {
    return (
      <Confirm title={`${t.removeRepo}: ${repo.owner}/${repo.name}`} text={t.removeRepoText} confirm={t.remove} onConfirm={() => void run(remove(`/api/repos/${repo.id}`), t.repoRemoved)} onClose={() => setRemoving(false)} />
    );
  }
  return (
    <Dialog
      title={<RepoName repo={repo} />}
      size="lg"
      keep
      page
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-soft" className="mr-auto max-md:hidden" onPress={() => setRemoving(true)}>
            {t.removeRepo}
          </Button>
          <Button variant="tertiary" className="max-md:hidden" onPress={onClose}>
            {t.cancel}
          </Button>
          <Button onPress={() => void run(patch(`/api/repos/${repo.id}`, { groups: chosen, kinds }), t.saved)}>{t.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t.groups}</span>
        <GroupPicker all={all} chosen={chosen} onChange={setChosen} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t.whichReleases}</span>
        <RadioGroup variant="secondary" aria-label={t.whichReleases} value={kinds ? 'own' : 'all'} onChange={(v) => setKinds(v === 'own' ? kindsForAll : null)}>
          <Choice value="all">{t.likeAll(kindsForAll.map((k) => t.kind[k]).join(', '))}</Choice>
          <Choice value="own">{t.ownSelection}</Choice>
        </RadioGroup>
        {kinds && (
          <div className="flex flex-col pl-7">
            {KINDS.map((k) => (
              <Check key={k} isSelected={kinds.includes(k)} isDisabled={kinds.length === 1 && kinds[0] === k} onChange={(on) => setKinds(toKinds(on ? [...kinds, k] : kinds.filter((x) => x !== k)))}>
                {t.kind[k]}
              </Check>
            ))}
          </div>
        )}
      </div>
      {/* on a phone away from "Save" */}
      <Button variant="danger-soft" className="mt-2 w-full md:hidden" onPress={() => setRemoving(true)}>
        {t.removeRepo}
      </Button>
    </Dialog>
  );
}
