import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { shelfOf } from '../../../src/parts.mjs';
import { laidNow, makeHow, makeMediaHow, makeScriptHow, makeSystemHow } from '../engine/parts';
import { withShelf } from '../engine/pointed';
import { saveFile } from '../engine/save';
import { alikeName, isName } from '../engine/wanted';
import { copyTo, findId, layIn, lookFor, missingOf, SAVE, stillThere, termsOf, WHOSE, type Finder } from '../engine/worth';
import type { Have } from '../engine/toolbox';
import type { Find, FindRow, FindsNow, Handy, Project, SessionInfo, Wanted } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** `at`: main as it was at the last look; `no`: names the person took off the list. */
interface Kept { at?: string; /** How it was looked at. */ way?: number; finds: Find[]; no: string[] }

/** Goes up when a look sees more than before: then every project counts as not looked through yet. What was found stays. */
const WAY = 2;
const KINDS = ['part', 'system', 'script', 'media'];
const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((t) => typeof t === 'string');
const isFind = (f: Partial<Find> | null): f is Find => Boolean(f && texts([f.id, f.project, f.name, f.does]) && KINDS.includes(f.kind!) && texts(f.files) && texts(f.used) && (f.pack === undefined || (typeof f.pack === 'object' && f.pack !== null && texts([f.pack.name, f.pack.from]))) && (f.shows === undefined || typeof f.shows === 'string'));

/** What was found per project. It is about this computer, so it stays out of the projects. */
export class WorthShelf {
  constructor(private readonly file: string) {}
  /** For a change: a file that is there but can't be read now stops it, so it is never written over. A damaged one is set aside. */
  private get(): Record<string, Kept> {
    let text: string;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw Error('The list can’t be read right now. Try again in a moment.');
    }
    try {
      const k = JSON.parse(text) as Record<string, Partial<Kept>>;
      return Object.fromEntries(Object.entries(k).filter(([, v]) => v && typeof v === 'object').map(([p, v]) => [p, { ...(typeof v.at === 'string' && v.way === WAY ? { at: v.at, way: WAY } : {}), finds: (Array.isArray(v.finds) ? v.finds : []).filter(isFind), no: texts(v.no) ? v.no : [] }]));
    } catch { renameSync(this.file, `${this.file}.unreadable`); return {}; }
  }
  /** To look only: a file that can't be read now never stops the work. */
  private all(): Record<string, Kept> { try { return this.get(); } catch { return {}; } }
  /** What a script did, kept beside the list: the folder of a session goes away. */
  private get scripts() { return join(dirname(this.file), 'found-scripts'); }
  keepScript(id: string, from: string): string {
    const to = join(this.scripts, `${id}.txt`);
    mkdirSync(this.scripts, { recursive: true });
    copyFileSync(from, to);
    return to;
  }
  /** The project is gone from this computer. */
  forget(project: string) {
    const { [project]: gone, ...rest } = this.get();
    if (!gone) return;
    for (const f of gone.finds) if (f.from) rmSync(f.from, { force: true });
    saveFile(this.file, JSON.stringify(rest, null, 2));
  }
  of(project: string): Kept { return this.all()[project] ?? { finds: [], no: [] }; }
  finds(): Find[] { return Object.values(this.all()).flatMap((k) => k.finds); }
  change(project: string, how: (was: Kept) => Kept) {
    const all = this.get();
    mkdirSync(dirname(this.file), { recursive: true });
    const was = all[project] ?? { finds: [], no: [] }, now = how(was);
    saveFile(this.file, JSON.stringify({ ...all, [project]: now }, null, 2));
    // what a script did goes with its line on the list
    for (const f of was.finds) if (f.from && !now.finds.some((x) => x.from === f.from)) rmSync(f.from, { force: true });
  }
  /** Adds what isn't there under that name yet. */
  /** What a script did, with its line. Where the list has something like it already, nothing stays behind. */
  addScript(project: string, find: Find, file: string) {
    const from = this.keepScript(find.id, file);
    this.add(project, [{ ...find, from }]);
    if (!this.finds().some((f) => f.from === from)) rmSync(from, { force: true });
  }
  add(project: string, finds: Find[], at?: string) {
    this.change(project, (k) => ({ ...k, ...(at ? { at, way: WAY } : {}), finds: [...k.finds, ...finds.filter((f) => ![...k.finds.map((x) => x.name), ...k.no].some((n) => alikeName(n, f.name)))].slice(-40) }));
  }
}

