import { lstat, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import type { FirstCommit } from '../shared/first';
import { git, ownRules } from './changes';
import { holdsKey } from './scripts';
import { refused } from './starting';

/** Files that hold keys or passwords, by their name. */
const PRIVATE = [
  /^\.env(?!\.(?:example|sample|template|defaults)$)(?:rc|[._-].*)?$/i, /.\.env(?:\.(?:local|dev|development|prod|production|test|staging))?$/i, /\.(?:pem|key|p12|pfx|jks|keystore|ppk|kdbx)$/i, /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_\w+)?$/i,
  /^[._](?:netrc|pgpass|git-credentials|htpasswd|pypirc)$/i, /^(?:.*[-_.])?(?:credentials?|secrets?|client[-_]secret|service[-_]?account(?:[-_]?key)?)(?:[-_.][\w-]+)*\.(?:json|ya?ml|toml|ini|cfg|txt)$/i,
];
const isPrivate = (path: string) => PRIVATE.some((r) => r.test(posix.basename(path))) || /(?:^|\/)\.(?:aws|ssh|gnupg|env)\/|(?:^|\/)\.docker\/config\.json$/i.test(path);
/** Without these the app doesn't run, so a key in one is only told. */
const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html?|css|scss|py|rb|php|go|rs|java|kts?|swift|dart|cs|c|cc|cpp|h|hpp|lua|gd|gdshader|tscn|godot|sh|ps1|sql|mdx?|gradle)$|(?:^|\/)(?:package|composer|app|tsconfig[\w.]*)\.json$/i;
const LOCK = /(?:^|[-.])lock(?:\.|$)|lock\.(?:json|ya?ml)$/i;
const LONG = 600_000; // a big project, or a check of its own before a commit

/** Why nothing can be copied here: git was never started, or it was and nothing is committed. Null: there is a commit. */
export async function unborn(project: string): Promise<'none' | 'empty' | null> {
  if (await git(project, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false)) return null;
  let inside: string;
  try { inside = await git(project, ['rev-parse', '--show-prefix'], { LC_ALL: 'C' }); } catch (e) {
    if (/not a git repository/i.test((e as Error).message)) return 'none';
    throw refused(e);
  }
  if (inside.trim()) throw Error('This is a folder inside a project that has no commit yet. Open the top folder instead.');
  // a new branch without commits, in a project that has them elsewhere
  if ((await git(project, ['rev-list', '--all', '-n1'])).trim()) throw Error('This folder stands on a branch without commits. Switch to your main branch first.');
  return 'empty';
}

const aside = async <T>(run: (dir: string) => Promise<T>): Promise<T> => {
  const dir = await mkdtemp(join(tmpdir(), 'cairvio-'));
  try { return await run(dir); } finally { await rm(dir, { recursive: true, force: true }); }
};

/** Whether its text holds a key. A picture or something very long isn't read. */
async function tellsKey(file: string): Promise<boolean> {
  try {
    const is = await lstat(file);
    if (!is.isFile() || is.size > 512 * 1024) return false;
    // PowerShell writes a text in two bytes a letter
    const text = await readFile(file), two = text[0] === 0xff && text[1] === 0xfe, said = text.toString(two ? 'utf16le' : 'utf8');
    return !said.includes('\0') && (holdsKey(said) || /^\s*(?:\/\/\S+:)?_(?:auth|password)\s*=\s*\S/m.test(said));
  } catch { return false; }
}

interface Sorted { goes: string[]; left: string[]; apart: string[]; keys: string[] }
/** Every file of the project, by whether it goes in. What stands ready already is looked at just the same. */
async function sorted(project: string, dir: string, env: Record<string, string> = {}): Promise<Sorted> {
  const rules = join(dir, 'ignore');
  await writeFile(rules, `${await ownRules(project)}\nnode_modules\n`);
  const list = async (...which: string[]) => (await git(project, ['-c', `core.excludesFile=${rules}`, 'ls-files', '-z', ...which, '--exclude-standard'], env, LONG)).split('\0').filter(Boolean);
  const [all, ignored] = [new Set(await list('-c', '-o')), new Set(await list('-c', '-i'))];
  const linked = new Set((await git(project, ['ls-files', '-s', '-z'], env, LONG)).split('\0').filter((l) => l.startsWith('160000 ')).map((l) => l.slice(l.indexOf('\t') + 1)));
  const to: Sorted = { goes: [], left: [], apart: [], keys: [] };
  for (const f of all) {
    // git gives a folder with a history of its own as one name, and would keep only a link to it
    if (f.endsWith('/') || linked.has(f)) { to.apart.push(f.replace(/\/$/, '')); continue; }
    if (ignored.has(f) || isPrivate(f)) { to.left.push(f); continue; }
    const key = !LOCK.test(posix.basename(f)) && await tellsKey(join(project, f));
    if (key && !CODE.test(f)) { to.left.push(f); continue; }
    if (key) to.keys.push(f);
    to.goes.push(f);
  }
  return to;
}

/** What would go in. Nothing changes in the project, also where git was never started. */
export async function lookAtFirst(project: string): Promise<FirstCommit | null> {
  const state = await unborn(project);
  if (!state) return null;
  return aside(async (dir) => {
    const env: Record<string, string> = {};
    if (state === 'none') { await git(dir, ['init', '-q', join(dir, 'look')]); Object.assign(env, { GIT_DIR: join(dir, 'look', '.git'), GIT_WORK_TREE: project }); }
    const { goes, ...rest } = await sorted(project, dir, env);
    return { files: goes.length, ...rest };
  });
}

/** Commits everything that is there, only in a project without any commit. Private files stay where they are, outside of it. */
export async function makeFirst(project: string): Promise<void> {
  const state = await unborn(project);
  if (!state) return;
  // only other projects in it: this is the folder around them, and no project itself
  const holds = await lookAtFirst(project);
  if (holds && !holds.files && holds.apart.length) throw Error('This folder only holds other projects. Open one of those instead.');
  await aside(async (dir) => {
    const names = async (name: string, files: string[]) => { const at = join(dir, name); await writeFile(at, files.join('\0')); return [`--pathspec-from-file=${at}`, '--pathspec-file-nul']; };
    const literal = { GIT_LITERAL_PATHSPECS: '1' };
    if (state === 'none') await git(project, ['init', '-b', 'main']);
    const { goes, left, apart } = await sorted(project, dir), out = [...left, ...apart];
    // what stood ready and stays out leaves only git's list, never the folder
    if (out.length) await git(project, ['rm', '-q', '--cached', '-f', '--ignore-unmatch', ...await names('out', out)], literal, LONG);
    // an empty list would mean every file to git, also the private ones
    if (goes.length) await git(project, ['add', '-A', ...await names('goes', goes)], literal, LONG);
    // an empty folder gets an empty commit: a copy of the project only needs that there is one
    await git(project, ['commit', '--allow-empty', '-m', 'First version'], {}, LONG);
  }).catch((e: unknown) => { throw (e as { cmd?: string }).cmd ? refused(e) : e; });
}
