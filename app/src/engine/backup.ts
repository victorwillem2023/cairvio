import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { Agent, SessionInfo } from '../shared/types';

// A copy of what git doesn't keep: the sessions and what was said in them, the drawings, and of each project its plan history and the cards on
// this computer. It goes to a folder the person picks. Putting one back only adds what is missing here: nothing is ever written over.

type Cairvio = (cwd: string, args: string[]) => Promise<string>;
export interface Kept { projects: string[]; sessions: SessionInfo[] }
interface Made { cairvio: 1; at: number; projects: { path: string; dir: string; history: boolean; board: boolean }[]; missed: string[] }
export interface Around { /** The program's own folder. */ data: string; kept: Kept; cairvio: Cairvio; env?: NodeJS.ProcessEnv }

const FOLDER = 'Cairvio backup', TALKS = 'talks', LIST = 'backup.json', KEEP = 10;
/** What the program keeps in its own folder. The rest there is the browser's, and it makes that again. */
const OWN = ['cairvio.json', 'starts.json', 'collection', 'studio', 'allow', 'scripts', 'ideas', 'storm', 'earlier'];

const placesOf = (env: NodeJS.ProcessEnv): Record<Agent, string> => ({
  claude: join(env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects'), codex: join(env.CODEX_HOME || join(homedir(), '.codex'), 'sessions'),
});
const filesIn = async (dir: string) => (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));

