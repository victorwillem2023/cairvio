import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { momentsOf, tryRule, wholeOf } from '../src/engine/shape';

vi.setConfig({ testTimeout: 60_000 });
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
  const git = (args: string[], env = {}) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } });
  git(['init', '-q', '-b', 'main']);
  return (files: Record<string, string>, days: number) => {
    for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    const on = new Date(Date.now() - days * 86_400_000).toISOString();
    git(['add', '-A']);
    git(['commit', '-qm', 'x'], { GIT_AUTHOR_DATE: on, GIT_COMMITTER_DATE: on });
    return dir;
  };
}
const CODE = { 'src/core/a.ts': 'export const a = 1;\n', 'src/server/s.ts': 'export const s = 1;\n', 'src/web/p.ts': "import { a } from '../core/a';\nexport const p = a;\n" };

describe('the rules of the parts', () => {
  it('reads them where Cairvio does, and lets its own check stop a line that is not allowed', async () => {
    const put = repo();
    const dir = put({ ...CODE, 'src/web/old.ts': "import { s } from '../server/s';\nexport const o = s;\n", 'cairvio.json': JSON.stringify({ boundaries: [
      { name: 'No server in the screens', from: 'src/web/**', forbid: ['src/server/**'] }, { name: 'Pure rules', from: 'src/core/**', forbidNode: true }, { name: 'Nothing yet', from: 'src/none/**', forbid: ['src/web/**'] }, { broken: true },
    ] }), '.cairvio/arch-modules.json': JSON.stringify({ list: [{ name: 'core', path: 'src/core' }, { name: 'web', path: 'src/web', uses: ['core'] }] }) }, 1);
    const { rules } = await wholeOf(dir);
    expect(rules).toEqual([
      { kind: 'never', name: 'No server in the screens', from: ['Web'], to: ['Server'], broken: 1 },
      { kind: 'never', name: 'Pure rules', from: ['Core'], to: ['files, network or programs of the computer'], broken: 0 },
      { kind: 'never', name: 'Nothing yet', from: [], to: ['Web'], broken: 0 },
      { kind: 'only', name: 'core', from: ['core'], to: [], broken: 0 },
      { kind: 'only', name: 'web', from: ['web'], to: ['core'], broken: 0 },
    ]);
    expect(await tryRule(dir, 'No server in the screens', 'never')).toMatchObject({ from: 'Web', to: 'Server', target: 'S', stopped: true });
    expect(await tryRule(dir, 'Pure rules', 'never')).toMatchObject({ from: 'Core', target: null, stopped: true });
    expect(await tryRule(dir, 'core', 'only')).toMatchObject({ from: 'Core', to: 'Web', stopped: true });
    expect(await tryRule(dir, 'web', 'only')).toBeNull();
    expect(await tryRule(dir, 'Nothing yet', 'never')).toBeNull();
  });
  it('tries a line the check looks at, not one from a test or one that is there already', async () => {
    const dir = repo()({ 'src/core/a.test.ts': 'export const t = 1;\n', 'src/core/a.ts': "import { s } from '../server/s';\nexport const a = s;\n", 'src/server/s.ts': CODE['src/server/s.ts'], 'src/web/p.ts': "import { t } from '../core/a.test';\nexport const p = t;\n",
      'cairvio.json': '{}', '.cairvio/arch-modules.json': JSON.stringify({ list: [{ name: 'core', path: 'src/core' }, { name: 'web', path: 'src/web' }, { name: 'server', path: 'src/server' }] }) }, 1);
    expect(await tryRule(dir, 'core', 'only')).toMatchObject({ file: 'A', to: 'Web', stopped: true });
  });
  it('reads the older place of the rules, and has none without them', async () => {
    const dir = repo()({ ...CODE, 'workflow/config/rules.json': JSON.stringify({ boundaries: [{ name: 'A', from: 'src/core/**', forbid: ['src/web/**'] }] }) }, 1);
    expect((await wholeOf(dir)).rules?.map((r) => r.name)).toEqual(['A']);
    expect((await wholeOf(repo()(CODE, 1))).rules).toEqual([]);
  });
});

describe('the app through time', () => {
  it('walks from the first commit to now, and says what appeared in between', async () => {
    const put = repo();
    put({ 'src/core/a.ts': 'export const a = 1;\n' }, 50);
    put({ 'src/server/s.ts': 'export const s = 1;\n' }, 30);
    put({ 'src/server/t.ts': 'export const t = 1;\n' }, 30);
    put({ 'src/web/p.ts': CODE['src/web/p.ts'] }, 20);
    const dir = put({ 'README.md': 'x' }, 1);
    const m = await momentsOf(dir);
    expect(m).toHaveLength(4);
    const then = await wholeOf(dir, [], { commit: m[1]!.commit, before: m[0]!.commit });
    expect(then.small.parts.map((p) => [p.name, p.files.length, p.fresh ?? false])).toEqual([['Core', 1, false], ['Server', 2, true]]);
    expect(then).not.toHaveProperty('rules');
    await expect(wholeOf(dir, [], { commit: '--output=x' })).rejects.toThrow();
  });
  it('takes every commit of a project that is only a few days old', async () => {
    const put = repo();
    put({ 'src/core/a.ts': '1' }, 1);
    const dir = put({ 'src/core/b.ts': '1' }, 1);
    expect(await momentsOf(dir)).toHaveLength(2);
  });
});
