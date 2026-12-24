import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import type { Find } from '../shared/types';
import type { PaneChange } from '../shared/pane';
import { buildGraph } from '../../../payload/workflow/tools/lib/graph.mjs';
import { git, mainOf } from './changes';
import { words } from './reader';
import { moveHeld } from './save';
import { holdsHome, holdsKey } from './scripts';
import { filesAt } from './shape';

// A window on a part: a small file beside the project that runs one part of it alone, so the person sees what it does and what a change
// did. The project itself never knows of it. This is where the windows are kept, which changes they can show, and when one is worth making.

const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/, FILE = /^[\w-][\w.-]{0,80}(?:\/[\w-][\w.-]{0,80}){0,3}$/;
const MOST = { files: 30, bytes: 8_000_000, changes: 12, trees: 6 };
export const LOOK = 'window.json';
/** The one a newer window takes the place of. */
const BEFORE = '.before-';
const GONE = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 };
/** What can't be thrown away now is only in the way of the disk, never of the person. */
const away = (path: string) => { try { rmSync(path, GONE); } catch { /* the next time then */ } };

export interface Pane { name: string; title: string; does: string; folder: string }

function filesOf(folder: string, at = ''): string[] {
  return readdirSync(join(folder, at), { withFileTypes: true }).flatMap((d) => {
    const path = at ? `${at}/${d.name}` : d.name;
    if (d.isSymbolicLink()) throw Error('There is a link in it, and a window can only have files of its own.');
    return d.isDirectory() ? (path.split('/').length > 3 ? [] : filesOf(folder, path)) : [path];
  });
}
/** Reads one, or says what is wrong with it. */
export function readPane(folder: string, name: string): Pane {
  if (!NAME.test(name) || !lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw Error('This window isn’t there anymore.');
  let said: { title?: unknown; does?: unknown };
  try { said = JSON.parse(readFileSync(join(folder, LOOK), 'utf8')) as typeof said; } catch { throw Error('Its window.json is missing or damaged.'); }
  const line = (v: unknown, n: number) => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, n), title = line(said?.title, 40), does = line(said?.does, 160);
  if (!title || !does) throw Error('It doesn’t say what it is and what it shows.');
  const files = filesOf(folder);
  if (!files.some((f) => /^look\.[jt]sx?$/.test(f))) throw Error('Its look.ts is missing.');
  if (files.length > MOST.files || !files.every((f) => FILE.test(f)) || files.reduce((n, f) => n + statSync(join(folder, f)).size, 0) > MOST.bytes) throw Error('It is too large, or one of its files has a name that isn’t allowed.');
  if ([title, does, ...files.filter((f) => /\.(?:[jt]sx?|json|txt|md|csv)$/.test(f)).map((f) => readFileSync(join(folder, f), 'utf8'))].some((t) => holdsKey(t) || holdsHome(t))) throw Error('There seems to be a key, a password or a folder of your computer in it.');
  return { name, title, does, folder };
}
const markOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);
/** Another one as soon as anything in the window is. */
export const stampOf = (p: Pane) => { const h = createHash('sha256'); for (const f of filesOf(p.folder).sort()) h.update(`\n${f}\n`).update(readFileSync(join(p.folder, f))); return h.digest('hex').slice(0, 16); };

/** The windows on this computer, per project. */
export class PaneShelf {
  constructor(private readonly home: string) {}
  private at(project: string) { return join(this.home, markOf(project)); }
  of(project: string): Pane[] {
    const at = this.at(project), names = () => readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    let all: string[];
    try { all = names(); } catch { return []; }
    // Cairvio stopped while a newer one took its place, or it couldn't be put back then
    for (const n of all) if (n.startsWith(BEFORE) && !all.includes(n.slice(BEFORE.length))) try { moveHeld(join(at, n), join(at, n.slice(BEFORE.length))); all.push(n.slice(BEFORE.length)); } catch { /* the next time then */ }
    return all.filter((n) => NAME.test(n)).sort().flatMap((n) => { try { return [readPane(join(at, n), n)]; } catch { return []; } });
  }
  /** A newer one takes the place of the one with its name. That one is only gone once the newer one stands there. */
  keep(project: string, from: Pane) {
    const at = this.at(project), to = join(at, from.name), making = join(at, `.making-${randomUUID().slice(0, 8)}`), before = join(at, `${BEFORE}${from.name}`);
    mkdirSync(at, { recursive: true });
    try {
      cpSync(from.folder, making, { recursive: true });
      readPane(making, from.name);
      if (existsSync(to)) { rmSync(before, GONE); moveHeld(to, before); }
      try { moveHeld(making, to); } catch (e) { if (existsSync(before)) moveHeld(before, to); throw e; }
      away(before);
    } finally { away(making); }
  }
  drop(project: string, name: string) { if (NAME.test(name)) for (const n of [`${BEFORE}${name}`, name]) rmSync(join(this.at(project), n), GONE); }
  forget(project: string) { rmSync(this.at(project), GONE); }
}

