import { Button, Card, Input, Label, Switch, TextField } from '@heroui/react';
import { useState, type ReactNode } from 'react';
import { INTERVALS, KINDS } from '../../core/kinds.ts';
import type { NotifyView, StateView } from '../../server/api.ts';
import { ApiError, errorText, get, patch, post } from '../api.ts';
import { AboutCard } from '../components/About.tsx';
import { AccountCard } from '../components/Account.tsx';
import { ApiKeysCard } from '../components/ApiKeys.tsx';
import { Check, ErrorLine, Pick } from '../components/Fields.tsx';
import { ManageGroups } from '../components/Groups.tsx';
import { LanguageCard } from '../components/LanguageCard.tsx';
import { dateTime } from '../dates.ts';
import { notifyDone, notifyError } from '../notify.ts';
import { usePrefs } from '../usePrefs.ts';
import { useSaveSettings } from '../useSaveSettings.ts';

function Section({ title, text, children, footer }: { title: string; text: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  return (
    <Card>
      <Card.Header>
        <Card.Title>{title}</Card.Title>
        <Card.Description>{text}</Card.Description>
      </Card.Header>
      {children && <Card.Content>{children}</Card.Content>}
      {footer && <Card.Footer className="flex flex-wrap gap-2">{footer}</Card.Footer>}
    </Card>
  );
}

export function KindsCard({ state }: { state: StateView }) {
  const { t } = usePrefs();
  const save = useSaveSettings();
  return (
    <Section title={t.kindsForAll} text={t.kindsForAllText}>
      <div className="flex flex-col">
        {KINDS.map((k) => (
          <Check
            key={k}
            isSelected={state.kinds.includes(k)}
            isDisabled={state.kinds.length === 1 && state.kinds[0] === k}
            onChange={(on) => save({ kinds: on ? [...state.kinds, k] : state.kinds.filter((x) => x !== k) })}
          >
            {t.kind[k]} <span className="text-[13px] text-muted">{t.kindHint[k]}</span>
          </Check>
        ))}
      </div>
    </Section>
  );
}

export function RepoListCard({ state }: { state: StateView }) {
  const { t } = usePrefs();
  const exportList = async () => {
    try {
      const url = URL.createObjectURL(new Blob([`${JSON.stringify(await get('/api/export'), null, 2)}\n`], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: 'repos.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      notifyError(errorText(t, e));
    }
  };
  return (
    <Section
      title={t.repoList}
      text={t.repoListText(state.repos.length)}
      footer={
        <Button variant="outline" isDisabled={!state.repos.length} onPress={() => void exportList()}>
          {t.exportList}
        </Button>
      }
    />
  );
}

export function SettingsPage({ state, onLogOut }: { state: StateView; onLogOut: (message?: string) => void }) {
  const { t } = usePrefs();
  const save = useSaveSettings();
  const [groupsOpen, setGroupsOpen] = useState(false);
  return (
    <div className="flex max-w-3xl! flex-col gap-5">
      <h1 className="m-0 text-2xl font-semibold">{t.settings}</h1>
      <Section title={t.autoCheck} text={t.autoCheckText} footer={<Pick label={t.autoCheck} value={String(state.interval)} options={INTERVALS.map((m) => ({ id: String(m), name: t.interval(m) }))} onChange={(v) => save({ interval: Number(v) })} />} />
      <KindsCard state={state} />
      <Section
        title={t.groups}
        text={state.groups.map((g) => g.name).join(', ') || t.noGroups}
        footer={
          <Button variant="outline" onPress={() => setGroupsOpen(true)}>
            {t.manageGroups}
          </Button>
        }
      />
      {state.login && <NotificationsCard notify={state.login.notify} />}
      <RepoListCard state={state} />
      <ApiKeysCard />
      {state.login && <AccountCard user={state.login.user} onLogOut={onLogOut} />}
      <LanguageCard />
      <AboutCard />
      {groupsOpen && <ManageGroups state={state} onClose={() => setGroupsOpen(false)} />}
    </div>
  );
}

export function NotificationsCard({ notify }: { notify: NotifyView }) {
  const { t, lang } = usePrefs();
  const [url, setUrl] = useState(notify.url);
  const [error, setError] = useState<string>();
  const run = async (work: Promise<unknown>, done?: string) => {
    setError(undefined);
    try {
      await work;
      if (done) notifyDone(done);
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const failed = notify.error;
  return (
    <Section title={t.notifications} text={t.notificationsText}>
      <div className="flex flex-col gap-4">
        <Switch isSelected={notify.on} onChange={(on) => void run(patch('/api/notifications', { on, lang }))}>
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <span className="text-sm">{t.notifyOn}</span>
          </Switch.Content>
        </Switch>
        {notify.on && (
          <>
            <form
              className="flex max-w-[520px] flex-col gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void run(patch('/api/notifications', { url, lang }), t.saved);
              }}
            >
              <TextField value={url} onChange={setUrl} type="url">
                <Label>{t.ntfyAddress}</Label>
                <div className="flex gap-2">
                  <Input variant="secondary" className="min-w-0 flex-1" spellCheck={false} placeholder={t.ntfyHint} />
                  <Button type="submit" variant="outline">
                    {t.save}
                  </Button>
                </div>
              </TextField>
              <ErrorLine>{error ?? (failed && t.lastFailed(dateTime(failed.at, t.locale), errorText(t, new ApiError({ code: 'ntfyFailed', error: '', ...failed }))))}</ErrorLine>
              <p className="m-0 text-[13px] text-muted">{t.ntfyToken(<code key="name">NTFY_TOKEN</code>, notify.hasToken)}</p>
            </form>
            <Button variant="outline" className="self-start" isDisabled={!notify.url} onPress={() => void run(post('/api/notifications/test', { lang }), t.testSent)}>
              {t.sendTest}
            </Button>
          </>
        )}
      </div>
    </Section>
  );
}
