import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { appendFile, copyFile, lstat, mkdir, readFile, realpath, rename, rm, rmdir, symlink, unlink, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { NO_COMMIT } from '../shared/first';
import { git, mainOf } from './changes';
import { unborn } from './first';
import { answers, localAddress } from './live';
import { EARLY, Family, stopped } from './apk-family';
import { endAll, note } from './ending';
import type { Leftover } from './leftover';
import { freePort, opens } from './ports';
import { runsIn, whose } from './whose';

/** How a project shows itself while it is changed. `build` and `made`: how it becomes a program again, and where that then stands. */
export interface Way { command: string; /** The address this app always has. What the person saved in it belongs to that. */ port?: number; build?: string; made?: string }

/** A project says so itself under "cairvio" in its package.json; otherwise its "dev" script does it. */
export function wayOf(folder: string): Way | null {
  try {
    const { cairvio, scripts } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { cairvio?: Record<string, unknown>; scripts?: Record<string, unknown> };
    const word = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    const command = word(cairvio?.live) ?? (word(scripts?.dev) ? 'npm run dev' : undefined);
    if (!command) return null;
    const build = word(cairvio?.build), made = word(cairvio?.made);
    return { command, ...(build && made && !made.split(/[\\/]/).includes('..') ? { build, made } : {}) };
  } catch { return null; }
}

/** The app reads its code only when it starts: a program that runs plainly, with nothing that watches the files. */
export function standsStill(folder: string, way: Way): boolean {
  let runs = way.command;
  const name = /^npm run (dev|start)$/.exec(runs)?.[1];
  if (name) try { runs = String((JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { scripts?: Record<string, unknown> }).scripts?.[name] ?? ''); } catch { return false; }
  return /(?:^|&&\s*|^(?:cross-env\s+)?(?:\w+=\S*\s+)+)(?:node|tsx|ts-node|bun|deno|python3?|py)\s/.test(runs.trim()) && !/\bwatch\b|\s-w\b|--(?:hot|hmr)\b|reload|nodemon|concurrently/.test(runs);
}

/** Cairvio's own code, the project that can show Cairvio itself. */
export const isCairvio = (folder: string) => { try { return (JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { name?: string }).name === 'cairvio' && existsSync(join(folder, 'app', 'beside', 'run.mjs')); } catch { return false; } };

/** Whether a folder of its own can be made of it: a copy out of a zip has no history, and git makes nothing of that. */
export const hasHistory = (folder: string) => existsSync(join(folder, '.git'));

export interface Folder { folder: string; topic: string }

/**
 * A folder of its own for one talk, on a branch of its own, so the person's own folder stays as it is. Where Cairvio is on, Cairvio makes
 * it (`own`), and its stop points know it. The packages are those of the main folder, unless it gets its own (`apart`).
 */
export async function makeFolder(project: string, id: string, own?: (topic: string) => Promise<unknown>, apart = false): Promise<Folder> {
  if (await unborn(project)) throw Error(NO_COMMIT);
  const topic = `live-${id.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase()}`;
  const listed = async () => {
    const block = (await git(project, ['worktree', 'list', '--porcelain'])).split(/\r?\n\r?\n/).find((b) => b.split(/\r?\n/).includes(`branch refs/heads/${topic}`));
    return /^worktree (.+)$/m.exec(block ?? '')?.[1]?.trim() ?? null;
  };
  // a project that isn't on GitHub yet gets no folder from Cairvio, and then git's own way does it
  if (own) await own(topic).catch(() => undefined);
  let folder = await listed();
  if (!folder) {
    await git(project, ['worktree', 'add', '-b', topic, join(dirname(project), `${basename(project)}-${topic}`), 'HEAD']);
    folder = await listed();
    if (!folder) throw Error('The folder for this could not be made.');
    await furnish(project, folder, apart);
  }
  return { folder, topic };
}

/** What git leaves out and the app needs: the packages, and the settings of this computer. */
async function furnish(project: string, folder: string, apart: boolean) {
  // a link is a file to git, so "node_modules/" in .gitignore doesn't cover it
  const exclude = (await git(folder, ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude'])).trim();
  if (!(existsSync(exclude) ? readFileSync(exclude, 'utf8') : '').split(/\r?\n/).includes('node_modules')) { await mkdir(dirname(exclude), { recursive: true }); await appendFile(exclude, '\nnode_modules\n'); }
  if (!apart) await linkPackages(project, folder);
  // its port is left out: that is where the main one runs
  for (const env of ['.env', '.env.local']) if (existsSync(join(project, env)) && !existsSync(join(folder, env))) await writeFile(join(folder, env), (await readFile(join(project, env), 'utf8')).replace(/^[ \t]*(?:export[ \t]+)?PORT[ \t]*=.*(?:\r?\n|$)/gm, ''), { mode: 0o600 });
}
/** The packages of the main folder, where this one has none yet. */
export async function linkPackages(project: string, folder: string) {
  for (const pack of (await git(folder, ['ls-files', '--', 'package.json', '**/package.json'])).split('\n').filter(Boolean)) {
    const from = join(project, dirname(pack), 'node_modules'), to = join(folder, dirname(pack), 'node_modules');
    if (existsSync(from) && !existsSync(to)) await symlink(await realpath(from), to, 'junction').catch(() => undefined);
  }
}

/** Something still holds this address, also when it is too busy to answer. */
const held = (url: string) => new Promise<boolean>((done) => {
  const { hostname, port } = new URL(url), s = connect({ host: hostname.replace(/[[\]]/g, ''), port: Number(port) || 80, timeout: 2500 });
  for (const on of ['connect', 'timeout']) s.on(on, () => { s.destroy(); done(true); });
  s.on('error', () => done(false));
});
const plain = (text: string) => text.replace(/\x1b\[[\d;]*[a-zA-Z]/g, '');
/** The addresses on this computer in what a program said. */
export function saidAddresses(text: string): string[] {
  const all = new Set<string>();
  for (const [url] of plain(text).matchAll(/https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+[^\s"'<>)]*/g)) { const at = localAddress(url.replace(/[.,;]+$/, '')); if (at) all.add(at); }
  return [...all];
}

interface Running { folder: string; /** It was put to sleep and is ending. */ leaving?: Promise<unknown>; /** Left out: it ran already, from before this program was closed. */ child?: ChildProcess; /** When it started. */ since: number; port: number; said: string; url: string | null; over: boolean; /** It stays off the port the folder has for itself. */ apart?: boolean; /** Its port was free and picked by chance, so no other app is there. */ sure?: boolean; starting: Promise<{ url: string } | { why: string }> }
/** It answers, and it is the app of this folder. */
export const here = async (url: string, folder: string, inside = false) => await answers(url) && await runsIn(url, folder, { inside });
/** The same page of another copy of the app. */
export function pageOn(app: string, page: string): string {
  const at = new URL(app), { pathname, search, hash } = new URL(page);
  return Object.assign(at, { pathname, search, hash }).href;
}
const END = 'It ended by itself.';

/** The apps that run beside a talk. They belong to this program and end with it. */
export class Workshop {
  private readonly all = new Map<string, Running>();
  private readonly family = new Family();
  private shut = false;
  private looks: Promise<unknown> = Promise.resolve();
  constructor(private readonly env: () => NodeJS.ProcessEnv, private readonly patience = 120_000, /** One of them ended, whoever ended it. */ private readonly ended: (url: string) => void = () => undefined, private readonly left?: Leftover) {}

  url(id: string): string | null { const r = this.all.get(id); return r && !r.over ? r.url : null; }
  /** The first of these addresses where the app of this folder answers. `handed`: the one that may also be opened when nobody can tell whose it is (`sure` is false then). `other` and `unknown`: what answered elsewhere. */
  async find(id: string, folder: string, at: (string | null | undefined)[], { inside = false, handed = [] }: { inside?: boolean; handed?: (string | null | undefined)[] } = {}): Promise<{ url: string | null; sure: boolean; other: boolean; unknown: boolean }> {
    let other = false, unknown = false;
    await this.left?.gone;
    for (const url of new Set(at)) {
      if (!url || !(await answers(url))) continue;
      const is = await this.holds(id, url, folder) ? 'mine' : await whose(url, folder, { inside });
      if (is === 'mine' || (is === 'unknown' && handed.includes(url))) return { url, sure: is === 'mine', other, unknown };
      if (is === 'other') other = true; else unknown = true;
    }
    return { url: null, sure: false, other, unknown };
  }
  /** Whether what answers there is the one that was started here. An app with a fixed port can be down while another project's is there. */
  async holds(id: string, url: string, folder: string): Promise<boolean> {
    const r = this.all.get(id);
    if (!r?.child || r.over || !r.url || new URL(r.url).port !== new URL(url).port) return false;
    return (r.sure && Number(new URL(url).port) === r.port) || runsIn(url, folder, { under: r.child.pid });
  }
  /** What it said last, for the agent when something is wrong. */
  said(id: string): string { return plain(this.all.get(id)?.said ?? '').trim().split('\n').slice(-25).join('\n').slice(-3000); }

  /** `apart`: a copy only for Cairvio, that leaves the folder's own port to what the person or the agent starts. */
  start(id: string, folder: string, way: Way, apart = this.all.get(id)?.apart ?? false): Promise<{ url: string } | { why: string }> {
    const known = this.all.get(id);
    // one that was there already can be gone by now, and nothing told us
    if (known && !known.over && !known.child) return here(known.url!, folder).then((on) => { if (on) return known.starting; this.all.delete(id); return this.run(id, folder, way, apart); });
    return known && !known.over ? known.starting : this.run(id, folder, way, apart);
  }

  private async run(id: string, folder: string, { command, port: always }: Way, apart: boolean): Promise<{ url: string } | { why: string }> {
    await this.left?.gone;
    const inFile = /^PORT=(\d+)\s*$/m.exec(existsSync(join(folder, '.env')) ? readFileSync(join(folder, '.env'), 'utf8') : '')?.[1];
    // two presses at once: the second one waits for the first
    const own = apart ? 0 : inFile && existsSync(join(folder, '.cairvio')) ? Number(inFile) : this.all.get(id)?.sure ? 0 : always ?? 0;
    // the same place as last time: what the person saved in the app belongs to its address
    const last = this.all.get(id);
    await last?.leaving;
    const was = last?.sure ? last.port : undefined;
    const there = own ? `http://127.0.0.1:${own}/` : '';
    const taken = Boolean(there) && await answers(there);
    // another project can have the same port: then this one gets another
    const runs = taken && await runsIn(there, folder);
    const port = own && (runs || !taken) ? own : was && opens(was) && !(await answers(`http://127.0.0.1:${was}/`)) ? was : await freePort('127.0.0.1');
    const known = this.all.get(id);
    if (known && !known.over) return known.starting;
    if (this.shut) return { why: END };
    if (runs) { const starting = Promise.resolve({ url: there }); this.all.set(id, { folder, since: 0, port, said: '', url: there, over: false, starting }); return starting; }
    // On Windows a program and the one that watches it can't share an open line in: the watcher waits on it for a key, and the app stands still
    // at its first look at it (tsx watch with Vite). Only Cairvio's own copy needs the line, to hear that this program is gone.
    const deaf = process.platform === 'win32' && !isCairvio(folder);
    const from = Date.now(), child = spawn(command, {
      cwd: folder, shell: true, windowsHide: true, detached: process.platform !== 'win32', stdio: [deaf ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      env: { ...this.env(), PORT: String(port), CAIRVIO_BESIDE: '1', BROWSER: 'none', NO_COLOR: '1' },
    });
    const ended = this.left?.add(child.pid, from), gone = child.pid ? this.family.root(child.pid, from - EARLY) : undefined;
    const r: Running = { folder, child, since: Date.now(), port, said: '', url: null, over: false, apart, sure: port !== own, starting: Promise.resolve({ why: END }) };
    const hear = (d: Buffer) => { r.said = (r.said + d.toString('utf8')).slice(-20_000); };
    child.stdout!.on('data', hear);
    child.stderr!.on('data', hear);
    child.stdin?.on('error', () => undefined);
    child.on('error', (e) => { r.said += e.message; r.over = true; });
    child.on('exit', () => { ended?.(); gone?.(Date.now()); r.over = true; if (r.url) this.ended(r.url); });
    this.all.set(id, r);
    /** When an address that wasn't its own is looked at again. */
    const later = new Map<string, { at: number; wait: number }>();
    r.starting = (async () => {
      for (const until = Date.now() + this.patience; Date.now() < until && !r.over;) {
        for (const at of [...saidAddresses(r.said), `http://127.0.0.1:${port}/`]) {
          if (r.over || (later.get(at)?.at ?? 0) > Date.now() || !(await answers(at))) continue;
          // it can print an address that it only talks to, or one that another project has already. Only a port picked by chance is surely its own
          if ((r.sure && Number(new URL(at).port) === port) || await runsIn(at, folder, { under: child.pid })) {
            r.url = at;
            // what runs for it now is still known when a program in between is gone
            this.looks = this.looks.then(async () => { const look = await stopped([]); if (!this.shut) note(this.family, look); });
            return { url: at };
          }
          const wait = Math.min((later.get(at)?.wait ?? 500) * 2, 10_000);
          later.set(at, { at: Date.now() + wait, wait });
          // another app came first on the port this folder has for itself, or nobody can tell: a port of its own then
          if (!r.sure && Number(new URL(at).port) === port && wait > 1000) { this.end(r); return this.run(id, folder, { command }, true); }
        }
        await new Promise((done) => setTimeout(done, 200));
      }
      if (!r.sure && r.over && this.all.get(id) === r && await answers(`http://127.0.0.1:${port}/`)) return this.run(id, folder, { command }, true);
      const why = this.said(id) || END;
      this.end(r);
      return { why };
    })();
    return r.starting;
  }

  /** When the one that runs was started here; 0 when it ran already, so nobody knows. */
  since(id: string): number | null { const r = this.all.get(id); return r && !r.over ? (r.child ? r.since : 0) : null; }

  /** It ended, though nobody stopped it. */
  isOver(id: string): boolean { return this.all.get(id)?.over === true; }
  /** It is being started, so soon it answers. */
  comes(id: string): boolean { const r = this.all.get(id); return Boolean(r?.child && !r.over && !r.url); }
  /** What watches it still runs, and the app itself is gone: it only comes back when it is started again. */
  async fell(id: string): Promise<boolean> { const r = this.all.get(id); return Boolean(r?.child && !r.over && r.url && !(await held(r.url))); }
  /** Starts it for the person, also when only what watches it is left. */
  async revive(id: string, folder: string, way: Way) { if (await this.fell(id)) await this.again(id, folder, way); return this.start(id, folder, way); }
  /** It runs since before then, and it is ours to stop. */
  olderThan(id: string, then: number): boolean { const r = this.all.get(id); return Boolean(r?.child && !r.over && r.since < then); }

  /** Starts it again in the same place. What it held in memory is gone. */
  async again(id: string, folder: string, way: Way) {
    const r = this.all.get(id);
    if (!r || (!r.over && !r.child)) return;
    await r.starting;
    // someone stopped it, or started it again meanwhile
    if (this.all.get(id) !== r) return;
    const ours = !r.over;
    this.end(r);
    await this.goes(r, ours);
    if (this.all.get(id) === r) await this.start(id, folder, way);
  }
  /** Waits until its place is free. An old one can stay for a moment longer: it would be taken for the new one, or keep it from its place. Some choose that place themselves. */
  private async goes(r: Running, ours: boolean) {
    const gone = async (most: number) => {
      const at = [`http://127.0.0.1:${r.port}/`, ...(r.url ? [r.url] : [])];
      for (const until = Date.now() + most; ; await new Promise((done) => setTimeout(done, 100))) {
        if (!(await Promise.all(at.map(held))).includes(true)) return true;
        if (Date.now() > until) return false;
      }
    };
    if (!(await gone(5000)) && ours) { endTree(r.child!, 'SIGKILL'); await gone(2000); }
  }
  /** Waits while an app that watches its own files starts again: until it says nothing new, and answers. */
  async quiet(id: string) {
    const until = Date.now() + 8000, said = () => this.all.get(id)?.said;
    for (let before = said(); Date.now() < until; before = said()) {
      await new Promise((done) => setTimeout(done, 400));
      const url = this.url(id);
      if (!url || (said() === before && await answers(url))) return;
    }
  }

  /** An app that ran elsewhere on this port comes back there when it is started here. */
  placed(id: string, port: number) { const r = this.all.get(id); if (!r || r.over) this.all.set(id, { folder: '', since: 0, port, said: '', url: null, over: true, sure: true, starting: Promise.resolve({ why: END }) }); }
  /** Whether one is there that was started here. */
  has(id: string): boolean { const r = this.all.get(id); return Boolean(r?.child && !r.over); }
  /** Ends it when it runs in this folder; one from elsewhere stays. */
  stopIn(id: string, folder: string) { if (this.all.get(id)?.folder === folder) this.stop(id); }
  stop(id: string) { const r = this.all.get(id); if (r) { this.end(r); this.all.delete(id); } }
  /** Ends it and remembers its place, because what the person saved in the app belongs to that address. */
  rest(id: string) { const r = this.all.get(id); if (r?.child && !r.over) { this.end(r); r.leaving = this.goes(r, true); } }
  stopAll() { for (const id of [...this.all.keys()]) this.stop(id); }
  /** This program closes: nothing starts anymore, and nothing that came from it goes on. `also` ends the rest. */
  quit(also: () => void) { if (this.shut) return; this.shut = true; endAll(this.family, () => { this.stopAll(); also(); }); }

  /** With all it started: a shell in between would leave the app running. */
  private end(r: Running) {
    if (r.over) return;
    r.over = true;
    r.child?.stdin?.end();
    if (r.child) endTree(r.child);
  }
}
/** Ends a program and all it started. It waits for that, so nothing stays behind when this program closes right after. */
export function endTree({ pid }: ChildProcess, how: NodeJS.Signals = 'SIGTERM') {
  if (!pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
  else try { process.kill(-pid, how); } catch { /* gone already */ }
}

const busy = new Set<ChildProcess>();
/** Ends what `runOnce` still runs, for when this program closes. */
export const stopRuns = () => { for (const c of busy) endTree(c); busy.clear(); };

/** Runs one command to its end. Its last words when it didn't work. */
export const runOnce = (folder: string, command: string, env: NodeJS.ProcessEnv) => new Promise<string | null>((done) => {
  let said = '';
  const child = spawn(command, { cwd: folder, shell: true, windowsHide: true, detached: process.platform !== 'win32', env, stdio: ['ignore', 'pipe', 'pipe'] });
  busy.add(child);
  const hear = (d: Buffer) => { said = (said + d.toString('utf8')).slice(-8000); };
  child.stdout!.on('data', hear);
  child.stderr!.on('data', hear);
  child.on('error', (e) => { busy.delete(child); done(e.message); });
  child.on('close', (code) => { busy.delete(child); done(code === 0 ? null : plain(said).trim().split('\n').slice(-12).join('\n') || END); });
});

/** Where packages are fetched before they go in. */
export const besideOf = (folder: string) => `${folder}-packages`;

/** The newest of the project's own folder in a folder where nothing was done yet. What is in the way stays as it is. */
export async function freshen(project: string, folder: string): Promise<void> {
  if ((await git(folder, ['status', '--porcelain'])).trim()) return;
  await git(folder, ['merge', '--ff-only', '-q', (await git(project, ['rev-parse', 'HEAD'])).trim()]);
}
/** Whether the folder has all that is on main now. */
export const upToDate = async (project: string, folder: string) => git(folder, ['merge-base', '--is-ancestor', (await git(project, ['rev-parse', await mainOf(project)])).trim(), 'HEAD']).then(() => true, () => false);

/**
 * Gives a folder packages of its own where it only points at those of the main one. What becomes a program needs them: a packer leaves out
 * what lies behind a link. They are fetched beside it first, so the app goes on running, and the main folder's are never touched.
 */
export async function ownPackages(folder: string, env: NodeJS.ProcessEnv, install = 'npm ci --no-audit --no-fund'): Promise<string | null> {
  for (const lock of (await git(folder, ['ls-files', '--', 'package-lock.json', '**/package-lock.json'])).split('\n').filter(Boolean)) {
    const at = join(folder, dirname(lock)), link = join(at, 'node_modules');
    const there = await lstat(link).catch(() => null);
    if (there && !there.isSymbolicLink()) continue;
    const next = besideOf(folder);
    await rm(next, { recursive: true, force: true });
    await mkdir(next, { recursive: true });
    try {
      for (const file of ['package.json', 'package-lock.json']) await copyFile(join(at, file), join(next, file));
      const why = await runOnce(next, install, env);
      if (why !== null) return why;
      await mkdir(join(next, 'node_modules'), { recursive: true });
      if (there) await unlink(link).catch(() => rmdir(link)); // only the link: what it points at stays. Windows can want the second one
      await rename(join(next, 'node_modules'), link);
    } finally { await rm(next, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined); }
  }
  return null;
}

/** What the agent has to know once, in a file, because these are not the person's words. */
export const houseRules = ({ folder, topic, cairvio, sees }: { folder: string; topic: string; cairvio: boolean; sees: boolean }) => `# How we work in this talk

- The app is open beside this talk and I am looking at it. It runs from this folder: \`${folder}\` (branch \`${topic}\`). What you save there shows in a moment. Change nothing outside it.
- Make the change I ask for directly, in small steps I can watch. No plan first, unless it is big or I ask for one.
${sees ? '- `look` (a tool of `cairvio`) shows you what I see. Use it after each change you can see, before you say it is done. `use` presses, types and turns things in a copy of the app, so mine stays where it is.' : '- Each message of mine brings a new picture of what I see.'}
- The app restarts by itself, so don't start or stop it. If a change still doesn't show, tell me instead of saying it is done. When a change breaks it, ${sees ? '`look` says why' : 'its errors come along with my next message'}: repair that first.
- The packages in node_modules can be those of the main folder. Never run \`npm ci\` or remove them here. Ask me before you add one.
- Say in one or two lines what changed, and if you see something that would feel better, name it. I decide.
- When I like it, ask me to say “done”, and commit after that word, on this branch. Taking it to main or to GitHub is a separate yes.
${cairvio ? '- This app is Cairvio itself (`app/`). What you change is a copy that runs beside the one we talk in, with made-up projects and a made-up agent, so nothing real can break. Run the tests in `app/` before a commit.\n' : ''}`;
