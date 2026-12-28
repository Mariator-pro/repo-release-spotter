import { Button } from '@heroui/react';
import type { ReactNode } from 'react';
import type { StateView } from '../../server/api.ts';
import { usePrefs } from '../usePrefs.ts';
import { AllIcon, NewIcon, SettingsIcon } from './icons.tsx';
import type { Page } from './Sidebar.tsx';

// Takes the place of the sidebar on phones.
export function TabBar({ state, page, onNavigate }: { state: StateView; page: Page; onNavigate: (page: Page) => void }) {
  const { t } = usePrefs();
  const news = state.repos.filter((r) => r.isNew).length;
  const tab = (id: Page, icon: ReactNode, label: string, mark?: ReactNode, note?: string) => (
    <Button variant="ghost" className={`h-14 flex-1 flex-col gap-1 rounded-xl px-1 ${page === id ? 'text-accent' : 'text-muted'}`} aria-label={note ? `${label}, ${note}` : label} aria-current={page === id ? 'page' : undefined} onPress={() => onNavigate(id)}>
      <span className="relative">
        {icon}
        {mark}
      </span>
      <span className="text-[11px] leading-none">{label}</span>
    </Button>
  );
  return (
    <nav aria-label={t.nav} className="fixed inset-x-0 bottom-0 z-20 flex border-t border-separator bg-surface px-2 pt-1 pb-[calc(4px+env(safe-area-inset-bottom))]">
      {tab('all', <AllIcon size={22} />, t.short.all)}
      {tab(
        'new',
        <NewIcon size={22} />,
        t.short.new,
        news > 0 && <span className="absolute -top-1.5 left-4 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-warning px-1 text-[11px] font-semibold text-zinc-900 tabular-nums">{news}</span>,
        t.newCount(news),
      )}
      {tab('settings', <SettingsIcon size={22} />, t.settings, state.appUpdate && <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-accent" />, state.appUpdate ? t.appUpdate(state.appUpdate.version) : undefined)}
    </nav>
  );
}
