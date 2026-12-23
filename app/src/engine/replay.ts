import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import type { Changes, Example } from '../shared/types';
import { git } from './changes';
import { play, type Gave, type Job } from './play';

/** An example on both versions of the code. */
export interface Pair { before: Gave; after: Gave }

const SECONDS = 8;
const LARGE = 5_000_000;
export const NAME = 'cairvio-replay-';
/** What a practice run kept, also of a live copy of this program. */
const PRACTICE = 'cairvio-practice-';
const HOUR = 3_600_000;

/** Copies that stayed behind because the program closed while they were used. A young one can still be in use. */
export async function sweep(now = Date.now()): Promise<void> {
  const left = (await readdir(tmpdir()).catch(() => [])).filter((f) => f.startsWith(NAME) || f.startsWith(PRACTICE)).map((f) => join(tmpdir(), f));
  await Promise.all(left.map(async (dir) => { if (now - (await stat(dir)).mtimeMs > (dir.includes(PRACTICE) ? 48 : 1) * HOUR) await rm(dir, { recursive: true, force: true }); }).map((p) => p.catch(() => undefined)));
}

const feed = (cwd: string, args: string[], env: Record<string, string>, input: string) => new Promise<void>((done, fail) => {
  const p = spawn('git', args, { cwd, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, ...env } });
  p.on('error', fail);
  p.on('exit', (code) => (code === 0 ? done() : fail(Error('Git couldn’t make a copy.'))));
  p.stdin.on('error', () => undefined);
  p.stdin.end(input);
});

/** Puts one version of the project in an empty folder, straight from git: no session folder is touched. Links and very large files stay out. */
export async function lay(project: string, tree: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  const files = (await git(project, ['ls-tree', '-r', '-l', '-z', '--full-tree', tree])).split('\0').flatMap((l) => {
    const m = /^100\d+ blob \w+ +(\d+)\t([\s\S]+)$/.exec(l);
    return m && Number(m[1]) <= LARGE ? [m[2]!] : [];
  });
  const env = { GIT_INDEX_FILE: `${to}.index`, GIT_LFS_SKIP_SMUDGE: '1' };
  const top = (await git(project, ['rev-parse', '--show-toplevel'])).trim();
  await git(top, ['read-tree', tree], env);
  await feed(top, ['checkout-index', '-f', '-q', '-z', '--stdin', `--prefix=${to.replaceAll('\\', '/')}/`], env, files.join('\0'));
}

/** Short names for folders, like "@/" for "src/", as the project's settings for TypeScript have them. */
async function aliases(root: string): Promise<Job['alias']> {
  const text = await readFile(join(root, 'tsconfig.json'), 'utf8').catch(() => '');
  try {
    const bare = text.replace(/"(?:\\.|[^"\\])*"|\/\/.*|\/\*[\s\S]*?\*\//g, (m) => (m[0] === '"' ? m : '')).replace(/,(\s*[}\]])/g, '$1');
    const { baseUrl = '.', paths = {} } = (JSON.parse(bare) as { compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> } }).compilerOptions ?? {};
    return Object.entries(paths).flatMap(([from, to]) => (from.endsWith('/*') && to[0]?.endsWith('*') ? [{ from: from.slice(0, -1), to: join(baseUrl, to[0].slice(0, -1)) }] : []));
  } catch { return []; }
}

/** The packages a file can use, from the folder of the project they are installed in. They are only read. */
async function packages(folder: string, file: string): Promise<string[]> {
  const out: string[] = [];
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const at = join(folder, dir, 'node_modules');
    if (existsSync(at)) out.push(await realpath(at));
    if (dir === '.') return out;
  }
}

/** One run in a process of its own. It gets nothing of what this program knows: no settings, no keys, and no folder but the copy. */
async function once(dir: string, job: Omit<Job, 'mark'>): Promise<Gave> {
  const mark = randomUUID();
  const at = join(dir, `${mark}.json`);
  await writeFile(at, JSON.stringify({ ...job, mark }));
  const may = [job.root + sep, join(dir, 'play.mjs'), at, ...job.modules.map((m) => m + sep)].map((p) => `--allow-fs-read=${p}`);
  const env = { ELECTRON_RUN_AS_NODE: '1', TZ: 'UTC', LANG: 'en_US.UTF-8', NODE_ENV: 'test', ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) };
  return new Promise((done) => {
    execFile(process.execPath, ['--permission', ...may, '--no-warnings', '--max-old-space-size=256', join(dir, 'play.mjs'), at], {
      cwd: job.root, env, windowsHide: true, timeout: SECONDS * 1000, killSignal: 'SIGKILL', maxBuffer: 4 << 20,
    }, (e, out) => {
      const line = out.split('\n').findLast((l) => l.startsWith(mark));
      if (line) try { done(JSON.parse(line.slice(mark.length)) as Gave); return; } catch { /* cut off halfway */ }
      done({ state: 'stuck', why: e?.killed ? `It wasn’t finished after ${SECONDS} seconds` : 'It stopped without an answer' });
    });
  });
}

/** Twice, because an answer that differs by itself says nothing about the change. */
async function steady(dir: string, job: Omit<Job, 'mark'>): Promise<Gave> {
  const [a, b] = await Promise.all([once(dir, job), once(dir, job)]);
  return a.state === 'stuck' || JSON.stringify(a) === JSON.stringify(b) ? a : b.state === 'stuck' ? b : { state: 'stuck', why: 'It gives something else each time' };
}

/** Runs every example on the code the session started from and on the code as it is now, in throwaway folders outside the project. */
export async function replay(project: string, c: Pick<Changes, 'base' | 'tree'>, folder: string, examples: Pick<Example, 'file' | 'fn' | 'args' | 'look'>[]): Promise<Pair[]> {
  if (!examples.length) return [];
  const dir = await realpath(await mkdtemp(join(tmpdir(), NAME)));
  try {
    const sides = { before: { root: join(dir, 'before'), from: project }, after: { root: join(dir, 'after'), from: folder } };
    await Promise.all([lay(project, c.base, sides.before.root), lay(project, c.tree, sides.after.root), writeFile(join(dir, 'play.mjs'), `(${play.toString()})((u) => import(u));\n`)]);
    const alias = { before: await aliases(sides.before.root), after: await aliases(sides.after.root) };
    const run = async (which: 'before' | 'after', { file, fn, args, look }: (typeof examples)[number]): Promise<Gave> => {
      const { root, from } = sides[which];
      if (!existsSync(join(root, file))) return { state: 'absent' };
      const own = await packages(from, file);
      return steady(dir, { root, file, fn, args, ...(look ? { look } : {}), modules: own.length ? own : await packages(project, file), alias: alias[which] });
    };
    const out: Pair[] = [];
    // a few at a time: each one is a program of its own
    for (let i = 0; i < examples.length; i += 2) {
      out.push(...await Promise.all(examples.slice(i, i + 2).map(async (e) => { const [before, after] = await Promise.all([run('before', e), run('after', e)]); return { before, after }; })));
    }
    return out;
  } finally { await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined); }
}
