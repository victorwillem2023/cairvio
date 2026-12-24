import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { codeMark, FOLLOWS, testMark } from '../../../payload/workflow/tools/lib/proof.mjs';
import type { Area, ChangedFile, Changes } from '../shared/types';

export { FOLLOWS };

export type Names = { [key: string]: string | Names };

export const git = (cwd: string, args: string[], env: Record<string, string> = {}, timeout = 30_000) => new Promise<string>((done, fail) => {
  execFile('git', ['-c', 'core.quotepath=off', ...args], {
    cwd, windowsHide: true, maxBuffer: 32 << 20, encoding: 'utf8', timeout, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', ...env },
  }, (error, out) => (error ? fail(Object.assign(error, { out })) : done(out)));
});

/** The project's main branch. Its folder can stand on another branch, and what the program says about main has to stay true then. */
export async function mainOf(project: string): Promise<string> {
  const online = (await git(project, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')).trim().replace(/^origin\//, '');
  for (const name of new Set([online, 'main', 'master'])) for (const ref of name ? [`refs/heads/${name}`, `refs/remotes/origin/${name}`] : []) {
    if (await git(project, ['rev-parse', '--verify', '-q', ref]).catch(() => '')) return ref;
  }
  return 'HEAD';
}

/** The folder of a session: the worktree of this project on the branch with the session's name. */
export async function folderOf(project: string, topic: string): Promise<string | null> {
  const list = await git(project, ['worktree', 'list', '--porcelain']);
  for (const block of list.split(/\r?\n\r?\n/)) {
    if (new RegExp(`^branch refs/heads/${topic}$`, 'm').test(block)) return /^worktree (.+)$/m.exec(block)?.[1]?.trim() ?? null;
  }
  return null;
}

/** The folders these sessions still have; null when git can't say, or when one stands on no branch, such as halfway a rebase. One that is not in the list was finished. */
export async function workFolders(project: string, topics: string[]): Promise<string[] | null> {
  if (!topics.length) return [];
  const list = await git(project, ['worktree', 'list', '--porcelain']).catch(() => null);
  if (list === null) return null;
  const found: string[] = [];
  for (const [i, block] of list.split(/\r?\n\r?\n/).entries()) {
    const folder = /^worktree (.+)$/m.exec(block)?.[1]?.trim(), branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1]?.trim();
    // the first one is the project itself; the others are called after their session, whatever branch they stand on now
    if (!folder || !topics.some((t) => t === branch || (i > 0 && (branch ? basename(folder) === `${basename(project)}-${t}` : folder.endsWith(`-${t}`)))) || !existsSync(folder)) continue;
    if (!branch) return null;
    found.push(folder);
  }
  return found;
}

/** Every folder of a project, by its branch. */
export async function foldersOf(project: string): Promise<Map<string, string>> {
  return new Map((await git(project, ['worktree', 'list', '--porcelain'])).split(/\r?\n\r?\n/).flatMap((b) => {
    const branch = /^branch refs\/heads\/(.+)$/m.exec(b)?.[1]?.trim(), folder = /^worktree (.+)$/m.exec(b)?.[1]?.trim();
    return branch && folder ? [[branch, folder] as const] : [];
  }));
}

/**
 * The branch a session works on: the last of its names that has a folder, or else the last folder it worked in that is a worktree of
 * the project. The project itself is none.
 */
export async function topicAt(project: string, names: string[], places: string[]): Promise<string | undefined> {
  if (!names.length && !places.length) return undefined;
  const same = (p: string) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  const own = same(project), folders = await foldersOf(project), by = new Map([...folders].map(([branch, folder]) => [same(folder), branch]));
  const named = names.findLast((n) => { const at = folders.get(n); return at !== undefined && same(at) !== own; });
  if (named) return named;
  return places.map(same).filter((p) => p !== own).flatMap((p) => by.get(p) ?? []).at(-1);
}

/** What the person told Git to ignore in every project. */
export async function ownRules(folder: string): Promise<string> {
  const set = (await git(folder, ['config', '--type=path', '--get', 'core.excludesFile']).catch(() => '')).trim();
  const file = set ? resolve(folder, set) : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'git', 'ignore');
  return readFile(file, 'utf8').catch(() => '');
}

/** The files as they are now, uncommitted ones too, as a git tree. It uses a copy of the index, so the session's own stays as it is. */
export const treeOf = (folder: string): Promise<string> => inTurn(folder, () => writeTree(folder));

