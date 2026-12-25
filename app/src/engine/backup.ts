import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { NAMES } from '../shared/agents';
import type { Agent, SessionInfo } from '../shared/types';
import { git } from './changes';
import { readKnown, withKnown } from './wanted';
import { LikesShelf } from './likes';
import { readStyles, withStyles } from './style-words';
import { bringKeys, carryKeys, keysOf, plainly } from './apk-key';
import { renamed } from './rename';
import { LINK_FILES } from './share';

// A copy of what git doesn't keep: the sessions and what was said in them, the drawings, and of each project its plan history and the cards on
// this computer. It goes to a folder the person picks. Putting one back only adds what is missing here: nothing is ever written over.

type Cairvio = (cwd: string, args: string[]) => Promise<string>;
export interface Kept { projects: string[]; sessions: SessionInfo[]; /** How the list they come from knew who picked a model (store.ts). */ hands?: true; wants?: Partial<Record<Agent, string>> }
interface Made { cairvio: 1; at: number; /** The drawings with files beside them, and the names of those. The files are kept once (FILES). */ files?: Record<string, string[]>; projects: { path: string; dir: string; history: boolean; board: boolean }[]; missed: string[]; /** How many 3D models of the person's own lie beside it. */ models?: number }
export interface Around { /** The program's own folder. */ data: string; kept: Kept; cairvio: Cairvio; env?: NodeJS.ProcessEnv }

const FOLDER = 'Cairvio backup', TALKS = 'talks', LIST = 'backup.json', KEEP = 10;
const KNOWN = 'kinds.json', LIKES = 'likes.json', STYLES = 'styles.json';
/** One file for all projects, so what is missing in it is added. */
const ADDED: Record<string, (here: string, back: string) => object> = { [KNOWN]: (a, b) => withKnown(readKnown(a), readKnown(b)), [STYLES]: (a, b) => withStyles(readStyles(a), readStyles(b)) };
/** Where the pages on claude.ai stand, with a folder for each project (share.ts). */
const SHARED = 'shared';
/** What the program keeps in its own folder. The rest there is the browser's, and it makes that again. */
const OWN = ['cairvio.json', 'starts.json', 'collection', 'studio', 'allow', 'scripts', 'ideas', 'brand', 'storm', 'earlier', 'apk', KNOWN, LIKES, STYLES, 'kept', SHARED];

/** Something comes to stand there whole or not at all: half of it under its own name would count as here, and never be made whole. */
async function whole(to: string, fill: (next: string) => Promise<unknown>, next = `${to}.next`) {
  try {
    for (const at of [to, next]) await mkdir(dirname(at), { recursive: true });
    await rm(next, { recursive: true, force: true });
    await fill(next);
    await renamed(next, to);
  } catch (e) { await rm(next, { recursive: true, force: true }).catch(() => undefined); throw e; }
}

