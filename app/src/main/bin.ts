import { existsSync } from 'node:fs';
import { basename } from 'node:path';
import { birthOf, changedSince, emptyOut, foldersOf, insideOf, isGone, leftOf, lookAt, untilOf } from '../engine/bin';
import type { InBin, Store } from '../engine/store';
import type { Binned, Project, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  store: () => Store;
  known: (project: string) => string;
  mayChange: (project: string) => string;
  /** The name a project got when Cairvio made it. Undefined: it was there before. */
  made: (project: string) => string | undefined;
  /** What may never go along with a project. */
  never: () => string[];
  /** To the computer's own bin. */
  trash: (folder: string) => Promise<void>;
  /** Takes Cairvio's own files out of a project that stays. */
  unlink: (project: string) => Promise<void>;
  /** Puts a project right when that was cut off. */
  repair: (project: string) => Promise<boolean>;
  /** What still goes on in it, as a sentence. */
  busy: (project: string) => string | null;
  /** Stops what Cairvio runs in it. */
  quiet: (project: string, sessions: SessionInfo[]) => Promise<void>;
  /** It is there again. */
  woke: (sessions: SessionInfo[]) => void;
  /** Lets go of what Cairvio itself kept about it. */
  forget: (project: string, sessions: string[]) => Promise<void>;
  tell: (all: Binned[]) => void;
}

