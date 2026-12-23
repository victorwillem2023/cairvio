import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { linkedRepos, needsOf, newer } from '../src/engine/linked';
import { wholeOf } from '../src/engine/shape';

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