/** An older version is only read by the packer, so it needs the code and what is small, never the models, films and sound of a project. In bytes. */
const TAKES = { code: 2_000_000, other: 256_000, all: 100_000_000 };
const CODE = /\.(?:[cm]?[jt]sx?|json|css|wasm|glsl|wgsl)$/i;
/** `left`: what was too large to bring along; an empty file stands in its place. `done`: say so once it was read, because it can be cleared away then. */
export interface Tree { path: string; left: string[]; done: () => void }
/** Letter for letter: a file name in git can be written in any way, and the names of all files don't fit on a command line of Windows. */
const gitBytes = (cwd: string, args: string[], env: Record<string, string> = {}, input = '') => new Promise<string>((done, fail) => {
  const p = execFile('git', args, { cwd, windowsHide: true, timeout: 120_000, maxBuffer: 64 << 20, encoding: 'latin1', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', ...env } }, (e, out) => (e ? fail(e) : done(out)));
  p.stdin!.on('error', () => undefined); // it stopped before it read everything, and says why itself
  p.stdin!.end(input, 'latin1');
});
const inUse = new Map<string, number>();
function use(path: string, left: string[]): Tree {
  inUse.set(path, (inUse.get(path) ?? 0) + 1);
  let over = false;
  return { path, left, done: () => { if (over) return; over = true; const n = inUse.get(path)! - 1; if (n) inUse.set(path, n); else inUse.delete(path); } };
}
const namesAt = (home: string) => { try { return readdirSync(home); } catch { return []; } };
/** In one go out of its place: half a tree must never pass for a whole one. One that is held stays as it is. */
function clear(tree: string, home: string) {
  const gone = join(home, `.making-${randomUUID().slice(0, 8)}`);
  try { moveHeld(tree, gone); } catch { return; }
  away(gone); away(`${tree}.left`);
}

/**
 * The code of a project as it was at one commit, in a folder of its own. The last few stay, so going back and forth is quick.
 * `files`: what is needed there however large it is, as long as everything together stays within the limit.
 */
export async function treeOfCommit(project: string, commit: string, home: string, files: string[] = [], takes = TAKES): Promise<Tree> {
  const full = (await git(project, ['rev-parse', '--verify', `${commit}^{commit}`])).trim(), to = join(home, `${markOf(project)}-${full.slice(0, 16)}-${markOf(files.join('\n'))}`);
  const there = (): Tree | null => { if (!existsSync(to)) return null; const now = new Date(); try { utimesSync(to, now, now); } catch { /* then it counts as older than it is */ } try { return use(to, JSON.parse(readFileSync(`${to}.left`, 'utf8')) as string[]); } catch { clear(to, home); return null; } };
  const was = there();
  if (was) return was;
  mkdirSync(home, { recursive: true });
  const needed = new Set(files), all = (await gitBytes(project, ['ls-tree', '-r', '-l', '-z', '--full-tree', full])).split('\0').flatMap((l) => {
    const [, size, name] = /^\d+ blob \S+ +(\d+)\t([\s\S]+)$/.exec(l) ?? [], path = name && Buffer.from(name, 'latin1').toString();
    return name && path ? [{ name, path, size: Number(size), turn: needed.has(path) ? 0 : CODE.test(path) ? 1 : 2 }] : [];
  }).sort((a, b) => a.turn - b.turn || a.size - b.size);
  const take: typeof all = [], left: string[] = [];
  let bytes = 0;
  for (const f of all) if (f.size <= [takes.all, takes.code, takes.other][f.turn]! && bytes + f.size <= takes.all) { take.push(f); bytes += f.size; } else left.push(f.path);
  const making = join(home, `.making-${randomUUID().slice(0, 8)}`), index = `${making}.index`;
  mkdirSync(making);
  try {
    // an index of its own, so nothing of the project changes, not even what git remembers of it
    const own = { GIT_INDEX_FILE: index }, small = { ...own, GIT_LFS_SKIP_SMUDGE: '1' };
    const lay = (list: typeof all, env: Record<string, string>) => gitBytes(project, ['checkout-index', '--force', '-z', '--stdin', `--prefix=${making.replaceAll('\\', '/')}/`], env, list.map((f) => `${f.name}\0`).join(''));
    await git(project, ['read-tree', full], own);
    // before the rest, so no link of the project stands there yet that leads out of it
    for (const f of left) try { mkdirSync(dirname(join(making, f)), { recursive: true }); writeFileSync(join(making, f), ''); } catch { /* a name this computer can't have */ }
    await lay(take.filter((f) => f.turn), small);
    // only what the window runs is filled in from large file storage
    const runs = take.filter((f) => !f.turn);
    if (runs.length) await lay(runs, own).catch(() => lay(runs, small));
    writeFileSync(`${to}.left`, JSON.stringify(left));
    try { moveHeld(making, to); } catch (e) { if (!existsSync(to)) throw e; }
  } finally { away(making); away(index); }
  const tree = use(to, left), old = Date.now() - 3_600_000;
  const stand = namesAt(home).flatMap((name) => { const s = statSync(join(home, name), { throwIfNoEntry: false }); return s ? [{ name, at: s.mtimeMs, folder: s.isDirectory() }] : []; });
  for (const t of stand) if (t.name.startsWith('.making-') && t.at < old) away(join(home, t.name));
  for (const t of stand.filter((x) => x.folder && !x.name.startsWith('.')).sort((a, b) => b.at - a.at).slice(MOST.trees)) if (!inUse.has(join(home, t.name))) clear(join(home, t.name), home);
  return tree;
}
/** The older versions of a project go when the project does. */
export const forgetTrees = (project: string, home: string) => { for (const n of namesAt(home)) if (n.startsWith(`${markOf(project)}-`) && !n.endsWith('.left')) clear(join(home, n), home); };

/** The changes on main that touched what runs in a window, the newest first. */
export async function changesOf(project: string, files: string[]): Promise<PaneChange[]> {
  if (!files.length) return [];
  const main = await mainOf(project);
  const out = await git(project, ['log', '--first-parent', '-m', `-${MOST.changes}`, '--format=%H%x1f%P%x1f%ct%x1f%s', main, '--', ...files.map((f) => `:(top,literal)${f}`)]).catch(() => '');
  return [...new Map(out.split('\n').flatMap((l) => {
    const [id, before, at, title] = l.split('\x1f');
    // the first commit of a project has nothing before it
    return id && before && title ? [[id, { id, title: title.slice(0, 160), at: Number(at) * 1000 }] as const] : [];
  })).values()];
}
/** Whether the work in this folder touches these files, and since which commit. */
export async function openIn(project: string, folder: string, files: string[]): Promise<string | null> {
  const base = (await git(folder, ['merge-base', 'HEAD', await mainOf(project)])).trim();
  const changed = `${await git(folder, ['diff', '--name-only', '-z', '--no-renames', base])}${await git(folder, ['ls-files', '-z', '-o', '--exclude-standard'])}`.split('\0');
  return changed.some((f) => files.includes(f)) ? base : null;
}

const RUNS = /\.[cm]?[jt]s$/i, VIEWER = /view|inspect|preview|playground|storybook|sandbox|visuali[sz]|debug|demo/i;
const OFTEN = 4, LATELY = '30 days ago';
/** How often a part changed on main in the last month. */
export const timesOf = async (project: string, files: string[]) => Number((await git(project, ['rev-list', '--count', '--first-parent', `--since=${LATELY}`, await mainOf(project), '--', ...files.map((f) => `:(top,literal)${f}`)])).trim());

/** A command of the project that shows this part already. One that names no file counts too: saying nothing is better than a second viewer. */
export async function viewerOf(project: string, files: string[]): Promise<string | undefined> {
  const code = await filesAt(project, await mainOf(project), (f) => (/\.(?:[cm]?[jt]sx?|html)$/i.test(f) && !/(?:^|\/)(?:node_modules|dist|build|out)\//.test(f)) || f === 'package.json');
  let scripts: Record<string, unknown> = {};
  try { scripts = (JSON.parse(code.get('package.json') ?? '{}') as { scripts?: Record<string, unknown> }).scripts ?? {}; } catch { /* then it has none */ }
  code.delete('package.json');
  const graph = buildGraph(new Map([...code].filter(([f]) => !f.endsWith('.html'))), [], {}), own = new Set(files);
  /** The page of a viewer names its scripts itself. */
  const begins = (f: string) => (f.endsWith('.html') ? [...code.get(f)!.matchAll(/src=["']\.?\/?([^"']+)["']/g)].map((m) => posix.join(posix.dirname(f), m[1]!)).filter((x) => code.has(x)) : [f]);
  const reaches = (from: string[]) => { const seen = new Set(from), left = [...from]; for (let f = left.pop(); f !== undefined; f = left.pop()) { if (own.has(f)) return true; for (const to of graph.imports.get(f) ?? []) if (!seen.has(to)) { seen.add(to); left.push(to); } } return false; };
  for (const [name, run] of Object.entries(scripts)) {
    if (typeof run !== 'string' || !VIEWER.test(name)) continue;
    const named = [...run.matchAll(/[\w./@-]+\.(?:[cm]?[jt]sx?|html)\b/g)].map((m) => posix.normalize(m[0])).filter((f) => code.has(f));
    if (!named.length || reaches(named.flatMap(begins))) return name;
  }
  // a page that stands on its own, such as tools/viewer/index.html
  return [...code.keys()].find((f) => f.endsWith('.html') && VIEWER.test(f) && reaches(begins(f)));
}

/** Whether a window on it helps: something to see that the app hides, that changes often, that can run in a page and has no viewer yet. */
export async function worthAPane(project: string, f: Find): Promise<number | null> {
  if (!f.shows || !f.files.length || f.pack || !f.files.some((x) => RUNS.test(x))) return null;
  const times = await timesOf(project, f.files);
  return times >= OFTEN && !(await viewerOf(project, f.files)) ? times : null;
}

/** What the agent has to know to make a window. `check`: the command that tries it. */
export const makePaneHow = (folder: string, check: string) => `- A window shows me what one part of this project does, and what a change did to it. It runs the real code of the part, alone, on a few fixed examples. It stands beside the project in Cairvio, so change nothing in this project and commit nothing. It needs no plan and no card.
- Look first whether this project has a viewer for this part already, such as a script or a page of its own. When it has, make nothing, and tell me how I open it.
- Put it in ${join(folder, 'window')}, in a folder with a short plain name, like map-builder: small letters, digits and dashes. In it:
  - window.json: { "title": "Map builder", "does": "One plain sentence on what I see here." } Both are for me: plain words, no file names.
  - look.ts, with what it exports below. Data it needs can stand beside it as .json.
- It imports the real code by its path in this project, with part/ in front: import { build } from 'part/src/map/build'. Never copy or rewrite code of the part, and never make up what it answers. When something can't run in a web page, such as reading files, give the part its data from the window. Files like .wasm come in as bytes: import engine from 'part/dist/engine.wasm'.
- The examples are made up: no real places, names, routes or keys of mine. Take ones that show what the part has to get right, and at least one hard case.
- look.ts exports:
  - view = { x, y, width, height }: the piece of flat paper that is shown. y goes down, so turn it round for a map.
  - ground (may be left out): what never changes, drawn once below the rest. A list of shapes.
  - controls: [{ id, label, kind: 'slider', min, max, step, unit } | { id, label, kind: 'switch' } | { id, label, kind: 'choice', of: ['a', 'b'] } | { id, label, kind: 'point' }]. At most six, and one point, which I drag in the picture.
  - examples: 3 to 6 of { name, state }, where state holds a value for the id of every control. A point is [x, y].
  - open() (may be left out): starts the part once, can be async, and what it gives goes to run.
  - run(part, state): { shapes, facts } or { why: 'a plain sentence' } when the part gives nothing. facts are at most four short names with a number or a word, like { Length: '4.1 km' }.
  - tries (may be left out): up to 500 states, or what differs from the one I see, spread over everything the part can get, with every switch both on and off. Cairvio runs them all before and after a change, to find where it shows. Leave them out when one run takes longer than 20 ms.
  - unit (may be left out): { name: 'km', is: 1000 } when lines have a length that means something.
- A shape is { line: [[x, y], ...], width, tone, dashed }, { area: [[x, y], ...], tone }, { dot: [x, y], size, tone }, { text, at: [x, y], size, tone } or { pixels: a Uint8ClampedArray of rgba, across, at: [x, y], size: [w, h] }. tone is paper, land, water, green, stone, way, ink or soft, or a colour like '#3fa7ff'. Give each run the same shapes for the same state: Cairvio lights up what differs.
- Only what the part answers belongs in shapes and facts. It has no web, no page and no files: it runs in a worker.
- Try it with: ${check}
  It says what each example gives. Look whether that is right before you say it is ready, and say which examples you made.
- Cairvio takes it in by itself when you are done. End with one sentence that it stands on the page of this project, under Windows.`;

/** For who makes a loose copy of a part that has a window: that comes along. */
export const alongHow = (p: Pane) => `- There is a window on it, which shows what it does: ${p.folder}. Bring it along in the copy, in a folder look/ with all its files, and name them in "files" of part.json. In its look.ts, let every import that starts with part/ point to the files of the copy instead, still with part/ in front. It shows only made-up examples; change nothing else in it.`;