/** Where a project keeps the proof pages of its changes: in git's own folder, so git doesn't take them along. */
const proofOf = async (project: string) => resolve(project, (await git(project, ['rev-parse', '--git-common-dir'])).trim(), 'cairvio-proof');
/** Whether it is there. A disk that can't be read for a moment is no answer: then this fails. */
const isThere = (at: string) => stat(at).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return false; throw e; });
/** None when the folder isn't there, and it fails when it can't be read. */
const pagesIn = async (dir: string) => (await isThere(dir) ? await readdir(dir, { withFileTypes: true }) : []).filter((f) => f.isFile() && !f.name.endsWith('.next')).map((f) => f.name);
/** The project keeps sixty pages, each with a file beside it. They are big, so there is one copy of each and not one a day. */
const PROOF = 'proof', PAGES = 120;
/** The 3D models the person made are big too. One that is gone from their folder stays in the backup: this can be the only one left. */
const MODELS = 'models';
const modelsIn = async (dir: string) => (await isThere(dir) ? await readdir(dir) : []).filter((f) => /^[^.].*\.glb$/i.test(f));
/** One copy of each file. What can't be read holds the others up no more, and is told at the end. */
async function keepOne(from: string, to: string, most: number, list = pagesIn) {
  const here = await list(from);
  let failed = 0;
  for (const f of here) try {
    const [a, b] = await Promise.all([stat(join(from, f)), stat(join(to, f)).catch(() => null)]);
    // two seconds: a USB stick keeps the time no finer than that
    if (b && b.size === a.size && Math.abs(b.mtimeMs - a.mtimeMs) < 2000) continue;
    await mkdir(to, { recursive: true });
    await copyFile(join(from, f), join(to, `${f}.next`));
    await utimes(join(to, `${f}.next`), a.atime, a.mtime);
    await rename(join(to, `${f}.next`), join(to, f));
  } catch { failed++; }
  if (failed) throw Error(`${failed} could not be copied.`);
  // of those that are gone there, the newest stay
  const gone = await Promise.all((await pagesIn(to)).filter((f) => !here.includes(f)).map(async (f) => ({ f, at: (await stat(join(to, f))).mtimeMs })));
  for (const { f } of gone.sort((a, b) => b.at - a.at).slice(most)) await rm(join(to, f), { force: true });
}
/** Adds the pages that aren't here. One that can't be written holds nothing else up. */
async function addProof(from: string, project: string): Promise<{ pages: number; failed: boolean }> {
  let pages = 0, failed = false;
  const names = await pagesIn(from).catch(() => null);
  if (!names) return { pages, failed: true };
  const to = names.length ? await proofOf(project).catch(() => null) : null;
  for (const f of names) {
    if (!to) return { pages, failed: true };
    if (existsSync(join(to, f))) continue;
    try { await whole(join(to, f), (next) => copyFile(join(from, f), next)); if (f.endsWith('.html')) pages++; } catch { failed = true; }
  }
  return { pages, failed };
}

/** The pictures, films and sounds beside a drawing. They can be big and never change under their name, so there is one copy of each and not one a day. */
const FILES = 'files';
/** The names in a folder; none when it isn't there, and it fails when it can't be read. */
const namesAt = async (at: string) => (await isThere(at) ? (await readdir(at)).filter((n) => !n.endsWith('.next')) : []);
/** The drawings with a folder of files. One of which that can't be seen counts too, so it is said. */
async function besideOf(studio: string): Promise<string[]> {
  const ids = await namesAt(studio).catch(() => []);
  return (await Promise.all(ids.map(async (id) => (await isThere(join(studio, id, 'a')).catch(() => true) ? [id] : [])))).flat();
}
/** Copies what isn't there yet. */
async function keepFiles(studio: string, ids: string[], to: string): Promise<{ files: Record<string, string[]>; failed: boolean }> {
  const files: Record<string, string[]> = {};
  let failed = false;
  for (const id of ids) {
    const names = files[id] = await namesAt(join(studio, id, 'a')).catch(() => { failed = true; return namesAt(join(to, id, 'a')).catch(() => []); });
    for (const f of names) {
      const from = join(studio, id, 'a', f), at = join(to, id, 'a', f);
      try { const a = await stat(from), b = await stat(at).catch(() => null); if (b?.size !== a.size) await whole(at, (next) => copyFile(from, next)); } catch { failed = true; }
    }
  }
  return { files, failed };
}
/** Files of a drawing that is in none of the backups go. When one of those can't be read, nothing does: these can be the only copy. */
async function dropFiles(all: string) {
  const dated = (await readdir(all)).filter((n) => DATED.test(n));
  for (const id of await namesAt(join(all, FILES))) {
    let held = false;
    for (const n of dated) held = await isThere(join(all, n, 'app', 'studio', id)) || held;
    if (!held) await rm(join(all, FILES, id), { recursive: true, force: true });
  }
}
/** Adds the files that aren't here, and gives the drawings that miss one. */
async function addFiles(from: string, files: Record<string, string[]>, studio: string): Promise<string[]> {
  const missed: string[] = [];
  for (const [id, names] of Object.entries(files)) {
    let failed = false;
    for (const f of names) {
      const at = join(studio, id, 'a', f);
      if (existsSync(at)) continue;
      try { await whole(at, (next) => copyFile(join(from, id, 'a', f), next)); } catch { failed = true; }
    }
    if (failed) missed.push(await readFile(join(studio, id, 'drawing.json'), 'utf8').then((t) => String((JSON.parse(t) as { name?: string }).name ?? id), () => id));
  }
  return missed;
}

