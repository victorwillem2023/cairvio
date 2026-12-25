import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, renameSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clashing } from '../src/engine/beside';
import { readChanges } from '../src/engine/changes';
import { writtenSince } from '../src/engine/since';
import { practice, practiceSignIn } from '../src/engine/practice';
import { Session } from '../src/engine/session';
import { empty } from '../src/engine/timeline';

vi.setConfig({ testTimeout: 60_000 });
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const write = (root: string, files: Record<string, string>) => { for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), text); } };
/** A project with one session's folder beside it. */
function project(files: Record<string, string> = {}) {
  const root = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'my app');
  mkdirSync(root);
  git(root, 'init', '-qb', 'main');
  write(root, { 'src/a.ts': 'export const a = 1;\n', ...files });
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'start');
  git(root, 'worktree', 'add', '-qb', 'work', `${root}-work`);
  return { root, folder: `${root}-work` };
}
const seen = async (root: string) => (await readChanges(root, 'work', []))!.areas.flatMap((a) => a.files.map((f) => f.path)).sort();
const PACKAGES = { 'node_modules/x/index.js': '1', 'packages/one/node_modules/y/index.js': '1' };

describe('what a session changed, beside its packages', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it.each([['ignored', 'node_modules\n'], ['ignored as a folder', 'node_modules/\n'], ['ignored at the top only', '/node_modules\n'], ['not ignored', '*.log\n']])('leaves them out when they are %s', async (_how, rules) => {
    const { root, folder } = project({ '.gitignore': rules });
    write(folder, { ...PACKAGES, 'src/a.ts': 'export const a = 2;\n', 'packages/one/b.ts': 'export {};\n' });
    expect(await seen(root)).toEqual(['packages/one/b.ts', 'src/a.ts']);
    // nothing of it reaches the session's own list
    expect(git(folder, 'diff', '--cached', '--name-only')).toBe('');
  });

  it('keeps what the person told Git to ignore everywhere, from a file they named and from the usual place', async () => {
    const { root, folder } = project();
    write(folder, { ...PACKAGES, 'src/b.ts': 'export {};\n', 'mine.private': 'x' });
    const home = mkdtempSync(join(tmpdir(), 'cairvio-'));
    write(home, { 'git/ignore': '*.private\n', 'mine/rules': '*.private' });
    vi.stubEnv('XDG_CONFIG_HOME', home);
    expect(await seen(root)).toEqual(['src/b.ts']);
    vi.stubEnv('XDG_CONFIG_HOME', join(home, 'nothing'));
    expect(await seen(root)).toEqual(['mine.private', 'src/b.ts']);
    git(root, 'config', 'core.excludesFile', join(home, 'mine', 'rules'));
    expect(await seen(root)).toEqual(['src/b.ts']);
  });

  it.skipIf(process.platform === 'win32')('finds a clash also where Git takes one writer at a time, as on Windows, and while others look', async () => {
    const { root, folder } = project();
    git(root, 'worktree', 'add', '-qb', 'other', `${root}-other`);
    write(folder, { 'src/a.ts': 'export const a = 2;\n' }); write(`${root}-other`, { 'src/a.ts': 'export const a = 3;\n' });
    const [one, two] = [(await readChanges(root, 'work', []))!, (await readChanges(root, 'other', []))!];
    const bin = mkdtempSync(join(tmpdir(), 'cairvio-')), real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    writeFileSync(join(bin, 'git'), `#!/bin/sh
case " $* " in *" commit-tree "*|*" merge-tree "*|*" write-tree "*|*" add "*) ;; *) exec '${real}' "$@";; esac
mkdir '${bin}/busy' 2>/dev/null || { echo 'unable to write file: Permission denied' >&2; exit 128; }
sleep 0.1; '${real}' "$@"; code=$?; rmdir '${bin}/busy'; exit $code
`);
    chmodSync(join(bin, 'git'), 0o755);
    vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`);
    const [first, second, ...looked] = await Promise.all([clashing(root, one, two), clashing(root, two, one), seen(root), readChanges(root, 'other', [])]);
    expect([first, second, looked[0]]).toEqual([['A'], ['A'], ['src/a.ts']]);
  });

  it('says so when it can’t read them, instead of staying quiet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0), look: async () => { throw Error('git'); } });
    const inside = s as unknown as { t: ReturnType<typeof empty>; look(): Promise<void> };
    inside.t = { ...empty(), topics: ['work'], stages: ['plan', 'build', 'check'] };
    await inside.look();
    await vi.waitFor(() => expect(s.view().verdict).toMatchObject({ state: 'look', lines: [{ say: 'Cairvio couldn’t see what changed' }, { id: 'checks' }] }));
  });
});

it('tells new, changed and gone files apart, with their lines and odd names', async () => {
  const { root, folder } = project();
  write(folder, { 'src/gone.ts': 'a\n', 'src/stays.ts': 'a\nb\n' });
  git(folder, 'add', '.'); git(folder, 'commit', '-qm', 'first'); git(root, 'merge', '-q', '--ff-only', 'work');
  git(folder, 'rm', '-q', 'src/gone.ts');
  write(folder, { 'src/stays.ts': 'a\nc\nd\n', 'src/né w.ts': 'x\n' });
  const files = (await readChanges(root, 'work', []))!.areas.flatMap((a) => a.files).map(({ path, kind, added, removed }) => [path, kind, added, removed]);
  expect(files.sort()).toEqual([['src/gone.ts', 'gone', 0, 1], ['src/né w.ts', 'new', 1, 0], ['src/stays.ts', 'changed', 2, 1]]);
});

it('tells which files of a change were written after a moment', async () => {
  const { root, folder } = project();
  write(folder, { 'src/a.ts': 'export const a = 2;\n', 'docs/a.md': 'a' });
  const list = (await readChanges(root, 'work', []))!, since = (at: number) => writtenSince(root, list, at);
  const now = () => new Promise<number>((r) => setTimeout(() => { const at = Date.now(); setTimeout(() => r(at), 50); }, 50));
  let at = await now();
  expect(await since(at)).toEqual({ code: false, any: false });
  write(folder, { 'docs/a.md': 'b' });
  expect(await since(at)).toEqual({ code: false, any: true });
  // put in place with its old time
  write(root, { 'other.ts': 'export const a = 3;\n' });
  utimesSync(join(root, 'other.ts'), new Date(1e12), new Date(1e12));
  at = await now();
  renameSync(join(root, 'other.ts'), join(folder, 'src/a.ts'));
  expect(await since(at)).toEqual({ code: true, any: true });
});
