// Checks all repos with one timer; never two checks at once. New repos join a running check.
import type { Answer } from './github.ts';
import { utc, type Store } from './store.ts';
import type { CheckView, ReleaseInfo, Repo } from './types.ts';

export interface Found {
  repo: { owner: string; name: string };
  release: ReleaseInfo;
}

export interface CheckerOptions {
  store: Store;
  ask: (repo: Repo, stop: AbortSignal) => Promise<Answer>;
  onProgress: () => void; // the numbers changed
  onChange: () => void; // repos or releases changed
  onFound: (found: Found[]) => void | Promise<void>; // once per check, or per part of it before a pause
  onFail?: (e: unknown) => void; // something that must not happen, for the log
}

export class Checker {
  #o: CheckerOptions;
  #open: number[] = []; // repos still to check
  #full = false; // the running or paused check covers all repos
  #done = 0;
  #total = 0;
  #running = false;
  #pausedUntil = 0;
  #badToken = false;
  #broken = false; // something could not be saved in the running or paused check
  #failed = false; // until a check of all repos gets through
  #base = 0; // when the last check of all repos ended or gave up
  #timer: ReturnType<typeof setTimeout> | undefined;
  #stop = new AbortController();
  #work: Promise<void> = Promise.resolve();

  constructor(o: CheckerOptions) {
    this.#o = o;
  }

  view(): CheckView {
    return {
      running: this.#running,
      done: this.#done,
      total: this.#total,
      pausedUntil: this.#pausedUntil ? utc(this.#pausedUntil) : null,
      badToken: this.#badToken,
      failed: this.#failed,
    };
  }

  // Checks all repos now. While a check of all is running or paused, nothing happens.
  checkAll(): boolean {
    if (this.#stop.signal.aborted || this.#pausedUntil || (this.#running && this.#full)) return false;
    this.#full = true;
    this.#enqueue(this.#o.store.repos().map((r) => r.id));
    return true;
  }

  // Checks these repos, with the running check if there is one.
  check(ids: number[]): void {
    if (!this.#stop.signal.aborted) this.#enqueue(ids);
  }

  #enqueue(ids: number[]): void {
    if (!this.#running && !this.#pausedUntil) this.#done = this.#total = 0;
    const more = ids.filter((id) => !this.#open.includes(id));
    this.#open.push(...more);
    this.#total += more.length;
    if (this.#running || this.#pausedUntil) this.#o.onProgress();
    else this.#start();
  }

  // An unexpected failure outside a single repo ends this check but not the app; the next one is due as usual.
  #start(): void {
    this.#work = this.#run().catch((e: unknown) => {
      this.#o.onFail?.(e);
      if (!this.#running) return; // the check itself was over
      this.#running = this.#full = this.#broken = false;
      this.#failed = true;
      this.#open = [];
      this.#base = Date.now();
      this.schedule();
      this.#o.onProgress();
    });
  }

  // Something could not be saved, such as on a full disk: the check goes on with the other repos.
  #fail(e: unknown): void {
    this.#broken = true;
    this.#o.onFail?.(e);
  }

  async #run(): Promise<void> {
    const { store, ask, onProgress, onChange, onFound } = this.#o;
    clearTimeout(this.#timer);
    this.#running = true;
    this.#pausedUntil = 0;
    onProgress();
    const found: Found[] = [];
    let gaveUp = false;
    while (this.#open.length && !this.#stop.signal.aborted) {
      const id = this.#open[0]!;
      try {
        const repo = store.repo(id);
        if (repo) {
          const a = await ask(repo, this.#stop.signal);
          if (this.#stop.signal.aborted) break;
          if (a.type === 'limit') {
            this.#pausedUntil = a.until;
            break;
          }
          if (a.type === 'badToken') {
            this.#badToken = gaveUp = true;
            break;
          }
          this.#badToken = false;
          if (a.type === 'releases') {
            const release = store.saveReleases(id, a.releases, a.etag);
            if (release) found.push({ repo: { owner: repo.owner, name: repo.name }, release });
          } else if (a.type === 'unchanged') store.saveUnchanged(id);
          else store.saveError(id, a.error, a.status);
          if (a.type !== 'unchanged' || repo.error) onChange();
        }
      } catch (e) {
        if (this.#stop.signal.aborted) break;
        this.#fail(e);
      }
      this.#open.splice(this.#open.indexOf(id), 1);
      this.#done++;
      onProgress();
    }
    this.#running = false;
    if (this.#stop.signal.aborted) return;
    if (!this.#pausedUntil) {
      if (this.#full) {
        this.#base = Date.now();
        try {
          if (!gaveUp && !this.#broken) store.setLastCheck(utc(this.#base));
        } catch (e) {
          this.#fail(e);
        }
      }
      if (this.#full || this.#broken) this.#failed = this.#broken;
      this.#broken = false;
      this.#open = [];
      this.#full = false;
    }
    this.schedule();
    onChange();
    if (found.length) await onFound(found);
  }

  // Sets the timer: the end of a pause, or the next check of all repos, counted from the last one.
  schedule(): void {
    clearTimeout(this.#timer);
    if (this.#stop.signal.aborted || this.#running) return;
    const at = this.#pausedUntil || this.#base + this.#o.store.settings().interval * 60_000;
    this.#timer = setTimeout(
      () => {
        if (this.#pausedUntil) this.#start();
        else this.checkAll();
      },
      Math.max(0, at - Date.now()),
    );
  }

  // Resolves when the current work is over.
  idle(): Promise<void> {
    return this.#work;
  }

  async close(): Promise<void> {
    this.#stop.abort();
    clearTimeout(this.#timer);
    await this.#work.catch(() => {});
  }
}
