import { Button, Card, RadioGroup } from '@heroui/react';
import { useEffect, useState, type ReactNode } from 'react';
import { INTERVALS } from '../../core/kinds.ts';
import type { ApiKeyView, StateView } from '../../server/api.ts';
import { get } from '../api.ts';
import { THEMES, type Theme } from '../appearance.ts';
import { AboutCard } from '../components/About.tsx';
import { AccountCard } from '../components/Account.tsx';
import { ApiKeysCard } from '../components/ApiKeys.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Choice } from '../components/Fields.tsx';
import { ManageGroups } from '../components/Groups.tsx';
import { ChevronIcon } from '../components/icons.tsx';
import { LANGUAGES, type Lang } from '../texts.ts';
import { usePrefs } from '../usePrefs.ts';
import { useSaveSettings } from '../useSaveSettings.ts';
import { KindsCard, NotificationsCard, RepoListCard } from './SettingsPage.tsx';

interface Topic {
  id: string;
  title: string;
  value?: string | number | undefined;
  content?: ReactNode;
}

// The settings on phones: one row per topic with its current value, each opens a page of its own. The pages show the
// cards of SettingsPage without their frame and title (phone-topic in index.css).
export function PhoneSettings({ state, onLogOut }: { state: StateView; onLogOut: (message?: string) => void }) {
  const { t, lang, setLang, theme, setTheme } = usePrefs();
  const save = useSaveSettings();
  const [open, setOpen] = useState<string>();
  const [keys, setKeys] = useState<number>();
  useEffect(() => {
    if (!open) void get<ApiKeyView[]>('/api/keys').then((k) => setKeys(k.length), () => {}); // the row then has no number
  }, [open]);
  const themes: Record<Theme, string> = { light: t.light, dark: t.dark, system: t.systemTheme };
  const { login, kinds, appUpdate } = state;
  const topics: Topic[][] = [
    [
      {
        id: 'check',
        title: t.autoCheck,
        value: t.interval(state.interval),
        content: <Choose label={t.autoCheck} text={t.autoCheckText} value={String(state.interval)} options={INTERVALS.map((m) => ({ id: String(m), name: t.interval(m) }))} onChange={(v) => save({ interval: Number(v) })} />,
      },
      { id: 'kinds', title: t.kindsForAll, value: kinds.length === 1 ? t.kind[kinds[0]!] : t.kindCount(kinds.length), content: <KindsCard state={state} /> },
    ],
    [
      { id: 'groups', title: t.groups, value: state.groups.length },
      { id: 'list', title: t.repoList, content: <RepoListCard state={state} /> },
    ],
    [...(login ? [{ id: 'notifications', title: t.notifications, value: login.notify.on ? t.on : t.off, content: <NotificationsCard notify={login.notify} /> }] : []), { id: 'keys', title: t.apiKeys, value: keys, content: <ApiKeysCard /> }],
    [
      { id: 'theme', title: t.theme, value: themes[theme], content: <Choose label={t.theme} value={theme} options={THEMES.map((id) => ({ id, name: themes[id] }))} onChange={(v) => setTheme(v as Theme)} /> },
      {
        id: 'language',
        title: t.language,
        value: LANGUAGES.find((l) => l.id === lang)?.name,
        content: <Choose label={t.language} text={t.languageText} value={lang} options={LANGUAGES} onChange={(v) => setLang(v as Lang)} />,
      },
    ],
    [...(login ? [{ id: 'account', title: t.account, value: login.user, content: <AccountCard user={login.user} onLogOut={onLogOut} /> }] : []), { id: 'about', title: t.about, value: __APP_VERSION__, content: <AboutCard /> }],
  ];
  const topic = topics.flat().find((x) => x.id === open);
  const close = () => setOpen(undefined);
  return (
    <div className="flex flex-col gap-3.5">
      <h1 className="m-0 text-xl font-semibold">{t.settings}</h1>
      {appUpdate && (
        <Card className="gap-0 px-4 py-2">
          <span className="text-sm">{t.appUpdate(appUpdate.version)}</span>
          <a href={appUpdate.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm font-medium text-accent no-underline">
            {t.appUpdateLink}
          </a>
        </Card>
      )}
      {topics.map((rows) => (
        <Card key={rows[0]!.id} className="gap-0 divide-y divide-separator overflow-hidden p-0">
          {rows.map((row) => (
            <Button key={row.id} variant="ghost" className="h-auto min-h-[50px] w-full justify-start gap-2 rounded-none px-4 text-base font-normal" onPress={() => setOpen(row.id)}>
              <span className="mr-auto">{row.title}</span>
              <span className="min-w-0 truncate text-[15px] text-muted">{row.value}</span>
              <ChevronIcon size={16} className="shrink-0 -rotate-90 text-muted" />
            </Button>
          ))}
        </Card>
      ))}
      {open === 'groups' && <ManageGroups state={state} onClose={close} />}
      {topic?.content && (
        <Dialog page title={topic.title} onClose={close}>
          <div className="phone-topic">{topic.content}</div>
        </Dialog>
      )}
    </div>
  );
}

function Choose({ label, text, value, options, onChange }: { label: string; text?: string; value: string; options: readonly { id: string; name: string }[]; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {text && <p className="m-0 text-sm text-muted">{text}</p>}
      <RadioGroup variant="secondary" aria-label={label} value={value} onChange={onChange}>
        {options.map((o) => (
          <Choice key={o.id} value={o.id}>
            {o.name}
          </Choice>
        ))}
      </RadioGroup>
    </div>
  );
}
