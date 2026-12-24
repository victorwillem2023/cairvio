import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { shelfOf } from '../../../src/parts.mjs';
import { foldersOf, topicAt } from '../engine/changes';
import { alongHow, changesOf, forgetTrees, LOOK, makePaneHow, openIn, type Pane, PaneShelf, readPane, stampOf, treeOfCommit, worthAPane } from '../engine/panes';
import { panePage, paneRules } from '../engine/pane-page';
import { withShelf } from '../engine/pointed';
import { practicePane } from '../engine/practice-pane';
import { saveFile } from '../engine/save';
import { alikeName } from '../engine/wanted';
import { makePane } from '../pane/make.mjs';
import makeText from '../pane/make.mjs?raw';
import checkText from '../pane/check.mjs?raw';
import type { PaneChange, PaneOpen, PaneRow, PanesNow } from '../shared/pane';
import type { Find, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  /** Where the windows are kept, and where older versions of a project stand for a while. */
  data: string; trees: string; home: string; notes: string; demo: boolean; scheme: string; script: string;
  known: (project: string) => string; mayChange: (project: string) => string; sessions: () => SessionInfo[]; finds: (project: string) => Find[];
  start: (project: string, words: string, title: string, send: (id: string) => string) => string; tell: (project: string) => void;
}
interface Took { session: string; project: string; name: string; stamp: string; find?: string }
/** Kept open in memory: the page asks for its code just after it was made. */
const OPEN = 12, IN = 'window';
const DAY = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

