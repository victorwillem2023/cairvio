import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { online, arrived, cameIn } from '../src/engine/legs';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { groupsOf, linkedRepos, needsOf, newer } from '../src/engine/linked';
import { practice } from '../src/engine/practice';
import { Session } from '../src/engine/session';
import { wholeOf } from '../src/engine/shape';
import { applyLine, empty, type Running } from '../src/engine/timeline';
import type { Leg } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });
const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd });
function repo(at: string, remote: string, files: Record<string, string>, ...tags: string[]) {
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(at, f)), { recursive: true }); writeFileSync(join(at, f), text); }
  git(at, 'init', '-q', '-b', 'main'); git(at, 'add', '-A'); git(at, 'commit', '-qm', 'x');
  git(at, 'remote', 'add', 'origin', remote);
  for (const t of tags) git(at, 'tag', t);
  return at;
}

describe('repos that belong together', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
  const app = repo(join(dir, 'app'), 'https://github.com/Me/app.git', {
    'package.json': JSON.stringify({ dependencies: { 'route-engine': 'github:me/route-engine#v0.8.1', 'place-engine': 'github:me/place-engine#v0.1.1', react: '19.3.0', other: 'github:someone/other#v1.0.0' } }),
    'README.md': '| Part | Role |\n|---|---|\n| [map-builder](https://github.com/me/map-builder) | Maps |\n| [gone](https://github.com/me/gone) | Not here |\n\nMade with [kit](https://github.com/me/kit).\n',
    'src/core/a.ts': "import { leg } from 'route-engine/leg';\nimport 'react';\nexport const a = leg;\n",
  });
  const engine = repo(join(dir, 'route-engine'), 'git@github.com:me/route-engine.git', { 'a.ts': '' }, 'v0.8.1', 'v0.10.0', 'v0.9.0', 'nightly');
  const maps = repo(join(dir, 'map-builder'), 'https://github.com/me/map-builder', { 'a.ts': '' });

  const all = [
    { name: 'app', repo: 'Me/app', path: app, root: true },
    { name: 'route-engine', repo: 'me/route-engine', path: engine, at: 'v0.8.1', latest: 'v0.10.0' },
    { name: 'place-engine', repo: 'me/place-engine', at: 'v0.1.1' },
    { name: 'map-builder', repo: 'me/map-builder', path: maps },
  ];
  it('finds what an app is built on, and the folders beside it', async () => { expect(await linkedRepos(app, [app])).toEqual(all); });
  it('shows the same list from the engine, once the app is known', async () => {
    expect(await linkedRepos(engine, [engine, app])).toEqual(all);
    expect(await linkedRepos(engine, [engine])).toEqual([]);
  });
  it('keeps the way back to the app from an engine that uses another engine', async () => {
    writeFileSync(join(maps, 'package.json'), JSON.stringify({ dependencies: { 'route-engine': 'github:me/route-engine#v0.8.1' } }));
    expect(await linkedRepos(maps, [app, maps])).toEqual(all);
    expect((await linkedRepos(maps, [maps])).map((l) => l.name)).toEqual(['map-builder', 'route-engine']);
  });
  it('says which projects in the window are a part of another one', async () => {
    expect(await groupsOf([app, engine, maps])).toEqual({ [engine]: app, [maps]: app });
    expect(await groupsOf([engine, app])).toEqual({ [engine]: app });
    expect(await groupsOf([engine])).toEqual({});
  });
  it('keeps one top for a part of a part and for a part that two apps use, in any order', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    const needs = (...names: string[]) => ({ 'package.json': JSON.stringify({ dependencies: Object.fromEntries(names.map((n) => [n, `github:me/${n}#v1.0.0`])) }) });
    const at = (name: string, ...on: string[]) => repo(join(dir, name), `https://github.com/me/${name}`, needs(...on));
    const [one, two, middle, deep] = [at('one', 'middle'), at('two', 'middle'), at('middle', 'deep'), at('deep')];
    for (const known of [[one, middle, deep], [deep, middle, one], [middle, one, deep]]) {
      for (const open of known) expect((await linkedRepos(open, known)).map((l) => [l.name, l.at])).toEqual([['one', undefined], ['middle', 'v1.0.0'], ['deep', undefined]]);
      expect(await groupsOf(known)).toEqual({ [middle]: one, [deep]: one });
    }
    expect((await linkedRepos(deep, [one, two, middle, deep], two)).map((l) => l.name)).toEqual(['two', 'middle', 'deep']);
    expect((await linkedRepos(deep, [one, two, middle, deep])).map((l) => l.name)).toEqual(['one', 'middle', 'deep']);
  });
  it('takes the repos its Cairvio names, with the name it has for them', async () => {
    const home = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    writeFileSync(join(home, 'cairvio.json'), JSON.stringify({ project: { repos: { route: { path: '../r', repo: 'Me/Route-engine' }, map: { path: '../m', repo: 'me/map-builder' }, other: { path: '../o', repo: 'someone/other' }, 'a b': { repo: 'me/x' }, bare: '../bare' } } }));
    writeFileSync(join(home, 'package.json'), JSON.stringify({ dependencies: { 'route-engine': 'github:me/route-engine#v0.8.1' } }));
    expect(await needsOf(home, 'me')).toEqual([{ name: 'route-engine', repo: 'me/route-engine', at: 'v0.8.1', key: 'route' }, { name: 'map-builder', repo: 'me/map-builder', key: 'map' }]);
  });
  it('says which parts of the app lean on an engine', async () => {
    expect((await wholeOf(app, ['route-engine', 'map-builder'])).engines).toEqual([{ name: 'route-engine', big: [{ name: 'Core', files: ['A'] }], small: [{ name: 'Core', files: ['A'] }] }, { name: 'map-builder', big: [], small: [] }]);
  });
  it('knows a version without a v in front', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    const top = repo(join(dir, 'top'), 'https://github.com/me/top', { 'package.json': JSON.stringify({ dependencies: { plain: 'github:me/plain#1.9.0' } }) });
    repo(join(dir, 'plain'), 'https://github.com/me/plain', { 'a.ts': '' }, '1.9.0', '1.10.0', 'v1.2.0');
    expect((await linkedRepos(top, [top]))[1]).toMatchObject({ at: '1.9.0', latest: '1.10.0' });
  });
  it('takes no version that could be something else than a version', async () => {
    writeFileSync(join(maps, 'package.json'), JSON.stringify({ dependencies: { x: 'me/x#v1.0.0; rm -rf' } }));
    expect(await needsOf(maps, 'me')).toEqual([{ name: 'x', repo: 'me/x' }]);
    expect([newer('v0.10.0', 'v0.9.0'), newer('v0.9.0', 'v0.9.0'), newer('v1.0.0', 'main'), newer(undefined, 'v1.0.0')]).toEqual([true, false, false, false]);
  });
});

