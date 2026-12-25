import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync } from 'node:fs';
import { candidatesOf, markOf, stillFits, type Judge, type Moment, type Work } from '../engine/fitting';
import { saveFile } from '../engine/save';
import { waitsOn } from '../shared/ending';
import type { Fit, FitChoice, FreeTool, Plugin, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const DAY = 24 * 60 * 60_000;
/** After "Not now" that one stays away so long, and after any no the project is quiet for a while. */
const LATER = 14 * DAY, REST = 3 * DAY;
/** So many readings a day, in all projects together. */
export const A_DAY = 6;
const MARKS = 60;

/** Per project: the one that is open, what they never want here, until when others wait, and what was read already. */
interface Kept { open?: Fit; never: string[]; later: Record<string, number>; rest?: number; read: string[] }
interface File { still?: true; day?: { at: string; count: number }; projects: Record<string, Kept> }

const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t) => typeof t === 'string') : []);
const numbers = (v: unknown): Record<string, number> => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === 'number')) as Record<string, number> : {});
const isFit = (f: Partial<Fit> | undefined): f is Fit => Boolean(f && [f.id, f.project, f.name, f.title, f.does, f.why, f.print].every((t) => typeof t === 'string') && Array.isArray(f.reach) && Array.isArray(f.needs));

export class FittingShelf {
  constructor(private readonly file: string) {}
  /** For a change: a file that is there but can't be read now stops it, so a no is never written over. A damaged one is set aside. */
  private get(): File {
    let text: string;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { projects: {} };
      throw Error('This can’t be saved right now. Try again in a moment.');
    }
    try {
      const f = JSON.parse(text) as Partial<File>;
      return {
        ...(f.still ? { still: true } : {}), ...(f.day && typeof f.day.count === 'number' ? { day: f.day } : {}),
        projects: Object.fromEntries(Object.entries(f.projects ?? {}).map(([p, k]) => [p, { ...(isFit(k.open) ? { open: k.open } : {}), never: texts(k.never), later: numbers(k.later), ...(typeof k.rest === 'number' ? { rest: k.rest } : {}), read: texts(k.read) }])),
      };
    } catch { renameSync(this.file, `${this.file}.unreadable`); return { projects: {} }; }
  }
  private keep(f: File) { saveFile(this.file, JSON.stringify(f, null, 2)); }
  /** For an answer of the person: it says so when it can't be read, so no answer gets lost in silence. */
  sure(project: string): Kept | undefined { return this.get().projects[project]; }
  /** Null when it can't be read now: then nothing is suggested, because a no could stand in it. */
  look(): File | null { try { return this.get(); } catch { return null; } }
  of(project: string): Kept | null { const f = this.look(); return f && (f.projects[project] ?? { never: [], later: {}, read: [] }); }
  change(project: string, how: (was: Kept) => Kept) { const f = this.get(); this.keep({ ...f, projects: { ...f.projects, [project]: how(f.projects[project] ?? { never: [], later: {}, read: [] }) } }); }
  /** Counts one reading. False when today had enough. */
  spend(today: string): boolean {
    const f = this.get(), count = f.day?.at === today ? f.day.count : 0;
    if (count >= A_DAY) return false;
    this.keep({ ...f, day: { at: today, count: count + 1 } });
    return true;
  }
  get alone(): boolean { return !(this.look()?.still ?? false); }
  set alone(on: boolean) { const { still: _was, ...f } = this.get(); this.keep(on ? f : { ...f, still: true }); }
  forget(project: string) { const f = this.get(); if (!f.projects[project]) return; const { [project]: _gone, ...projects } = f.projects; this.keep({ ...f, projects }); }
}

interface Needs {
  shelf: FittingShelf; judge: Judge;
  known: (project: string) => string; mayChange: (project: string) => string;
  plugins: (project: string) => Promise<Plugin[]>; free: (project: string) => Promise<FreeTool[]>;
  lay: (project: string, name: string) => Promise<unknown>; on: (project: string, name: string, print: string) => Promise<unknown>;
  /** What the project is for, what it holds and whether it is a game. */
  about: (project: string) => Promise<Omit<Work, 'text'>>;
  tight: () => boolean;
  /** They said no to another idea here not long ago, or something else asks for their eyes already. */
  quiet: (project: string) => boolean;
  tell: (project: string) => void;
  now?: () => number;
}