/** What the person has in Cairvio's own folder: what they plugged in, and the older versions of the parts they keep. Not what they switched on (plugins.json): that yes is for one computer. */
const THEIRS = ['plugins', 'parts-before'];
/** The person's shelf is a plugin too, but it grows by a part at a time. */
const SHELF = join('plugins', 'my-parts', 'com.cairvio', 'parts');
const cairvioHome = (env: NodeJS.ProcessEnv) => env.CAIRVIO_HOME || join(homedir(), '.cairvio');
const placesOf = (env: NodeJS.ProcessEnv): Partial<Record<Agent, string>> => ({
  // OpenCode and Antigravity keep all theirs in one store of their own, which can't be taken apart per session: the backup says so
  pi: join((env.PI_CODING_AGENT_DIR || join(homedir(), '.pi', 'agent')).replace(/^~(?=[\\/]|$)/, homedir()), 'sessions'),
  claude: join(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects'), codex: join(env.CODEX_HOME || join(homedir(), '.codex'), 'sessions'),
});
const filesIn = async (dir: string) => (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));

/** The conversations of these sessions: one can have gone from one agent to another. */
const heldIn = (sessions: SessionInfo[]) => sessions.flatMap((s) => [...(s.agentId ? [{ agent: s.agent ?? 'claude' as const, agentId: s.agentId }] : []), ...(s.earlier ?? [])]);
/** The files the agents keep of these sessions. They name them after the session. */
async function talksOf(sessions: SessionInfo[], place: string, agent: Agent): Promise<string[]> {
  const ids = new Set(heldIn(sessions).filter((x) => x.agent === agent).map((x) => x.agentId.toLowerCase()));
  if (!ids.size) return [];
  const found = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
  return (await filesIn(place)).map((f) => f.slice(place.length + 1)).filter((f) => !f.endsWith('.next') && f.match(found)?.some((id) => ids.has(id.toLowerCase())));
}

/** A conversation only grows, so one place holds the longest copy of each, and a day without news costs nothing. */
async function grow(from: string, to: string) {
  const [a, b] = await Promise.all([stat(from), stat(to).catch(() => null)]);
  if (b && b.size >= a.size) return;
  await mkdir(dirname(to), { recursive: true });
  await copyFile(from, `${to}.next`);
  await rename(`${to}.next`, to);
}