/**
 * One at a time for what writes into a project's git: Windows refuses several at once, and all folders of a project share theirs.
 * `write` never waits for another turn, like `treeOf`: that one would come after it, and neither would end.
 */
export async function inTurn<T>(folder: string, write: () => Promise<T>): Promise<T> {
  // a folder and its project can be spelled in two ways
  const repo = await realpath(resolve(folder, (await git(folder, ['rev-parse', '--git-common-dir'])).trim()));
  const mine = (writing.get(repo) ?? Promise.resolve()).then(write).catch(write); // the agent can be writing too: once more
  const done = mine.then(() => undefined, () => undefined);
  writing.set(repo, done);
  void done.then(() => { if (writing.get(repo) === done) writing.delete(repo); });
  return mine;
}
const writing = new Map<string, Promise<void>>();

async function writeTree(folder: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'cairvio-'));
  try {
    const env = { GIT_INDEX_FILE: join(dir, 'index') };
    const index = resolve(folder, (await git(folder, ['rev-parse', '--git-path', 'index'])).trim());
    await copyFile(index, env.GIT_INDEX_FILE);
    // Git looks again at files as new as its list. A copy that seems newer would hide a change made in that same second.
    const at = Math.floor((await stat(index)).mtimeMs / 1000);
    await utimes(env.GIT_INDEX_FILE, at, at);
    // Packages stay out, also where a project forgot to ignore them. It is a rule to ignore, beside the person's own ones: leaving a
    // folder out by name makes Git stop with an error as soon as the project ignores that folder too.
    const rules = join(dir, 'ignore');
    await writeFile(rules, `${await ownRules(folder)}\nnode_modules\n`);
    await git(folder, ['-c', `core.excludesFile=${rules}`, 'add', '-A', '--', '.'], env);
    return (await git(folder, ['write-tree'], env)).trim();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** What a session changed since it left main, read from git and never from what the agent says. No areas: nothing differs; null: no folder. */
export async function readChanges(project: string, topic: string, touches: string[]): Promise<Changes | null> {
  const folder = await folderOf(project, topic);
  if (!folder) return null;
  const main = (await git(project, ['rev-parse', 'HEAD'])).trim();
  const [base, tree] = await Promise.all([git(folder, ['merge-base', 'HEAD', main]).then((s) => s.trim()), treeOf(folder)]);
  const [diff, parts, names] = await Promise.all([
    git(folder, ['diff', '--raw', '--numstat', '--no-abbrev', '--no-renames', '-z', base, tree]),
    git(folder, ['ls-tree', '-d', '--name-only', '-z', tree, 'src/']).catch(() => ''),
    namesIn(folder),
  ]);
  const kind = new Map<string, ChangedFile['kind']>();
  // first two words for each file, that start with a colon and end with what happened to it, and after those a line of numbers for each
  const words = diff.split('\0');
  let numbers = 0;
  for (; words[numbers]?.startsWith(':'); numbers += 2) kind.set(words[numbers + 1]!, words[numbers]!.endsWith('A') ? 'new' : words[numbers]!.endsWith('D') ? 'gone' : 'changed');
  const raw = words.slice(0, numbers).join('\0');
  const areas = new Map<string, Area>();
  for (const line of words.slice(numbers).filter(Boolean)) {
    const [added, removed, path] = line.split('\t') as [string, string, string];
    const area = areaOf(path, names);
    if (!areas.has(area.path)) areas.set(area.path, { ...area, files: [] });
    areas.get(area.path)!.files.push({
      path, name: nameOf(path, names), kind: kind.get(path) ?? 'changed', added: Number(added) || 0, removed: Number(removed) || 0,
      ...(touches.length && !planned(path, touches) ? { unplanned: true } : {}),
    });
  }
  const map = parts.split('\0').filter(Boolean).map((path) => ({
    name: titleOf(path, names), touched: [...areas.values()].some((a) => a.files.some((f) => f.path.startsWith(`${path}/`))),
  }));
  return { topic, base, tree, code: codeMark(raw), tests: testMark(raw), map, areas: [...areas.values()].sort((a, b) => rank(a.path) - rank(b.path)) };
}

/** One file's change. The tree stays in the project's git, so this works after the session's folder is gone. */
export async function readPatch(project: string, c: Changes, path: string): Promise<string> {
  if (!c.areas.some((a) => a.files.some((f) => f.path === path))) throw Error('This file is not part of the change.');
  const out = await git(project, ['diff', '--no-ext-diff', '--no-color', '--no-renames', c.base, c.tree, '--', `:(top,literal)${path}`]);
  const from = out.indexOf('\n@@');
  return from < 0 ? '' : out.slice(from + 1, from + 200_000);
}

const WRITTEN = ['--', '.', ...['*-lock.*', '*.lock', '*.lockb', '*.svg', '*.min.js'].map((f) => `:(exclude,glob)**/${f}`)];
/** What came after an earlier look at the same work, and the files it is in. `base`: what that work stood on then. When main came in since, only the files of this work count. */
export async function readSince(project: string, from: string, c: Changes, base = c.base): Promise<{ patch: string; files: string[] }> {
  const own = base === c.base ? [] : c.areas.flatMap((a) => a.files.map((f) => `:(top,literal)${f.path}`));
  if (base !== c.base && !own.length) return { patch: '', files: [] };
  const where = base === c.base ? WRITTEN : ['--', ...own, ...WRITTEN.slice(2)];
  const diff = (...how: string[]) => git(project, ['diff', '--no-ext-diff', '--no-color', '--no-renames', ...how, from, c.tree, ...where]);
  const [patch, names] = await Promise.all([diff(), diff('--name-only', '-z')]);
  return { patch, files: names.split('\0').filter(Boolean) };
}

/** The whole change in one text, for the agent that reads it back. Lists a program writes itself say nothing about it. */
export const readWhole = (project: string, c: Changes) =>
  git(project, ['diff', '--no-ext-diff', '--no-color', '--no-renames', c.base, c.tree, ...WRITTEN]);

/** App parts first, then tests and docs, then settings. */
const rank = (area: string) => (area.startsWith('src') ? 0 : /^tests?\b/.test(area) ? 1 : /^docs?\b/.test(area) ? 2 : area ? 3 : 4);

const NAMES = ['.cairvio/names.json', 'workflow/names.json'];
/** The names as they are in a commit, which can be another one than the folder shows. */
export async function namesAt(project: string, commit: string): Promise<Names> {
  for (const file of NAMES) {
    try { return JSON.parse(await git(project, ['show', `${commit}:${file}`])) as Names; } catch { /* no names there */ }
  }
  return {};
}
export async function namesIn(folder: string): Promise<Names> {
  for (const file of NAMES) {
    try { return JSON.parse(await readFile(join(folder, file), 'utf8')) as Names; } catch { /* no names there */ }
  }
  return {};
}

export const words = (s: string) => { const t = s.replace(/\.(?:test|spec)(?=\.)/, ' test').replace(/\.[^.]+$/, '').replace(/[-_.]+/g, ' ').trim(); return t ? t[0]!.toUpperCase() + t.slice(1) : s; };

function at(path: string, names: Names): string | Names | undefined {
  let here: string | Names | undefined = names;
  for (const part of path.split('/')) here = typeof here === 'object' ? here[part] : undefined;
  return here;
}
export const nameOf = (path: string, names: Names) => { const n = at(path, names); return typeof n === 'string' ? n : words(basename(path)); };

export function titleOf(folder: string, names: Names): string {
  const own = at(folder, names);
  if (typeof own === 'object' && typeof own.name === 'string') return own.name;
  return ({ tests: 'The tests', docs: 'The docs', '.': 'Project files' } as Record<string, string>)[folder] ?? words(basename(folder));
}

/** The nearest folder the project has a name for; without one, the first two folders. */
export function areaOf(path: string, names: Names): { path: string; name: string } {
  for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) {
    const n = at(dir, names);
    if (typeof n === 'object' && typeof n.name === 'string') return { path: dir, name: n.name };
  }
  const parts = dirname(path).split('/');
  const dir = parts[0] === 'src' ? parts.slice(0, 2).join('/') : parts[0]!;
  return { path: dir === '.' ? '' : dir, name: titleOf(dir, names) };
}

/** The big part of the app a file is in: the folder right under src, or a package of its own. */
export function bigOf(path: string, names: Names): string {
  const parts = dirname(path).split('/');
  const dir = /^(?:src|apps|packages)$/.test(parts[0]!) ? parts.slice(0, 2).join('/') : parts[0]!;
  return titleOf(dir, names);
}

function planned(path: string, touches: string[]): boolean {
  return FOLLOWS.test(path) || touches.some((t) => {
    const clean = t.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/?\*\*?.*$/, '').replace(/\/$/, '');
    return clean === '' ? t.includes('*') : path === clean || path.startsWith(`${clean}/`) || (/^[^*]*[^/*]\*/.test(t.replaceAll('\\', '/')) && path.startsWith(clean));
  });
}
