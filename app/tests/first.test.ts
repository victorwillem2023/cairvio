import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { git } from '../src/engine/changes';
import { lookAtFirst, makeFirst } from '../src/engine/first';
import { makeFolder } from '../src/engine/workshop';
import { NO_COMMIT } from '../src/shared/first';

vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => { for (const who of ['AUTHOR', 'COMMITTER']) { vi.stubEnv(`GIT_${who}_NAME`, 't'); vi.stubEnv(`GIT_${who}_EMAIL`, 't@example.invalid'); } });
const run = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'ignore' });
function game(started = true) {
  const dir = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'game');
  mkdirSync(join(dir, 'node_modules', 'one'), { recursive: true }); mkdirSync(join(dir, 'made'));
  for (const f of ['node_modules/one/index.js', 'made/big.bin', 'main.js', 'a name with é.txt', '.env', '.env.example', 'release.keystore']) writeFileSync(join(dir, f), 'x');
  writeFileSync(join(dir, '.gitignore'), 'made/\n');
  if (started) run(dir, 'init', '-q', '-b', 'main');
  return dir;
}
const inIt = async (dir: string) => (await git(dir, ['ls-tree', '-r', '--name-only', 'HEAD'])).trim().split('\n').sort();
const GOES = ['.env.example', '.gitignore', 'a name with é.txt', 'main.js'].sort();

describe('a project without a first commit', () => {
  it('says so in plain words, and opens once it is there', async () => {
    const dir = game();
    await expect(makeFolder(dir, 'aaaa0000')).rejects.toThrow(NO_COMMIT);
    expect(await lookAtFirst(dir)).toEqual({ files: 4, left: ['.env', 'release.keystore'] });
    await makeFirst(dir);
    expect(await inIt(dir)).toEqual(GOES);
    expect(existsSync(join((await makeFolder(dir, 'aaaa0000')).folder, 'main.js'))).toBe(true);
  });
  it('starts git where it was never started', async () => {
    const dir = game(false);
    expect(await lookAtFirst(dir)).toEqual({ files: 0, left: [] });
    await makeFirst(dir);
    expect(await inIt(dir)).toEqual(GOES);
  });
  it('leaves a project that has commits alone, also on a branch without any', async () => {
    const dir = game();
    await makeFirst(dir);
    const at = await git(dir, ['rev-parse', 'HEAD']);
    writeFileSync(join(dir, 'later.js'), 'y');
    await makeFirst(dir);
    expect([await lookAtFirst(dir), await git(dir, ['rev-parse', 'HEAD'])]).toEqual([null, at]);
    run(dir, 'checkout', '-q', '--orphan', 'bare');
    await expect(makeFirst(dir)).rejects.toThrow(/branch without commits/);
  });
  it('makes nothing of an empty folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    run(dir, 'init', '-q');
    await expect(makeFirst(dir)).rejects.toThrow(/nothing in this folder/);
  });
});