const nameAt = (at: number) => { const d = new Date(at), two = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`; };
const DATED = /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d$/;

/** The folder with all backups. The person can point at that one itself too. */
const rootIn = (folder: string) => (basename(folder) === FOLDER ? folder : join(folder, FOLDER));
const listOf = async (at: string): Promise<Made | null> => { try { return JSON.parse(await readFile(join(at, LIST), 'utf8')) as Made; } catch { return null; } };
const datedIn = async (at: string) => (await readdir(at).catch(() => [])).filter((n) => DATED.test(n) && existsSync(join(at, n, LIST))).sort();

/** Makes one in the folder of this computer (`as`). What it couldn't take along is said, and the rest is there. */
export async function backUp(folder: string, as: string, { data, kept, cairvio, env = process.env }: Around, at = Date.now()): Promise<{ missed: string[] }> {
  if (!existsSync(folder)) throw Error('The folder for your backup isn’t there now. If it is on another drive, connect that first.');
  const root = rootIn(folder), all = join(root, as), next = join(all, `${nameAt(at)}.next`);
  const last = (await datedIn(all)).at(-1), before = last ? (await listOf(join(all, last)))?.projects ?? [] : [];
  const made: Made = { cairvio: 1, at, projects: [], missed: [] };
  await mkdir(join(next, 'app'), { recursive: true });
  const studio = join(data, 'studio'), withFiles = await besideOf(studio), besides = new Set(withFiles.map((id) => join(studio, id, 'a')));
  for (const name of OWN) if (existsSync(join(data, name))) await cp(join(data, name), join(next, 'app', name), { recursive: true, filter: (f) => (name === 'studio' ? !besides.has(f) : name === SHARED ? !extname(f) || LINK_FILES.some((l) => l === basename(f)) : name !== 'apk' || !f.endsWith('.next')) });
  // after the drawings: what they name was there before them
  const beside = await keepFiles(studio, withFiles, join(all, FILES));
  if (withFiles.length) made.files = beside.files;
  if (beside.failed) made.missed.push('some pictures, films or sounds in your drawings');
  if (last) await carryKeys(join(all, last, 'app', 'apk'), join(next, 'app', 'apk'));
  for (const name of THEIRS) if (existsSync(join(cairvioHome(env), name))) await cp(join(cairvioHome(env), name), join(next, 'home', name), { recursive: true, filter: (f) => f !== join(cairvioHome(env), 'plugins', '.data') });
  await keepOne(join(cairvioHome(env), MODELS), join(all, MODELS), Infinity, modelsIn).catch(() => { made.missed.push('one or more of your own 3D models'); });
  made.models = await modelsIn(join(all, MODELS)).then((l) => l.length, () => 0);
  for (const [agent, place] of Object.entries(placesOf(env)) as [Agent, string][]) {
    for (const f of await talksOf(kept.sessions, place, agent)) await grow(join(place, f), join(root, TALKS, agent, f)).catch(() => { made.missed.push(`the conversation ${basename(f)}`); });
  }
  for (const agent of new Set(heldIn(kept.sessions).map((x) => x.agent))) if (!(agent in placesOf(env))) made.missed.push(`what was said with ${NAMES[agent].full}`);
  for (const [i, path] of kept.projects.entries()) {
    const dir = `${i + 1} ${basename(path)}`, to = join(next, 'projects', dir);
    // a folder without git has no pages
    const proof = existsSync(path) ? await proofOf(path).catch(() => null) : null;
    if (proof) await keepOne(proof, join(all, PROOF, stampOf(path)), PAGES).catch(() => { made.missed.push(`the proof pages of ${basename(path)}`); });
    const was = before.find((p) => p.path === path);
    if (!existsSync(join(path, 'cairvio.json'))) {
      // a project that is away keeps what the last backup had of it: that can be all there is
      if (was) { await cp(join(all, last!, 'projects', was.dir), to, { recursive: true }); made.projects.push({ ...was, dir }); }
      continue;
    }
    await mkdir(to, { recursive: true });
    // what can't be read today stays as it was in the last one
    const older = async (file: string, had?: boolean) => { if (had) await copyFile(join(all, last!, 'projects', was!.dir, file), join(to, file)); return Boolean(had); };
    let history = await cairvio(path, ['history', '--export', join(to, 'history.json')]).then(() => true, () => false);
    if (!history) { history = await older('history.json', was?.history); made.missed.push(`the ${history ? 'newest ' : ''}plan history of ${basename(path)}`); }
    // an older Cairvio has no cards of its own, and a board somewhere else needs no copy
    const own = await cairvio(path, ['board', '--where', '--json']).then((s) => Boolean((JSON.parse(s) as { here: unknown }).here), () => Boolean(was?.board));
    let board = own && await cairvio(path, ['board', '--export', join(to, 'board.json')]).then(() => true, () => false);
    if (own && !board) { board = await older('board.json', was?.board); made.missed.push(`the ${board ? 'newest ' : ''}cards of ${basename(path)}`); }
    made.projects.push({ path, dir, history, board });
  }
  await writeFile(join(next, LIST), JSON.stringify(made, null, 2));
  await renamed(next, next.slice(0, -'.next'.length));
  // the oldest go, and what an earlier try left halfway
  const there = (await readdir(all)).sort();
  for (const old of [...there.filter((n) => DATED.test(n)).slice(0, -KEEP), ...there.filter((n) => n.endsWith('.next') && DATED.test(n.slice(0, -5)))]) await rm(join(all, old), { recursive: true, force: true });
  await dropFiles(all).catch(() => undefined);
  return { missed: made.missed };
}

export interface Found { from: string; computer: string; at: number; projects: number; sessions: number; /** Of Android apps. */ keys: number }
/** The backups in the folder the person pointed at: that one itself, or the newest of each computer. The empty ones of a new computer are left out. */
export async function backupsIn(folder: string): Promise<Found[]> {
  const look = async (from: string): Promise<Found[]> => {
    const made = await listOf(from), saved = made && await savedIn(from);
    return made ? [{ from, computer: basename(dirname(from)).replace(/ [0-9a-f]{4}$/, ''), at: made.at, projects: saved?.projects?.length ?? 0, sessions: saved?.sessions?.length ?? 0, keys: keysOf(join(from, 'app', 'apk')) }] : [];
  };
  const itself = await look(folder);
  if (itself.length) return itself;
  const newest = async (at: string) => { const last = (await datedIn(at)).at(-1); return last ? look(join(at, last)) : []; };
  const own = await newest(folder);
  if (own.length) return own;
  const root = rootIn(folder), found: Found[] = [];
  for (const name of await readdir(root).catch(() => [])) if (name !== TALKS) found.push(...await newest(join(root, name)));
  return found.filter((f) => f.projects || f.sessions || f.keys).sort((a, b) => b.at - a.at);
}

const savedIn = async (from: string) => JSON.parse(await readFile(join(from, 'app', 'cairvio.json'), 'utf8').catch(() => '{}')) as Partial<Kept>;
const nameOf = (path: string) => path.split(/[\\/]/).at(-1)!;

/** Where each project of the backup stands here: in the same place, or, when just one there and one here have that name, in that one. */
function placesHere(there: string[], here: string[]): Map<string, string> {
  const at = new Map(there.filter((p) => existsSync(p)).map((p) => [p, p]));
  const lost = there.filter((p) => !at.has(p)), free = here.filter((p) => !at.has(p));
  for (const p of lost) {
    const same = free.filter((h) => nameOf(h) === nameOf(p));
    if (same.length === 1 && lost.filter((q) => nameOf(q) === nameOf(p)).length === 1) at.set(p, same[0]!);
  }
  return at;
}

/** Claude Code and Pi name a folder of conversations after the folder they were held in, and look for them only there. */
const FOLDERS: Partial<Record<Agent, (path: string) => string>> = {
  claude: (path) => path.replace(/[^a-z0-9]/gi, '-'),
  // Pi puts two more dashes behind it: a folder in the project has its own name before those
  pi: (path) => `--${path.replace(/^[\\/]/, '').replace(/[\\/:]/g, '-')}`,
};
/** The program names a file about a project after its path (storm.ts, ideas.ts, allow.ts, scripts.ts). */
const stampOf = (path: string) => createHash('sha256').update(path).digest('hex').slice(0, 16);

/** Adds the program's own files that aren't here yet. Where a project stands somewhere else, its files say so. */
async function addOwn(from: string, data: string, moved: [string, string][]) {
  for (const name of OWN.filter((n) => n !== 'cairvio.json' && n !== 'apk')) {
    const files = existsSync(join(from, name)) ? (await stat(join(from, name))).isFile() ? [''] : (await filesIn(join(from, name))).map((f) => f.slice(join(from, name).length + 1)) : [];
    for (const f of files) {
      const own = moved.find(([was]) => basename(f) === `${stampOf(was)}.json` || (name === SHARED && dirname(f) === stampOf(was)));
      const to = join(data, name, !own ? f : name === SHARED ? join(stampOf(own[1]), basename(f)) : join(dirname(f), `${stampOf(own[1])}.json`));
      if (name === LIKES) {
        // the program can keep something in it meanwhile, so it is read and written in one step
        let text = await readFile(join(from, name, f), 'utf8');
        for (const [was, now] of moved) text = text.replaceAll(JSON.stringify(was), () => JSON.stringify(now));
        new LikesShelf(to).merge(text);
        continue;
      }
      const add = ADDED[name], here = add && existsSync(to) ? await readFile(to, 'utf8') : null;
      if (here === null && existsSync(to)) continue;
      if (here === null && (!moved.length || !/\.json$/.test(f || name))) { await whole(to, (next) => copyFile(join(from, name, f), next)); continue; }
      let text = await readFile(join(from, name, f), 'utf8');
      for (const [was, now] of moved) text = text.replaceAll(JSON.stringify(was), () => JSON.stringify(now));
      if (here === null) { await whole(to, (next) => writeFile(next, text)); continue; }
      // a damaged one, here or there, changes nothing
      try { text = JSON.stringify(add!(here, text), null, 2); } catch { continue; }
      await whole(to, (next) => writeFile(next, text));
    }
  }
}

/** Adds what is missing here. `take` gives the projects and sessions to the program's own list. Says in plain words what came back and what didn't. */
export async function putBack(from: string, { data, kept, cairvio, env = process.env }: Around, take: (k: Kept) => { sessions: number }): Promise<string[]> {
  const made = (await listOf(from))!, saved = await savedIn(from);
  const there = [...new Set([...made.projects.map((p) => p.path), ...(saved.projects ?? []), ...(saved.sessions ?? []).map((s) => s.project)])];
  const now = placesHere(there, kept.projects.filter((p) => existsSync(p)));
  const says: string[] = [], away = there.filter((p) => !now.has(p) && (made.projects.some((m) => m.path === p) || saved.sessions?.some((s) => s.project === p))).map(nameOf);
  let histories = 0, boards = 0, proofs = 0;
  for (const [was, to] of now) {
    const added = await addProof(join(dirname(from), PROOF, stampOf(was)), to);
    proofs += added.pages;
    if (added.failed) says.push(`Not all proof pages of ${nameOf(to)} could be put back.`);
  }
  for (const p of made.projects) {
    const path = now.get(p.path);
    if (!path) continue;
    // Cairvio refuses when something is there already, and that is right: what is here can be newer
    if (p.history && await cairvio(path, ['history', '--restore', join(from, 'projects', p.dir, 'history.json')]).then(() => true, () => false)) histories++;
    if (p.board && await cairvio(path, ['board', '--restore', join(from, 'projects', p.dir, 'board.json')]).then(() => true, () => false)) boards++;
  }
  // a plugin that is here stays whole: files of an older one in it would make a mix nobody said yes to
  const theirs = join(from, 'home'), mine = cairvioHome(env);
  const namesIn = async (at: string) => (await readdir(at).catch(() => [])).filter((n) => !n.startsWith('.'));
  const partsWere = new Set(await namesIn(join(mine, SHELF))), pluginsWere = new Set(await namesIn(join(mine, 'plugins')));
  const plugged = (await Promise.all(['plugins', 'plugins/.before', 'parts-before', SHELF].map(async (at) => (await namesIn(join(theirs, at))).map((n) => join(at, n))))).flat();
  // half a part may not lie on the shelf either: all that lies there belongs to one plugin
  for (const at of plugged) if (!existsSync(join(mine, at))) {
    // whether it is a free tool of Cairvio's own comes along with it, and only then: one that was here can be the person's
    if (dirname(at) === 'plugins') { const mark = join('plugins', '.free', basename(at)); if (existsSync(join(theirs, mark))) { await mkdir(join(mine, 'plugins', '.free'), { recursive: true }); await writeFile(join(mine, mark), ''); } else await rm(join(mine, mark), { force: true }); }
    await whole(join(mine, at), (next) => cp(join(theirs, at), next, { recursive: true }), join(mine, 'plugins', `.${basename(at)}.next`));
  }
  const parts = (await namesIn(join(mine, SHELF))).filter((n) => !partsWere.has(n)).length;
  const came = (await namesIn(join(mine, 'plugins'))).filter((n) => n !== 'my-parts' && !pluginsWere.has(n)), plugins = came.length;
  // a plugin that was only gone here keeps the yes it had on this computer
  const yes = await readFile(join(mine, 'plugins.json'), 'utf8').then((t) => (JSON.parse(t) as { plugins?: Record<string, { yes?: string }> }).plugins, () => undefined).catch(() => undefined);
  const off = came.filter((n) => !yes?.[n]?.yes).length;
  let models = 0, modelsLeft = false;
  for (const f of await modelsIn(join(dirname(from), MODELS)).catch(() => { modelsLeft = true; return []; })) if (!existsSync(join(mine, MODELS, f))) try { await whole(join(mine, MODELS, f), (next) => copyFile(join(dirname(from), MODELS, f), next)); models++; } catch { modelsLeft = true; }
  if (made.models && !existsSync(join(dirname(from), MODELS))) says.push('Your own 3D models aren’t in this folder. They are in the folder “models” beside it.');
  if (modelsLeft) says.push('Not all your own 3D models could be put back.');
  await addOwn(join(from, 'app'), data, [...now].filter(([was, to]) => was !== to));
  const files = join(dirname(from), FILES);
  if (made.files && Object.values(made.files).some((l) => l.length)) {
    if (!existsSync(files)) says.push('The pictures, films and sounds in your drawings aren’t in this folder. They are in the folder “files”, beside this backup. Pick the folder that holds both.');
    else { const lost = await addFiles(files, made.files, join(data, 'studio')); if (lost.length) says.push(`Not all pictures, films and sounds could be put back in ${lost.map((n) => `“${n}”`).join(', ')}.`); }
  }
  // these say themselves what came back, because an app without its key can't go over the one on the phone
  const keys = await bringKeys(join(from, 'app', 'apk'), join(data, 'apk'), (p) => { const was = [...now.keys()].filter((w) => plainly(p) === plainly(w) || /^[\\/]/.test(p.slice(w.length)) && plainly(p).startsWith(plainly(w))).sort((a, b) => b.length - a.length)[0]; return was === undefined ? p : p.length === was.length ? now.get(was)! : join(now.get(was)!, ...p.slice(was.length).split(/[\\/]/)); });
  const sessions = (saved.sessions ?? []).filter((s) => now.has(s.project));
  const talks = join(dirname(dirname(from)), TALKS);
  for (const [agent, place] of Object.entries(placesOf(env)) as [Agent, string][]) {
    for (const s of sessions) {
      const was = FOLDERS[agent]?.(s.project), to = FOLDERS[agent]?.(now.get(s.project)!);
      for (const f of await talksOf([s], join(talks, agent), agent)) {
        const at = join(place, was && f.startsWith(was) ? to + f.slice(was.length) : f);
        if (existsSync(at)) continue;
        await whole(at, (next) => copyFile(join(talks, agent, f), next));
      }
    }
  }
  const { sessions: back } = take({ projects: [...new Set((saved.projects ?? []).flatMap((p) => now.get(p) ?? []))], sessions: sessions.map((s) => ({ ...s, project: now.get(s.project)! })), hands: saved.hands, wants: saved.wants });
  const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  says.unshift(back || histories || boards || proofs || parts || plugins || models || keys.back
    ? `Back: ${[back && count(back, 'session', 'sessions'), histories && `the plan history of ${count(histories, 'project', 'projects')}`, boards && `the cards of ${count(boards, 'project', 'projects')}`, proofs && count(proofs, 'proof page', 'proof pages'), parts && count(parts, 'part on your shelf', 'parts on your shelf'), plugins && count(plugins, 'plugin', 'plugins'), models && count(models, '3D model of your own', '3D models of your own'), keys.back && `the ${keys.back === 1 ? 'key' : 'keys'} of ${count(keys.back, 'Android app', 'Android apps')}`].filter(Boolean).join(', ')}.`
    : 'Nothing was missing here, so nothing changed.');
  if (off) says.push(`${off === 1 ? 'One plugin' : `${off} plugins`} came back switched off, because you haven’t said yes to ${off === 1 ? 'it' : 'them'} on this computer. You switch ${off === 1 ? 'it' : 'them'} on in Settings, under Plugins.`);
  if (back && !existsSync(talks)) says.push('What was said in the sessions isn’t in this folder. It is in the folder “talks”, beside the one of your computer. Pick the folder that holds both.');
  if (keys.waits.length) says.push(`${keys.waits.join(', ')}: the backup has a key for an Android app, but Cairvio isn’t sure that it belongs to this one. It kept the key. Press “Make an app for Android” in that project, and it asks.`);
  if (keys.two.length) says.push(`${keys.two.join(', ')}: here is another key for the Android app than in the backup. Cairvio keeps both, and nothing changed yet. Press “Make an app for Android” in that project, and it asks which one to use.`);
  if (away.length) says.push(`Not on this computer: ${away.join(', ')}. Open ${away.length === 1 ? 'that project' : 'those projects'} here first, then put the backup back again.`);
  return says;
}
