import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { repair, unlink } from '../src/engine/unlink';

const program = resolve(__dirname, '../../bin/cairvio.mjs');
const cairvio = async (cwd: string, args: string[]) => execFileSync(process.execPath, [program, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
const put = (project: string, path: string, text: string) => writeFileSync(join(project, path), text);
beforeEach(() => { vi.stubEnv('CAIRVIO_HOME', mkdtempSync(join(tmpdir(), 'cairvio-home-'))); for (const w of ['AUTHOR', 'COMMITTER']) { vi.stubEnv(`GIT_${w}_NAME`, 'T'); vi.stubEnv(`GIT_${w}_EMAIL`, 't@example.invalid'); } });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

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

/** The moment that git had only just begun: its commit is made, and the program is gone. */
async function begun(prepare: (p: string) => void = () => undefined) {
  const p = await project(); prepare(p);
  const head = git(p, 'rev-parse', 'HEAD').trim(), was = snapshot(p), kept = join(p, '.git/cairvio-off.json');
  let state = '';
  const watch = vi.spyOn(JSON, 'stringify').mockImplementation(((v: unknown) => { const t = plainly(v); if (v && typeof v === 'object' && 'made' in v) state = t; return t; }) as typeof JSON.stringify);
  try { await unlink(cairvio, p); } finally { watch.mockRestore(); }
  const made = git(p, 'rev-parse', 'HEAD').trim(), after = snapshot(p);
  expect(existsSync(kept)).toBe(false);
  return { p, head, made, was, after, start: () => { if (made !== head) git(p, 'reset', '-q', '--hard', head); for (const [f, t] of Object.entries(was)) { mkdirSync(dirname(join(p, f)), { recursive: true }); writeFileSync(join(p, f), t); } writeFileSync(kept, state); }, kept };
}
const plainly = JSON.stringify.bind(JSON);
const FILES = ['cairvio.json', 'AGENTS.md', 'CLAUDE.md', '.gitignore', '.claude/settings.json', '.cairvio/glue.json', '.cairvio/levels.json'];
const snapshot = (p: string) => Object.fromEntries(FILES.filter((f) => existsSync(join(p, f))).map((f) => [f, readFileSync(join(p, f), 'utf8')]));

test('a computer that stopped after any number of files is put right, and the next try finishes', async () => {
  const b = await begun(), files = Object.keys(b.was);
  for (let n = 0; n <= files.length; n += 1) {
    b.start(); put(b.p, 'new.txt', 'mine');
    for (const f of files.slice(0, n)) if (b.after[f] === undefined) rmSync(join(b.p, f)); else put(b.p, f, b.after[f]);
    // and git had put that in its index already
    if (n === files.length) git(b.p, 'add', '-u');
    await repair(b.p);
    expect(snapshot(b.p)).toEqual(b.was);
    expect(git(b.p, 'status', '--porcelain')).toBe('?? new.txt\n');
    expect(existsSync(b.kept)).toBe(false);
  }
  await unlink(cairvio, b.p);
  expect(git(b.p, 'log', '-1', '--format=%s').trim()).toBe('Switch Cairvio off');
}, 60_000);

test('it isn’t taken for done when git has only some of Cairvio’s files', async () => {
  const b = await begun((p) => { git(p, 'rm', '-q', '--cached', 'cairvio.json'); put(p, '.git/info/exclude', 'cairvio.json\n'); git(p, 'commit', '-qm', 'leave it out'); });
  b.start(); rmSync(join(b.p, 'cairvio.json'));
  // the commit of that try didn't survive the power cut
  put(b.p, '.git/cairvio-off.json', readFileSync(b.kept, 'utf8').replace(b.made, '1'.repeat(40)));
  await unlink(cairvio, b.p);
  expect(existsSync(join(b.p, 'cairvio.json'))).toBe(false);
  expect(git(b.p, 'show', 'HEAD:AGENTS.md').trim()).toBe('# Mine');
  expect(git(b.p, 'status', '--porcelain')).toBe('');
}, 60_000);

test('a folder that shows only a part doesn’t stay cut off', async () => {
  const b = await begun((p) => { mkdirSync(join(p, 'src')); put(p, 'src/a.js', 'a'); git(p, 'add', '.'); git(p, 'commit', '-qm', 'src'); git(p, 'sparse-checkout', 'set', '--cone', 'src'); });
  // git had its index ready, and never got to the rest
  b.start(); rmSync(join(b.p, 'AGENTS.md')); git(b.p, 'read-tree', b.made);
  await repair(b.p);
  expect(git(b.p, 'status', '--porcelain')).toBe(''); expect(existsSync(b.kept)).toBe(false);
  expect(readFileSync(join(b.p, 'AGENTS.md'), 'utf8')).toBe(b.was['AGENTS.md']);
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

const later = (ms: number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() + ms); };

test.skipIf(process.platform === 'win32')('git that is killed in the middle leaves nothing of the person’s behind', async () => {
  const p = await project(), agents = readFileSync(join(p, 'AGENTS.md'), 'utf8'), head = git(p, 'rev-parse', 'HEAD'), lock = join(p, '.git/index.lock');
  git(p, 'rm', '-q', '--cached', '.claude/settings.json'); put(p, '.git/info/exclude', '.claude/\n'); git(p, 'commit', '-qm', 'leave .claude out');
  const settings = readFileSync(join(p, '.claude/settings.json'), 'utf8'), start = git(p, 'rev-parse', 'HEAD');
  expect(start).not.toBe(head);
  // the folder apart writes only the version with Cairvio's part, so this kills just the last step
  halfway(p, 'f=$(cat); case "$f" in *cairvio*) printf "%s\\n" "$f";; *) kill -9 $PPID;; esac');
  await expect(unlink(cairvio, p)).rejects.toThrow('Try again in a minute');
  expect(statSync(lock).size).toBe(0);
  expect(existsSync(join(p, 'AGENTS.md')) && existsSync(join(p, 'cairvio.json'))).toBe(false);
  // still known as cut off, however often it is tried
  await expect(repair(p)).rejects.toThrow('don’t commit');
  expect(existsSync(join(p, '.git/cairvio-off.json'))).toBe(true);
  later(120_000);
  await repair(p);
  expect(git(p, 'rev-parse', 'HEAD')).toBe(start);
  expect(git(p, 'status', '--porcelain')).toBe('');
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8').trim()).toBe(agents.trim());
  expect(readFileSync(join(p, '.claude/settings.json'), 'utf8')).toBe(settings);
  expect(existsSync(join(p, '.git/cairvio-off.json'))).toBe(false);
  put(p, '.git/info/attributes', '');
  await unlink(cairvio, p);
  expect(git(p, 'show', 'HEAD:AGENTS.md').trim()).toBe('# Mine');
  expect(git(p, 'status', '--porcelain')).toBe('');
}, 60_000);

test('when the person committed since, it isn’t put back halfway', async () => {
  const b = await begun((p) => { git(p, 'rm', '-q', '--cached', '.claude/settings.json'); put(p, '.git/info/exclude', '.claude/\n'); git(p, 'commit', '-qm', 'leave .claude out'); }), { p } = b;
  b.start(); git(p, 'reset', '-q', '--hard', b.made); put(p, '.claude/settings.json', b.after['.claude/settings.json']!);
  // the same commit with another number, and a file that a power cut left empty
  git(p, 'commit', '-q', '--amend', '-m', 'mine'); put(p, 'AGENTS.md', ''); put(p, '.claude/settings.json', '\0\0\0');
  await repair(p);
  expect(snapshot(p)).toEqual(b.after);
  expect(git(p, 'status', '--porcelain')).toBe(''); expect(existsSync(b.kept)).toBe(false);
}, 60_000);

test('what the person committed since isn’t undone', async () => {
  const b = await begun(), { p } = b;
  b.start(); put(p, 'AGENTS.md', '# Mine\n'); git(p, 'commit', '-qam', 'without it');
  rmSync(join(p, 'cairvio.json'));
  await repair(p);
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8')).toBe('# Mine\n');
  expect(existsSync(join(p, 'cairvio.json'))).toBe(true);
  expect(git(p, 'status', '--porcelain')).toBe(''); expect(existsSync(b.kept)).toBe(false);
}, 60_000);

test('on another branch it touches nothing and says where to go', async () => {
  const b = await begun(), { p } = b;
  b.start(); rmSync(join(p, 'cairvio.json')); git(p, 'switch', '-qc', 'walks');
  await expect(repair(p)).rejects.toThrow('“main”');
  expect(git(p, 'status', '--porcelain')).toBe(' D cairvio.json\n'); expect(existsSync(b.kept)).toBe(true);
  git(p, 'switch', '-q', 'main'); await repair(p);
  expect(git(p, 'status', '--porcelain')).toBe('');
  // a branch that is gone can't be switched to
  b.start(); rmSync(join(p, 'cairvio.json')); git(p, 'branch', '-m', 'main', 'trunk'); await repair(p);
  expect(git(p, 'status', '--porcelain')).toBe('');
  // and when it was done, any branch will do
  b.start(); git(p, 'branch', 'main'); git(p, 'reset', '-q', '--hard', b.made); await repair(p);
  expect(existsSync(b.kept)).toBe(false); expect(git(p, 'status', '--porcelain')).toBe('');
}, 60_000);

test.each(['', '{"at":1,"ma', 'null', '{}', '\0\0\0'])('what was kept can be damaged too: %j', async (damaged) => {
  const b = await begun(), { p } = b;
  b.start(); put(p, '.git/cairvio-off.json', damaged); rmSync(join(p, 'cairvio.json')); rmSync(join(p, 'CLAUDE.md')); put(p, 'AGENTS.md', 'my own words');
  expect(await repair(p)).toBe(true);
  expect(git(p, 'status', '--porcelain')).toBe(' M AGENTS.md\n');
  expect(readFileSync(join(p, 'AGENTS.md'), 'utf8')).toBe('my own words');
  expect(await repair(p)).toBe(false);
  git(p, 'checkout', '-q', '--', 'AGENTS.md'); await unlink(cairvio, p);
  expect(git(p, 'log', '-1', '--format=%s').trim()).toBe('Switch Cairvio off');
}, 60_000);

test('without its list it doesn’t say that everything is out', async () => {
  const p = await project();
  git(p, 'rm', '-q', '.cairvio/glue.json'); git(p, 'commit', '-qm', 'work');
  const why = await unlink(cairvio, p).then(() => '', (e: Error) => e.message);
  git(p, ...(/git (checkout .+? -- \S+?)\. /.exec(why)![1]!.split(' '))); git(p, 'commit', '-qm', 'back');
  await unlink(cairvio, p);
  expect(git(p, 'show', 'HEAD:AGENTS.md').trim()).toBe('# Mine');
}, 60_000);

test('damaged, in a folder that shows only a part', async () => {
  const b = await begun((p) => { mkdirSync(join(p, 'src')); put(p, 'src/a.js', 'a'); git(p, 'add', '.'); git(p, 'commit', '-qm', 'src'); git(p, 'sparse-checkout', 'set', '--cone', 'src'); });
  git(b.p, 'reset', '-q', '--hard', b.head); put(b.p, '.git/cairvio-off.json', '{'); rmSync(join(b.p, 'AGENTS.md')); rmSync(join(b.p, 'cairvio.json'));
  await repair(b.p);
  expect(git(b.p, 'status', '--porcelain')).toBe(''); expect(existsSync(join(b.p, 'AGENTS.md'))).toBe(true);
}, 60_000);

test('a lock that can be of another program stays, and the project stays known as cut off', async () => {
  const b = await begun(), { p } = b;
  b.start(); rmSync(join(p, 'cairvio.json'));
  put(p, '.git/index.lock', 'a commit without its words yet'); put(p, '.git/HEAD.lock', ''); put(p, '.git/refs/heads/main.lock', b.made);
  later(3600_000);
  await expect(unlink(cairvio, p)).rejects.toThrow('index.lock');
  expect(existsSync(join(p, '.git/index.lock'))).toBe(true); expect(existsSync(b.kept)).toBe(true);
  rmSync(join(p, '.git/index.lock'));
  // git wrote only the start of it, and the person wrote in another
  put(p, 'AGENTS.md', '# Mi'); put(p, 'CLAUDE.md', 'my own words');
  await repair(p);
  expect(git(p, 'status', '--porcelain')).toBe(' M CLAUDE.md\n');
  expect(readFileSync(join(p, 'CLAUDE.md'), 'utf8')).toBe('my own words');
  put(p, 'new.txt', 'x'); git(p, 'add', '.'); git(p, 'commit', '-qm', 'the other locks are gone too');
}, 60_000);

test('a file that git couldn’t delete goes with the next try, also with other line endings', async () => {
  const b = await begun(), { p } = b;
  b.start(); git(p, 'reset', '-q', '--hard', b.made); mkdirSync(join(p, '.cairvio'), { recursive: true });
  put(p, '.cairvio/glue.json', b.was['.cairvio/glue.json']!.replaceAll('\n', '\r\n')); put(p, 'cairvio.json', 'mine now');
  await repair(p);
  expect(git(p, 'status', '--porcelain')).toBe('?? cairvio.json\n');
  expect(existsSync(b.kept)).toBe(false);
}, 60_000);

test('a folder that lost its own git never unlinks the project around it', async () => {
  const outer = await project(), inner = join(outer, 'inner'), was = git(outer, 'rev-parse', 'HEAD');
  cpSync(await project(), inner, { recursive: true }); rmSync(join(inner, '.git'), { recursive: true });
  await expect(unlink(cairvio, inner)).rejects.toThrow('no git of its own');
  // damaged is the same as gone
  mkdirSync(join(inner, '.git'));
  await expect(unlink(cairvio, inner)).rejects.toThrow('no git of its own');
  rmSync(join(inner, 'cairvio.json')); await unlink(cairvio, inner);
  expect(git(outer, 'rev-parse', 'HEAD')).toBe(was);
  expect(existsSync(join(outer, 'cairvio.json'))).toBe(true);
}, 60_000);

test('it waits for newer work from online, and clears the folder apart of a try that was cut off', async () => {
  const p = await project(), online = join(mkdtempSync(join(tmpdir(), 'cairvio-online-')), 'o.git');
  git(p, 'init', '-q', '--bare', online); git(p, 'remote', 'add', 'origin', online); git(p, 'commit', '-q', '--allow-empty', '-m', 'newer'); git(p, 'push', '-qu', 'origin', 'main'); git(p, 'reset', '-q', '--hard', 'HEAD~1');
  await expect(unlink(cairvio, p)).rejects.toThrow('newer work online');
  git(p, 'pull', '-q'); git(p, 'worktree', 'add', '-q', '--detach', join(mkdtempSync(join(tmpdir(), 'cairvio-unlink-')), 'work'));
  await unlink(cairvio, p);
  expect(git(p, 'worktree', 'list').trim().split('\n')).toHaveLength(1);
  expect(git(p, 'rev-list', '--count', 'origin/main..HEAD').trim()).toBe('1');
}, 60_000);
