import { Alert, Button, Card, Spinner, Tooltip } from '@heroui/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RepoView, SeenView, StateView } from '../../server/api.ts';
import { errorText, post } from '../api.ts';
import { checkResult, newestOf, type Before } from '../checkResult.ts';
import { AddRepos } from '../components/AddRepos.tsx';
import { ListBar } from '../components/ListBar.tsx';
import { CheckAllIcon, CheckNowIcon, MoreIcon, PlusIcon } from '../components/icons.tsx';
import { PhoneBar } from '../components/PhoneBar.tsx';
import { PhoneTiles } from '../components/PhoneTiles.tsx';
import { RepoSettings } from '../components/RepoSettings.tsx';
import { List, NotesDialog, Tiles } from '../components/RepoViews.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { date, dateTime, time, useNow } from '../dates.ts';
import { activeGroups, listRepos } from '../listView.ts';
import { notifyDone, notifyError, notifyUndo } from '../notify.ts';
import { useListFits } from '../useListFits.ts';
import { useNarrow } from '../useNarrow.ts';
import { usePrefs } from '../usePrefs.ts';

export function StartPage({ state, onlyNew, onShowAll }: { state: StateView; onlyNew: boolean; onShowAll: () => void }) {
  const { t, look, list, setList } = usePrefs();
  const narrow = useNarrow();
  const [widthRef, listFits] = useListFits();
  const [menu, setMenu] = useState(false); // of a phone
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [settingsOf, setSettingsOf] = useState<number>();
  const [notesOf, setNotesOf] = useState<number>();
  const { repos, groups, check } = state;
  const names = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);
  const shown = useMemo(() => listRepos(repos, groups, list, { search, onlyNew }), [repos, groups, list, search, onlyNew]);
  const news = repos.filter((r) => r.isNew).length;
  const fail = (e: unknown) => notifyError(errorText(t, e));

  // "Check now" says what it brought once the check is over; a pause, a bad token and a failed check have their own notice
  const asked = useRef<{ before: Before; lastCheck: string | null; ran: boolean }>(undefined);
  const checkNow = async () => {
    asked.current = { before: newestOf(repos), lastCheck: state.lastCheck, ran: false };
    try {
      if (!(await post<{ started: boolean }>('/api/check')).started) asked.current = undefined;
    } catch (e) {
      asked.current = undefined;
      fail(e);
    }
  };
  useEffect(() => {
    const a = asked.current;
    if (!a) return;
    if (check.running) a.ran = true;
    else if (a.ran || state.lastCheck !== a.lastCheck) {
      asked.current = undefined;
      if (check.pausedUntil || check.badToken || check.failed) return;
      const { found, failed } = checkResult(a.before, repos);
      (failed ? notifyError : notifyDone)(t.checkResult(found, failed));
    }
  }, [state, check, repos, t]);

  const markSeen = async (which?: RepoView) => {
    try {
      const seen = await post<SeenView>('/api/seen', which ? { repos: [which.id] } : {});
      const only = seen.length === 1 ? repos.find((r) => r.id === seen[0]!.id) : undefined;
      if (seen.length) notifyUndo(only ? t.seenOne(only.name) : t.seenMany(seen.length), t.undo, () => void post('/api/seen/undo', { repos: seen }).catch(fail));
    } catch (e) {
      fail(e);
    }
  };

  const settingsRepo = repos.find((r) => r.id === settingsOf);
  const notesRepo = repos.find((r) => r.id === notesOf);
  const dialogs = (
    <>
      {adding && (
        <AddRepos
          state={state}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            setSearch('');
            onShowAll();
          }}
        />
      )}
      {notesRepo && <NotesDialog repo={notesRepo} names={names} onSeen={(r) => void markSeen(r)} onSettings={(r) => setSettingsOf(r.id)} onClose={() => setNotesOf(undefined)} />}
      {settingsRepo && <RepoSettings repo={settingsRepo} groups={groups} kindsForAll={state.kinds} onClose={() => setSettingsOf(undefined)} />}
    </>
  );

  if (!repos.length) {
    return (
      <>
        <div className="flex flex-col items-center gap-3 self-center px-5 pt-[14vh] text-center">
          <img src="/favicon.svg" alt="" className="mb-2 size-[72px]" />
          <h1 className="m-0 text-xl font-semibold">{t.noReposTitle}</h1>
          <p className="m-0 mb-2 max-w-[44ch] text-muted">{t.noReposText}</p>
          <Button onPress={() => setAdding(true)}>{t.addRepos}</Button>
        </div>
        {dialogs}
      </>
    );
  }

  const limited = activeGroups(list, groups).length > 0 || list.kinds.length > 0 || list.errors;
  const nothing = search.trim() ? t.noHit(search.trim(), limited || onlyNew) : limited ? t.noMatch : t.noNews;
  const actions = {
    names,
    onSeen: (r: RepoView) => void markSeen(r),
    onSettings: (r: RepoView) => setSettingsOf(r.id),
    onMore: (r: RepoView) => setNotesOf(r.id),
  };
  const short = !listFits && news > 0; // three buttons with text don't fit beside the title
  const checkBlocked = check.running || check.pausedUntil !== null;
  return (
    <>
      {narrow ? (
        <div className="phone-top">
          <header className="flex items-center gap-1">
            <div className="mr-auto min-w-0">
              <h1 className="m-0 text-lg leading-snug font-semibold">{t.newCount(news)}</h1>
              <CheckLine state={state} />
            </div>
            <Button isIconOnly variant="ghost" aria-label={t.more} onPress={() => setMenu(true)}>
              <MoreIcon size={20} />
            </Button>
            <Button isIconOnly aria-label={t.addRepos} onPress={() => setAdding(true)}>
              <PlusIcon size={20} />
            </Button>
          </header>
          <PhoneBar state={state} search={search} onSearch={setSearch} />
        </div>
      ) : (
        <header ref={widthRef} className="flex flex-wrap items-center gap-2.5">
          <div className="mr-auto min-w-0">
            <h1 className="m-0 text-2xl font-semibold">{t.newCount(news)}</h1>
            <CheckLine state={state} />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {news > 0 && <HeaderButton short={short} icon={<CheckAllIcon />} label={t.markAllSeen} onPress={() => void markSeen()} />}
            <HeaderButton short={short} icon={<CheckNowIcon />} label={t.checkNow} isDisabled={checkBlocked} onPress={() => void checkNow()} />
            <Button onPress={() => setAdding(true)}>{t.addRepos}</Button>
          </div>
        </header>
      )}
      {menu && (
        <Sheet label={t.more} onClose={() => setMenu(false)}>
          <div className="flex flex-col gap-2">
            <Button variant="outline" fullWidth isDisabled={checkBlocked} onPress={() => {
                setMenu(false);
                void checkNow();
              }}>
              {t.checkNow}
            </Button>
            <Button variant="outline" fullWidth isDisabled={!news} onPress={() => {
                setMenu(false);
                void markSeen();
              }}>
              {t.markAllSeen}
            </Button>
          </div>
        </Sheet>
      )}
      {check.failed && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.checkFailedTitle}</Alert.Title>
            <Alert.Description>{t.checkFailedText}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {check.badToken && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.badTokenTitle}</Alert.Title>
            <Alert.Description>
              {t.badTokenText} {t.badTokenFix(<code key="name">GITHUB_TOKEN</code>)}
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {check.pausedUntil && (
        <Alert status="default">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.pausedTitle(time(check.pausedUntil, t.locale))}</Alert.Title>
            <Alert.Description>
              {t.pausedText(check.done, check.total)} {!state.hasToken && t.pausedToken}
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {!narrow && <ListBar state={state} listFits={listFits} search={search} onSearch={setSearch} />}
      {!shown.length ? (
        <Card>
          <p role="status" className="m-0 py-8 text-center text-sm text-muted">
            {nothing}
          </p>
        </Card>
      ) : narrow ? (
        <PhoneTiles repos={shown} {...actions} />
      ) : look === 'list' && listFits ? (
        <List repos={shown} prefs={list} onSort={(sort, descending) => setList({ ...list, sort, descending })} {...actions} />
      ) : (
        <Tiles repos={shown} {...actions} />
      )}
      {dialogs}
    </>
  );
}

