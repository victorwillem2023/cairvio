import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, type Hash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, readdir, readFile, realpath, rename, rm, statfs, stat, unlink, utimes, writeFile, rmdir } from 'node:fs/promises';
import { homedir, totalmem } from 'node:os';
import { basename, delimiter, dirname, join, parse, relative, sep } from 'node:path';
import type { ApkFirst, ApkMade, ApkPart, ApkReady } from '../shared/apk';
import { configReads } from './apk-config';
import { claim, NotOurs } from './apk-folder';
import { appIn, placeOf, stampOf, type Keys, type Runs } from './apk-key';
import { EARLY, Family, stopped, stoppedNow, watch, type Known } from './apk-family';
import { onPath, ownNode } from './computer';
import { mask } from './phone-log';
import { renamed } from './rename';

// Makes an app file for Android (an APK) from an Expo app. Everything happens in a copy with a short path outside the project, so the
// project's own folder never changes. What the project brings runs in that copy only; the key never goes there: the file is signed afterwards.

const windows = process.platform === 'win32';
const exe = (name: string) => (windows ? `${name}.exe` : name);
const GB = 1024 ** 3;

// ---- where things stand

/** Windows stops at 260 letters, and the tools for the parts in C++ make long names of their own. A project folder of 74 letters broke them. */
const LONGEST = 40;
/** The folder for the copies: in the person's own one, or on the same drive when their name is long or has letters the Android tools refuse. */
export function buildsAt(home = homedir()): string {
  const own = join(home, '.cvapk');
  return /^[\x21-\x7e]+$/.test(own) && own.length + 10 <= LONGEST ? own : join(parse(home).root, 'cvapk');
}
/** One copy for each project, used again each time. */
export const copyOf = (builds: string, project: string) => join(builds, `${basename(project).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)}${stampOf(project).slice(0, 5)}`);
export const fileOf = (builds: string, project: string) => `${copyOf(builds, project)}.apk`;
export const toolsAt = (home = homedir()) => join(home, 'cairvio-android');

// ---- what is needed

export interface Need { platform: string; tools: string; ndk: string }
const CMAKE = '3.22.1';
const text = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

/** A package can be installed beside the app, or higher up in the project, and never further than that. */
function packageIn(name: string, from: string, root: string): string | null {
  for (let at = from; ; at = dirname(at)) {
    if (existsSync(join(at, 'node_modules', name, 'package.json'))) return join(at, 'node_modules', name);
    if (at === root || dirname(at) === at) return null;
  }
}
/** The parts of the Android tools this app asks for. Null: its packages aren't there to ask. Only what looks like a version counts. */
export function needOf(root: string, part: string): Need | null {
  const folder = join(root, part), native = packageIn('react-native', folder, root);
  const list = native ? text(join(native, 'gradle', 'libs.versions.toml')) : '', own = text(join(folder, 'android', 'gradle.properties'));
  const one = (name: string, mine: string, shape: string) => new RegExp(`^android\\.${mine}\\s*=\\s*(${shape})\\s*$`, 'm').exec(own)?.[1] ?? new RegExp(`^${name}\\s*=\\s*"(${shape})"`, 'm').exec(list)?.[1];
  const platform = one('compileSdk', 'compileSdkVersion', '\\d{2,3}'), tools = one('buildTools', 'buildToolsVersion', '\\d+\\.\\d+\\.\\d+'), ndk = one('ndkVersion', 'ndkVersion', '\\d+\\.\\d+\\.\\d+');
  return platform && tools && ndk ? { platform, tools, ndk } : null;
}

