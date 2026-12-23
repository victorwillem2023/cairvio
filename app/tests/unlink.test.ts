import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { unlink } from '../src/engine/unlink';

const program = resolve(__dirname, '../../bin/cairvio.mjs');
const cairvio = async (cwd: string, args: string[]) => execFileSync(process.execPath, [program, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
const put = (project: string, path: string, text: string) => writeFileSync(join(project, path), text);
beforeEach(() => { vi.stubEnv('CAIRVIO_HOME', mkdtempSync(join(tmpdir(), 'cairvio-home-'))); for (const w of ['AUTHOR', 'COMMITTER']) { vi.stubEnv(`GIT_${w}_NAME`, 'T'); vi.stubEnv(`GIT_${w}_EMAIL`, 't@example.invalid'); } });
afterEach(() => vi.unstubAllEnvs());

/** A project of the person's own, with Cairvio switched on in it. */
async function project() {
  const p = mkdtempSync(join(tmpdir(), 'cairvio-unlink-'));
  git(p, 'init', '-q', '-b', 'main'); git(p, 'config', 'core.autocrlf', 'false');
  mkdirSync(join(p, '.claude')); put(p, '.claude/settings.json', '{\n  "model": "opus"\n}\n'); put(p, 'AGENTS.md', '# Mine\n'); put(p, '.gitignore', 'node_modules/\n'); put(p, 'package.json', '{"name":"mine"}');
  git(p, 'add', '.'); git(p, 'commit', '-qm', 'mine');
  await cairvio(p, ['init', '--agents', 'claude,codex']);
  put(p, '.cairvio/levels.json', '{ "phase": "prototype" }\n');
  git(p, 'add', '.'); git(p, 'commit', '-qm', 'Switch Cairvio on');
  return p;
}
const all = (p: string) => git(p, 'ls-tree', '-r', 'HEAD').trim();
/** What a new step of an agent hears from the stop points of the whole computer. */
const step = (p: string) => execFileSync(process.execPath, [program, 'stop-points', '--everywhere', '--tool'], { cwd: p, encoding: 'utf8', stdio: 'pipe', input: JSON.stringify({ session_id: 's', cwd: p, tool_name: 'Bash', tool_input: { command: 'ls' } }) });

test('Cairvio goes out as it came in, with one commit and nothing of the person’s in it', async () => {
  const p = await project(), before = git(p, 'rev-parse', 'HEAD').trim();
  expect(git(p, 'show', 'HEAD:AGENTS.md')).toContain('cairvio');
  mkdirSync(join(p, '.cairvio/specs')); put(p, '.cairvio/specs/walks.md', 'my plan');
  put(p, 'package.json', '{"name":"changed"}'); put(p, 'new.txt', 'x'); git(p, 'add', 'new.txt');
  // without the commit every agent here would be held
  git(p, 'rm', '-q', 'cairvio.json'); expect(() => step(p)).toThrow('was removed'); git(p, 'checkout', '-q', 'HEAD', '--', 'cairvio.json');
  await unlink(cairvio, p);
  expect(git(p, 'log', '--format=%s', `${before}..HEAD`).trim()).toBe('Switch Cairvio off');
  expect(git(p, 'diff', '--name-only', 'HEAD~2', 'HEAD').trim()).toBe('');
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8').trim()).toBe('# Mine');
  expect(readdirSync(join(p, '.cairvio'))).toEqual(['specs']);
  // the person's own changes are as they were, and their plan doesn't come along with the next commit
  expect(git(p, 'status', '--porcelain')).toBe('A  new.txt\n M package.json\n');
  expect(() => step(p)).not.toThrow();
  await unlink(cairvio, p);
  expect(git(p, 'rev-list', '--count', `${before}..HEAD`).trim()).toBe('1');
}, 60_000);

test('it waits when a file of Cairvio’s has changes, or when the folder stands somewhere else', async () => {
  const p = await project(), was = all(p);
  put(p, 'cairvio.json', readFileSync(join(p, 'cairvio.json'), 'utf8').replace('"solo"', '"team"'));
  await expect(unlink(cairvio, p)).rejects.toThrow('cairvio.json');
  git(p, 'checkout', '-q', '--', 'cairvio.json'); git(p, 'checkout', '-qb', 'walks');
  await expect(unlink(cairvio, p)).rejects.toThrow('main');
  expect(all(p)).toBe(was); expect(git(p, 'status', '--porcelain')).toBe('');
}, 60_000);

test('what the person wrote in Cairvio’s part of a file stays, and the commit says so', async () => {
  const p = await project();
  put(p, 'AGENTS.md', readFileSync(join(p, 'AGENTS.md'), 'utf8').replace(/(<!-- cairvio:rules[^\n]*\n)/, '$1My own rule\n'));
  git(p, 'commit', '-qam', 'my rule');
  await unlink(cairvio, p);
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8')).toContain('My own rule');
  expect(git(p, 'log', '-1', '--format=%B')).toContain('AGENTS.md');
  expect(existsSync(join(p, 'cairvio.json'))).toBe(false);
}, 60_000);

test('when anything goes wrong, nothing in the project changed', async () => {
  const p = await project(), was = all(p);
  const fails = (what: RegExp) => (cwd: string, args: string[]) => (what.test(args[0]!) ? Promise.reject(Error('no')) : cairvio(cwd, args));
  await expect(unlink(fails(/eject/), p)).rejects.toThrow('still in it');
  // the person saves something in one of the files, just before the last step
  await expect(unlink(async (cwd, args) => { const out = await cairvio(cwd, args); put(p, 'AGENTS.md', `${readFileSync(join(p, 'AGENTS.md'), 'utf8')}mine\n`); return out; }, p)).rejects.toThrow('still in it');
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8')).toContain('mine');
  expect(git(p, 'status', '--porcelain')).toBe(' M AGENTS.md\n');
  expect(all(p)).toBe(was);
  expect(git(p, 'worktree', 'list').trim().split('\n')).toHaveLength(1);
}, 60_000);

test.skipIf(process.platform === 'win32')('the project’s own checks before a commit don’t hold it', async () => {
  const p = await project();
  put(p, '.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n'); chmodSync(join(p, '.git/hooks/pre-commit'), 0o755);
  await unlink(cairvio, p);
  expect(existsSync(join(p, 'cairvio.json'))).toBe(false);
  expect(git(p, 'status', '--porcelain')).toBe('');
}, 60_000);

test('a removal that isn’t committed isn’t done yet', async () => {
  const p = await project();
  git(p, 'rm', '-q', '--cached', 'cairvio.json'); rmSync(join(p, 'cairvio.json'));
  await expect(unlink(cairvio, p)).rejects.toThrow('cairvio.json');
}, 60_000);

test('stop points in a file that git leaves out go too', async () => {
  const p = await project();
  git(p, 'rm', '-q', '--cached', '.claude/settings.json'); put(p, '.gitignore', `.claude/\n${readFileSync(join(p, '.gitignore'), 'utf8')}`); git(p, 'add', '.gitignore'); git(p, 'commit', '-qm', 'leave .claude out');
  expect(readFileSync(join(p, '.claude/settings.json'), 'utf8')).toContain('stop-points');
  await unlink(cairvio, p);
  expect(JSON.parse(readFileSync(join(p, '.claude/settings.json'), 'utf8'))).toEqual({ model: 'opus' });
  expect(git(p, 'status', '--porcelain')).toBe('');
}, 60_000);

test('one that was never committed goes out without a commit', async () => {
  const p = mkdtempSync(join(tmpdir(), 'cairvio-unlink-'));
  git(p, 'init', '-q', '-b', 'main'); put(p, 'a.txt', 'a'); git(p, 'add', '.'); git(p, 'commit', '-qm', 'a');
  await cairvio(p, ['init']);
  await unlink(cairvio, p);
  expect(git(p, 'status', '--porcelain')).toBe('');
  expect(git(p, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
}, 60_000);

/** A git that stops halfway: writing AGENTS.md takes a filter that fails. */
const halfway = (p: string, how: string) => { git(p, 'config', 'filter.slow.smudge', how); git(p, 'config', 'filter.slow.clean', 'cat'); git(p, 'config', 'filter.slow.required', 'true'); mkdirSync(join(p, '.git/info'), { recursive: true }); put(p, '.git/info/attributes', 'AGENTS.md filter=slow\n'); };

test.skipIf(process.platform === 'win32')('when git stops halfway the project is whole again, and the next try finishes', async () => {
  const p = await project(), was = all(p), agents = readFileSync(join(p, 'AGENTS.md'), 'utf8');
  git(p, 'rm', '-q', '--cached', '.claude/settings.json'); put(p, '.git/info/exclude', '.claude/\n'); git(p, 'commit', '-qm', 'leave .claude out');
  const settings = readFileSync(join(p, '.claude/settings.json'), 'utf8'), head = git(p, 'rev-parse', 'HEAD');
  // only the version without Cairvio's part can't be written
  halfway(p, 'f=$(cat); case "$f" in *cairvio*) printf "%s\\n" "$f";; *) exit 1;; esac');
  // the folder apart writes only the version with it, so just the last step fails
  await expect(unlink(cairvio, p)).rejects.toThrow('still in it');
  expect(git(p, 'rev-parse', 'HEAD')).toBe(head);
  expect(git(p, 'status', '--porcelain')).toBe('');
  expect(existsSync(join(p, 'cairvio.json'))).toBe(true);
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8').trim()).toBe(agents.trim());
  expect(readFileSync(join(p, '.claude/settings.json'), 'utf8')).toBe(settings);
  expect(was).not.toBe('');
  put(p, '.git/info/attributes', '');
  await unlink(cairvio, p);
  expect(readFileSync(join(p, '.claude/settings.json'), 'utf8')).not.toContain('stop-points');
  expect(git(p, 'status', '--porcelain')).toBe('');
}, 60_000);

test('a computer that stopped in the middle is put right by the next try', async () => {
  const p = await project(), head = git(p, 'rev-parse', 'HEAD').trim();
  await unlink(cairvio, p);
  const made = git(p, 'rev-parse', 'HEAD').trim();
  // back to the moment that git had taken two files out and nothing was committed
  git(p, 'reset', '-q', '--hard', head); git(p, 'update-ref', 'refs/cairvio/off', made);
  rmSync(join(p, 'cairvio.json')); rmSync(join(p, '.cairvio/glue.json')); put(p, 'new.txt', 'mine');
  await unlink(cairvio, p);
  expect(git(p, 'log', '-1', '--format=%s').trim()).toBe('Switch Cairvio off');
  expect(git(p, 'status', '--porcelain')).toBe('?? new.txt\n');
  expect(git(p, 'for-each-ref', 'refs/cairvio')).toBe('');
}, 60_000);

test('signatures, a tag called main and a folder that shows only a part don’t hold it', async () => {
  const p = await project();
  mkdirSync(join(p, 'src')); put(p, 'src/a.js', 'a'); git(p, 'add', '.'); git(p, 'commit', '-qm', 'src');
  git(p, 'config', 'commit.gpgsign', 'true'); git(p, 'config', 'gpg.program', 'nothing-of-that-name'); git(p, 'config', 'merge.verifySignatures', 'true');
  git(p, 'tag', 'main'); git(p, 'sparse-checkout', 'set', '--cone', 'src');
  await unlink(cairvio, p);
  expect(git(p, 'ls-tree', '-r', '--name-only', 'HEAD')).not.toMatch(/cairvio|codex/);
  expect(git(p, 'show', 'HEAD:.claude/settings.json')).not.toContain('stop-points');
}, 60_000);

test('a folder without git, or without a commit yet, just goes', async () => {
  const p = mkdtempSync(join(tmpdir(), 'cairvio-unlink-'));
  await unlink(cairvio, p);
  git(p, 'init', '-q', '-b', 'main'); await unlink(cairvio, p);
  await cairvio(p, ['init']); await unlink(cairvio, p);
  expect(existsSync(join(p, 'cairvio.json'))).toBe(false);
}, 60_000);