// Short, only the icon shows and the tooltip has the text.
function HeaderButton({ short, icon, label, isDisabled = false, onPress }: { short: boolean; icon: ReactNode; label: string; isDisabled?: boolean; onPress: () => void }) {
  if (!short) {
    return (
      <Button variant="outline" isDisabled={isDisabled} onPress={onPress}>
        {label}
      </Button>
    );
  }
  return (
    <Tooltip delay={300} closeDelay={0}>
      <Button isIconOnly variant="outline" aria-label={label} isDisabled={isDisabled} onPress={onPress}>
        {icon}
      </Button>
      <Tooltip.Content>{label}</Tooltip.Content>
    </Tooltip>
  );
}

function CheckLine({ state }: { state: StateView }) {
  const { t } = usePrefs();
  const now = useNow();
  const { check, lastCheck, repos } = state;
  if (check.running) {
    return (
      <p role="status" className="m-0 flex items-center gap-2 text-sm text-accent">
        <Spinner size="sm" color="current" />
        {t.checking(check.done, check.total)}
      </p>
    );
  }
  const n = repos.length;
  const today = lastCheck && date(lastCheck, t.locale) === date(new Date(now).toISOString(), t.locale);
  return <p className="m-0 text-sm text-muted">{!lastCheck ? t.notChecked(n) : today ? t.checkedAt(n, time(lastCheck, t.locale)) : t.checkedOn(n, dateTime(lastCheck, t.locale))}</p>;
}
