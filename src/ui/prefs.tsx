import { useCallback, useEffect, useRef, useState } from 'react';
import { applyTheme, toTheme, type Theme } from './appearance.ts';
import { toListPrefs, type ListPrefs } from './listView.ts';
import { useCollapseShortcut } from './sidebarLayout.ts';
import { TEXTS, type Lang } from './texts.ts';
import { PrefsContext, type Look } from './usePrefs.ts';

// Every browser keeps these choices for itself (public/theme.js reads the theme from here too).
const STORAGE = 'spotter';
interface Saved {
  lang: Lang;
  theme: Theme;
  look: Look;
  list: ListPrefs;
  sidebarCollapsed: boolean;
}

function read(): Saved {
  let saved: Partial<Record<keyof Saved, unknown>> = {};
  try {
    saved = (JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as typeof saved | null) ?? {};
  } catch {
    // no storage or not readable: start with the defaults
  }
  return {
    lang: saved.lang === 'en' || saved.lang === 'de' ? saved.lang : /^de\b/i.test(navigator.language) ? 'de' : 'en',
    theme: toTheme(saved.theme),
    look: saved.look === 'list' ? 'list' : 'tiles',
    list: toListPrefs(saved.list),
    // on a small tablet the sidebar would take much of the page
    sidebarCollapsed: typeof saved.sidebarCollapsed === 'boolean' ? saved.sidebarCollapsed : innerWidth < 800,
  };
}

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState(read);
  // only what was chosen is kept, so the language still follows the browser until then
  const change = useCallback((c: Partial<Saved>) => {
    setPrefs((p) => ({ ...p, ...c }));
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as object | null;
      localStorage.setItem(STORAGE, JSON.stringify({ ...saved, ...c }));
    } catch {
      // no storage: the choice holds until the page is loaded again
    }
  }, []);
  const { lang, theme, sidebarCollapsed } = prefs;
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => applyTheme(theme), [theme]);
  const collapsed = useRef(sidebarCollapsed);
  const toggleSidebar = useCallback(() => {
    collapsed.current = !collapsed.current;
    change({ sidebarCollapsed: collapsed.current });
  }, [change]);
  useCollapseShortcut(toggleSidebar);
  return (
    <PrefsContext
      value={{
        ...prefs,
        t: TEXTS[lang],
        setLang: (l) => change({ lang: l }),
        setTheme: (v) => change({ theme: v }),
        setLook: (l) => change({ look: l }),
        setList: (l) => change({ list: l }),
        toggleSidebar,
      }}
    >
      {children}
    </PrefsContext>
  );
}
