import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FirstCommit } from '../shared/first';
import { git, ownRules } from './changes';
import { refused } from './starting';

/** Files that hold keys or passwords by their name. A project that wants one of them in says so in its own .gitignore. */
const PRIVATE = ['.env', '.env.*', '!.env.example', '!.env.sample', '!.env.template', '*.pem', '*.key', '*.p12', '*.pfx', '*.jks', '*.keystore', 'id_rsa*', 'id_ed25519*', 'export_credentials.cfg'];

/** Why nothing can be copied here: git was never started, or it was and nothing is committed. Null: there is a commit. */
export async function unborn(project: string): Promise<'none' | 'empty' | null> {
  if (await git(project, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false)) return null;
  try { await git(project, ['rev-parse', '--git-dir'], { LC_ALL: 'C' }); } catch (e) {
    if (/not a git repository/i.test((e as Error).message)) return 'none';
    throw refused(e);
  }
  // a new branch without commits, in a project that has them elsewhere
  if ((await git(project, ['rev-list', '--all', '-n1'])).trim()) throw Error('This folder stands on a branch without commits. Switch to your main branch first.');
  return 'empty';
}

/** Runs it with a list of what stays out, beside the person's own list. */
async function without<T>(project: string, rules: string[], run: (words: string[]) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'cairvio-'));
  try {
    const file = join(dir, 'ignore');
    await writeFile(file, `${await ownRules(project)}\n${rules.join('\n')}\n`);
    return await run(['-c', `core.excludesFile=${file}`]);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const listed = async (project: string, words: string[], ...which: string[]) => (await git(project, [...words, 'ls-files', '-z', ...which, '--exclude-standard'])).split('\0').filter(Boolean);

/** What would go in. Nothing changes, so in a folder without git there is no count yet. */
export async function lookAtFirst(project: string): Promise<FirstCommit | null> {
  const state = await unborn(project);
  if (state !== 'empty') return state && { files: 0, left: [] };
  const all = await without(project, ['node_modules'], (w) => listed(project, w, '-o'));
  const files = await without(project, ['node_modules', ...PRIVATE], (w) => listed(project, w, '-c', '-o'));
  const inside = new Set(files);
  return { files: files.length, left: all.filter((f) => !inside.has(f)) };
}

/** Commits everything that is there, only in a project without any commit. Private files stay where they are, outside of it. */
export async function makeFirst(project: string): Promise<void> {
  const state = await unborn(project);
  if (!state) return;
  try {
    if (state === 'none') await git(project, ['init', '-b', 'main']);
    await without(project, ['node_modules', ...PRIVATE], (w) => git(project, [...w, 'add', '-A', '--', '.'], {}, 120_000));
  } catch (e) { throw refused(e); }
  if (!(await git(project, ['ls-files', '-z'])).length) throw Error('There is nothing in this folder to commit yet.');
  // the project's own hooks may take a while
  await git(project, ['commit', '-m', 'First version'], {}, 300_000).catch((e: unknown) => { throw refused(e); });
}