const platformIn = (sdk: string, api: string) => {
  const all = join(sdk, 'platforms');
  try { return readdirSync(all).some((d) => existsSync(join(all, d, 'android.jar')) && new RegExp(`^AndroidVersion\\.ApiLevel=${api}(?:\\.0)?\\s*$`, 'm').test(text(join(all, d, 'source.properties')))); } catch { return false; }
};
/** What isn't in the folder with the Android tools. The sizes are what it takes on the disk. */
export function missingIn(folder: string, need: Need | null): ApkPart[] {
  const sdk = join(folder, 'sdk'), here = (...at: string[]) => existsSync(join(folder, ...at));
  const parts: (ApkPart | false)[] = [
    !(here('jdk17', 'bin', exe('java')) && here('jdk17', 'bin', exe('keytool')) && /^JAVA_VERSION="17\b/m.test(text(join(folder, 'jdk17', 'release')))) && { name: 'Java 17', what: 'runs the program that builds the app', mb: 305 },
    !(need ? platformIn(sdk, need.platform) : here('sdk', 'platforms')) && { name: `Android platform${need ? ` ${need.platform}` : ''}`, what: 'what an app can use of Android', mb: 131 },
    !(need ? here('sdk', 'build-tools', need.tools, exe('aapt2')) && here('sdk', 'build-tools', need.tools, 'lib', 'apksigner.jar') : here('sdk', 'build-tools')) && { name: `Android build tools${need ? ` ${need.tools}` : ''}`, what: 'pack the app into one file', mb: 140 },
    !(need ? here('sdk', 'ndk', need.ndk, 'source.properties') && here('sdk', 'ndk', need.ndk, 'toolchains') : here('sdk', 'ndk')) && { name: `Android NDK${need ? ` ${need.ndk}` : ''}`, what: 'builds the fast parts of an app', mb: 2270 },
    !here('sdk', 'cmake', CMAKE, 'bin', exe('ninja')) && { name: `CMake ${CMAKE}`, what: 'works together with the NDK', mb: 44 },
    !here('sdk', 'platform-tools', 'source.properties') && { name: 'Android platform tools', what: 'small programs the build asks for', mb: 16 },
  ];
  return parts.filter((p) => p !== false);
}

/** Room on the disk of a folder, also when that isn't made yet. */
export async function freeAt(folder: string): Promise<number> {
  for (let at = folder; ; at = dirname(at)) {
    try { const s = await statfs(at); return s.bavail * s.bsize; } catch { if (dirname(at) === at) return Infinity; }
  }
}
/** The first build brings all that is fetched, and a new project a copy of its own. */
const firstOf = (builds: string, project: string): ApkFirst => (!existsSync(join(builds, 'g', 'caches')) ? 'computer' : !existsSync(fileOf(builds, project)) ? 'app' : null);
export const roomFor = (builds: string, project: string) => ({ computer: 7, app: 4, again: 1.5 })[firstOf(builds, project) ?? 'again'];

/** Cairvio gets packages the way the project does, and it knows only npm. */
const OTHERS = [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'Yarn'], ['bun.lock', 'Bun'], ['bun.lockb', 'Bun']] as const;
const lockAt = (root: string, part: string) => ['', ...(part ? [part] : [])].reverse().find((p) => existsSync(join(root, p, 'package-lock.json')));

export interface App { /** The project in the list: its key and its copy belong to that. */ project: string; /** Where it stands now, which can be the folder of a session. */ root: string; /** The app in it, "" for all of it. */ part: string }
export async function readyFor({ project, root, part }: App, { tools, builds, keys, free = freeAt, node = ownNode }: { tools: string; builds: string; keys: Pick<Keys, 'question'>; free?: typeof freeAt; node?: () => string | null }): Promise<ApkReady> {
  const other = lockAt(root, part) === undefined && OTHERS.find(([f]) => existsSync(join(root, f)) || existsSync(join(root, part, f)));
  if (other) return { ok: false, why: 'packages', name: other[1] };
  if (!node()) return { ok: false, why: 'node' };
  const parts = missingIn(tools, needOf(root, part) ?? needOf(copyOf(builds, project), part));
  if (parts.length) return { ok: false, why: 'tools', folder: tools, parts };
  const needs = roomFor(builds, placeOf({ project, part })), has = await free(builds);
  if (has < needs * GB) return { ok: false, why: 'space', free: has / GB, needs };
  const ask = keys.question(placeOf({ project, part }), appIn(root, part), { project, root });
  if (ask) return { ok: false, why: 'key', ...ask };
  return { ok: true, first: firstOf(builds, placeOf({ project, part })) };
}

// ---- the copy

const OUT = new Set(['node_modules', '.git', '.expo', '.gradle', '.cxx', '.kotlin', '.cvapk']);
/** What stays out of the copy, and what of the copy itself is left alone: packages, git, and what a build made in the app's own android and ios folders. A folder with such a name elsewhere can be code. `rel` has forward slashes. */
export function leftOut(rel: string, part = ''): boolean {
  if (OUT.has(rel.slice(rel.lastIndexOf('/') + 1).toLowerCase()) || /(?:^|\/)\.claude\/worktrees$/.test(rel)) return true;
  const app = part && `${part.replaceAll('\\', '/')}/`;
  // local.properties names another folder with Android tools
  return rel.startsWith(app) && /^(?:android\/(?:[^/]+\/)?build|ios\/(?:build|pods)|android\/local\.properties)$/i.test(rel.slice(app.length));
}

