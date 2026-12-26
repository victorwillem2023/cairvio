// Getting a game ready for itch.io (templates/plugins/steam/skills/itch). No account is used, and nothing is sent.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import test from 'node:test';
import { commands, named, page, web } from '../templates/plugins/steam/skills/itch/itch.mjs';

const script = join(import.meta.dirname, '../templates/plugins/steam/skills/itch/itch.mjs'), run = (...a) => spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' });
const put = (root, files) => { for (const [f, what] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), what); } };
function project(t, files = {}) { const root = mkdtempSync(join(tmpdir(), 'cairvio itch ')); t.after(() => rmSync(root, { recursive: true, force: true })); put(root, files); return root; }
const png = (w, h) => { const b = Buffer.alloc(40); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[25] = 2; return b; };

test('names what would stop a game in the browser', t => {
  const good = project(t, { 'index.html': '<link href="style.css?v=2"><script src="./game.js"></script><a href="https://x.org">x</a><img src="data:image/png;base64,AA">', 'style.css': 'a{background:url("img/Boat.png")}', 'game.js': '', 'img/Boat.png': '' });
  assert.deepEqual(web(good), { out: [], notes: [] });
  assert.deepEqual(web(`${good}${sep}`), { out: [], notes: [] });
  put(good, { 'index.html': '<script src="/game.js"></script><img src="img/boat.png"><img src="http://x.org/a.png"><script>const GODOT_THREADS_ENABLED = true;</script>' });
  const { out, notes } = web(good);
  assert.deepEqual([out.length, notes.length], [3, 1], out.join('\n'));
  assert.match(out.join('\n'), /leave out the first \/[^]*the file is called img\/Boat\.png[^]*only gets things over https/);
  const big = project(t, { 'a.pck': '' });
  truncateSync(join(big, 'a.pck'), 600e6);
  for (let i = 0; i < 1000; i++) writeFileSync(join(big, `${i}`), '');
  assert.deepEqual(web(big).out.map(l => l.split(' ').slice(0, 4).join(' ')), ['There is no index.html', 'It has 1001 files,', 'It is 600 MB,', 'a.pck is 600 MB,']);
});

test('looks at the names and the page', t => {
  assert.deepEqual(named({ game: 'ana/boat', builds: [{ channel: 'windows' }, { channel: 'web' }, { channel: 'linux-demo' }] }), []);
  assert.equal(named({ game: 'Ana/Boat', builds: [{ channel: 'Windows' }, { channel: 'demo' }, { channel: 'demo' }] }).length, 5);
  const root = project(t, { 'cover.png': png(630, 500), 'screenshots/1.png': png(9, 9), 'screenshots/2.png': png(9, 9), 'screenshots/3.png': png(9, 9), 'short.txt': 'a', 'about.txt': 'b', 'ai.txt': 'None.' });
  assert.deepEqual(page(root), []);
  assert.deepEqual(page(`${root}${sep}`), []);
  put(root, { 'cover.png': png(500, 500), 'ai.txt': ' ' });
  assert.deepEqual(page(root).map(l => l.split(' ')[0]), ['cover.png', 'ai.txt']);
  assert.equal(page(join(root, 'none')).length, 5);
});

test('gives a command to try before the one to upload, and only when the game is right', t => {
  const root = project(t);
  assert.equal(run('start', root).status, 0);
  assert.match(run('push', root).stderr, /First repair this:[^]*isn't in dist\/windows yet/);
  put(root, { 'itch/itch.json': JSON.stringify({ game: '', builds: [{ channel: 'windows', folder: 'dist/windows', start: 'Game.exe' }] }), 'dist/windows/Game.exe': 'MZ rest' });
  assert.match(run('push', root).stderr, /name of the game is still missing/);
  put(root, { 'itch/itch.json': JSON.stringify({ game: 'ana/boat', builds: [{ channel: 'windows', folder: 'dist/windows', start: 'Game.exe' }] }) });
  const said = run('push', root).stdout;
  assert.ok(said.indexOf('--dry-run') > 0 && said.indexOf('--dry-run') < said.indexOf('--userversion'));
  assert.equal(run('check', root).status, 1);
  put(root, { 'dist/windows/.env': 'A=1' });
  assert.match(run('push', root).stderr, /\.env can hold a password/);
  put(root, { 'itch/itch.json': JSON.stringify({ game: 'ana/boat', builds: [{ channel: 'windows', folder: '.', start: 'Game.exe' }] }) });
  assert.match(run('push', root).stderr, /is the project itself/);
  assert.throws(() => commands({ game: 'a/b', builds: [{ channel: 'web', folder: 'x"; rm' }] }, { root, version: '1' }), /can't go into a command/);
});
