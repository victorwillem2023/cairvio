// The scripts in the free tools (templates/plugins): notes to sound, and looking at a map of Tiled.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, draw, readLevel, readPng, writePng } from '../templates/plugins/levels/skills/levels/level.mjs';
import { notesOf, play, wav } from '../templates/plugins/music/skills/music/tune.mjs';

const kit = dirname(dirname(fileURLToPath(import.meta.url)));
const song = (more = {}, track = {}) => ({ bpm: 120, tracks: [{ sound: 'pluck', notes: 'A4:1 -:1 C5+E5:2', ...track }], ...more });

test('notes become sound of the right length and height', () => {
  const { notes, beats } = notesOf(song().tracks[0], 'track 1');
  assert.deepEqual([notes.length, beats, Math.round(notes[0].hz)], [3, 4, 440]);
  const { sound } = play(song({ loop: true }, { sound: 'square', notes: 'A4:4' }));
  assert.equal(sound.length, 2 * 44100);
  let turns = 0;
  for (let i = 22051; i < 44100; i++) if (sound[i - 1] < 0 && sound[i] >= 0) turns++;
  assert.ok(Math.abs(turns - 220) <= 1, `${turns} waves in half a second`);
  assert.ok(Math.max(...sound.subarray(0, 44100)) <= 0.9);
  const file = wav(sound);
  assert.deepEqual([file.toString('latin1', 0, 4), file.length], ['RIFF', 44 + sound.length * 2]);
});

test('a song that repeats rings on into its start, and one that ends does not', () => {
  const start = s => Math.max(...s.sound.subarray(0, 2000).map(Math.abs)), last = { sound: 'bell', notes: '-:3 A5:1' };
  assert.ok(start(play(song({ loop: true }, last))) > 0.05);
  assert.equal(start(play(song({}, last))), 0);
});

test('small notes add up to whole beats, and a script works through a link and with a mark at the start of the file', t => {
  assert.deepEqual(play(song({}, { notes: Array(10).fill('A4:.1').join(' ') })).beats, [1]);
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-tune-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(join(import.meta.dirname, '../templates/plugins/music/skills/music'), join(dir, 'link'), 'junction');
  writeFileSync(join(dir, 'a.json'), `\uFEFF${JSON.stringify(song())}`);
  assert.match(execFileSync(process.execPath, [join(dir, 'link/tune.mjs'), join(dir, 'a.json'), join(dir, 'a.wav')], { encoding: 'utf8', windowsHide: true }), /^Made .*seconds/);
});

test('a song that is wrong says where', () => {
  for (const [bad, why] of [[song({}, { notes: 'H4:1' }), /track 1: "H4" is no note/], [song({}, { notes: 'A4:0' }), /length above 0/], [song({}, { sound: 'flute' }), /no sound "flute"/], [song({ bpm: 0 }), /bpm/], [song({}, { sound: 'drums', notes: 'boom' }), /no drum/], [song({}, { notes: '' }), /should have notes/], [song({}, { notes: 'A4:9999' }), /10 minutes/]]) assert.throws(() => play(bad), why);
});