/** Takes away one thing, and of a link only the link: what it points at can be the person's own. */
async function drop(path: string) {
  const s = await lstat(path).catch(() => null);
  if (!s) return;
  if (s.isSymbolicLink()) await unlink(path).catch(() => rmdir(path)); else await rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
/** In pieces: a video or a model in a project can be more than fits in one read. */
async function take(h: Hash, file: string): Promise<Hash> { for await (const d of createReadStream(file)) h.update(d as Buffer); return h; }
const printOf = async (file: string) => (await take(createHash('sha256'), file)).digest('hex');

const inside = (root: string, path: string) => { const r = relative(root, path); return r !== '..' && !r.startsWith(`..${sep}`) && parse(r).root === ''; };

/**
 * Makes `to` the same as `from`, and touches only what differs. It reads `from` and never changes it. A link in the project can lead
 * anywhere on the computer, so one that leads out of it, or to a folder, stays behind and is named. `keep` stays as it is in the copy.
 */
export async function mirror(from: string, to: string, { signal, part = '', keep = () => false, sure = false }: { signal?: AbortSignal; /** Where the app stands in it. */ part?: string; keep?: (rel: string) => boolean; /** The same time and size is enough to be the same file. */ sure?: boolean } = {}): Promise<{ files: string[]; left: string[] }> {
  const files: string[] = [], left: string[] = [], root = await realpath(from);
  const same = async (a: string, b: string, size: number, at: number) => {
    const there = await lstat(b).catch(() => null);
    if (!there?.isFile() || there.size !== size) return false;
    return (sure && Math.abs(there.mtimeMs - at) < 2) || await printOf(a) === await printOf(b);
  };
  const folder = async (rel: string) => {
    const src = join(from, rel), dst = join(to, rel), there = await lstat(dst).catch(() => null);
    if (there && !there.isDirectory()) await drop(dst);
    await mkdir(dst, { recursive: true });
    const here = new Set<string>(), all = await readdir(src, { withFileTypes: true });
    // Windows sees Button.js and button.js as one file, and the app's own code doesn't: the copy gets the new name first
    const names = new Map(all.map((e) => [e.name.toLowerCase(), e.name])), exact = new Set(all.map((e) => e.name));
    for (const old of await readdir(dst)) { const now = names.get(old.toLowerCase()); if (now && !exact.has(old)) await rename(join(dst, old), join(dst, now)); }
    for (const e of all) {
      signal?.throwIfAborted();
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (leftOut(at, part)) continue;
      if (e.isDirectory()) { here.add(e.name); await folder(at); continue; }
      let real = join(src, e.name);
      if (e.isSymbolicLink()) {
        const target = await behind(root, real, part);
        if (!target) { left.push(at); continue; }
        real = target;
      } else if (!e.isFile()) continue;
      here.add(e.name);
      files.push(at);
      const goal = join(dst, e.name);
      try {
        const s = await stat(real);
        if (await same(real, goal, s.size, s.mtimeMs)) continue;
        await drop(goal);
        await copyFile(real, goal);
        await chmod(goal, s.mode | 0o600).catch(() => undefined);
        await utimes(goal, s.atime, s.mtime);
      } catch (err) {
        // an agent can be at work there, and take a file away while it is read
        if (existsSync(real)) throw err;
        files.pop();
        here.delete(e.name);
      }
    }
    for (const name of await readdir(dst)) {
      const at = rel ? `${rel}/${name}` : name;
      if (!here.has(name) && !leftOut(at, part) && !keep(at)) await drop(join(dst, name));
    }
  };
  await folder('');
  return { files: files.sort(), left };
}
const leftOutAny = (rel: string, part: string) => { const parts = rel.split(sep); return parts.some((_p, i) => leftOut(parts.slice(0, i + 1).join('/'), part)); };
/** The file a link in the project leads to, or null for one that isn't followed. */
async function behind(root: string, link: string, part: string): Promise<string | null> {
  const target = await realpath(link).catch(() => null);
  return target && inside(root, target) && !leftOutAny(relative(root, target), part) && (await stat(target).catch(() => null))?.isFile() ? target : null;
}
/** How many bytes the copy grows with when the project goes into it. */
export async function growth(from: string, to: string, { part = '', signal }: { part?: string; signal?: AbortSignal } = {}): Promise<number> {
  const root = await realpath(from), sizeOf = async (file: string) => (await stat(file).catch(() => null))?.size ?? 0;
  const folder = async (rel: string): Promise<number> => {
    let sum = 0;
    for (const e of await readdir(join(from, rel), { withFileTypes: true }).catch(() => [])) {
      signal?.throwIfAborted();
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (leftOut(at, part)) continue;
      if (e.isDirectory()) { sum += await folder(at); continue; }
      const real = e.isSymbolicLink() ? await behind(root, join(from, at), part) : e.isFile() ? join(from, at) : null;
      if (real) sum += await sizeOf(real) - await sizeOf(join(to, at));
    }
    return sum;
  };
  return Math.max(0, await folder(''));
}

async function hashOf(root: string, files: string[], more = ''): Promise<string> {
  const h = createHash('sha256').update(more);
  for (const f of files) await take(h.update(`\0${f}\0`), join(root, f));
  return h.digest('hex');
}

// ---- the programs

export interface Programs { node: Runs; npm: Runs; java: Runs; keytool: Runs; aapt2: Runs; apksigner: Runs }
/** Each program by its own full path. Under cmd, "npm" in quotes would be looked for in the project's folder, so npm is started as the script it is. */
export function programsIn(tools: string, version: string, node = ownNode()): Programs {
  if (!node) throw new Broke('Making an app file needs Node.js, and that isn’t on this computer.', '');
  const npm = ['node_modules/npm/bin/npm-cli.js', '../lib/node_modules/npm/bin/npm-cli.js'].map((p) => join(dirname(node), p)).find((p) => existsSync(p)) ?? npmOnPath();
  if (!npm) throw new Broke('Making an app file needs npm, and that isn’t beside your Node.js.', '');
  const java = join(tools, 'jdk17', 'bin', exe('java')), pack = join(tools, 'sdk', 'build-tools', version);
  return { node: [node], npm: [node, npm], java: [java], keytool: [join(tools, 'jdk17', 'bin', exe('keytool'))], aapt2: [join(pack, exe('aapt2'))], apksigner: [java, '-jar', join(pack, 'lib', 'apksigner.jar')] };
}
function npmOnPath(): string | null {
  const at = onPath(windows ? 'npm.cmd' : 'npm')?.replace(/\.exe$/, '') ?? null;
  const all = (process.env.PATH ?? '').split(delimiter).filter(Boolean).flatMap((d) => [join(d, 'node_modules/npm/bin/npm-cli.js'), join(d, '../lib/node_modules/npm/bin/npm-cli.js')]);
  return all.find((p) => existsSync(p)) ?? (at && !windows ? at : null);
}

/** Its own settings for these processes only. What the person set up for other Android work on this computer stays out of it. */
export function surroundings(env: NodeJS.ProcessEnv, tools: string, builds: string, node: string): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  let path = '';
  for (const [k, v] of Object.entries(env)) {
    if (k.toUpperCase() === 'PATH') { path = v ?? ''; continue; }
    if (/^(?:ANDROID_.*|GRADLE_.*|ORG_GRADLE_.*|JAVA_.*|_JAVA_OPTIONS|JDK_JAVA_OPTIONS|KOTLIN_.*|CMAKE_.*|CLASSPATH|NODE_ENV|NODE_OPTIONS|ELECTRON_RUN_AS_NODE|CI|TEMP|TMP|TMPDIR)$/i.test(k)) continue;
    out[k] = v;
  }
  const temp = join(builds, 't');
  return {
    ...out, PATH: [join(tools, 'jdk17', 'bin'), dirname(node), path].join(delimiter),
    JAVA_HOME: join(tools, 'jdk17'), ANDROID_HOME: join(tools, 'sdk'), ANDROID_USER_HOME: join(builds, 'u'), GRADLE_USER_HOME: join(builds, 'g'),
    TEMP: temp, TMP: temp, TMPDIR: temp, CI: '1', EXPO_NO_TELEMETRY: '1', NO_COLOR: '1',
  };
}

