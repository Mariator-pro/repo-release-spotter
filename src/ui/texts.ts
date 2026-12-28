// The texts of the interface. English is the original, every other language has the same keys.
import { de } from './texts/de.ts';
import { en } from './texts/en.ts';

export type Texts = typeof en;
export type Lang = 'en' | 'de';

export const LANGUAGES: readonly { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
];
export const TEXTS: Record<Lang, Texts> = { en, de };
