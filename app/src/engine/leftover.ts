import { EARLY, Family, stopped, type Look } from './apk-family';
import { readKept, saveFile } from './save';

/** One app that Cairvio started. `owner`: the Cairvio that did, `from`: just before that. */
interface Started { pid: number; owner: number; from: number }
/** An app is started at once, so a program that began later than this has its number from Windows by chance. */
const LATE = 5000;

/** What an app starts itself comes a little later: npm looks for its folder first. */
const NEXT = 15_000;

/**
 * The programs that are still those apps, with all that came from them. Windows gives numbers out again, so when it began has to fit too, and there also what started it.
 * On Windows the first program, a shell, ends together with a Cairvio that is cut off, and what it started goes on. That keeps the number of its parent, also
 * when the parent is gone. Only what began right after the app counts then: a stranger that got the number later starts its own programs later too.
 */
export function stillOurs(list: Started[], look: Look | null, windows = process.platform === 'win32') {
  if (!look) return [];
  const family = new Family();
  family.recall(look.all.filter((p) => list.some((s) => (s.pid === p.pid ? p.born >= s.from - EARLY && p.born <= s.from + LATE && (!windows || p.parent === s.owner)
    : windows && p.parent === s.pid && p.born >= s.from && p.born <= s.from + NEXT))));
  return family.see(look) ?? [];
}

/**
 * The apps that run for this window, in a file. When Cairvio is cut off it can't end them, and they would keep their places and go on unseen.
 * The next start finds them here and ends them.
 */
export class Leftover {
  private readonly now = new Map<number, Started>();
  /** Until those of the last time are gone: an app that is opened meanwhile would be taken for one that runs, and stop under the person's hands. */
  gone: Promise<void> = Promise.resolve();
  constructor(private readonly file: string) {}

  /** Ends what the last Cairvio left behind. */
  clear(): Promise<void> { return (this.gone = this.end().catch(() => undefined)); }
  private async end() {
    const read = JSON.parse(readKept(this.file) ?? '[]') as unknown;
    const list = (Array.isArray(read) ? read : []).filter((s): s is Started => [s?.pid, s?.owner, s?.from].every(Number.isInteger));
    if (!list.length) return;
    const look = await stopped([]), ours = stillOurs(list, look);
    // a look that failed says nothing about them, so the start after this one looks again
    if (!look || (ours.length && !await stopped(ours))) { for (const s of list) this.now.set(s.pid, s); return; }
    this.write();
  }

  /** Cairvio started this one. What it gives has to hear when it ended. */
  add(pid: number | undefined, from: number): () => void {
    if (!pid) return () => undefined;
    this.now.set(pid, { pid, owner: process.pid, from });
    this.write();
    return () => { if (this.now.delete(pid)) this.write(); };
  }
  // without the file only the next start knows less
  private write() { try { saveFile(this.file, JSON.stringify([...this.now.values()])); } catch { /* the next change writes it again */ } }
}