/** The last part of what a program said. Where it is cut, half a line stays: that goes too, because half a secret can't be told from a word. */
const lastOf = (said: string, most = 400_000) => (said.length <= most ? said : said.slice(-most).replace(/^[^\n]*(?:\n|$)/, ''));

/** What the person hears when it went wrong: one sentence, and the part of the error that tells most. */
export class Broke extends Error { constructor(readonly say: string, readonly detail: string) { super(say); } }

/** The programs that run for a build. They end together, whichever started which. */
export class Crew {
  private readonly all = new Set<ChildProcess>();
  private family = new Family();
  private unwatch = () => {};
  /** The file with the record, and what stands in it. */
  private mark: string | null = null;
  private written = '';
  /** Something of the build can still be running: it didn't stop, or it couldn't be seen. */
  left = false;
  /** `folder`: where all of it works. */
  constructor(readonly folder: string) {}

  /** Runs one to its end and gives what it said. It stops when `signal` says so. */
  run([program, ...first]: Runs, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; signal?: AbortSignal; input?: string; hear?: (d: string) => void }): Promise<{ code: number; said: string }> {
    return new Promise((done, fail) => {
      if (o.signal?.aborted) return fail(o.signal.reason as Error);
      let said = '';
      const from = Date.now(), child = spawn(program, [...first, ...args], { cwd: o.cwd, env: o.env, windowsHide: true, detached: !windows, stdio: ['pipe', 'pipe', 'pipe'] });
      this.all.add(child);
      if (child.pid) child.once('exit', ((over) => () => over(Date.now()))(this.family.root(child.pid, from - EARLY)));
      child.stdin.on('error', () => undefined).end(o.input ?? '');
      for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (d: string) => { said += d; if (said.length > 1_000_000) said = lastOf(said); o.hear?.(d); });
      const stop = () => { void this.end().then(() => fail(o.signal!.reason as Error)); };
      const over = () => { this.all.delete(child); o.signal?.removeEventListener('abort', stop); };
      o.signal?.addEventListener('abort', stop, { once: true });
      child.once('error', (e) => { over(); if (!o.signal?.aborted) fail(new Broke('A program that is needed for this could not be started.', e.message)); });
      let ended = false;
      const end = (code: number | null) => { if (ended) return; ended = true; over(); if (!o.signal?.aborted) done({ code: code ?? 1, said: lastOf(said) }); };
      child.once('close', end);
      // something it started can hold on to its output
      child.once('exit', (code) => { setTimeout(() => end(code), 2000).unref(); });
    });
  }

  /** Starts the record of a build in the file `mark`. What a run before this one left there is stopped first: it was cut off with the program itself. */
  async begin(mark: string): Promise<() => Promise<void>> {
    this.family = new Family();
    this.mark = mark;
    this.left = false;
    const was = await readFile(mark, 'utf8').then((t) => JSON.parse(t) as Known[], () => []).catch(() => []);
    if (Array.isArray(was) && was.length) { this.family.recall(was.filter((p) => Number.isInteger(p?.pid) && p.pid > 4 && Number.isInteger(p.born))); await this.end(); }
    let on = true;
    this.write();
    const off = watch((look) => { if (on) { this.family.see(look); this.write(); } });
    this.unwatch = () => { on = false; off(); };
    return async () => {
      this.unwatch();
      // a program that stays behind after its work ends with the build
      if (this.family.all.length || this.left) await this.end();
      this.close();
    };
  }
  private write() { const now = JSON.stringify(this.family.all); if (now !== this.written) try { writeFileSync(this.mark!, now); this.written = now; } catch { /* a full disk stops the build itself */ } }
  /** The record goes when all in it is gone for sure. Else the next build tries again. */
  private close() {
    if (!this.mark) return;
    if (this.left) this.write(); else try { rmSync(this.mark, { force: true }); } catch { /* it says that nothing is left */ }
    this.written = '';
    this.mark = null;
  }

  /** Ends all that came from the build, also what lost its parent on the way. A program that isn't in the record is left alone, and `left` says when it can't be sure that all is gone. */
  async end(): Promise<void> {
    // looked at before anything stops: who started whom is less clear after that
    let now = this.family.see(await stopped([])) ?? this.family.see(await stopped([]));
    for (let i = 0; i < 6 && now?.length; i++) now = this.family.see(await stopped(now));
    this.left = !now || now.length > 0 || this.family.unseen;
    for (const c of this.all) c.kill('SIGKILL');
  }
  /** The same for when the program closes: it waits for nothing else. */
  endNow(): void {
    this.unwatch();
    if (this.all.size || this.family.all.length) {
      let now = this.family.see(stoppedNow([]));
      for (let i = 0; i < 4 && now?.length; i++) now = this.family.see(stoppedNow(now));
      this.left = !now || now.length > 0 || this.family.unseen;
      for (const c of this.all) c.kill('SIGKILL');
      this.all.clear();
    }
    this.close();
  }
}