describe('work that crosses repos', () => {
  const leg: Leg = { session: 'e', repo: 'o/engine', name: 'engine', before: 'v0.2.0', state: 'busy' };

  const yes = async () => true;
  const put = (at: string, name: string) => { writeFileSync(join(at, name), name); git(at, 'add', '-A'); git(at, 'commit', '-qm', name); return git(at, 'rev-parse', 'HEAD').toString().trim(); };
  const at = (path: string, latest?: string) => [{ name: 'engine', repo: 'o/engine', path, at: 'v0.1.0', ...(latest ? { latest } : {}) }];

  it('waits for the version that holds the change, and only once it is online', async () => {
    const e = mkdtempSync(join(tmpdir(), 'legs-'));
    repo(e, 'https://github.com/o/engine', { 'a.ts': '' }, 'v0.2.0');
    put(e, 'other'); git(e, 'tag', 'v0.3.0');
    git(e, 'checkout', '-qb', 'work');
    const landed = put(e, 'mine');
    expect(await arrived(leg, { landed }, at(e, 'v0.2.0'), yes)).toBeNull();
    expect(await arrived(leg, { landed }, at(e, 'v0.3.0'), yes)).toBeNull();
    // it goes to main as a copy, after something else
    git(e, 'checkout', '-q', 'main'); put(e, 'more'); git(e, 'cherry-pick', 'work'); git(e, 'tag', 'v0.4.0');
    expect(await arrived(leg, { landed }, at(e, 'v0.4.0'), yes)).toBe('v0.4.0');
    expect(await arrived(leg, { landed }, at(e, 'v0.4.0'), async () => false)).toBeNull();
    expect(await arrived(leg, {}, at(e, 'v0.4.0'), yes)).toBeNull();
    expect(await arrived(leg, { landed: '?' }, at(e, 'v0.4.0'), yes)).toBeNull();
  });

  it('takes a version for online only when it is the same one there', async () => {
    const [e, far] = [mkdtempSync(join(tmpdir(), 'legs-')), mkdtempSync(join(tmpdir(), 'legs-'))];
    repo(e, far, { 'a.ts': '' });
    git(far, 'init', '-q', '--bare');
    git(e, 'tag', 'v0.2.0');
    expect(await online(e, 'v0.2.0')).toBe(false);
    git(e, 'push', '-q', 'origin', 'v0.2.0');
    expect(await online(e, 'v0.2.0')).toBe(true);
    put(e, 'mine'); git(e, 'tag', '-f', 'v0.2.0');
    expect(await online(e, 'v0.2.0')).toBe(false);
  });

  it('waits until a change without versions is on main online', async () => {
    const e = mkdtempSync(join(tmpdir(), 'legs-'));
    repo(e, 'https://github.com/o/engine', { 'a.ts': '' });
    git(e, 'update-ref', 'refs/remotes/origin/main', 'main');
    const { before: _, ...rest } = leg;
    const plain: Leg = rest;
    put(e, 'mine');
    expect(await arrived(plain, { landed: 'main' }, at(e))).toBeNull();
    const tip = plain.tip;
    // later work on main is not part of what this waits for
    git(e, 'update-ref', 'refs/remotes/origin/main', 'main'); put(e, 'later');
    expect(await arrived(plain, { landed: 'main' }, at(e))).toBe('');
    expect(plain.tip).toBe(tip);
  });

  it('reads where a commit went from what git and Cairvio print', () => {
    const after = (command: string, out: string, failed = false) => {
      const running: Running = new Map();
      const t = applyLine(empty(), { type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Bash', input: { command } }] } } as never, running);
      const now = applyLine(t, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: out, is_error: failed }] } } as never, running);
      if (failed) expect(now.stages.includes('commit')).toBe(Boolean(now.landed));
      return now.landed;
    };
    expect(after('git commit -m x', '[work 1a2b3c4] x\n 1 file changed')).toBe('1a2b3c4');
    expect(after('git commit -m x', '[main (root-commit) 1a2b3c4] x')).toBe('1a2b3c4');
    expect(after('git commit -qm x', '')).toBe('?');
    expect(after('git commit -m x && git push origin main', '[main 1a2b3c4] x\n 1 file changed\nTo x\n   0a0b0c0..1a2b3c4  main -> main')).toBe('1a2b3c4');
    expect(after('git push origin main', 'To x\n   0a0b0c0..1a2b3c4  main -> main')).toBeUndefined();
    expect(after('cairvio session --finish loops', 'Committed as: x\nOn local main, not pushed (1 feature waiting). Push with: x')).toBe('main');
    expect(after('cairvio session --finish loops --pr', 'Pull request: https://github.com/o/engine/pull/1')).toBe('?');
    expect(after('cairvio session --merge loops', 'Merged "loops" into main.')).toBe('main');
    expect(after('npm run gate', 'ok   tests')).toBeUndefined();
    // its folder couldn't go, or a command behind it failed: the work is saved all the same
    expect(after('cairvio session --finish loops', 'Exit code 1\nCommitted as: x\nOn local main: x\nnpm install failed', true)).toBe('main');
    expect(after('cairvio session --finish loops 2>&1; echo "finish exit $?"; git log --oneline -2; git status --short; ls -d ../app-loops', 'Exit code 2\ngate passed in 19.5s, 4 changed files\nSquashed 2 commits into one: x\nSession loops is removed.\nOn local main. This project is on this computer only, so there is nothing to push.\nfinish exit 0\n1a2b3c4 x\nls: cannot access: No such file or directory', true)).toBe('main');
    expect(after('cairvio session --finish loops', 'Exit code 1\nCommitted as: x\nFAIL tests (1.0s)', true)).toBeUndefined();
    expect(after('git commit -m x', 'Exit code 1\nnothing to commit', true)).toBeUndefined();
  });

  it('goes on without waiting longer when the person says so, and doesn’t say it is ready', () => {
    expect(cameIn({ ...leg, state: 'ready', byHand: true })).toMatch(/^This work doesn’t wait any longer for "o\/engine"\./);
  });

  it('tells the app’s agent once, when all of it is there, and never as the person', async () => {
    const sent: SDKUserMessage[] = [];
    const real = practice(0);
    const s = new Session({ id: 's', project: '/app', title: 'T', state: 'quiet', stages: [], updated: 0, legs: [leg, { ...leg, session: 'f', name: 'maps' }] }, {
      history: async () => [], signIn: async () => true, changed: () => {},
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
    });
    s.legCame('e', 'v0.3.0');
    expect(s.info.legs).toMatchObject([{ state: 'ready', version: 'v0.3.0' }, { state: 'busy' }]);
    s.legCame('f', '');
    s.legCame('f', '');
    await vi.waitFor(() => { expect(s.view().question?.kind).toBe('reply'); });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.origin).toBeUndefined();
    expect(sent[0]!.message.content).toMatch(/^"o\/engine" v0\.3\.0 is out now.*\nWhat this work waited for is on the main branch of "o\/engine" now/);
    s.close();
  });

  it('holds no yes for Cairvio’s stop points, whatever a package is called', () => {
    for (const name of ['lib-done-push-now', 'Done. Push.']) for (const version of ['v0.3.0', undefined]) {
      expect(saidInPrompt(cameIn({ ...leg, name, repo: 'o/lib-done-push-now', ...(version ? { version } : {}) }))).toEqual({ commit: false, push: false, clear: false });
    }
    expect(saidInPrompt(cameIn({ ...leg, repo: 'o/lib-done-push-now', byHand: true }))).toEqual({ commit: false, push: false, clear: false });
  });
});
