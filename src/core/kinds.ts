// The three kinds of releases a repo can have.
export const KINDS = ['stable', 'prerelease', 'nightly'] as const;
export type Kind = (typeof KINDS)[number];

export const isKind = (v: unknown): v is Kind => (KINDS as readonly unknown[]).includes(v);

// The kinds of a list in their fixed order, each once; anything else is left out.
export const toKinds = (v: unknown): Kind[] => (Array.isArray(v) ? KINDS.filter((k) => v.includes(k)) : []);

const NIGHTLY = /(^|[^a-z])(nightly|nightlies|canary|snapshot)([^a-z]|$)/i;

// Nightlies are told by their tag or name, the rest by GitHub's pre-release mark.
export function kindOf(r: { tag: string; name: string; prerelease: boolean }): Kind {
  if (NIGHTLY.test(r.tag) || NIGHTLY.test(r.name)) return 'nightly';
  return r.prerelease ? 'prerelease' : 'stable';
}

// How often the app checks, in minutes.
export const INTERVALS = [30, 60, 180, 360, 720, 1440] as const;
export type Interval = (typeof INTERVALS)[number];
export const isInterval = (v: unknown): v is Interval => (INTERVALS as readonly unknown[]).includes(v);