// ---- what went wrong

/** The lines that say what went wrong. The words come from the project's own tools, so secrets are hidden, and the copy's path is left out. */
export function telling(said: string, copy = ''): string {
  let all = lastOf(said).replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r/g, '');
  if (copy) for (const at of [copy, copy.replaceAll('\\', '/')]) all = all.replaceAll(`${at}${at.includes('\\') ? '\\' : '/'}`, '');
  const lines = all.split('\n').filter((l) => l.trim() && !/^> Task .*(?:UP-TO-DATE|NO-SOURCE|SKIPPED|FROM-CACHE)?$|^\s+at (?:org\.gradle|java\.|jdk\.)|^The NODE_ENV environment|^\[Incubating\]|^(?:\| )?\((?:node:\d+\) Warning|Use `node )/.test(l) || / FAILED$/.test(l));
  const wrong = lines.findIndex((l) => /^\* What went wrong:/.test(l)), until = lines.findIndex((l, i) => i > wrong && /^\* Try:/.test(l));
  const why = wrong < 0 ? [] : lines.slice(wrong + 1, until < 0 ? wrong + 25 : Math.min(until, wrong + 25));
  const before = lines.slice(0, wrong < 0 ? undefined : wrong), first = before.findIndex((l) => /(?:^|\s|:)(?:\w*error\b|e: |fatal:|Unable to resolve|npm (?:ERR!|error)|FAILED$|ENOSPC)/i.test(l));
  const more = first < 0 ? (why.length ? [] : before.slice(-25)) : before.slice(Math.max(0, first - 1), first + 25);
  // a very long line is cut at a space, so no half a secret stays at its end
  const short = (l: string) => (l.length <= 2000 ? l : l.slice(0, Math.max(0, l.lastIndexOf(' ', 2000))));
  return mask([...more, ...why].map(short).filter(Boolean).join('\n').trim()).split('\n').map((l) => (l.length > 600 ? `${l.slice(0, 600)}…` : l)).join('\n').slice(0, 5000);
}
/** What the person can do something with, before the sentence that only names the step. */
const KNOWN: [RegExp, string][] = [
  [/ENOSPC|not enough space on the disk|No space left on device/i, 'The disk is full. Make some room, then try again.'],
  [/npm (?:ERR!|error) code E(?:NOTFOUND|AI_AGAIN|CONN\w*|TIMEDOUT)|UnknownHostException|Could not (?:GET|HEAD|resolve host)|Read timed out|No address associated|ConnectException|SocketTimeoutException/i, 'Something this app needs couldn’t be fetched. Is this computer on the internet?'],
  [/OutOfMemoryError|insufficient memory for the Java Runtime|paging file is too small/i, 'This computer ran out of memory. Close some programs, then try again.'],
  [/failed to install the following SDK components|Failed to find (?:target|Platform SDK|Build Tools)|NDK (?:not configured|at [^\n]{0,300} did not have)|CMake '[^'\n]{0,40}' was not found/i, 'This app asks for a part of the Android tools that isn’t on this computer.'],
  [/Cairvio: the version number is too high/, `Android takes no version number (versionCode) above ${2_100_000_000}, and this app names a higher one. Have it lowered.`],
  [/`npm ci` can only install packages when|npm error code EUSAGE/i, 'The two lists with this app’s packages don’t fit together: package.json and package-lock.json.'],
  [/createBundle\w{0,60}JsAndAssets(?: FAILED|'\.)/i, 'There is a mistake in the code of your app, so it couldn’t be packed.'],
  [/Filename longer than 260|path too long|The filename or extension is too long/i, 'A file of this app has a path that is too long for Windows.'],
];
export function broke(step: string, said: string, copy: string): Broke {
  return new Broke(KNOWN.find(([k]) => k.test(said))?.[1] ?? `It went wrong while ${step}.`, telling(said, copy) || 'It gave no reason.');
}

// ---- the build itself

/** The version number rises by itself, also on another computer or after a backup came back: it is the time, in seconds since 2024. */
export const versionAt = (last: number, now = Date.now()) => Math.min(MOST, Math.max(last + 1, Math.floor(now / 1000) - 1_704_067_200));
/** Android takes none above this. The same number again goes over the old app too. */
const MOST = 2_100_000_000;

/** Laid beside the project's own build. The values in it are ours: a made-up name, a number and a checked version. */
export const initScript = (name: string, version: number, tools: string) => `// Written by Cairvio for each build.
allprojects {
  ['com.android.application', 'com.android.library'].each { id ->
    plugins.withId(id) {
      extensions.getByName('androidComponents').finalizeDsl { dsl ->
        // a library that names no version asks for one that isn't here
        dsl.buildToolsVersion = '${tools}'
        if (id == 'com.android.application') {
          def own = dsl.defaultConfig.applicationId ?: dsl.namespace
          if (!own || own == 'com.anonymous' || own.startsWith('com.anonymous.')) dsl.defaultConfig.applicationId = '${name}'
          if ((dsl.defaultConfig.versionCode ?: 0) > ${MOST}) throw new GradleException('Cairvio: the version number is too high')
          dsl.defaultConfig.versionCode = Math.max(dsl.defaultConfig.versionCode ?: 0, ${version})
          // Cairvio signs it afterwards, with a key this build never sees
          dsl.buildTypes.getByName('release').signingConfig = null
        }
      }
    }
  }
}
`;
/** These win from the project's own ones. Nothing fetches a part of the Android tools by itself, and no helper stays behind. */
const settings = (tools: string) => [`org.gradle.java.home=${join(tools, 'jdk17').replaceAll('\\', '/')}`, 'android.builder.sdkDownload=false', 'org.gradle.java.installations.auto-download=false', 'org.gradle.java.installations.auto-detect=false', 'org.gradle.daemon=false',
  'kotlin.compiler.execution.strategy=in-process', 'org.gradle.vfs.watch=false', `org.gradle.jvmargs=-Xmx${totalmem() > 12 * GB ? 4096 : 2048}m -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8`, ''].join('\n');

/** What is known of a copy, so that a next build does only what is new. A step that was cut off isn't in it, and is done again. */
interface Done { from?: string; packages?: string; android?: 'own' | 'made'; ready?: string; /** The build was cut off. */ cut?: boolean; tasks?: number; env?: string }

export interface Making extends App {
  tools: string; builds: string; keys: Keys; crew: Crew; signal: AbortSignal; env: NodeJS.ProcessEnv;
  /** The person said yes to a new key for an app that lost its own. */
  newKey?: boolean;
  tell: (step: string, part?: number | null) => void;
  programs?: (tools: string, version: string) => Programs;
  claim?: (folder: string) => Promise<void>;
  free?: typeof freeAt;
}

/** Makes the file and gives what is in it. It stands in `fileOf`, and the one before stays there until this one is whole. */
export async function makeApk(o: Making): Promise<ApkMade> {
  try {
    await (o.claim ?? claim)(o.builds);
    const over = await o.crew.begin(join(o.builds, 'busy'));
    try { return await build(o); } finally { await over(); }
  } catch (e) {
    if (e instanceof NotOurs) throw new Broke(e.message, '');
    if (/^(?:ENOSPC|EDQUOT)$/.test((e as NodeJS.ErrnoException)?.code ?? '')) throw new Broke(KNOWN[0]![1], (e as Error).message);
    throw e;
  }
}
async function build(o: Making): Promise<ApkMade> {
  const { project, root, part, builds, tools, keys, crew, signal, tell } = o;
  const place = placeOf(o), copy = copyOf(builds, project), folder = join(copy, part), android = join(folder, 'android'), app = join(android, 'app');
  const noted = `${copy}.json`, done: Done = (() => { try { return JSON.parse(readFileSync(noted, 'utf8')) as Done; } catch { return {}; } })();
  const note = async (change: Partial<Done>) => { Object.assign(done, change); await writeFile(`${noted}.next`, JSON.stringify(done)); await rename(`${noted}.next`, noted); };

  tell('Copying your app');
  const own = existsSync(join(root, part, 'android'));
  const kind = own ? 'own' as const : 'made' as const, generated = [part, 'android'].filter(Boolean).join('/').replaceAll('\\', '/');
  if (done.android && done.android !== kind) { const was = done; await drop(android); await note({ ...was, android: kind, ready: undefined }); }
  // the room a build takes was looked at before, without what this project brings
  const needs = roomFor(builds, place) + await growth(root, copy, { part, signal }) / GB, has = await (o.free ?? freeAt)(builds) / GB;
  if (has < needs) throw new Broke(`There is too little room on your disk. This app needs about ${Math.ceil(needs)} GB, and ${has.toFixed(1)} GB is free. Make some room, then try again.`, '');
  const { files, left } = await mirror(root, copy, { signal, part, sure: done.from === root, keep: (rel) => !own && rel === generated });
  await note({ from: root, android: kind });
  if (!existsSync(join(folder, 'package.json'))) throw new Broke('There is no app here to make a file of.', '');

  const node = o.programs ? null : ownNode();
  const first = (o.programs ?? programsIn)(tools, '0.0.0');
  const env = surroundings(o.env, tools, builds, node ?? first.node[0]);
  const temp = env.TEMP!, envKey = await hashOf(copy, files.filter((f) => /(?:^|\/)\.env(?:\.[^/]*)?$/.test(f)));
  // what the packer remembers of a file doesn't say which settings it read
  if (done.env !== envKey) { await drop(temp); await note({ env: envKey }); }
  await mkdir(temp, { recursive: true });
  for (const at of [env.GRADLE_USER_HOME!, env.ANDROID_USER_HOME!]) await mkdir(at, { recursive: true });
  await writeFile(join(env.GRADLE_USER_HOME!, 'gradle.properties'), settings(tools), 'utf8');

  const lock = lockAt(copy, part), packs = files.filter((f) => /(?:^|\/)(?:package(?:-lock)?\.json|\.npmrc)$/.test(f) || /(?:^|\/)patches\//.test(f));
  const engine = await crew.run(first.node, ['-p', 'process.versions.modules + process.arch'], { cwd: builds, env, signal });
  // a package with parts in C++ is made for one kind of Node.js: the one that gets it
  const packages = await hashOf(copy, packs, engine.said.trim());
  if (done.packages !== packages || !packageIn('expo', folder, copy)) {
    tell('Getting the packages of your app');
    await note({ packages: undefined, ready: undefined });
    const at = join(copy, lock ?? part), r = await crew.run(first.npm, [lock === undefined ? 'install' : 'ci', '--no-audit', '--no-fund'], { cwd: at, env, signal });
    if (r.code) throw broke('getting the packages of your app', r.said, copy);
    await note({ packages });
  }

  const need = needOf(copy, part);
  const lacks = missingIn(tools, need);
  if (!need || lacks.length) throw new Broke(need ? 'This app asks for a part of the Android tools that isn’t on this computer.' : 'Cairvio can’t see which Android tools this app needs.', lacks.map((p) => p.name).join('\n'));
  const use = (o.programs ?? programsIn)(tools, need.tools);
  // before the long part: a key that can't be made is better known now
  await keys.have(place, use.keytool, env, o.newKey, appIn(root, part));
  await keys.accept(place, appIn(root, part), join(root, part));
  signal.throwIfAborted();

  if (!own) {
    const reads = configReads(copy, part, files), counts = reads ? files.filter((f) => reads.includes(f) || packs.includes(f) || /(?:^|\/)(?:\.env[^/]*|google-services\.json)$|(?:^|\/)plugins\//.test(f)) : files;
    const ready = await hashOf(copy, counts, packages);
    if (done.ready !== ready || !existsSync(join(app, 'build.gradle'))) {
      tell('Getting the Android part ready');
      await note({ ready: undefined });
      await drop(android);
      const r = await crew.run(use.node, [join(packageIn('expo', folder, copy)!, 'bin', 'cli'), 'prebuild', '--platform', 'android', '--no-install'], { cwd: folder, env, signal });
      if (r.code || !existsSync(join(app, 'build.gradle'))) throw broke('getting the Android part of your app ready', r.said, copy);
      await note({ ready });
    }
  }
  const late = needOf(copy, part)!, more = missingIn(tools, late);
  if (more.length) throw new Broke('This app asks for a part of the Android tools that isn’t on this computer.', more.map((p) => p.name).join('\n'));

  const version = versionAt(keys.version(place)), init = `${copy}.gradle`, wrapper = join(android, 'gradle', 'wrapper', 'gradle-wrapper.jar');
  await writeFile(init, initScript(await keys.nameFor(place), version, late.tools));
  if (!existsSync(wrapper)) throw new Broke('The Android part of this app isn’t whole: the program that builds it is missing.', 'android/gradle/wrapper/gradle-wrapper.jar');
  const gradle = async () => {
    // the packer looks only at code to see whether something changed, not at pictures or settings
    for (const at of ['generated/assets', 'generated/res']) for (const name of await readdir(join(app, 'build', at)).catch(() => [] as string[])) if (/^(?:react|createBundle)/.test(name)) await drop(join(app, 'build', at, name));
    await drop(join(app, 'build', 'outputs', 'apk'));
    let n = 0;
    const all = done.tasks;
    tell('Building your app', all ? 0 : null);
    return crew.run(use.java, ['-Xmx64m', '-Dorg.gradle.appname=gradlew', '-jar', wrapper, ':app:assembleRelease', '-I', init, '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '--console=plain'], {
      cwd: android, env, signal,
      hear: (d) => { const more = d.split('> Task ').length - 1; if (more) { n += more; if (all) tell('Building your app', Math.min(0.99, n / all)); } },
    }).then((r) => ({ ...r, tasks: n }));
  };
  const cut = done.cut;
  await note({ cut: true });
  let r = await gradle();
  if (r.code && cut) {
    // the one before was stopped halfway, and what it left can be the reason
    for (const at of [join(android, 'build'), join(app, 'build'), join(app, '.cxx'), join(android, '.gradle')]) await drop(at);
    r = await gradle();
  }
  await note({ cut: false });
  if (r.code) throw broke('building your app', r.said, copy);
  await note({ tasks: r.tasks });

  tell('Signing your app');
  const found = await builtIn(join(app, 'build', 'outputs', 'apk')), out = fileOf(builds, place), next = `${out}.next`;
  if (!found) throw new Broke('The build ended, but there is no app file for a phone in it.', '');
  // the project's code has no part in this: a folder of our own, and settings of our own
  const plain = { ...env, TEMP: undefined, TMP: undefined, TMPDIR: undefined, ...Object.fromEntries(['TEMP', 'TMP', 'TMPDIR'].map((k) => [k, o.env[k]])) };
  await rm(next, { force: true });
  const print = await keys.lend(place, async (file, password, print) => {
    const s = await crew.run(use.apksigner, ['sign', '--ks', file, '--ks-type', 'PKCS12', '--ks-key-alias', 'app', '--ks-pass', 'stdin', '--v4-signing-enabled', 'false', '--out', next, found], { cwd: builds, env: plain, signal, input: `${password}\n` });
    if (s.code) throw new Broke('Your app is built, but it couldn’t be signed.', telling(s.said.replaceAll(password, '•••'), copy));
    return print;
  });
  const check = await crew.run(use.apksigner, ['verify', '--print-certs', next], { cwd: builds, env: plain, signal });
  if (check.code || !check.said.toLowerCase().includes(print)) throw new Broke('Your app is built, but its signature isn’t right.', telling(check.said, copy));
  const about = (await crew.run(use.aapt2, ['dump', 'badging', next], { cwd: builds, env: plain, signal })).said;
  const [, id, code] = /^package: name='([^']+)' versionCode='(\d+)'/m.exec(about) ?? [];
  if (!id || !code || /^com\.anonymous(?:\.|$)/.test(id)) throw new Broke('The app file isn’t what it should be.', about.slice(0, 300));
  signal.throwIfAborted();
  // the old one stays until this one takes its place
  await renamed(next, out);
  const was = keys.known(place).made, { size: bytes, mtimeMs: stamp } = statSync(out);
  const made: ApkMade = {
    name: /^application-label:'(.*)'$/m.exec(about)?.[1]?.slice(0, 80) || basename(project), at: Date.now(), bytes, version: Number(code), package: id,
    ...(left.length ? { left: left.slice(0, 20) } : {}), ...(was && was.print === print && was.package !== id ? { renamed: true as const } : {}),
  };
  await keys.note(place, { version: made.version, made: { ...made, print, stamp } });
  return made;
}

/** The one file for a phone with this kind of chip, among what the build made. */
async function builtIn(folder: string): Promise<string | null> {
  for (const f of (await readdir(folder, { recursive: true }).catch(() => [] as string[])).filter((n) => basename(n) === 'output-metadata.json')) {
    try {
      const { elements } = JSON.parse(await readFile(join(folder, f), 'utf8')) as { elements: { filters?: { value?: string }[]; outputFile: string }[] };
      const one = elements.find((e) => e.filters?.some((x) => x.value === 'arm64-v8a')) ?? elements.find((e) => !e.filters?.length) ?? elements[0];
      const at = one && join(folder, dirname(f), basename(one.outputFile));
      if (at && (await lstat(at)).isFile()) return at;
    } catch { /* not readable: the next one */ }
  }
  return null;
}
