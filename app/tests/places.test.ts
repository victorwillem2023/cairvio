import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { placeOf, servicesOf, setPlace, setWork, type Ask } from '../src/engine/places';
import { complete, placeFrom, START } from '../src/shared/places';

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const ask: Ask = (cwd, args) => new Promise((done, fail) => execFile('node', [join(__dirname, '../../bin/cairvio.mjs'), ...args], { cwd }, (e, out, err) => (e ? fail(Object.assign(e, { stderr: err })) : done(out))));
beforeAll(() => { for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v; });

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-places-'));
  const version = readFileSync(join(__dirname, '../../VERSION'), 'utf8').trim();
  git(dir, 'init', '-q', '-b', 'main');
  writeFileSync(join(dir, 'cairvio.json'), `${JSON.stringify({ schemaVersion: 1, version }, null, 2)}\n`);
  git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'Start');
  return dir;
}

test('a project gets an address, says so again, and goes back to this computer', async () => {
  const dir = project();
  expect(await placeOf(ask, dir)).toEqual({ code: { value: 'here', name: 'this computer' }, cards: 'cairvio', work: { by: 'main', approval: false } });
  await setPlace(ask, dir, { address: ' https://github.com/me/dinners ', cards: 'cairvio' });
  expect(git(dir, 'remote', 'get-url', 'origin')).toBe('https://github.com/me/dinners');
  // the repo is named in its settings, and nothing is left open
  expect(git(dir, 'status', '--porcelain')).toBe('');
  expect(git(dir, 'log', '-1', '--format=%s')).toBe('Say where the code goes');
  expect(await placeOf(ask, dir)).toEqual({ code: { value: 'github', name: 'GitHub', address: 'https://github.com/me/dinners' }, cards: 'cairvio', work: { by: 'main', approval: false } });
  await setPlace(ask, dir, { address: 'git@git.example.com:me/dinners.git', cards: 'cairvio' });
  expect((await placeOf(ask, dir)).code).toMatchObject({ value: 'other', name: 'git.example.com' });
  await setPlace(ask, dir, { cards: 'cairvio' });
  expect(git(dir, 'remote')).toBe('');
  expect(JSON.parse(readFileSync(join(dir, 'cairvio.json'), 'utf8'))).not.toHaveProperty('repo');
}, 60_000);

test('finished work goes through a pull request when that is chosen, and back', async () => {
  const dir = project();
  await expect(setWork(ask, dir, { by: 'pr', approval: false })).rejects.toThrow(/GitHub/);
  await setPlace(ask, dir, { address: 'https://github.com/me/dinners', cards: 'cairvio' });
  await setWork(ask, dir, { by: 'pr', approval: true });
  expect((await placeOf(ask, dir)).work).toEqual({ by: 'pr', approval: true });
  await setWork(ask, dir, { by: 'main', approval: false });
  expect((await placeOf(ask, dir)).work).toEqual({ by: 'main', approval: false });
  expect(git(dir, 'status', '--porcelain')).toBe('');
}, 60_000);

test('a wrong address or loose settings change nothing', async () => {
  const dir = project();
  await expect(setPlace(ask, dir, { address: 'my dinners & calc', cards: 'cairvio' })).rejects.toThrow('not an address');
  await expect(setPlace(ask, dir, { address: '--here', cards: 'cairvio' })).rejects.toThrow('not an address');
  writeFileSync(join(dir, 'cairvio.json'), '{ "schemaVersion": 1 }\n');
  await expect(setPlace(ask, dir, { address: 'https://gitlab.com/me/x', cards: 'cairvio' })).rejects.toThrow('aren’t committed');
  expect(git(dir, 'remote')).toBe('');
}, 60_000);

test('when the commit is refused, everything is as it was and it can be tried again', async () => {
  const dir = project();
  const server = join(dir, '..', `server-${Date.now()}.git`);
  execFileSync('git', ['init', '-q', '--bare', server]);
  git(dir, 'remote', 'add', 'origin', server); git(dir, 'push', '-q', '-u', 'origin', 'main');
  const now = () => [git(dir, 'remote', 'get-url', 'origin'), git(dir, 'branch', '-avv'), git(dir, 'status', '--porcelain'), readFileSync(join(dir, 'cairvio.json'), 'utf8')], before = now();
  const choice = (await placeOf(ask, dir)).cards;
  writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  await expect(setPlace(ask, dir, { address: 'https://github.com/me/x', cards: 'cairvio' })).rejects.toThrow();
  expect(now()).toEqual(before);
  expect((await placeOf(ask, dir)).cards).toBe(choice);
  rmSync(server, { recursive: true, force: true });
}, 60_000);

test('the services come from their own files, and an address is needed for one', async () => {
  const all = await servicesOf(ask, tmpdir());
  expect(all.map((s) => s.name)).toEqual(expect.arrayContaining(['GitHub', 'GitLab', 'Bitbucket', 'Azure DevOps']));
  for (const s of all) expect(s.newPage).toMatch(/^https:\/\//);
  expect(complete(START)).toBe(true);
  expect(complete({ at: 'gitlab', address: ' ', cards: 'cairvio' })).toBe(false);
  expect(placeFrom({ at: 'here', address: 'left', cards: 'cairvio' })).toEqual({ cards: 'cairvio' });
});
