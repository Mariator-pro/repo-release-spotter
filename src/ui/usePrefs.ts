import { createContext, use } from 'react';
import type { Theme } from './appearance.ts';
import type { ListPrefs } from './listView.ts';
import type { Lang, Texts } from './texts.ts';

export type Look = 'tiles' | 'list';

export interface Prefs {
  t: Texts;
  lang: Lang;
  setLang: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  look: Look;
  setLook: (l: Look) => void;
  list: ListPrefs; // filters, order and columns of the start page
  setList: (l: ListPrefs) => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
}

export const PrefsContext = createContext<Prefs | null>(null);

export function usePrefs(): Prefs {
  const p = use(PrefsContext);
  if (!p) throw new Error('PrefsProvider missing');
  return p;
}
