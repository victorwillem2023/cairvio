import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { git } from './changes';

/** Keeps the app the person looks at the same as what the agent saved, where the app doesn't do that by itself. */

/** Never on the screen: tests, what is written about the code, settings of tools, and what a running app writes itself. */
const UNSEEN = /(?:^|\/)(?:tests?|__tests__|e2e|node_modules|\.[^/]+)\/|^docs?\/|(?:^|\/)(?:\.[^/]*|[A-Z][A-Z_-]*\.md|[^/]+\.(?:test|spec)\.\w+|[^/]+\.(?:log|db|sqlite3?)(?:-\w+)?)$/;
export const canShow = (path: string) => !UNSEEN.test(path);
/** Read once by a server, when it starts. What lies in a folder for the browser is read again for each page. */
export const isServed = (path: string) => /\.(?:[cm]?[jt]sx?|json|py)$/.test(path) && !/(?:^|\/)(?:public|static|assets|www|client)\//.test(path);
/** What only a page asks for that takes in changes by itself: Vite and all that is built on it, Next, webpack and Bun. */
export const isHot = (url: string) => /\/@vite\/client|[/_-]hmr\b|\/_bun\//.test(url);
/** The same, for the ones that only leave a name in the page. */
export const HOT = `Object.keys(window).some((k) => /^(?:webpackHotUpdate|parcelRequire)/.test(k))`;

export interface Saved { path: string; at: number }
/** The files of this folder that were saved since then, also when they are committed by now. */
export async function savedSince(folder: string, from: number): Promise<Saved[]> {
  const paths = new Set((await git(folder, ['ls-files', '-c', '-o', '--exclude-standard', '-z'])).split('\0').filter(Boolean));
  const all = await Promise.all([...paths].filter(canShow).map(async (path) => ({ path, at: await stat(join(folder, path)).then((s) => s.mtimeMs, () => 0) })));
  // the clock of the disk can run a little behind
  return all.filter((f) => f.at >= from - 100);
}

/** `since`: when it started loading; `held`: something goes on in it that loading would break off. */
export interface OpenPage { since: () => number; held: () => boolean; takesIn: () => Promise<boolean>; reload: () => void }
/** `old`: it still runs code from before then, and won't change that itself; `quiet`: once it is done with what it does about a change. */
export interface OpenServer { ended: () => boolean; old: (then: number) => boolean; again: () => Promise<unknown>; quiet: () => Promise<unknown> }

/** Shows what was saved since `from`. `closed`: there is no page now; `later`: not at this moment. */
export async function bringIn(folder: string, from: number, page: OpenPage | null, server: OpenServer): Promise<'done' | 'closed' | 'later'> {
  if (!page) return 'closed';
  if (page.held()) return 'later';
  const files = await savedSince(folder, from);
  if (!files.length) return 'done';
  const hot = await page.takesIn();
  const code = Math.max(0, ...files.filter((f) => isServed(f.path)).map((f) => f.at));
  const again = server.ended() || (!hot && code > 0 && server.old(code));
  if (again) await server.again(); else if (!hot) await server.quiet();
  // it does the rest itself, and loading it again would only lose where the person is
  if (hot) return 'done';
  if (page.held()) return 'later';
  // a page that came after the last save has it already
  if (again || files.some((f) => f.at > page.since())) page.reload();
  return 'done';
}

/** Waits until the agent has stopped saving for a moment, and then looks once. */
export class Settling {
  private readonly waiting = new Map<string, { from: number; timer?: ReturnType<typeof setTimeout> }>();
  private readonly busy = new Map<string, Promise<void>>();
  constructor(private readonly look: (id: string, from: number) => ReturnType<typeof bringIn>, private readonly pause = 1500) {}

  /** A step that can have changed files is done. `from`: when it began. */
  saved(id: string, from: number) {
    const was = this.waiting.get(id);
    clearTimeout(was?.timer);
    const timer = setTimeout(() => this.go(id), this.pause);
    timer.unref();
    this.waiting.set(id, { from: Math.min(from, was?.from ?? from), timer });
  }
  /** The app is opened again: what was saved meanwhile can still have to come in. */
  opened(id: string) { const was = this.waiting.get(id); if (was) this.saved(id, was.from); }

  private go(id: string) {
    const { from } = this.waiting.get(id)!;
    this.waiting.delete(id);
    const run = (this.busy.get(id) ?? Promise.resolve()).then(() => this.look(id, from)).catch(() => 'done' as const).then((said) => {
      if (this.busy.get(id) === run) this.busy.delete(id);
      const newer = this.waiting.get(id);
      if (said === 'later' || (said === 'closed' && newer?.timer)) this.saved(id, from);
      else if (said === 'closed') this.waiting.set(id, { from: Math.min(from, newer?.from ?? from) });
    });
    this.busy.set(id, run);
  }

  /** Once nothing is on its way anymore, for the agent that wants to see what it made. */
  async settled(id: string, most = 10_000) {
    for (const until = Date.now() + most; Date.now() < until && (this.waiting.get(id)?.timer || this.busy.has(id));) await new Promise((r) => setTimeout(r, 50));
  }
}
