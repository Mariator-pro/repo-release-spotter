// What a check started with "Check now" brought: compared with the newest releases from before it.
import type { RepoView } from '../server/api.ts';

export type Before = Map<number, string | undefined>;

export const newestOf = (repos: RepoView[]): Before => new Map(repos.map((r) => [r.id, r.latest?.at]));

export function checkResult(before: Before, repos: RepoView[]): { found: number; failed: number } {
  return {
    found: repos.filter((r) => r.isNew && r.latest?.at !== before.get(r.id)).length,
    failed: repos.filter((r) => r.error).length,
  };
}