/** The projects the person threw away: in the bin, back out of it, and gone after thirty days. */
export function handleBin(handle: Handle, w: Needs): { daily: () => Promise<void>; /** After a start: what was cut off goes back. */ mend: () => Promise<void>; /** Adds a project to the list. One from the bin comes back whole. */ open: (path: string, last?: boolean) => Promise<Project> } {
  const going = new Set<string>();
  const list = (): Binned[] => w.store().bin.filter((b) => !b.off).map((b) => ({
    path: b.path, name: w.made(b.path) || basename(b.path), at: b.at, until: untilOf(b.at), files: b.files, ...(b.why ? { why: b.why } : {}), ...(existsSync(b.path) ? {} : { away: true as const }),
  }));
  const tell = () => w.tell(list());
  const others = (project: string) => [...w.store().everyProject.filter((p) => p !== project), ...w.never()];
  const sessionsOf = (project: string) => w.store().everySession.filter((s) => s.project === project);
  const one = (project: string): InBin => {
    const b = w.store().thrown(project);
    if (!b || b.off) throw Error('This project isn’t in the bin anymore.');
    if (going.has(project)) throw Error('It is being thrown away right now.');
    return b;
  };
  const same = (b: InBin) => { if (birthOf(b.path) !== b.born) throw Error('Another project stands in this folder now, so Cairvio left it alone. Put it back to see what it is.'); };
  const forget = async (project: string) => { await w.forget(project, w.store().forget(project)); };
  /** `asked`: the person pressed it, so what changed meanwhile doesn't hold it. */
  const empty = async (b: InBin, asked: boolean) => {
    going.add(b.path);
    try {
      let folders: string[];
      if (isGone(b.path)) {
        // taken away by hand: then its session folders stay. Or an earlier try got no further than the project itself
        folders = leftOf(b.path, b.beside ?? [], others(b.path));
        const { stranger } = await insideOf(folders, b.path);
        if (stranger) throw Error(`${stranger} is another project’s, so Cairvio left the folder it is in.`);
        if (folders.length && !asked) throw Error(`The project is gone, but this is still there: ${folders.join(', ')}.`);
      } else {
        if (!existsSync(b.path)) { if (asked) throw Error('Its folder isn’t there now. If it is on another drive, connect that.'); return; }
        const all = await foldersOf(b.path, others(b.path));
        if ('stays' in all) throw Error(all.stays);
        if (!asked && await changedSince(all.folders, b.since ?? b.at)) throw Error('Something in its folder changed after you threw it away, so Cairvio left it there.');
        folders = all.folders;
        same(b);
      }
      const beside = folders.filter((f) => f !== b.path);
      // only now: a project that got another name before it went still has its session folders
      const left = await emptyOut(folders, w.trash, () => { if (folders[0] === b.path) w.store().throwAway({ ...b, beside }); });
      if (left.length) throw Error(existsSync(b.path) ? 'Your computer’s own bin didn’t take the folder, so it is still there. Something can still be open in it: close that and try again. It can also be too big for that bin.' : `The project is gone, but your computer didn’t take this yet: ${left.join(', ')}. Something can still be open in it, or it is too big for that bin.`);
      await forget(b.path);
    } catch (e) {
      const now = w.store().thrown(b.path);
      if (now) w.store().throwAway({ ...now, why: e instanceof Error ? e.message : String(e) });
      throw e;
    } finally { going.delete(b.path); tell(); }
  };

  /** The folder stays, and so does what Cairvio knows about it, for when the person opens it again. */
  const letGo = async (b: InBin, asked: boolean) => {
    going.add(b.path);
    try {
      if (isGone(b.path)) { await forget(b.path); return; }
      if (!existsSync(b.path)) { if (asked) throw Error('Its folder isn’t there now. If it is on another drive, connect that.'); return; }
      same(b);
      await w.unlink(b.path);
      const { why: _why, ...rest } = b;
      w.store().throwAway({ ...rest, off: true });
    } catch (e) {
      w.store().throwAway({ ...b, why: e instanceof Error ? e.message : String(e) });
      throw e;
    } finally { going.delete(b.path); tell(); }
  };
  /** Before anyone works in it again. */
  const mending = new Map<string, Promise<boolean>>();
  const whole = (project: string): Promise<boolean> => {
    const now = mending.get(project);
    if (now) return now;
    if (!existsSync(project)) return Promise.resolve(false);
    const next = w.repair(project).finally(() => mending.delete(project));
    mending.set(project, next);
    return next;
  };
  const mend = async () => { for (const b of [...w.store().bin]) {
    if (going.has(b.path) || !await whole(b.path).catch(() => false) || !b.why || w.store().thrown(b.path) !== b) continue;
    const { why: _why, ...rest } = b;
    w.store().throwAway(rest); tell();
  } };
  const end = async (b: InBin, asked: boolean) => {
    while (mending.has(b.path)) await mending.get(b.path)!.catch(() => undefined);
    // someone can have pressed something else meanwhile
    if (one(b.path).at !== b.at) return;
    await (b.files ? empty : letGo)(w.store().thrown(b.path)!, asked);
  };

  handle('bin', list);
  handle('bin-look', (project: string) => lookAt(w.known(project), others(project), w.made(project) !== undefined));
  handle('bin-put', async (project: string, files: boolean) => {
    w.known(project);
    if (files === true) {
      w.mayChange(project);
      const all = await foldersOf(project, others(project));
      if ('stays' in all) throw Error(all.stays);
    }
    const busy = w.busy(project);
    if (busy) throw Error(busy);
    const sessions = sessionsOf(project), born = birthOf(project);
    // out of sight first, so nothing starts in it while the rest is being stopped
    w.store().throwAway({ path: project, at: Date.now(), files: files === true, born });
    await w.quiet(project, sessions);
    tell();
  });
  handle('bin-back', async (project: string) => { one(project); await whole(project); one(project); w.store().putBack(project); w.woke(sessionsOf(project)); tell(); });
  handle('bin-now', async (project: string) => {
    const b = one(project);
    await end(b, true);
  });
  return {
    open: async (path, last) => {
      if (going.has(path)) throw Error('It is being thrown away right now.');
      // it can have been cut off under another name
      await whole(path);
      if (going.has(path)) throw Error('It is being thrown away right now.');
      const was = w.store().thrown(path), project = w.store().addProject(path, last);
      if (was) { w.woke(sessionsOf(path)); tell(); }
      return project;
    },
    mend,
    daily: async () => { await mend(); for (const b of [...w.store().bin]) {
      if (going.has(b.path) || w.store().thrown(b.path) !== b) continue;
      if (b.off) { if (isGone(b.path)) await forget(b.path); } else if (Date.now() >= untilOf(b.at)) await end(b, false).catch(() => undefined);
    } },
  };
}
