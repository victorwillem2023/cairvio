import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import type { Changes, Guard, Guarded, Off, Point, Shown, VerdictLine } from '../shared/types';
import { breakIn } from './breaking';
import { git } from './changes';
import { isTest } from './reader';
import { lay, NAME } from './replay';
import { launch, type Running } from './running';
import type { Command } from './scripts';

/**
 * Whether the test of a promise can fail at all. The promise is switched off in a throwaway copy, and the test runs there: one that
 * still passes guards nothing. It is a warning and never stops a change. What nobody could check says so, and is never "caught".
 */
export interface Watched { promise: string; test: { name: string; at: string }; off?: Off }

const MOST = 5;
const ALL = 90_000;
const ONE = 45_000;
/** On top of that, for asking the other tests about a break that a test missed. */
const REST = 600_000;
const AROUND = 25;

/** Said by the button under a test that guards nothing. */
export const STRONGER = 'This test still passes when what it checks is broken. Make it stronger. Change only the test and keep its name, then hand it over again.';

const CALL = String.raw`\w*\s*(?:<[^()\n]*>)?\s*(?:\?\.)?\s*\(`;
/** Broken code beside one of these could do real damage, also from a copy. It rather finds too much than too little. */
const DANGER = [
  new RegExp(String.raw`(?:\b|_)(?:rm|rmdir|unlink|truncate|write|append|save|rename|copyFile|exec|spawn|fork|kill|fetch|send|mail|pay|charge|refund|transfer|purchase|checkout|publish|upload|delete|remove|destroy|drop|wipe|purge|erase|clear(?!Timeout|Interval|Immediate)|request|post|put|patch|insert|update|upsert|deploy|revoke)(?=[A-Z_\s<?(]|Sync)${CALL}`),
  /\b(?:axios|stripe|sendgrid|nodemailer|twilio|child_process|XMLHttpRequest|WebSocket|execa|rimraf)\b|\bdelete\s+[\w$]|\brm\s+-|[$]`/i,
  /\b(?:delete\s+from|drop\s+(?:table|database)|truncate\s+table|insert\s+into|update\s+\w+\s+set)\b/i,
];

/** The browser's own database, in a file that brings in no other code and knows no other way out. It isn't there when a test runs, so a test hands over a stand-in. */
const SHELF = /\bIDB(?:Factory|Database|ObjectStore)\b/;
const WAY_OUT = /\bimport\b(?!\s+type\b)|\bexport\s[^;\n]*\bfrom\b|\b(?:require|process|globalThis|fetch|navigator|EventSource|XMLHttpRequest|WebSocket|axios)\b|\b(?:window|self)\s*[.[]/m;
const inShelf = (code: string) => SHELF.test(code) && !WAY_OUT.test(code);

/** The code with the promise switched off, or why that isn't done. */
export function broken(code: string, asked: Off): { code: string } | { why: string } {
  // on Windows lines can end in another way than the reader wrote them down
  const off = code.includes('\r\n') && !asked.find.includes('\r') ? { ...asked, find: asked.find.replaceAll('\n', '\r\n') } : asked;
  const { file, find } = off;
  if (!/\.[cm]?[jt]sx?$/.test(file)) return { why: 'Cairvio can only check JavaScript and TypeScript' };
  if (isTest(file) || !find.trim() || code.split(find).length !== 2) return { why: 'Cairvio couldn’t find one place to break' };
  const at = code.indexOf(find), from = code.slice(0, at).split('\n').length - 1;
  const next = breakIn(code, off);
  if (next === null) return { why: 'Cairvio couldn’t break it in a safe way' };
  const near = code.split('\n').slice(Math.max(0, from - AROUND), from + find.split('\n').length + AROUND).join('\n');
  const said = inShelf(code) ? near.replace(/(?<!\b(?:api|client|http|server|remote|cloud)\w*\s*\??\.\s*)\b(?:put|delete|remove|clear)\(/gi, 'keep(') : near;
  if (DANGER.some((d) => d.test(said))) return { why: 'This code may delete, send or write something, so Cairvio never breaks it' };
  return { code: next };
}

type Ran = Map<string, boolean>;
/** The project's own way to run some tests, told to write down what each of them did. Null for a runner Cairvio can't read. */
export function asked(testFiles: string, file: string | string[], to: string): { command: string; read: (text: string) => Ran } | null {
  const files = [file].flat(), q = (s: string) => `"${s}"`, all = files.map(q).join(' ');
  // one command that runs tests, and nothing behind it. The path stands in a command line too, and with options of its own a runner would lose the fence
  if (/NODE_OPTIONS|[;&|<>$`\r\n]/.test(testFiles) || files.some((f) => !/^[\w@./-]+$/.test(f) || f.startsWith('-')) || /["`$%\n]/.test(to)) return null;
  const bare = testFiles.replace(/\s--(?:test-)?reporter(?:-destination)?[= ]\S+/g, '');
  if (/\bnode(?:\.exe)?\b.*\s--test(?:\s|$)/.test(bare)) return { command: `${bare} --test-reporter=tap --test-reporter-destination=${q(to)} ${all}`, read: fromTap };
  if (/\bvitest\b.*\srun\b/.test(bare)) return { command: `${bare} --reporter=json --outputFile=${q(to)} ${all}`, read: fromJson };
  if (/\bjest\b/.test(bare)) return { command: `${bare} --json --outputFile=${q(to)} ${all}`, read: fromJson };
  return null;
}
export function fromTap(text: string): Ran {
  const out: Ran = new Map();
  for (const [, not, name, skipped] of text.matchAll(/^ *(not )?ok \d+ - (.*?)( # (?:SKIP|TODO).*)?$/gm)) {
    const said = name!.replace(/\\([#\\])/g, '$1');
    if (!skipped) out.set(said, !not && out.get(said) !== false);
  }
  return out;
}
export function fromJson(text: string): Ran {
  const out: Ran = new Map();
  const { testResults = [] } = JSON.parse(text) as { testResults?: { assertionResults?: { title: string; status: string }[] }[] };
  for (const { title, status } of testResults.flatMap((r) => r.assertionResults ?? [])) if (status === 'passed' || status === 'failed') out.set(title, status === 'passed' && out.get(title) !== false);
  return out;
}

const good = (ran: Ran) => [...ran.values()].every(Boolean);
/** What a failing test says about a crash, in both ways to write it down. The name of a test can hold the same word. */
const CRASHED = /^\s+name: '(?:Type|Reference)Error'|"failureMessages":\s*\["(?:Type|Reference)Error/m;
/** What the run on broken code says. Without the test itself in it the file didn't start, and that is no test that noticed something. */
export function judged(ran: Ran | null, name: string, said = ''): Guard {
  if (!ran?.has(name)) return { state: 'unknown', why: 'The test didn’t start in the broken copy' };
  if (good(ran)) return { state: 'missed' };
  // something that is gone stops any test that comes by, also one that looks at nothing
  if (CRASHED.test(said)) return { state: 'unknown', why: 'The broken copy crashed, so the test proves nothing' };
  return ran.get(name) ? { state: 'caught', other: true } : { state: 'caught' };
}

/** The packages of the project, linked one by one, so what a runner keeps beside them lands in the copy. A part of the project itself points at the copy. */
async function linked(from: string, to: string, folders: string[], root: string): Promise<void> {
  await mkdir(to, { recursive: true });
  await Promise.all((await readdir(from, { withFileTypes: true })).map(async (e) => {
    const at = join(from, e.name);
    if (e.name.startsWith('@') && e.isDirectory()) return linked(at, join(to, e.name), folders, root);
    if (e.name.startsWith('.') && e.name !== '.bin' && e.name !== '.pnpm') return;
    const real = await realpath(at).catch(() => null);
    if (!real) return;
    const own = folders.map((f) => relative(f, real)).find((p) => !isAbsolute(p) && !p.startsWith('..') && !p.split(sep).includes('node_modules'));
    const dir = (await stat(real)).isDirectory();
    // a single file can't be linked on every computer, and no package is one
    await symlink(own === undefined ? real : join(root, own), join(to, e.name), dir ? 'junction' : 'file').catch(() => undefined);
  }));
}

/** A test that is no code but a list of steps through the whole app. */
const CLICKS = 'This test clicks through your whole app, and Cairvio can’t try that kind on broken code yet';
const pathOf = (w: Watched) => w.test.at.replace(/:\d.*$/, '').trim().replaceAll('\\', '/').replace(/^\.\//, '');
const quoted = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`;
/**
 * Goes into every Node program that a test starts, and keeps it from writing outside the copy. Node's own rule looks at the path as it
 * is written, and a package in the copy is a link to the real one. It holds off tests and tools that write without thinking, not ones
 * that mean harm: those could do that in the project's own checks too. This text is written to a file, so it uses nothing from outside itself.
 */
export function fenced(dir: string) {
  const get = (name: string) => process.getBuiltinModule(name) as any;
  const fs = get('node:fs'), path = get('node:path'), { fileURLToPath } = get('node:url'), { syncBuiltinESMExports } = get('node:module');
  const real = fs.realpathSync, link = fs.readlinkSync;
  const where = (p: string): string => { try { return real(p); } catch { /* not there yet */ } try { return where(path.resolve(path.dirname(p), link(p))); } catch { /* no link */ } const up = path.dirname(p); return up === p ? p : path.join(where(up), path.basename(p)); };
  const check = (p: unknown, itself = false) => {
    if (typeof p === 'number' || p === undefined || p === null || typeof (p as any).fd === 'number') return;
    const at = path.resolve(p instanceof URL ? fileURLToPath(p) : String(p));
    const to = itself ? path.join(where(path.dirname(at)), path.basename(at)) : where(at);
    if (to !== dir && !to.startsWith(dir + path.sep)) throw Object.assign(Error(`EACCES: a test may only write in the copy, '${at}'`), { code: 'EACCES' });
  };
  const wrap = (on: any, name: string, look: (a: any[]) => void, later: boolean) => {
    const was = on[name];
    if (typeof was !== 'function') return;
    on[name] = Object.assign(function (this: unknown, ...a: any[]) { try { look(a); } catch (e) { if (later) return Promise.reject(e); throw e; } return was.apply(this, a); }, was);
  };
  const reads = (flag: unknown) => flag === undefined || typeof flag === 'function' || flag === 'r' || flag === 'rs' || flag === 0;
  const one = (a: any[]) => check(a[0]), entry = (a: any[]) => check(a[0], true), two = (a: any[]) => { check(a[0], true); check(a[1], true); }, second = (a: any[]) => check(a[1]);
  const all: [string[], (a: any[]) => void][] = [
    [['writeFile', 'appendFile', 'mkdir', 'mkdtemp', 'mkdtempDisposable', 'truncate', 'chmod', 'chown', 'utimes'], one], [['rm', 'rmdir', 'unlink', 'lutimes', 'lchown'], entry],
    [['rename', 'link'], two], [['copyFile'], second], [['cp'], (a) => { const into = (p: string) => { check(p); if (fs.existsSync(p) && fs.statSync(p).isDirectory()) for (const f of fs.readdirSync(p)) check(path.join(p, f)); }; into(String(a[1] instanceof URL ? fileURLToPath(a[1]) : a[1])); }], [['symlink'], (a) => check(a[1], true)], [['open'], (a) => { if (!reads(a[1])) check(a[0]); }],
  ];
  for (const [names, look] of all) for (const n of names) { wrap(fs, n, look, false); wrap(fs, `${n}Sync`, look, false); wrap(fs.promises, n, look, true); }
  wrap(fs, 'createWriteStream', one, false);
  // a program it starts with an environment of its own stays behind the fence too
  const cp = get('node:child_process'), { ChildProcess } = cp, start = ChildProcess.prototype.spawn, sync = cp.spawnSync, mine = process.env.NODE_OPTIONS, mineToo = new Set<any>();
  ChildProcess.prototype.spawn = function (this: any, o: any) {
    if (mine && Array.isArray(o?.envPairs)) o.envPairs = [...o.envPairs.filter((x: string) => !/^NODE_OPTIONS=/i.test(x)), `NODE_OPTIONS=${mine}`];
    // and in the group of the test, so it ends when that is stopped
    if (o) o.detached = false;
    const said = start.call(this, o);
    if (this.pid) mineToo.add(this);
    return said;
  };
  // Windows has no such group: there each program ends what it started and left running
  if (process.platform === 'win32') process.on('exit', () => { for (const c of mineToo) if (c.exitCode === null && c.signalCode === null) sync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); });
  for (const n of ['spawnSync', 'execFileSync', 'execSync']) { const was = cp[n]; cp[n] = (...a: any[]) => was(...a.map((x) => (x && typeof x === 'object' && !Array.isArray(x) ? { ...x, detached: false, ...(mine && x.env ? { env: { ...x.env, NODE_OPTIONS: mine } } : {}) } : x))); }
  syncBuiltinESMExports();
}

/** Nothing of what this program knows: no keys and no settings. A Node program can only write in the copy. */
function envOf(dir: string, home: string, node: number): NodeJS.ProcessEnv {
  const keep = ['PATH', 'Path', 'SystemRoot', 'ComSpec', 'PATHEXT', 'WINDIR'].flatMap((k) => (process.env[k] ? [[k, process.env[k]] as const] : []));
  return {
    ...Object.fromEntries(keep), HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TMPDIR: home, TEMP: home, TMP: home,
    LANG: 'en_US.UTF-8', CI: '1', NODE_ENV: 'test', npm_config_offline: 'true', npm_config_yes: 'false', npm_config_update_notifier: 'false',
    NODE_OPTIONS: ['--permission', '--allow-fs-read=*', quoted(`--allow-fs-write=${join(dir, '*')}`), '--allow-child-process', '--allow-worker', '--allow-addons', ...(node >= 25 ? ['--allow-net'] : []), '--no-warnings', quoted(`--require=${join(dir, 'fence.cjs')}`)].join(' '),
  };
}
/** Elsewhere than on Windows a test that never ends stops by itself, also when this program is gone. */
const shell = (command: string): Command => (process.platform === 'win32'
  ? { file: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/s', '/c', `"${command}"`], verbatim: true } : { file: '/bin/sh', args: ['-c', `ulimit -t ${ONE / 1000} 2>/dev/null; ${command}`] });

/** What runs now, to stop when the program closes. */
const running = new Set<Running>();
/** The program closes: a test that ends by that is not followed by the next one, which nobody would stop anymore. */
let closing = false;
export const stopGuards = () => { closing = true; for (const r of running) r.stop(true); };
async function through(on: Running, limit: number): Promise<boolean> {
  running.add(on);
  let late = false;
  const timer = setTimeout(() => { late = true; on.stop(); }, limit);
  await on.done;
  clearTimeout(timer);
  running.delete(on);
  // what a test left running ends with it
  if (process.platform !== 'win32') on.stop();
  return late;
}

/** The other tests, the ones that name the broken file first, in parts that fit on a command line. */
async function others(root: string, files: string[], but: string, about: string): Promise<string[][]> {
  const name = basename(about).replace(/\.\w+$/, ''), rest = files.filter((f) => f !== but && /(?:[._]|^)(?:test|spec)\.[cm]?[jt]sx?$/.test(basename(f)) && /^[\w@./-]+$/.test(f));
  const near = await Promise.all(rest.map(async (f) => (await readFile(join(root, f), 'utf8').catch(() => '')).includes(name)));
  const out: string[][] = [[]];
  for (const f of [...rest.filter((_, i) => near[i]), ...rest.filter((_, i) => !near[i])]) { if (out.at(-1)!.length >= (out.length === 1 ? 12 : 40)) out.push([]); out.at(-1)!.push(f); }
  return out.filter((l) => l.length);
}

/** Breaks each promise in a copy and looks whether its test notices. `folder`: where the project's packages are installed. */
export async function guard(project: string, c: Pick<Changes, 'tree'> & Partial<Pick<Changes, 'base'>>, folder: string, list: Watched[], limit = ALL, rest = REST): Promise<Guarded> {
  const out: Guarded = {};
  let end = Date.now() + limit;
  if (!list.length) return out;
  const dir = await realpath(await mkdtemp(join(tmpdir(), NAME)));
  const root = join(dir, 'code'), home = join(dir, 'home');
  const unknown = (w: Watched, why: string) => { out[w.promise] = { state: 'unknown', why }; };
  try {
    await Promise.all([lay(project, c.tree, root), mkdir(home)]);
    // the command from before this change: the agent that wrote the change doesn't choose what runs here
    const { testFiles } = await git(project, ['show', `${c.base || c.tree}:cairvio.json`]).then((s) => (JSON.parse(s) as { commands?: { testFiles?: unknown } }).commands ?? {}, () => ({ testFiles: undefined }));
    const from = await realpath(folder), folders = [from, await realpath(project)];
    const files = (await git(project, ['ls-tree', '-r', '-z', '--name-only', '--full-tree', c.tree])).split('\0');
    const parts = files.filter((f) => /(?:^|\/)package\.json$/.test(f)).map((f) => dirname(f));
    for (const part of parts) if (existsSync(join(from, part, 'node_modules'))) await linked(join(from, part, 'node_modules'), join(root, part, 'node_modules'), folders, root);
    await writeFile(join(dir, 'fence.cjs'), `(${fenced.toString()})(${JSON.stringify(dir)});\n`);
    // the Node of the project, not the one in this program
    let version = '';
    if (closing) return out;
    await through(launch(shell('node --version'), root, { ...envOf(dir, home, 0), NODE_OPTIONS: '' }, (t) => { version += t; }), 10_000);
    const [, major = 0, minor = 0] = (/v(\d+)\.(\d+)/.exec(version) ?? []).map(Number);
    if (!major) { for (const w of list) unknown(w, 'Node couldn’t start in the copy'); return out; }
    if (major < 22 || (major === 22 && minor < 13) || (major === 23 && minor < 5)) { for (const w of list) unknown(w, 'It needs Node 22.13 or newer on this computer'); return out; }
    const env = envOf(dir, home, major);
    let n = 0;
    let said = '';
    const run = async (file: string | string[], most = ONE): Promise<Ran | null | 'late'> => {
      said = '';
      const to = join(dir, `ran-${n++}`), how = asked(String(testFiles), file, to), left = Math.min(most, end - Date.now());
      if (!how || left <= 0 || closing) return how ? 'late' : null;
      const late = await through(launch(shell(how.command), root, env, () => undefined), left);
      if (late) return 'late';
      try { said = await readFile(to, 'utf8'); return how.read(said); } catch { return null; }
    };
    const before = new Map<string, Ran | null | 'late'>();
    for (const [i, w] of list.entries()) {
      const at = pathOf(w);
      if (i >= MOST) { unknown(w, `Cairvio checks ${MOST} tests at most`); continue; }
      if (at.endsWith('.json')) { unknown(w, CLICKS); continue; }
      if (!w.off) { unknown(w, 'Nobody could say what to break'); continue; }
      if (typeof testFiles !== 'string' || !asked(testFiles, at, join(dir, 'x'))) { unknown(w, 'Cairvio can’t run one test of this project by itself'); continue; }
      const path = join(root, w.off.file), code = await readFile(path, 'utf8').catch(() => '');
      const next = broken(code, w.off);
      if ('why' in next) { unknown(w, next.why); continue; }
      if (!before.has(at)) before.set(at, await run(at));
      const whole = before.get(at)!;
      if (whole === 'late') { unknown(w, 'It took too long'); continue; }
      if (!whole?.has(w.test.name) || !good(whole)) { unknown(w, 'The test doesn’t pass in a copy of the project'); continue; }
      await writeFile(path, next.code);
      const now = await run(at).finally(() => writeFile(path, code));
      if (now === 'late') unknown(w, 'It took too long'); else out[w.promise] = judged(now, w.test.name, said);
    }
    // a promise is only called unguarded when no other test notices either
    end = Date.now() + rest;
    for (const w of list.filter((x) => out[x.promise]?.state === 'missed')) {
      const path = join(root, w.off!.file), code = await readFile(path, 'utf8'), next = broken(code, w.off!);
      if ('why' in next) continue;
      for (const some of await others(root, files, pathOf(w), w.off!.file)) {
        await writeFile(path, next.code);
        const now = await run(some, rest).finally(() => writeFile(path, code));
        const fell = now && now !== 'late' ? [...now].flatMap(([name, ok]) => (ok ? [] : [name])) : [];
        const whole = fell.length ? await run(some, rest) : null;
        if (now === 'late' || whole === 'late' || !now) { unknown(w, 'Its test misses it, and Cairvio couldn’t ask all other tests'); break; }
        if (whole && fell.some((name) => whole.get(name))) { out[w.promise] = { state: 'caught', other: true }; break; }
      }
    }
    // a test that also fails now the code is whole again said nothing about the code: it trips over an earlier run, or over luck
    end = Math.max(end, Date.now() + ONE);
    for (const at of new Set(list.filter((w) => out[w.promise]?.state === 'caught').map((w) => pathOf(w)))) {
      const after = await run(at);
      if (!after || after === 'late' || !good(after)) for (const w of list) if (pathOf(w) === at && out[w.promise]?.state === 'caught') unknown(w, after === 'late' ? 'It took too long' : 'The test doesn’t give the same answer each time');
    }
    return out;
  } finally { await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined); }
}

/** The tests of a reading that can be checked. */
export const watchedIn = (points: Point[]): Watched[] =>
  points.flatMap(({ state, promise, test }) => (state === 'same' && promise && test ? [{ promise, test: { name: test.name, at: test.at }, ...(test.off ? { off: test.off } : {}) }] : []));
/** Those whose code to break is part of this change. */
export const ofChange = (list: Watched[], c: Pick<Changes, 'areas'>): Watched[] => list.filter((w) => w.off && c.areas.some((a) => a.files.some((f) => f.path === w.off!.file)));

export const guardWords = (p: Extract<Shown, { by: 'test' }>): string => (p.guard?.state === 'caught' ? (p.guard.other ? 'Another test fails when the code is broken' : 'This test fails when the code is broken') : p.guard?.state === 'missed' ? 'This test also passes when the code is broken' : p.guard ? `Whether it notices broken code couldn’t be checked: ${p.guard.why}` : '');

/** The light for it: never more than a remark, and never green about what nobody could check. */
export function guardLine(now: Guarded | 'busy' | undefined): VerdictLine[] {
  if (now === 'busy') return [{ id: 'guards', tone: 'busy', say: 'Breaking the code in a copy to see whether the tests notice' }];
  const all = Object.values(now ?? {}), n = (s: Guard['state']) => all.filter((g) => g.state === s).length;
  if (!all.length) return [];
  const missed = n('missed'), no = n('unknown');
  const whys = [...new Set(all.flatMap((g) => (g.state === 'unknown' ? [g.why] : [])))];
  const more = no ? { more: `${no} of ${all.length} couldn’t be tried`, whys } : {};
  if (missed) return [{ id: 'guards', tone: 'note', say: missed === 1 ? '1 promise has a test that doesn’t guard it' : `${missed} promises have a test that doesn’t guard them`, ...more }];
  if (no) return [{ id: 'guards', tone: 'note', say: `Your tests pass. ${no === all.length ? 'Cairvio couldn’t try them on broken code' : 'Not all of them could be tried on broken code'}`, ...more }];
  return [{ id: 'guards', tone: 'good', say: 'The tests catch mistakes', more: `${all.length} ${all.length === 1 ? 'test' : 'tests'} tried on broken code` }];
}
