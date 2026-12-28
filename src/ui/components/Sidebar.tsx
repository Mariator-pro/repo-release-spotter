import { Button, Tooltip } from '@heroui/react';
import type { StateView } from '../../server/api.ts';
import { sidebarClass } from '../sidebarLayout.ts';
import { usePrefs } from '../usePrefs.ts';
import { AllIcon, AppUpdateIcon, NewIcon, SettingsIcon } from './icons.tsx';
import { NavItem, SidebarHeader, ThemeSwitch } from './SidebarParts.tsx';

export type Page = 'all' | 'new' | 'settings';

export function Sidebar({ state, page, onNavigate }: { state: StateView; page: Page; onNavigate: (page: Page) => void }) {
  const { t, theme, setTheme, sidebarCollapsed: collapsed, toggleSidebar } = usePrefs();
  const news = state.repos.filter((r) => r.isNew).length;
  const update = state.appUpdate;
  return (
    <nav aria-label={t.nav} className={`${sidebarClass(collapsed)} ${collapsed ? 'sticky top-0 h-dvh self-start overflow-y-auto' : ''}`}>
      <SidebarHeader collapsed={collapsed} onToggle={toggleSidebar} name={t.appName} version={__APP_VERSION__} texts={{ collapse: t.collapseSidebar, expand: t.expandSidebar, ctrl: t.ctrlKey }} />

      {update &&
        (collapsed ? (
          <div className="flex justify-center">
            <Tooltip delay={300} closeDelay={0}>
              <Button isIconOnly variant="ghost" className="text-accent" aria-label={`${t.appUpdate(update.version)}. ${t.appUpdateLink}`} onPress={() => window.open(update.url, '_blank', 'noopener,noreferrer')}>
                <AppUpdateIcon />
              </Button>
              <Tooltip.Content placement="right" offset={14}>
                <span className="flex flex-col">
                  <span>{t.appUpdate(update.version)}</span>
                  <span className="text-xs text-muted">{t.appUpdateLink}</span>
                </span>
              </Tooltip.Content>
            </Tooltip>
          </div>
        ) : (
          <div className="flex flex-col gap-2 rounded-xl bg-zinc-800 p-3">
            <span className="text-xs text-zinc-300">{t.appUpdate(update.version)}</span>
            <a href={update.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-accent no-underline hover:underline">
              {t.appUpdateLink}
            </a>
          </div>
        ))}

      <div className="flex flex-col gap-0.5">
        <NavItem
          collapsed={collapsed}
          active={page === 'all'}
          icon={<AllIcon />}
          label={t.allRepos}
          short={t.short.all}
          mark={(className) => !className && <span className="text-[13px] text-zinc-400 tabular-nums">{state.repos.length}</span>}
          note={t.repoCount(state.repos.length)}
          onPress={() => onNavigate('all')}
        />
        <NavItem
          collapsed={collapsed}
          active={page === 'new'}
          icon={<NewIcon />}
          label={t.newReleases}
          short={t.short.new}
          mark={(className) =>
            news > 0 && <span className={`${className} ${className ? '-top-2! -right-2!' : ''} grid h-[18px] min-w-[18px] place-items-center rounded-full bg-warning px-1 text-[11px] font-semibold text-zinc-900 tabular-nums`}>{news}</span>
          }
          note={t.newCount(news)}
          onPress={() => onNavigate('new')}
        />
      </div>

      <div className="mt-auto flex flex-col gap-3">
        <NavItem collapsed={collapsed} active={page === 'settings'} icon={<SettingsIcon />} label={t.settings} short={t.short.settings} onPress={() => onNavigate('settings')} />
        <ThemeSwitch collapsed={collapsed} theme={theme} onChange={setTheme} texts={{ theme: t.theme, light: t.light, dark: t.dark, system: t.systemTheme, switchTo: t.switchTheme }} />
      </div>
    </nav>
  );
}