/** Cairvio suggests a plugin at three moments: a project starts, something is put on the board, and a piece of work was committed. */
export function handleFitting(handle: Handle, { shelf, judge, known, mayChange, plugins, free, lay, on, about, tight, quiet, tell, now = Date.now }: Needs) {
  const still = (project: string) => { const k = shelf.of(project); return !k || Boolean(k.open) || (k.rest ?? 0) > now() || !shelf.alone || tight() || quiet(project); };
  const shut = (project: string, how: (k: Kept) => Kept = (k) => k) => { shelf.change(project, ({ open: _open, ...k }) => how(k)); tell(project); };
  /** The open one as it stands now. It goes when it was switched on another way, taken away, or is something else by now. */
  const fresh = async (project: string): Promise<Fit | null> => {
    const f = shelf.of(project)?.open;
    if (!f) return null;
    const same = stillFits(f, ...await Promise.all([plugins(project), free(project)]));
    // meanwhile they can have answered it
    if (!same && shelf.of(project)?.open?.id === f.id) shut(project);
    return shelf.of(project)?.open?.id === f.id ? same : null;
  };
  // one at a time, so two moments together never give two suggestions
  let turn: Promise<unknown> = Promise.resolve();
  const look = (project: string, moment: Moment, said: string, session?: string): Promise<void> => {
    const mine = turn.then(async () => {
      if (!said.trim()) return;
      await fresh(project);
      if (still(project)) return;
      const work: Work = { text: said.trim().slice(0, 3000), ...(await about(project)) }, k = shelf.of(project)!;
      const no = [...k.never, ...Object.entries(k.later).flatMap(([n, until]) => (until > now() ? [n] : []))];
      const found = candidatesOf(...await Promise.all([plugins(project), free(project)]), work, no), mark = markOf(work, found);
      if (!found.length || k.read.includes(mark) || !shelf.spend(new Date(now()).toDateString())) return;
      const pick = await judge(project, work, moment, found);
      const one = pick && found.find((c) => c.name === pick.name);
      // they can have said no, or switched it on themselves, while it was read
      const add = one && !still(project) && (await plugins(project)).find((p) => p.name === one.name)?.state !== 'on';
      shelf.change(project, (was) => {
        const read = [...was.read, mark].slice(-MARKS);
        if (!add) return { ...was, read };
        const { says: _says, saw: _saw, quiet: _quiet, made: _made, ...shown } = one;
        return { ...was, read, open: { id: randomUUID(), project, ...shown, why: pick.why, ...(session ? { session } : {}) } };
      });
      if (add) tell(project);
    }).catch(() => undefined); // a suggestion that didn't come is no reason to bother anyone
    turn = mine;
    return mine;
  };

  handle('fit', (project: string) => (shelf.alone && !quiet(known(project)) ? fresh(project).catch(() => null) : null));
  handle('fit-alone', (to?: unknown) => { if (typeof to === 'boolean') shelf.alone = to; return shelf.alone; });
  const adding = new Set<string>();
  handle('fit-choose', async (project: string, id: string, choice: FitChoice) => {
    const f = shelf.sure(known(project))?.open;
    if (adding.has(id)) throw Error('It is being added already.');
    if (!f || f.id !== id) throw Error('This suggestion isn’t here anymore. Nothing was changed.');
    if (choice === 'never') { shut(project, (k) => ({ ...k, never: [...new Set([...k.never, f.name])], rest: now() + REST })); return; }
    if (choice === 'later') { shut(project, (k) => ({ ...k, later: { ...k.later, [f.name]: now() + LATER }, rest: now() + REST })); return; }
    if (choice !== 'add') throw Error('That is no answer.');
    adding.add(id);
    try {
      mayChange(project);
      const all = await Promise.all([plugins(project), free(project)]);
      // only what they read is added: this Cairvio can bring another version of it by now. The card stays to say so until the page is left.
      if (!stillFits(f, ...all)) { shelf.change(project, ({ open: _open, ...k }) => k); throw Error(`${f.title} changed since this was suggested, so nothing was added. You find it in Settings, under Plugins.`); }
      try {
        if (!all[0].some((p) => p.name === f.name)) await lay(project, f.name);
        await on(project, f.name, f.print);
      } catch { throw Error(`${f.title} couldn’t be added. Try it again, or look in Settings, under Plugins.`); }
      shut(project);
    } finally { adding.delete(id); }
  });

  /** How each session's last commit stood, so only a new one counts. */
  const seen = new Map<string, string | undefined>();
  return {
    look,
    /** A session changed. What was committed before this program looked says nothing new. */
    after: (info: SessionInfo) => {
      const landed = info.stages.includes('commit') ? info.landed ?? '?' : undefined, first = !seen.has(info.id), was = seen.get(info.id);
      seen.set(info.id, landed);
      if (first || !landed || landed === was || (info.first && !info.first.over) || info.cards?.some(waitsOn) || (info.missing?.length && !info.missing.at(-1)!.choice)) return;
      void look(info.project, 'work', [info.title, info.brief?.for].filter(Boolean).join('. '), info.id);
    },
    /** They said no to it when an agent asked for it, so it doesn't come back from here either. */
    refused: (project: string, name: string) => { try { shelf.change(project, ({ open, ...k }) => ({ ...k, ...(open && open.name !== name ? { open } : {}), later: { ...k.later, [name]: now() + LATER }, rest: now() + REST })); tell(project); } catch { /* it can come up once more */ } },
    /** They switched it on themselves. */
    gone: (project: string, name: string) => { try { if (shelf.of(project)?.open?.name === name) shut(project); } catch { /* it stands there until the next press */ } },
    forget: (project: string) => shelf.forget(project),
  };
}
export type Fitting = ReturnType<typeof handleFitting>;