/** A map of 4 by 3 with a wall down the middle; `gap`: a hole in that wall. */
function level(t, { gap = false, more = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-level-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pixels = Buffer.alloc(4 * 2 * 4);
  for (let i = 0; i < 8; i++) pixels.set(i % 4 < 2 ? [0, 200, 0, 255] : [i % 4 === 2 ? 90 : 120, 90, 90, 255], i * 4);
  writePng(join(dir, 'sheet.png'), { w: 4, h: 2, pixels });
  const spot = (name, x, y) => ({ name, x: x * 2 + 1, y: y * 2 + 1 });
  writeFileSync(join(dir, 'map.tmj'), JSON.stringify({ width: 4, height: 3, tilewidth: 2, tileheight: 2, orientation: 'orthogonal',
    tilesets: [{ firstgid: 1, name: 'ground', image: 'sheet.png', tilewidth: 2, tileheight: 2, columns: 2, tilecount: 2, tiles: [{ id: 1, properties: [{ name: 'solid', value: true }] }] }],
    layers: [{ type: 'tilelayer', name: 'ground', data: [1, 0x80000002, 1, 1, 1, gap ? 1 : 2, 1, 1, 1, 2, 1, 1] }, { type: 'objectgroup', objects: [spot('start', 0, 0), spot('exit', 3, 2)] }], ...more }));
  return join(dir, 'map.tmj');
}

test('a level says whether the way out can be reached', t => {
  assert.deepEqual(check(readLevel(level(t, { gap: true }))).wrong, []);
  assert.match(check(readLevel(level(t))).wrong.join(), /exit at 3, 2 can’t be reached/);
  assert.match(check(readLevel(level(t, { more: { layers: [{ type: 'tilelayer', name: 'g', data: [9] }] } }))).wrong.join(), /has 1 tiles, and 4 by 3 needs 12/);
  assert.match(check(readLevel(level(t, { more: { layers: [{ type: 'tilelayer', name: 'g', data: [9, ...Array(11).fill(0)] }] } }))).wrong.join(), /uses tile 9 at 0, 0/);
  const walls = visible => ({ layers: [{ type: 'tilelayer', name: 'g', data: Array(12).fill(1) }, { type: 'group', visible, layers: [{ type: 'tilelayer', name: 'walls', data: [0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0] }] }, { type: 'objectgroup', objects: [{ name: 'start', gid: 1, x: 0, y: 6 }, { name: 'exit', x: 7, y: 5 }] }] });
  const hidden = readLevel(level(t, { more: walls(false) }));
  assert.deepEqual(hidden.points[0], { name: 'start', x: 0, y: 2 }, 'a tile as an object stands on its underside');
  assert.match(check(hidden).wrong.join(), /can’t be reached/, 'hidden walls stop the player');
  assert.notDeepEqual(draw(hidden).pixels, draw(readLevel(level(t, { more: walls(true) }))).pixels, 'and are not drawn');
  assert.throws(() => readLevel(level(t, { more: { infinite: true } })), /fixed size/);
});

test('a level is drawn from its sheet, and a turned tile is turned', t => {
  const file = level(t), out = `${file}.png`;
  writePng(out, draw(readLevel(file)));
  const { w, h, pixels } = readPng(out), at = (x, y) => [...pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
  assert.deepEqual([w, h], [8, 6]);
  assert.deepEqual([at(2, 0), at(3, 0)], [[120, 90, 90, 255], [90, 90, 90, 255]], 'mirrored');
  assert.deepEqual([at(2, 4), at(3, 4)], [[90, 90, 90, 255], [120, 90, 90, 255]]);
});

test('a Godot game is exported when its page is opened, and again only after a change', { skip: process.platform === 'win32' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'godot-preview-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'bin')); mkdirSync(join(dir, 'game'));
  // stands in for Godot: counts its exports, and stops when the script is wrong
  writeFileSync(join(dir, 'bin', 'godot'), `#!${process.execPath}
const fs = require('node:fs'), out = process.argv.at(-1), code = fs.readFileSync('main.gd', 'utf8');
fs.appendFileSync(${JSON.stringify(join(dir, 'count'))}, process.argv.at(-2) + '\\n');
if (code === 'none') { console.log('Nothing to do'); process.exit(0); }
if (code === 'slow') { require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => require("node:fs").writeFileSync(process.argv[1], "old"), 1500)', out], { stdio: 'inherit' }); setTimeout(() => {}, 60000); return; }
if (code === 'left') require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 6000)'], { stdio: 'inherit', detached: true }).unref();
if (code === 'warn') console.error('SCRIPT ERROR: an add-on of the editor');
if (code.includes('bad')) { console.error('SCRIPT ERROR: Parse Error: <bad>'); process.exit(1); }
fs.writeFileSync('main.gd.uid', String(Math.random()));
fs.writeFileSync(out, 'made of ' + code + (code === 'app' ? '{"serviceWorker":"index.service.worker.js","x":1}' : ''));
`, { mode: 0o755 });
  const game = join(dir, 'game'), main = join(game, 'main.gd'), exports = () => readFileSync(join(dir, 'count'), 'utf8').trim().split('\n');
  writeFileSync(join(game, 'project.godot'), ''); writeFileSync(main, 'one');
  writeFileSync(join(game, 'export_presets.cfg'), '[preset.0]\n\nname="Windows"\nplatform="Windows Desktop"\n\n[preset.0.options]\n\nx=1\n');
  const start = async () => {
    const run = spawn(process.execPath, [join(kit, 'templates/plugins/godot/skills/godot/preview.mjs')], { cwd: game, env: { ...process.env, PATH: join(dir, 'bin'), GODOT: '', PORT: '0', GODOT_PREVIEW_LIMIT: '1000' } });
    t.after(() => run.kill());
    const url = await new Promise((done, fail) => { run.stdout.on('data', d => { const m = /http:\S+/.exec(d); if (m) done(m[0]); }); run.on('exit', () => fail(Error('it stopped'))); });
    return { run, get: async (path = '') => { const r = await fetch(url + path); return { code: r.status, text: await r.text() }; } };
  };
  const { run, get } = await start();
  assert.equal((await get()).text, 'made of one');
  assert.equal((await get()).text, 'made of one');
  assert.deepEqual(exports(), ['Web'], 'nothing changed, so nothing is made again');
  const presets = readFileSync(join(game, 'export_presets.cfg'), 'utf8');
  assert.match(presets, /^\[preset\.0\][\s\S]*x=1\n\n\[preset\.1\]\n\nname="Web"/, 'the export of the person stays, and one for the web comes after it');
  writeFileSync(main, 'bad');
  assert.match((await get()).text, /could not be made[\s\S]*Parse Error: &lt;bad>/);
  writeFileSync(main, 'two!');
  assert.equal((await get()).text, 'made of two!');
  writeFileSync(main, 'app');
  assert.equal((await get()).text, 'made of app{"x":1}', 'nothing keeps an old copy');
  assert.match((await get('index.service.worker.js')).text, /unregister/);
  writeFileSync(main, 'two!');
  assert.equal((await get()).text, 'made of two!');
  assert.equal((await get('..%2f..%2fproject.godot')).code, 404);
  assert.equal(readFileSync(join(game, 'export_presets.cfg'), 'utf8'), presets);
  assert.equal(readFileSync(join(game, '.godot', '.gitignore'), 'utf8'), '*\n');
  writeFileSync(main, 'none');
  assert.match((await get()).text, /could not be made[\s\S]*Nothing to do/, 'an export without a page is never shown as the game');
  writeFileSync(main, 'warn');
  assert.equal((await get()).text, 'made of warn');
  writeFileSync(main, 'left');
  const asked = Date.now();
  assert.equal((await get()).text, 'made of left');
  assert.ok(Date.now() - asked < 5000, 'what it left running holds nothing up');
  writeFileSync(main, 'slow');
  assert.match((await get()).text, /stopped/);
  writeFileSync(main, 'two!');
  assert.equal((await get()).text, 'made of two!');
  await new Promise(done => setTimeout(done, 1800));
  assert.equal((await get()).text, 'made of two!', 'the one that was stopped writes nothing anymore');
  rmSync(join(game, '.godot'), { recursive: true });
  assert.equal((await get()).text, 'made of two!', 'it is made again when Godot’s own folder was emptied');
  mkdirSync(join(dir, 'addon')); writeFileSync(join(dir, 'addon', 'a.gd'), 'a'); symlinkSync(join(dir, 'addon'), join(game, 'addon')); symlinkSync(game, join(dir, 'addon', 'back'));
  await get();
  let before = exports().length;
  writeFileSync(join(dir, 'addon', 'a.gd'), 'ab'); await get();
  assert.equal(exports().length, before + 1, 'a change in a linked folder counts');
  before = exports().length;
  run.removeAllListeners('exit'); run.kill();
  assert.equal((await (await start()).get()).text, 'made of two!');
  assert.equal(exports().length, before, 'started again, it still has what it made');
});

test('a Godot export ends with its server, and a name with quotes in it is still found', { skip: process.platform === 'win32' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'godot-preview-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'godot'), `#!${process.execPath}\nrequire('node:fs').writeFileSync('said', JSON.stringify([process.argv.at(-2)])); setInterval(() => require('node:fs').writeFileSync('alive', String(Date.now())), 50);`, { mode: 0o755 });
  writeFileSync(join(dir, 'project.godot'), '');
  writeFileSync(join(dir, 'export_presets.cfg'), '[preset.0]\n\nname="My \\"web\\" one"\nplatform="Web"\n');
  const run = spawn(process.execPath, [join(kit, 'templates/plugins/godot/skills/godot/preview.mjs')], { cwd: dir, env: { ...process.env, GODOT: join(dir, 'godot'), PORT: '0' } });
  t.after(() => run.kill('SIGKILL'));
  const url = await new Promise(done => { run.stdout.on('data', d => { const m = /http:\S+/.exec(d); if (m) done(m[0]); }); });
  fetch(url).then(r => r.text()).catch(() => undefined);
  let said; for (let i = 0; i < 100 && !said; i++) { await new Promise(done => setTimeout(done, 50)); try { said = JSON.parse(readFileSync(join(dir, 'said'), 'utf8')); } catch { /* not yet */ } }
  assert.equal(said[0], 'My "web" one');
  const over = new Promise(done => run.on('exit', done)); run.kill(); await over;
  const alive = () => existsSync(join(dir, 'alive')) && readFileSync(join(dir, 'alive'), 'utf8');
  await new Promise(done => setTimeout(done, 200));
  const last = alive();
  await new Promise(done => setTimeout(done, 400));
  assert.equal(alive(), last, 'Godot is gone too');
});