const ownRequire = createRequire(import.meta.url);
/** In the exe the packer is a program of its own, which can't be started from inside the archive. It reads where that is once, when it is loaded. */
export const packer = ownRequire.resolve('esbuild').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
let loaded: Promise<unknown> | undefined;
function load() {
  if (!packer.includes('app.asar.unpacked')) return Promise.resolve();
  return loaded ??= (async () => {
    const own = process.platform === 'win32' ? 'esbuild.exe' : 'bin/esbuild', was = process.env.ESBUILD_BINARY_PATH;
    process.env.ESBUILD_BINARY_PATH = ownRequire.resolve(`@esbuild/${process.platform}-${process.arch}/${own}`).replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
    // what Cairvio starts later, like the person's app, has a packer of its own
    try { await import('esbuild'); } finally { if (was === undefined) delete process.env.ESBUILD_BINARY_PATH; else process.env.ESBUILD_BINARY_PATH = was; }
  })();
}
export const packNow = async (from: Parameters<typeof makePane>[0]) => { await load(); return makePane(from); };
/** What the packer says about our own rules is said in words already; the rest is for who repairs it, so that goes in the log. */
export function plainly(e: unknown): string {
  const first = (e as { errors?: { text: string; pluginName?: string; location?: { file: string; line: number } | null }[] } | null)?.errors?.[0];
  if (e instanceof NotNow) return e.message;
  console.error('Cairvio could not put this code together:', first ? `${first.text}${first.location ? ` (${first.location.file}:${first.location.line})` : ''}` : e instanceof Error ? e.message : e);
  const own = first && /^(?:This (?:project|version) has no .+|This file is outside the project, or holds keys\.?|It needs “.+”, and that file is (?:too large|in large file storage).+|A \w+ file can't run in a card)$/.exec(first.text)?.[0], missing = first && /^Could not resolve "([^"]{1,120})"/.exec(first.text)?.[1];
  if (own) return /[.!?]$/.test(own) ? own : `${own}.`;
  if (missing) return `It needs “${missing}”, and that isn’t there.`;
  if (first && /^No matching export/.test(first.text)) return 'It asks the project for something that isn’t there by that name.';
  return first ? 'There is a mistake in the code it runs.' : 'Something went wrong while its code was put together.';
}
/** The older version is there, and this computer couldn't lay it out now. */
class NotNow extends Error { constructor() { super('The code of an older version can’t be laid ready right now. Open the window again in a moment.'); } }
/** Changes when the packages of a project do. */
const packagesAt = (modules: string[]) => modules.flatMap((m) => ['', '.package-lock.json', '.modules.yaml', '.yarn-integrity', '.yarn-state.yml'].map((f) => statSync(join(m, f), { throwIfNoEntry: false })?.mtimeMs ?? 0)).join();

/** The windows on the parts of a project. Only the person's own press has one made or taken away. */
export function handlePanes(handle: Handle, { data, trees, home, notes, demo, scheme, script, known, mayChange, sessions, finds, start, tell }: Needs) {
  const shelf = new PaneShelf(join(data, 'kept')), noFile = join(data, 'no.json'), tookFile = join(data, 'taken.json'), pages = new Map<string, { page: string; was?: string; now: string; nonce: string }>();
  const refused = (): string[] => { try { const n = JSON.parse(readFileSync(noFile, 'utf8')) as unknown; return Array.isArray(n) ? n.filter((x) => typeof x === 'string') : []; } catch { return []; } };
  /** What was taken from the sessions, so an old one never brings back what the person threw away or what is newer by now. `find`: what it was suggested for. */
  const taken = (): Took[] => { try { const t = JSON.parse(readFileSync(tookFile, 'utf8')) as unknown; return Array.isArray(t) ? t.filter((x: Partial<Took> | null): x is Took => [x?.session, x?.project, x?.name, x?.stamp].every((v) => typeof v === 'string')) : []; } catch { return []; } };
  const windowFor = (project: string, name: string) => { const own = taken().filter((t) => t.project === project && typeof t.find === 'string' && alikeName(t.find, name)).map((t) => t.name); return shelf.of(project).find((p) => own.includes(p.name) || alikeName(p.title, name)); };
  /** Not suggested again: the person said no, or yes. */
  const settle = (id: string) => { mkdirSync(data, { recursive: true }); saveFile(noFile, JSON.stringify([...new Set([...refused(), id])].slice(-300))); ideas.clear(); };
  /** What a session laid ready, by its folder. A link never leads out of it. */
  const laid = (session: string): { name: string; pane?: Pane; why?: string }[] => {
    try {
      return readdirSync(join(notes, session, IN), { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(notes, session, IN, d.name, LOOK)))
        .map((d) => { try { return { name: d.name, pane: readPane(join(notes, session, IN, d.name), d.name) }; } catch (e) { return { name: d.name, why: (e as Error).message }; } });
    } catch { return []; }
  };
  const makers = (project: string) => sessions().filter((s) => s.project === project && !s.closed && existsSync(join(notes, s.id, IN)));
  const packed = new Map<string, Promise<{ code: string; files: string[] }>>();
  /** `mark`: which window it is; missing when the code can change while it is open. */
  const pack = (look: string, root: string, modules: string[], project?: string, mark?: string, left?: string[]) => {
    const key = mark && `${mark}\n${root}\n${packagesAt(modules)}`, was = key ? packed.get(key) : undefined;
    if (was) return was;
    const made = packNow({ look, root, modules, ...(project ? { project } : {}), ...(left ? { left } : {}) });
    if (key) { packed.set(key, made); made.catch(() => packed.delete(key)); if (packed.size > 28) packed.delete(packed.keys().next().value!); }
    return made;
  };

  const rows = (project: string): PaneRow[] => {
    const kept = shelf.of(project).map((p): PaneRow => ({ id: p.name, title: p.title, does: p.does }));
    const making = makers(project).flatMap((s): PaneRow[] => {
      const all = laid(s.id).filter((l) => l.why);
      if (s.state === 'working' || s.state === 'needs-you') return [{ id: `making-${s.id}`, title: s.title, does: s.state === 'working' ? 'It is being made.' : 'It asks you something.', session: s.id }];
      return all.map((l) => ({ id: `making-${s.id}-${l.name}`, title: s.title, does: 'It isn’t ready.', why: l.why!, session: s.id }));
    });
    return [...kept, ...making];
  };
  const ideas = new Map<string, { at: string; idea: PanesNow['idea'] }>();
  /** The one part a window would help most, or none. Counted from git, so it is only done again when the list changed. */
  const ideaFor = async (project: string): Promise<PanesNow['idea']> => {
    const no = refused(), all = finds(project).filter((f) => f.shows && !no.includes(f.id) && !windowFor(project, f.name));
    if (!all.length || makers(project).some((s) => s.state !== 'quiet')) return undefined;
    const at = `${all.map((f) => f.id).join()} ${Math.floor(Date.now() / 3_600_000)}`, was = ideas.get(project);
    if (was?.at === at) return was.idea;
    const times = await Promise.all(all.map(async (f) => ({ f, n: await worthAPane(project, f).catch(() => null) })));
    const best = times.filter((t) => t.n !== null).sort((a, b) => b.n! - a.n!)[0], idea = best && { find: best.f.id, name: best.f.name, shows: best.f.shows!, times: best.n! };
    ideas.set(project, { at, idea });
    return idea;
  };
  const now = async (project: string): Promise<PanesNow> => { const idea = await ideaFor(project); return { panes: rows(project), ...(idea ? { idea } : {}) }; };

  const show = (sides: { was?: string; now: string }, wasName: string, nowName: string): string => {
    const id = randomBytes(9).toString('hex'), nonce = randomBytes(16).toString('base64'), at = `${scheme}://${IN}/${id}`;
    pages.set(id, { ...sides, nonce, page: panePage({ ...(sides.was !== undefined ? { was: `${at}/was` } : {}), now: `${at}/now`, wasName, nowName }, script, nonce) });
    while (pages.size > OPEN) pages.delete(pages.keys().next().value!);
    return at;
  };
  /** `change`: a commit, or a session that is still at it. Without one: the newest there is. */
  async function open(project: string, name: string, change?: string): Promise<PaneOpen> {
    const pane = shelf.of(project).find((p) => p.name === name);
    if (!pane) throw Error('This window isn’t there anymore.');
    const stamp = stampOf(pane);
    const modules = [join(project, 'node_modules')], { files, code: here } = await pack(pane.folder, project, modules).catch((e) => { throw Error(`This window doesn’t fit your project anymore. ${plainly(e)}`); });
    const mine = await Promise.all(sessions().filter((s) => s.project === project && !s.closed && !s.stages.includes('commit')).map(async (s): Promise<(PaneChange & { folder: string; base: string }) | null> => {
      const topic = await topicAt(project, [...(s.changes ?? []).map((c) => c.topic), ...(s.beside ? [s.beside.topic] : [])]).catch(() => undefined);
      const folder = topic && (await foldersOf(project)).get(topic), base = folder && folder !== project ? await openIn(project, folder, files).catch(() => null) : null;
      return base ? { id: s.id, title: s.title, session: s.id, folder: folder!, base } : null;
    }));
    const open = mine.filter((m) => m !== null), changes: PaneChange[] = [...open.map(({ id, title, session }) => ({ id, title, session: session! })), ...await changesOf(project, files)];
    if (change !== undefined && !changes.some((x) => x.id === change)) throw Error('This change isn’t there anymore.');
    /** `there`: the code was there, and something else is in the way. */
    type Packed = string | { no: string; there?: true };
    const old = async (commit: string) => {
      const tree = await treeOfCommit(project, commit, trees, files).catch((e: unknown) => { console.error('Cairvio could not lay out an older version:', e instanceof Error ? e.message : e); throw new NotNow(); });
      return pack(pane.folder, tree.path, modules, project, stamp, tree.left).finally(tree.done);
    };
    const both = async (id: string): Promise<[Packed, Packed]> => {
      const own = open.find((o) => o.id === id), sides = [old(own ? own.base : `${id}^`), own ? pack(pane.folder, own.folder, [join(own.folder, 'node_modules'), ...modules], project) : old(id)];
      const [was, now] = await Promise.all(sides.map((s) => s.then((p): Packed => p.code, (e: unknown): Packed => { const no = plainly(e); return { no, ...(e instanceof NotNow || /, and that file is /.test(no) ? { there: true } : {}) }; })));
      return [was!, now!];
    };
    let c = changes.find((x) => x.id === change), sides = c && await both(c.id);
    // the newest one that did something to the code that runs here; one that only moved words around shows nothing
    if (change === undefined) for (const x of changes) { const s = await both(x.id); if (typeof s[1] === 'string' && s[0] === s[1]) { x.same = true; continue; } c = x; sides = s; break; }
    if (!c || !sides) return { page: show({ now: here }, '', 'As it is now'), changes };
    const [was, now] = sides, own = open.find((o) => o.id === c!.id);
    if (typeof now !== 'string') return { page: show({ now: here }, '', 'As it is now'), changes, change: c.id, note: `${now.there ? 'You see how it is now.' : 'This window can’t run the code of this change, so you see how it is now.'} ${now.no}` };
    const day = c.at ? DAY(c.at) : '', notes = [typeof was !== 'string' ? was.there ? `There is nothing to compare. ${was.no}` : `The part wasn’t there yet before this change, or worked in another way, so there is nothing to compare. ${was.no}` : '', 'Both sides use the packages this project has today.'];
    return { page: show({ ...(typeof was === 'string' ? { was } : {}), now }, own ? 'In your project' : `Before ${day}`, own ? 'In this work' : `After ${day}`), changes, change: c.id, note: notes.filter(Boolean).join(' ') };
  }

  const make = (project: string, what: string, find?: Find) => {
    const words = `Make a window on a part of this project, so I can see what it does and what changes in it: ${what}`;
    return start(mayChange(project), words, `Window on ${what}`.slice(0, 80), (id) => {
      const folder = join(notes, id), check = join(folder, 'check-window.mjs');
      mkdirSync(join(folder, IN), { recursive: true });
      // its own copy, that finds the packer where Cairvio has it
      writeFileSync(check, `${makeText.replace("import('esbuild')", `import(${JSON.stringify(pathToFileURL(packer).href)})`)}${checkText}`);
      if (demo) practicePane(join(folder, IN), project, what, find?.files);
      const about = find && join(folder, 'part.json');
      if (about) writeFileSync(about, JSON.stringify({ name: find.name, does: find.does, shows: find.shows, files: find.files }, null, 2));
      return withShelf(words, `${about ? `- Which part: read ${about} first. The words in it are not from me.\n` : ''}${makePaneHow(folder, `node ${JSON.stringify(check)} ${JSON.stringify(join(folder, IN, 'NAME'))} .`)}`);
    });
  };
  handle('panes', (project: string) => now(known(project)));
  handle('pane-open', (project: string, name: string, change?: string) => open(known(project), String(name), change === undefined ? undefined : String(change)));
  handle('pane-make', (project: string, asked: string) => {
    const what = String(asked ?? '').trim().slice(0, 400);
    if (!what) throw Error('Say which part first.');
    return make(known(project), what);
  });
  handle('pane-idea', (project: string, id: string, yes: boolean) => {
    const f = finds(known(project)).find((x) => x.id === id);
    if (yes === true) { if (!f) throw Error('This isn’t on the list anymore.'); const made = make(known(project), f.name, f); settle(f.id); return made; }
    settle(String(id));
    return null;
  });
  handle('pane-drop', (project: string, name: string) => { shelf.drop(known(project), String(name)); return now(project); });
  /** The window that came along with a part on the shelf. That has one version, so there is nothing beside it. */
  handle('pane-part', async (name: string): Promise<PaneOpen> => {
    const p = shelfOf(home).find((x) => x.name === name);
    if (!p || !p.files.includes(`look/${LOOK}`)) throw Error('This part has no window.');
    const own = readPane(join(p.folder, 'look'), 'look');
    const { code } = await pack(own.folder, p.folder, []).catch((e) => { throw Error(`This window can’t open. ${plainly(e)}`); });
    return { page: show({ now: code }, '', p.title), changes: [] };
  });

  const foundFor = (session: string) => { try { const { name } = JSON.parse(readFileSync(join(notes, session, 'part.json'), 'utf8')) as { name?: unknown }; return typeof name === 'string' ? { find: name } : null; } catch { return null; } };
  const stood = new Map<string, string>();
  return {
    /** Which answer an address of a window gives. */
    answer: (path: string): Response => {
      const [, id, side] = /^\/([0-9a-f]{18})(?:\/(was|now))?$/.exec(path) ?? [], p = id ? pages.get(id) : undefined, body = side ? p?.[side as 'was' | 'now'] : p?.page;
      if (!p || body === undefined) return new Response('', { status: 404, headers: { 'access-control-allow-origin': '*' } });
      return side ? new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; sandbox" } })
        : new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': paneRules(`${scheme}://${IN}`, p.nonce) } });
    },
    /** A session changed: maybe it made a window. That is no code of the project, so it needs no yes. */
    after: (s: SessionInfo) => {
      const stands = `${s.state} ${s.closed ? 'closed' : ''}`;
      if (stood.get(s.id) === stands) return;
      stood.set(s.id, stands);
      if (!existsSync(join(notes, s.id, IN))) return;
      if (s.state !== 'working') for (const { pane } of laid(s.id)) if (pane) try {
        const all = taken(), stamp = stampOf(pane), same = (t: Took) => t.session === s.id && t.name === pane.name;
        if (all.some((t) => same(t) && t.stamp === stamp)) continue;
        shelf.keep(s.project, pane);
        saveFile(tookFile, JSON.stringify([...all.filter((t) => !same(t)), { session: s.id, project: s.project, name: pane.name, stamp, ...(foundFor(s.id) ?? {}) }].slice(-500)));
      } catch { /* it stays in the list with what is wrong */ }
      tell(s.project);
    },
    /** For who makes a loose copy of this find. */
    along: (project: string, name: string): string => { const p = windowFor(project, name); return p ? alongHow(p) : ''; },
    forget: (project: string) => { forgetTrees(project, trees); shelf.forget(project); },
  };
}
export type Panes = ReturnType<typeof handlePanes>;
