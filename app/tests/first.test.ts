import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { git, topicAt } from '../src/engine/changes';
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

const mkdirIn = (dir: string, name: string) => { const to = join(dir, name); mkdirSync(to); writeFileSync(join(to, 'a.txt'), 'a'); return to; };
describe('a project without a first commit', () => {
  it('says so in plain words, and opens once it is there', async () => {
    const dir = game();
    await expect(makeFolder(dir, 'aaaa0000')).rejects.toThrow(NO_COMMIT);
    expect(await lookAtFirst(dir)).toEqual({ files: 4, left: ['.env', 'release.keystore'], apart: [], keys: [] });
    await makeFirst(dir);
    expect(await inIt(dir)).toEqual(GOES);
    expect(existsSync(join((await makeFolder(dir, 'aaaa0000')).folder, 'main.js'))).toBe(true);
  });
  it('knows the folder of a session by the name that has one', async () => {
    const dir = game();
    await makeFirst(dir);
    const { topic } = await makeFolder(dir, 'aaaa0000');
    expect(await topicAt(dir, [topic, 'build', 'main'])).toBe(topic);
    expect(await topicAt(dir, ['build'])).toBeUndefined();
  });
  it('starts git where it was never started', async () => {
    const dir = game(false);
    expect(await lookAtFirst(dir)).toEqual({ files: 4, left: ['.env', 'release.keystore'], apart: [], keys: [] });
    expect(existsSync(join(dir, '.git'))).toBe(false);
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
  it('gives an empty folder a first commit, so that a copy can be made of it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    await makeFirst(dir);
    expect([await lookAtFirst(dir), (await git(dir, ['ls-files'])).trim()]).toEqual([null, '']);
    run(dir, 'worktree', 'add', '-q', join(dir, 'copy'));
  });
  it('makes no project of a folder that only holds other projects', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    await makeFirst(mkdirIn(dir, 'one')); await makeFirst(mkdirIn(dir, 'two'));
    await expect(makeFirst(dir)).rejects.toThrow(/only holds other projects/);
    expect(existsSync(join(dir, '.git'))).toBe(false);
  });
  it('leaves a private file out, also when it is the only one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    writeFileSync(join(dir, '.env'), 'NAME=x');
    await makeFirst(dir);
    expect([(await git(dir, ['ls-files'])).trim(), (await git(dir, ['status', '--porcelain'])).trim()]).toEqual(['', '?? .env']);
  });
  it('keeps every private file out, also one that stood ready already', async () => {
    const dir = game(), held = ['.npmrc', 'A.PEM', 'prod.env', '.envrc', '.netrc', '.aws/credentials', 'id_ecdsa', 'service-account.json', 'my.secrets.json', 'settings.json', 'prod.env.local', '.docker/config.json', 'told.txt'];
    mkdirSync(join(dir, '.docker'));
    mkdirSync(join(dir, '.aws'));
    for (const f of held) writeFileSync(join(dir, f), 'x');
    const key = `ghp_${'a1'.repeat(12)}`;
    writeFileSync(join(dir, '.npmrc'), `//registry.npmjs.org/:_authToken=${key}\n`);
    writeFileSync(join(dir, 'told.txt'), Buffer.from(`\ufefftoken = "${key}"`, 'utf16le'));
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ token: key }));
    writeFileSync(join(dir, 'api.js'), `const key = '${key}';`);
    writeFileSync(join(dir, 'secrets.js'), 'export const read = 1;');
    writeFileSync(join(dir, 'prod.env.js'), 'export default {};');
    writeFileSync(join(dir, 'later.txt'), 'x');
    run(dir, 'add', '-A', '-f', '--', ...held, '.env', 'later.txt');
    // a file they ignored after it stood ready
    writeFileSync(join(dir, '.gitignore'), 'made/\nlater.txt\n');
    const look = await lookAtFirst(dir);
    expect([look?.left.sort(), look?.keys]).toEqual([[...held, '.env', 'later.txt', 'release.keystore'].sort(), ['api.js']]);
    await makeFirst(dir);
    expect(await inIt(dir)).toEqual([...GOES, 'api.js', 'prod.env.js', 'secrets.js'].sort());
    expect(existsSync(join(dir, '.env')) && existsSync(join(dir, 'later.txt'))).toBe(true);
  });
  it('leaves a folder with a history of its own out, and says so', async () => {
    const dir = game();
    mkdirSync(join(dir, 'server')); writeFileSync(join(dir, 'server', 'b.js'), 'x'); run(join(dir, 'server'), 'init', '-q');
    expect((await lookAtFirst(dir))?.apart).toEqual(['server']);
    // also when it stood ready as a link to that history
    run(join(dir, 'server'), 'add', '-A'); run(join(dir, 'server'), 'commit', '-qm', 'x'); run(dir, 'add', 'server');
    expect((await lookAtFirst(dir))?.apart).toEqual(['server']);
    await makeFirst(dir);
    expect(await inIt(dir)).toEqual(GOES);
  });
  it('commits nothing from a folder inside a project', async () => {
    const dir = game();
    run(dir, 'add', '-A');
    await expect(makeFirst(join(dir, 'made'))).rejects.toThrow(/Open the top folder/);
    await expect(makeFolder(join(dir, 'made'), 'aaaa0000')).rejects.toThrow(/Open the top folder/);
    expect(await lookAtFirst(dir)).not.toBeNull();
  });
});
