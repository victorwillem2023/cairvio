// Parts a studio shares through a folder: two computers, one folder, and nobody's work written over.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { keepPart, newsFor, shelfOf, takePart } from '../src/parts.mjs';
import { sharePart } from '../src/parts-share.mjs';
import { followStudio, setStudio, studioOf } from '../src/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'cairvio studio '));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const fresh = () => { const d = join(root, String(n++)); mkdirSync(d); return d; };
const lay = (dir, files) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), typeof t === 'string' ? t : JSON.stringify(t)); } return dir; };
const part = (text, more = {}) => lay(fresh(), { 'part.json': { name: 'menu', title: 'Menu', description: 'Choose one thing.', version: '1.0.0', license: 'MIT', files: ['Menu.tsx'], ...more }, 'Menu.tsx': text });
const text = (home, name = 'menu') => readFileSync(join(shelfOf(home).find((p) => p.name === name).folder, 'Menu.tsx'), 'utf8');
const team = async () => { const folder = fresh(), [sam, kim] = [fresh(), fresh()]; await setStudio(sam, folder); await setStudio(kim, folder); return { folder, sam, kim }; };

test('what one shares the other can use, and a newer one comes in as a newer one', async () => {
  const { folder, sam, kim } = await team(), game = fresh();
  keepPart(sam, part('one\n'));
  assert.deepEqual((await sharePart(sam, 'menu')).shared, [{ name: 'menu', version: '1.0.0' }]);
  assert.deepEqual((await sharePart(sam, 'menu')).shared, [], 'it is there already');
  assert.deepEqual(shelfOf(kim), []);
  assert.equal(await followStudio(kim), true);
  assert.deepEqual(shelfOf(kim).map((p) => [p.name, p.studio, p.mine]), [['menu', true, undefined]]);
  takePart(kim, game, 'menu');
  keepPart(sam, part('two\n'));
  await sharePart(sam, 'menu');
  await followStudio(kim);
  assert.deepEqual(newsFor(kim, game).map((p) => [p.has, p.version]), [['1.0.0', '1.1.0']]);
  assert.equal(readdirSync(join(folder, '.before')).length, 1, 'the old one is kept aside');
  rmSync(join(folder, 'menu'), { recursive: true });
  await followStudio(kim);
  assert.deepEqual(shelfOf(kim), [], 'what the studio took away is gone here too');
});

test('two people who both changed a part never write over each other', async () => {
  const { sam, kim } = await team();
  keepPart(sam, part('sam\n')); keepPart(kim, part('kim\n'));
  await sharePart(sam, 'menu');
  await assert.rejects(sharePart(kim, 'menu'), /Your studio has another "menu", version 1\.0\.0, and yours is 1\.0\.0\. Nothing was written over/);
  assert.equal(text(kim), 'kim\n', 'with the same version one keeps their own');
  assert.equal(keepPart(kim, part('both\n')).version, '1.1.0');
  await sharePart(kim, 'menu');
  await followStudio(sam);
  assert.equal(text(sam), 'both\n', 'of two the newest counts');
  assert.equal(keepPart(sam, part('next\n')).version, '1.2.0', 'and the next one follows on theirs');
});

test('it brings along the parts it needs, and says when one is missing', async () => {
  const { folder, sam } = await team();
  keepPart(sam, part('x\n', { registryDependencies: ['float'] }));
  await assert.rejects(sharePart(sam, 'menu'), /needs the part "float"/);
  assert.equal(existsSync(join(folder, 'menu')), false);
  keepPart(sam, part('y\n', { name: 'float' }));
  assert.deepEqual((await sharePart(sam, 'menu')).shared.map((p) => p.name), ['float', 'menu']);
  await assert.rejects(sharePart(sam, 'gone'), /not one of your own/);
});

test('a drive that is away takes nothing away, also when it looks like an empty folder', async () => {
  const { folder, sam, kim } = await team();
  keepPart(sam, part('one\n'));
  await sharePart(sam, 'menu'); await followStudio(kim);
  renameSync(folder, `${folder} away`);
  assert.equal(await followStudio(kim), false);
  mkdirSync(folder);
  assert.equal(await followStudio(kim), false);
  assert.equal(text(kim), 'one\n');
  await assert.rejects(sharePart(sam, 'menu'), /can't be reached now/);
  await setStudio(kim, null);
  assert.deepEqual([studioOf(kim), shelfOf(kim)], [null, []]);
});

test('what is not safe in the folder is not offered, and nothing outside it is read', async () => {
  const { folder, kim } = await team(), secret = join(fresh(), 'key.txt');
  writeFileSync(secret, 'secret');
  const bad = (name, files, more = {}) => lay(join(folder, name), { 'part.json': { name, title: 'T', description: 'D', version: '1.0.0', license: 'MIT', files, ...more } });
  bad('up', ['../../key.txt']); bad('orders', ['CLAUDE.md']); lay(join(folder, 'orders'), { 'CLAUDE.md': 'x' });
  lay(join(folder, 'half'), { 'part.json': '{' });
  bad('link', ['key.txt']);
  try { symlinkSync(secret, join(folder, 'link', 'key.txt')); } catch { /* Windows can refuse a link */ }
  assert.equal(await followStudio(kim), true);
  assert.deepEqual(shelfOf(kim), []);
  assert.equal(existsSync(join(kim, 'studio/parts/link/key.txt')), false);
  const full = lay(fresh(), { 'game.exe': 'x' });
  await assert.rejects(setStudio(kim, full), /holds other things/);
  await assert.rejects(setStudio(kim, join(full, 'gone')), /There is no folder/);
});

test('the commands: an agent can look and take, and only the owner shares', () => {
  const home = fresh(), folder = fresh(), here = fresh();
  keepPart(home, part('one\n'));
  const run = (env, ...args) => spawnSync(process.execPath, [join(import.meta.dirname, '../bin/cairvio.mjs'), 'parts', ...args], { cwd: here, encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: home, USERPROFILE: home, CAIRVIO_HOME: home, ...env } });
  assert.notEqual(run({ CAIRVIO_AGENT: '1' }, 'studio', folder).status, 0);
  assert.match(run({}, 'studio', folder).stdout, /: 0 parts\./);
  assert.match(run({ CAIRVIO_AGENT: '1' }, 'share', 'menu').stderr, /owner's to say/);
  assert.match(run({}, 'share', 'menu').stdout, /Your studio has it now: menu 1\.0\.0\./);
  assert.match(run({ CAIRVIO_AGENT: '1' }, 'studio').stdout, /: 1 part\./);
  assert.match(run({}, 'studio', '--off').stdout, /The folder itself stays/);
  assert.ok(existsSync(join(folder, 'menu/part.json')));
});