/** The files the agents keep of these sessions. Both name them after the session. */
async function talksOf(sessions: SessionInfo[], place: string, agent: Agent): Promise<string[]> {
  const ids = new Set(sessions.flatMap((s) => [...(s.agentId ? [{ agent: s.agent ?? 'claude', agentId: s.agentId }] : []), ...(s.earlier ?? [])]).filter((x) => x.agent === agent).map((x) => x.agentId.toLowerCase()));
  if (!ids.size) return [];
  const found = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
  return (await filesIn(place)).map((f) => f.slice(place.length + 1)).filter((f) => f.match(found)?.some((id) => ids.has(id.toLowerCase())));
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

/** Makes one. What it couldn't take along is said, and the rest is there. */
export async function backUp(folder: string, { data, kept, cairvio, env = process.env }: Around, at = Date.now()): Promise<{ missed: string[] }> {
  if (!existsSync(folder)) throw Error('The folder for your backup isn’t there now. If it is on another drive, connect that first.');
  const all = join(folder, FOLDER), next = join(all, `${nameAt(at)}.next`);
  const made: Made = { cairvio: 1, at, projects: [], missed: [] };
  await mkdir(join(next, 'app'), { recursive: true });
  for (const name of OWN) if (existsSync(join(data, name))) await cp(join(data, name), join(next, 'app', name), { recursive: true });
  for (const [agent, place] of Object.entries(placesOf(env)) as [Agent, string][]) {
    for (const f of await talksOf(kept.sessions, place, agent)) await grow(join(place, f), join(all, TALKS, agent, f)).catch(() => { made.missed.push(`the conversation ${basename(f)}`); });
  }
  for (const [i, path] of kept.projects.entries()) {
    if (!existsSync(join(path, 'cairvio.json'))) continue;
    const dir = `${i + 1} ${basename(path)}`, to = join(next, 'projects', dir);
    await mkdir(to, { recursive: true });
    const history = await cairvio(path, ['history', '--export', join(to, 'history.json')]).then(() => true, () => false);
    if (!history) made.missed.push(`the plan history of ${basename(path)}`);
    // an older Cairvio has no cards of its own, and a board somewhere else needs no copy
    const own = await cairvio(path, ['board', '--where', '--json']).then((s) => Boolean((JSON.parse(s) as { here: unknown }).here), () => false);
    const board = own && await cairvio(path, ['board', '--export', join(to, 'board.json')]).then(() => true, () => false);
    if (own && !board) made.missed.push(`the cards of ${basename(path)}`);
    made.projects.push({ path, dir, history, board });
  }
  await writeFile(join(next, LIST), JSON.stringify(made, null, 2));
  await rename(next, next.slice(0, -'.next'.length));
  // the oldest go, and what an earlier try left halfway
  const there = (await readdir(all)).sort();
  for (const old of [...there.filter((n) => DATED.test(n)).slice(0, -KEEP), ...there.filter((n) => n.endsWith('.next') && DATED.test(n.slice(0, -5)))]) await rm(join(all, old), { recursive: true, force: true });
  return { missed: made.missed };
}

/** The backup in the folder the person pointed at: that one itself, or the newest one in it. */
export async function newestIn(folder: string): Promise<string | null> {
  if (existsSync(join(folder, LIST))) return folder;
  for (const at of [folder, join(folder, FOLDER)]) {
    const last = (await readdir(at).catch(() => [])).filter((n) => DATED.test(n) && existsSync(join(at, n, LIST))).sort().at(-1);
    if (last) return join(at, last);
  }
  return null;
}

/** Claude Code names a folder of conversations after the folder they were held in. */
const asFolder = (path: string) => path.replace(/[^a-z0-9]/gi, '-');

/** Adds what is missing here. `take` gives the projects and sessions to the program's own list. Says in plain words what came back and what didn't. */
export async function putBack(from: string, { data, kept, cairvio, env = process.env }: Around, take: (k: Kept) => { sessions: number }): Promise<string[]> {
  const made = JSON.parse(await readFile(join(from, LIST), 'utf8')) as Made;
  const saved = JSON.parse(await readFile(join(from, 'app', 'cairvio.json'), 'utf8').catch(() => '{}')) as Partial<Kept>;
  // on another computer a project can stand somewhere else: the one with the same name, when there is just one
  const now = (path: string) => { if (existsSync(path)) return path; const same = kept.projects.filter((p) => basename(p) === path.split(/[\\/]/).at(-1)); return same.length === 1 ? same[0]! : null; };
  const says: string[] = [], away: string[] = [];
  let histories = 0, boards = 0;
  for (const p of made.projects) {
    const path = now(p.path);
    if (!path) { away.push(p.dir.replace(/^\d+ /, '')); continue; }
    // Cairvio refuses when something is there already, and that is right: what is here can be newer
    if (p.history && await cairvio(path, ['history', '--restore', join(from, 'projects', p.dir, 'history.json')]).then(() => true, () => false)) histories++;
    if (p.board && await cairvio(path, ['board', '--restore', join(from, 'projects', p.dir, 'board.json')]).then(() => true, () => false)) boards++;
  }
  for (const name of OWN.filter((n) => n !== 'cairvio.json' && existsSync(join(from, 'app', n)))) await cp(join(from, 'app', name), join(data, name), { recursive: true, force: false, errorOnExist: false });
  const sessions = (saved.sessions ?? []).flatMap((s) => { const project = now(s.project); return project ? [{ ...s, project }] : []; });
  const moved = (saved.sessions ?? []).flatMap((s) => { const to = now(s.project); return to && to !== s.project ? [[asFolder(s.project), asFolder(to)] as const] : []; });
  for (const [agent, place] of Object.entries(placesOf(env)) as [Agent, string][]) {
    const talks = join(dirname(from), TALKS, agent);
    for (const f of await talksOf(sessions, talks, agent)) {
      const other = agent === 'claude' ? moved.find(([was]) => f.startsWith(was)) : undefined;
      const to = join(place, other ? other[1] + f.slice(other[0].length) : f);
      if (existsSync(to)) continue;
      await mkdir(dirname(to), { recursive: true });
      await copyFile(join(talks, f), to);
    }
  }
  const { sessions: back } = take({ projects: [...new Set((saved.projects ?? []).flatMap((p) => now(p) ?? []))], sessions });
  const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  says.push(back || histories || boards
    ? `Back: ${[back && count(back, 'session', 'sessions'), histories && `the plan history of ${count(histories, 'project', 'projects')}`, boards && `the cards of ${count(boards, 'project', 'projects')}`].filter(Boolean).join(', ')}.`
    : 'Nothing was missing here, so nothing changed.');
  if (away.length) says.push(`Not on this computer: ${away.join(', ')}. Open ${away.length === 1 ? 'that project' : 'those projects'} here first, then put the backup back again.`);
  return says;
}