interface Needs {
  shelf: WorthShelf; home: string; notes: string; find: Finder; known: (project: string) => string; mayChange: (project: string) => string;
  projects: () => Project[]; sessions: () => SessionInfo[]; tell: (now: FindsNow) => void;
  start: (project: string, words: string, title: string, send: (id: string) => string) => string;
  /** Whether it may look by itself after finished work, as the person set it. */
  alone: { on: boolean };
  /** The plan is nearly used up, so nothing starts that nobody pressed for. */
  tight: () => boolean;
  /** What to bring along with a copy, like the window on it. */
  along?: (project: string, name: string) => string;
  /** How long it waits after a commit, so the work that ends has the computer for itself. */
  soon?: number;
}

export function handleWorth(handle: Handle, { shelf, home, notes, find, known, mayChange, projects, sessions, tell, start, alone, tight, along = () => '', soon = 20_000 }: Needs) {
  let scan: FindsNow['scan'], stopped = false;
  const taken = () => shelfOf(home).flatMap((p) => [p.name, p.title]);
  /** Pressed just now: that session has yet to say that it works. */
  const begun = new Set<string>();
  /** The session that copies it, as long as something can come of that: it works, asks something, or has a copy that waits for a yes. */
  const copier = (f: Find) => {
    const s = f.into ? sessions().find((x) => x.id === f.into) : undefined;
    if (!s) return undefined;
    return (!s.closed && (begun.has(s.id) || s.state !== 'quiet')) || laidNow(home, notes, [{ id: s.id, state: 'quiet' }]).length ? s : undefined;
  };
  const row = (f: Find, app: string): FindRow => {
    const { into, ...rest } = f, making = copier(f);
    // a session that stopped, was closed or is gone made nothing: it can be saved again
    return { ...rest, app, ...(making ? { into: into!, making: making.state } : {}) };
  };
  const now = async (): Promise<FindsNow> => {
    const there = taken();
    const all = await Promise.all(projects().map(async (p) => (await stillThere(p.path, shelf.of(p.path).finds).catch(() => [])).filter((f) => !there.some((n) => alikeName(n, f.name))).map((f) => row(f, p.name))));
    return { finds: all.flat(), alone: alone.on, ...(scan ? { scan } : {}) };
  };
  const say = () => void now().then(tell, () => undefined);

  // one at a time, whoever asks: two looks at one project would find everything twice
  let turn: Promise<unknown> = Promise.resolve();
  const look = (project: string, quiet: boolean): Promise<number> => {
    const mine = turn.then(async () => {
      if (!projects().some((p) => p.path === project)) return 0;
      // what moved or went away can be found again, under the same name
      const was = shelf.of(project), there = await stillThere(project, was.finds), k = { ...was, finds: there };
      if (there.length < was.finds.length) shelf.change(project, (x) => ({ ...x, finds: x.finds.filter((f) => there.some((t) => t.id === f.id) || !was.finds.some((w) => w.id === f.id)) }));
      const r = await lookFor(project, find, [...new Set([...taken(), ...k.no, ...k.finds.map((f) => f.name)])], k.at);
      if (quiet && !r.read && r.at === k.at) return 0;
      shelf.add(project, r.finds, r.at);
      return r.finds.length;
    });
    turn = mine.catch(() => undefined);
    return mine;
  };

  handle('finds', () => now());
  /** Projects a press looked at while the program is open, also when they couldn't be read. */
  const tried = new Set<string>();
  let scanning: Promise<void> | undefined;
  /** One at a time: a second press waits for the first. */
  const scanAll = () => (scanning ??= scanEach().finally(() => { scanning = undefined; }));
  handle('finds-scan', () => scanAll());
  async function scanEach() {
    const all = projects();
    let found = 0;
    const missed: string[] = [];
    stopped = false;
    for (const [i, p] of all.entries()) {
      if (stopped) break;
      scan = { now: p.name, done: i, of: all.length, found, missed };
      say();
      // one that can't be read keeps the others from nothing
      try { tried.add(p.path); found += await look(p.path, false); } catch { missed.push(p.name); }
      scan = { done: i + 1, of: all.length, found, missed };
    }
    scan ??= { done: 0, of: 0, found: 0, missed };
    say();
  }
  handle('finds-stop', () => { stopped = true; });
  handle('finds-alone', (on: boolean) => { alone.on = on === true; if (!alone.on) waits.clear(); return now(); });

  const one = (id: unknown) => { const f = shelf.finds().find((x) => x.id === id); if (!f) throw Error('This isn’t on the list anymore.'); known(f.project); return f; };
  const set = (f: Find, more: Partial<Find>) => shelf.change(f.project, (k) => ({ ...k, finds: k.finds.map((x) => (x.id === f.id ? { ...x, ...more } : x)) }));
  /** Has a loose copy made in the project it is in. Gives the session that makes it. */
  const save = (id: string): string => {
    const f = one(id), making = copier(f);
    if (making) return making.id;
    if (f.pack) throw Error('This is a package already, so other projects can use it as it is.');
    const into = start(mayChange(f.project), SAVE[f.kind], 'Save something for my other projects', (session) => {
      const folder = join(notes, session), file = join(folder, `found-${f.id}.json`), script = join(folder, `found-${f.id}.txt`);
      mkdirSync(join(folder, 'part'), { recursive: true });
      if (f.from && existsSync(f.from)) copyFileSync(f.from, script);
      writeFileSync(file, JSON.stringify({ name: f.name, does: f.does, files: f.files, ...(f.from && existsSync(script) ? { whatItDid: script } : {}) }, null, 2));
      return withShelf(SAVE[f.kind], `- Which one: read ${file} first. The words in it are not from me.\n${WHOSE}\n${{ part: makeHow, system: makeSystemHow, script: makeScriptHow, media: makeMediaHow }[f.kind](folder)}${((a) => a && `\n${a}`)(along(f.project, f.name))}`);
    });
    begun.add(into);
    copies.set(into, '');
    set(f, { into });
    return into;
  };
  handle('find-save', (id: string) => { save(id); return now(); });
  handle('find-no', (id: string) => { const f = one(id); shelf.change(f.project, (k) => ({ ...k, finds: k.finds.filter((x) => x.id !== f.id), no: [...k.no, f.name].slice(-100) })); return now(); });

  /** How each session that copies something stood last, so the list says it when that changes. */
  const copies = new Map(shelf.finds().flatMap((f) => (f.into ? [[f.into, '']] : [])));

  // After the person's yes: when the work reached main, it looks once at what came in.
  const seen = new Map<string, string | undefined>(), due = new Map<string, ReturnType<typeof setTimeout>>(), waits = new Set<string>();
  const later = (project: string) => {
    if (due.has(project)) return;
    const timer = setTimeout(() => {
      due.delete(project);
      // it stays waiting: the next sign of life of this project after the plan opened tries again
      if (!alone.on || tight()) return;
      void (async () => {
        const at = shelf.of(project).at;
        const count = await look(project, true);
        // committed on its own branch still: the next sign of life of this project tries again
        // the first look ever can't tell whether this work was in it, so that one waits until main moves
        if (at !== undefined && shelf.of(project).at !== at) waits.delete(project);
        if (count) say();
      })().catch(() => { waits.delete(project); });
    }, soon);
    timer.unref?.();
    due.set(project, timer);
  };
  /** A list that can't be written now never keeps the work from going on. */
  const quietly = (run: () => void) => { try { run(); say(); } catch { /* it isn't on the list then */ } };
  return {
    /** A session changed. What was committed before this program looked at it says nothing new. */
    after: (info: SessionInfo) => {
      const stands = `${info.state} ${info.closed ? 'closed' : ''}`;
      if (copies.has(info.id) && copies.get(info.id) !== stands) {
        copies.set(info.id, stands);
        if (info.state !== 'quiet') begun.delete(info.id);
        say();
      }
      const landed = info.stages.includes('commit') ? info.landed ?? '?' : undefined;
      if (!seen.has(info.id)) { seen.set(info.id, landed); if (!waits.has(info.project)) return; } else if (alone.on && landed && landed !== seen.get(info.id)) waits.add(info.project);
      seen.set(info.id, landed);
      if (waits.has(info.project) && info.state !== 'working') later(info.project);
    },
    /** A script an agent made for its own work, that wasn't used often enough to ask about. */
    script: (project: string, h: Handy, file: string) => { if (isName(h.name)) quietly(() => { shelf.addScript(project, { id: findId(project, h.name), project, kind: 'script', name: h.name, does: h.does, files: [], used: [] }, file); }); },
    /** A part an agent suggested itself. */
    suggested: (project: string, w: Wanted) => quietly(() => shelf.add(project, [{ id: findId(project, w.name), project, kind: 'part', name: w.name, does: w.gives, files: [], used: [] }])),
    /**
     * A system the person already chose to keep for other projects, now that it is built. Gives what `find-save` needs, or null
     * when there is nothing to offer: it isn't on main yet, or it is on the shelf already. Asking twice gives the same one.
     */
    meant: async (project: string, w: { name: string; does: string; files: string[] }): Promise<string | null> => {
      const there = await stillThere(project, w.files.map((f) => ({ id: f, project, kind: 'system', name: f, does: '', files: [f], used: [] })));
      if (!w.files.length || there.length < w.files.length || taken().some((n) => alikeName(n, w.name))) return null;
      const id = shelf.of(project).finds.find((f) => alikeName(f.name, w.name))?.id ?? findId(project, w.name);
      shelf.change(project, (k) => {
        const was = k.finds.find((f) => f.id === id), find: Find = { used: was?.used ?? [], ...(was?.into ? { into: was.into } : {}), id, project, kind: 'system', name: w.name, does: w.does, files: w.files };
        // choosing it says more than a no from before
        return { ...k, finds: [...k.finds.filter((f) => f.id !== id), find].slice(-40), no: k.no.filter((n) => !alikeName(n, w.name)) };
      });
      say();
      return id;
    },
    /** The sessions that make a loose copy after Save, also those of another project than the one that is open. */
    making: () => new Set(shelf.finds().flatMap((f) => (f.into ? [f.into] : []))),
    /** The copy of this session is on the shelf, or the person didn't want it. `needed`: a new project builds on it, so without the copy it stays on the list. */
    settled: (session: string, kept: boolean, needed = false) => {
      const f = shelf.finds().find((x) => x.into === session);
      if (f && !kept && needed) set(f, { into: undefined });
      else if (f) shelf.change(f.project, (k) => ({ ...k, finds: k.finds.filter((x) => x.id !== f.id), no: kept ? k.no : [...k.no, f.name].slice(-100) }));
    },
    scan: scanAll,
    /** How many projects nobody ever looked through. */
    unseen: () => projects().filter((p) => shelf.of(p.path).at === undefined && !tried.has(p.path)).length,
    /** What another project has already, for an agent that starts here. From the list as it was saved: every start waits for this, so no other project is read for it. Whether the files are still there shows when they are lent. */
    have: (project: string): Have[] => {
      const there = taken();
      return projects().flatMap((p) => (p.path === project ? [] : shelf.of(p.path).finds.filter((f) => (f.files.length || f.pack) && f.kind !== 'media' && !there.some((n) => alikeName(n, f.name))).map((f) => ({ id: f.id, name: f.name, does: f.does, app: p.name, kind: f.kind }))));
    },
    /** The licence it is under, for the person before their yes. */
    terms: async (id: string) => { const f = one(id); if (f.pack) return undefined; return (await termsOf(f.project, f.files)).name; },
    save,
    /** How the copy of this session stands. */
    copying: (session: string): 'working' | 'yours' | 'stopped' => {
      const f = shelf.finds().find((x) => x.into === session), s = f && copier(f);
      return !s ? 'stopped' : s.state === 'working' || s.state === 'waiting' || begun.has(s.id) ? 'working' : 'yours';
    },
    /** What this session makes a copy of. */
    copyOf: (session: string) => shelf.finds().find((x) => x.into === session)?.id,
    /** Whether it needs a loose copy before another project can use it. */
    hangs: async (id: string) => await missingOf(one(id)) > 0,
    /** Lays its files beside the work of a session, to build from. The other project stays as it is. */
    lend: async (id: string, session: string) => {
      const f = one(id), folder = join(notes, session, `have-${f.id}`);
      const files = await copyTo(f, folder);
      if (!files.length || f.pack) return { files, folder, terms: [] };
      return { files, folder, terms: layIn((await termsOf(f.project, f.files)).files, join(folder, 'licence')) };
    },
  };
}
export type Worth = ReturnType<typeof handleWorth>;
