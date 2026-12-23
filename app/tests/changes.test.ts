import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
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

  it('says so when it can’t read them, instead of staying quiet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0), look: async () => { throw Error('git'); } });
    const inside = s as unknown as { t: ReturnType<typeof empty>; look(): Promise<void> };
    inside.t = { ...empty(), topics: ['work'], stages: ['plan', 'build'] };
    await inside.look();
    await vi.waitFor(() => expect(s.view().verdict).toMatchObject({ state: 'look', lines: [{ say: 'Cairvio couldn’t see what changed' }, { id: 'checks' }] }));
  });
});
