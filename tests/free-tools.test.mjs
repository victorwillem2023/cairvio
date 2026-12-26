// The scripts in the free tools (templates/plugins): notes to sound, and looking at a map of Tiled.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { crc32, deflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { check, draw, readLevel, readPng, writePng } from '../templates/plugins/levels/skills/levels/level.mjs';
import { mixes, stepOf, sum } from '../templates/plugins/godot/skills/godot/play.mjs';
import { filesOf, noted, score, triangles } from '../templates/plugins/scans/skills/scans/scans.mjs';
import { check as checkBand, instruments, playBand } from '../templates/plugins/music/skills/music/band.mjs';
import { getInstruments, instrumentsFile, instrumentsThere } from '../templates/plugins/music/skills/music/instruments.mjs';
import { choose, keepKey, listeners, listenTo, smaller } from '../templates/plugins/music/skills/music/listen.mjs';
import { make, notesOf, play, wav } from '../templates/plugins/music/skills/music/tune.mjs';
import { readWav, take } from '../templates/plugins/music/skills/music/take.mjs';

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

const WILD = ['wind', 'water', 'rain', 'thunder', 'creak', 'wood', 'crack'];
const wild = (sound, notes, more = {}, track = {}) => play({ bpm: 60, ...more, tracks: [{ sound, notes, ...track }] }).sound;
/** How often it goes through zero from one second to another: high for a hiss, low for a rumble. */
const height = (s, from = 0, to = 1) => { let n = 0; for (let i = from * 44100 + 1; i < to * 44100; i++) if (s[i - 1] < 0 !== s[i] < 0) n++; return n; };
const strength = s => Math.sqrt(s.reduce((n, v) => n + v * v, 0) / s.length);

test('wind, rain and the other sounds of nature follow their note and their slide, and are the same every time', () => {
  for (const name of WILD) {
    const low = wild(name, 'A2:1'), high = wild(name, 'A4:1');
    assert.ok(low.every(Number.isFinite) && strength(low) > 0.01, name);
    assert.deepEqual(wild(name, 'A2:1'), low, name);
    assert.ok(height(high) > 1.15 * height(low), `${name}: ${height(low)} and ${height(high)}`);
  }
  for (const name of ['wind', 'rain', 'creak']) assert.ok(height(wild(name, 'A2:4', {}, { slide: 24 }), 3, 4) > 1.15 * height(wild(name, 'A2:4'), 3, 4), `${name} slides`);
  assert.ok(height(wild('rain', 'A4:1')) > 4 * height(wild('thunder', 'A2:1')));
  assert.ok(strength(wild('creak', 'C1:.01')) > 0, 'a very short creak is still heard');
});

test('sounds of nature never stop dead, and rain that repeats is as loud where it starts again', () => {
  for (const name of WILD) {
    const s = wild(name, 'A3:6'), last = s.findLastIndex(v => Math.abs(v) > 0.0005);
    assert.ok(Math.max(...s.subarray(last - 88, last + 1).map(Math.abs)) < 0.015, `${name} fades out`);
  }
  const rain = wild('rain', Array(40).fill('A4:1').join(' '), { loop: true }), near = [];
  for (let n = 0; n < 40; n++) near.push(...rain.subarray((n + 0.05) * 44100, (n + 0.2) * 44100));
  assert.ok(Math.abs(strength(near) / strength(rain) - 1) < 0.08, `${strength(near) / strength(rain)}`);
});

test('small notes add up to whole beats, and a script works through a link and with a mark at the start of the file', t => {
  assert.deepEqual(play(song({}, { notes: Array(10).fill('A4:.1').join(' ') })).beats, [1]);
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-tune-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(join(import.meta.dirname, '../templates/plugins/music/skills/music'), join(dir, 'link'), 'junction');
  writeFileSync(join(dir, 'a.json'), `\uFEFF${JSON.stringify(song())}`);
  assert.match(execFileSync(process.execPath, [join(dir, 'link/tune.mjs'), join(dir, 'a.json'), join(dir, 'a.wav')], { encoding: 'utf8', windowsHide: true }), /^Made .*seconds/);
});

test('a song can be softer, and a file that repeats says so itself', () => {
  const top = s => s.reduce((n, v) => Math.max(n, Math.abs(v)), 0);
  assert.ok(Math.abs(top(play(song({ loud: 0.5 })).sound) / top(play(song()).sound) - 0.5) < 0.001);
  assert.throws(() => play(song({ loud: 0 })), /"loud"/);
  const { sound } = play(song({ loop: true })), once = wav(sound), again = wav(sound, true), at = once.length;
  assert.deepEqual([once.readUInt32LE(4), again.readUInt32LE(4)], [once.length - 8, again.length - 8]);
  assert.equal(again.toString('latin1', at, at + 4), 'smpl');
  assert.deepEqual([4, 36, 48, 52, 56].map(n => again.readUInt32LE(at + n)), [60, 1, 0, 0, sound.length - 1], 'one loop, forwards, over all of it');
});

test('a song that is wrong says where', () => {
  for (const [bad, why] of [[song({}, { notes: 'H4:1' }), /track 1: "H4" is no note/], [song({}, { notes: 'A4:0' }), /length above 0/], [song({}, { sound: 'flute' }), /no sound "flute"/], [song({ bpm: 0 }), /bpm/], [song({}, { sound: 'drums', notes: 'boom' }), /no drum/], [song({}, { notes: '' }), /should have notes/], [song({}, { notes: 'A4:9999' }), /10 minutes/]]) assert.throws(() => play(bad), why);
});

test('a song with only the old sounds is made exactly as before', async () => {
  const old = song({ loop: true }), made = await make(old);
  assert.deepEqual([Buffer.from(made.wav).equals(wav(play(old).sound, true)), made.seconds, made.recorded], [true, 2, false]);
  await assert.rejects(make(old, 1), /too long/);
});

test('recorded instruments play in time, repeat without a tick, and are the same every time', async () => {
  // one instrument of MuseScore General, so nothing has to be fetched
  const b = readFileSync(join(import.meta.dirname, 'fixtures/tubular-bells.sf3')), bells = () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const tune = { bpm: 120, loop: true, room: 'church', tracks: [{ sound: 'tubular_bells', notes: 'C5:1 E5:1 -:1 C5:1' }] };
  const one = await playBand(tune, bells()), two = await playBand(tune, bells());
  assert.deepEqual([one.seconds, one.beats, one.silent, one.says], [2, [4], false, []]);
  assert.equal(one.wav.length, 44 + 2 * 44100 * 4 + 68);
  assert.ok(Buffer.from(one.wav).equals(Buffer.from(two.wav)));
});

test('a song for recorded instruments that is wrong says where, before it costs time', () => {
  const band = (more, track = {}) => checkBand({ tracks: [{ sound: 'cello', notes: 'D3:1', ...track }], ...more });
  for (const [bad, why] of [[() => band({}, { sound: 'theremin' }), /no instrument "theremin"/], [() => band({ room: 'moon' }), /no room "moon"/], [() => band({ feel: 2 }), /"feel"/], [() => band({}, { role: 'boss' }), /"role"/], [() => band({}, { notes: 'H4:1' }), /track 1: "H4"/], [() => band({}, { notes: 'D3:9999' }), /10 minutes/]]) assert.throws(bad, why);
  const skill = readFileSync(join(kit, 'templates/plugins/music/skills/music/SKILL.md'), 'utf8'), rules = skill.slice(skill.indexOf('<!-- rules -->'), skill.indexOf('<!-- end of rules -->'));
  checkBand(JSON.parse(/```json\n([\s\S]*?)```/.exec(rules)[1]));
  const named = [...rules.slice(rules.indexOf('- Bowed'), rules.indexOf('- `role`')).matchAll(/`([a-z_]+)`/g)].map(m => m[1]), known = new Set(instruments.map(i => i.id));
  assert.deepEqual(named.filter(n => !known.has(n) && !/^(kick|snare|hat|open|tom|low|cymbal|ride|shaker|tambourine|clap|rim)$/.test(n)), []);
});

test('another file than the instruments is never kept, and without them a song says how to get them', async t => {
  const home = mkdtempSync(join(tmpdir(), 'cairvio-band-')), was = process.env.CAIRVIO_HOME;
  process.env.CAIRVIO_HOME = home;
  const server = createServer((_, answer) => answer.end('!<arch>\nnot this one')).listen(0, '127.0.0.1');
  t.after(() => { server.close(); if (was === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = was; rmSync(home, { recursive: true, force: true }); });
  await new Promise(done => server.once('listening', done));
  await assert.rejects(getInstruments(() => {}, [`http://127.0.0.1:${server.address().port}/a.deb`]), /couldn’t be fetched\. 127\.0\.0\.1/);
  assert.deepEqual([instrumentsThere(), existsSync(instrumentsFile())], [false, false]);
  await assert.rejects(make({ tracks: [{ sound: 'cello', notes: 'D3:1' }] }), /aren’t on this computer yet/);
});

test('each listener gets the sound as one small channel, with the key only in the header, and its answer is held to its shape', async t => {
  const home = mkdtempSync(join(tmpdir(), 'cairvio-ear-')), names = ['CAIRVIO_HOME', 'GEMINI_API_KEY', 'OPENAI_API_KEY'], was = names.map(n => process.env[n]), got = [];
  process.env.CAIRVIO_HOME = home; delete process.env.GEMINI_API_KEY; delete process.env.OPENAI_API_KEY;
  let status = 200, answer = {};
  const server = createServer((ask, back) => { let body = ''; ask.on('data', d => { body += d; }).on('end', () => { got.push({ headers: ask.headers, body }); back.statusCode = status; back.end(JSON.stringify(answer)); }); }).listen(0, '127.0.0.1');
  t.after(() => { server.close(); names.forEach((n, i) => { if (was[i] === undefined) delete process.env[n]; else process.env[n] = was[i]; }); rmSync(home, { recursive: true, force: true }); });
  await new Promise(done => server.once('listening', done));
  const file = join(home, 'a.wav'), where = `http://127.0.0.1:${server.address().port}/`, whole = wav(play(song()).sound), small = smaller(whole), KEY = 'practice-key-that-is-not-real';
  writeFileSync(file, whole);
  assert.deepEqual([small.readUInt32LE(24), Math.abs(small.length * 2 - whole.length) < 100], [22050, true]);
  const heard = JSON.stringify({ hears: 'A harp', mood: 'calm', good: '', fits: 'maybe', change: [{ at: '00:02', what: 'Softer' }, { at: 3 }] });
  const ears = {
    gemini: { said: { steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: heard }] }] }, key: h => h['x-goog-api-key'], sound: b => b.input[1].data },
    openai: { said: { output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: heard }] }] }, key: h => h.authorization.replace('Bearer ', ''), sound: b => b.input[0].content[0].audio_url.replace('data:audio/wav;base64,', '') },
  };
  assert.deepEqual(listeners().all.map(e => e.id).sort(), Object.keys(ears).sort(), 'every listener is tried here');
  for (const [id, is] of Object.entries(ears)) {
    const hear = () => listenTo(file, 'calm', id, where);
    status = 200; answer = is.said; got.length = 0;
    await assert.rejects(hear(), /There is no key for/);
    assert.throws(() => keepKey(id, 'two words'), /doesn’t look like a key/);
    assert.equal(keepKey(id, ` ${KEY} `).all.find(e => e.id === id).has, true);
    assert.equal(JSON.stringify(listeners()).includes(KEY), false);
    const { from, ...rest } = await hear();
    assert.deepEqual([from, rest], [listeners().all.find(e => e.id === id).title, { hears: 'A harp', mood: 'calm', good: '', fits: '', change: [{ at: '00:02', what: 'Softer' }] }]);
    const body = JSON.parse(got[0].body);
    assert.deepEqual([is.key(got[0].headers), got[0].body.includes(KEY), body.store, Buffer.from(is.sound(body), 'base64').equals(small)], [KEY, false, false, true]);
    answer = {}; await assert.rejects(hear(), /couldn’t be read/);
    status = 400; answer = [{ error: { message: `API key not valid: ${KEY}` } }];
    await assert.rejects(hear(), e => /doesn’t accept this key/.test(e.message) && !e.message.includes(KEY));
    status = 429; await assert.rejects(hear(), /reached its limit/);
    answer = { error: { code: 'insufficient_quota' } }; await assert.rejects(hear(), /no credit left/);
    assert.equal(listeners().on, id, 'without a choice it is the one with a key');
    assert.equal(keepKey(id, '').all.find(e => e.id === id).has, false);
  }
  assert.equal(choose('openai').on, 'openai'); assert.equal(listeners().on, 'openai');
  assert.throws(() => choose('../x'), /There is no listener/);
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
console.log('\\x1b[92m[  40% ]\\x1b[0m \\x1b[1mreimport\\x1b[22m | a.png');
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
    run.url = url;
    return { run, get: async (path = '') => { const r = await fetch(url + path); return { code: r.status, text: await r.text() }; } };
  };
  const { run, get } = await start();
  const shown = await (await fetch(run.url, { headers: { accept: 'text/html,*/*' } })).text();
  assert.match(shown, /^<!doctype html>[\s\S]*Your game is being made[\s\S]*cairvioMaking\("Starting Godot", null\)[\s\S]*cairvioMaking\("Taking in your pictures, models and sounds", 40\)[\s\S]*\.remove\(\);[^<]*<\/script>made of one$/, 'who looks sees what happens, and then the game in the same page');
  assert.equal((await get()).text, 'made of one');
  assert.equal(await (await fetch(run.url, { headers: { accept: 'text/html,*/*' } })).text(), 'made of one', 'nothing to wait for, nothing shown');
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

test('what to do in a game is read from a few words', () => {
  assert.deepEqual(stepOf('Right+Space:0.5'), { do: 'hold', keys: ['Right', 'Space'], seconds: 0.5, say: 'Right and Space for 0.5 s' });
  assert.deepEqual(stepOf('wait:1').keys, []);
  assert.deepEqual([stepOf('by:careful:3').what, stepOf('by:3').what], ['careful', '']);
  assert.equal(stepOf('go:12:30').what, '12:30');
  assert.deepEqual([stepOf('click:0.5,1').y, stepOf('turn:engine=1.2').value], [1, 1.2]);
  for (const bad of ['Right', 'Right:fast', 'click:2,1', 'click:1', 'turn:engine', 'Right:1:2']) assert.throws(() => stepOf(bad), Error, bad);
  assert.deepEqual(stepOf('pad-stick-right=0.5+pad-a:1').keys, ['pad-stick-right=0.5', 'pad-a']);
  assert.equal(stepOf('pad-rt+pad-look-up=1+pad-l3:1').keys.length, 3);
  for (const bad of ['pad-q:1', 'pad-a=0.5:1', 'pad-stick-right=2:1', 'pad-stick:1', 'pad-stick-right=:1']) assert.throws(() => stepOf(bad), /no part of a controller/, bad);
  assert.deepEqual(mixes(['a=1,2', 'b=3']), [[['a', 1], ['b', 3]], [['a', 2], ['b', 3]]]);
  assert.equal(sum([{ seconds: 3, end: 'crash', state: { metres: 10, end: 'crash', name: 'x' } }, { seconds: 5, end: '', state: { metres: 30, end: '', name: 'x' } }]), 'crash 1x, not over 1x | seconds 3 / 4 / 5 | metres 10 / 20 / 30');
});

test('the slowest frame of a game counts, but not when only the computer was busy', async () => {
  const { slow } = await import('../templates/plugins/godot/skills/godot/play.mjs');
  const play = busy => [{ after: 'Right for 1 s', times: Array.from({ length: 60 }, (_, i) => (i === 30 ? 20000 : i === busy ? 90000 : 500)) }];
  const [line] = slow([play(3), play(7), play(9)]);
  assert.match(line, /takes 0\.5 ms, the slowest 20 \(at 0\.5 s\), 0\.5 /);
  assert.match(line, / 1 of 60 frames took over 4 ms/);
});

test('a game is played without the saved things of the person, and its files are taken in once', { skip: process.platform === 'win32' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'godot-play-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // stands in for Godot: says what it was asked, and where the game would save
  writeFileSync(join(dir, 'godot'), `#!${process.execPath}
const fs = require('node:fs'), home = process.platform === 'darwin' ? process.env.HOME : process.env.XDG_DATA_HOME || process.env.HOME; // as Godot does
if (process.argv.includes('--import')) { fs.writeFileSync(home + '/saved', 'x'); fs.appendFileSync(${JSON.stringify(join(dir, 'count'))}, 'x'); process.exit(0); }
const job = JSON.parse(process.env.CAIRVIO_PLAY);
fs.appendFileSync(${JSON.stringify(join(dir, 'homes'))}, home + ' ' + fs.readdirSync(home).length + '\\n');
fs.writeFileSync(home + '/saved', 'x');
console.error('ERROR: no card\\n   at: x (drivers/vulkan/a.cpp:1)');
if (job.by === 'odd') { console.error('SCRIPT ERROR: Oops\\n   at: _process (res://main.gd:3)'); }
if (job.pad && job.by === 'keys') for (const what of ['dash', 'Shift']) console.log('@play ' + JSON.stringify({ kind: 'lacks', what }));
if (job.by === 'stuck') { console.log('@play ' + JSON.stringify({ kind: 'wrong', what: 'There is no key.' })); process.exit(1); }
console.log('@play ' + JSON.stringify({ kind: 'run', what: { seconds: 2, end: 'crash', state: { metres: job.seed * (job.turns[0]?.[1] ?? 1), end: 'crash' } } }));
`, { mode: 0o755 });
  const game = join(dir, 'game'), mine = join(dir, 'mine'), env = { ...process.env, GODOT: join(dir, 'godot'), HOME: mine, XDG_DATA_HOME: mine, XDG_CONFIG_HOME: mine };
  mkdirSync(mine);
  mkdirSync(game); writeFileSync(join(game, 'project.godot'), '');
  const runs = (...more) => spawnSync(process.execPath, [join(kit, 'templates/plugins/godot/skills/godot/play.mjs'), 'runs', game, ...more], { env, encoding: 'utf8' });
  assert.match(runs().stderr, /needs a helper/);
  writeFileSync(join(game, 'play.gd'), 'extends RefCounted\nfunc state(game): return {}\n');
  assert.match(runs().stderr, /has no func by/);
  writeFileSync(join(game, 'play.gd'), 'extends RefCounted\nfunc state(game): return {}\nfunc by(game, how): return []\n');
  const good = runs('--turn', 'engine=1,10', '--times', '3');
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /^6 games, 12 seconds of play[\s\S]*engine 1: crash 3x \| seconds 2 \| metres 1 \/ 2 \/ 3\nengine 10: .*metres 10 \/ 20 \/ 30/);
  assert.doesNotMatch(good.stdout, /no card/);
  const odd = runs('--by', 'odd', '--times', '1');
  assert.equal(odd.status, 1);
  assert.match(odd.stdout, /Oops \(_process \(res:\/\/main\.gd:3\)\)/);
  assert.match(runs('--by', 'stuck').stderr, /no key/);
  const keys = runs('--by', 'keys', '--times', '3', '--pad'), pad = runs('--by', 'careful', '--times', '1', '--pad');
  assert.deepEqual([keys.status, (keys.stdout.match(/no button or stick does "dash", "Shift"/g) ?? []).length, pad.status, /played over a controller/.test(pad.stdout), /controller/.test(good.stdout)], [1, 1, 0, true, false], 'told once for all games');
  const clicks = spawnSync(process.execPath, [join(kit, 'templates/plugins/godot/skills/godot/play.mjs'), 'look', game, 'click:0.5,0.5', '--pad'], { env, encoding: 'utf8' });
  assert.match(clicks.stderr, /there is no mouse/);
  const homes = readFileSync(join(dir, 'homes'), 'utf8').trim().split('\n');
  assert.equal(new Set(homes).size, homes.length, 'each game has its own place to save');
  assert.ok(homes.every(h => h.endsWith(' 0') && !existsSync(h.slice(0, -2))), 'which was empty, and is gone afterwards');
  assert.equal(readFileSync(join(dir, 'count'), 'utf8'), 'x');
  assert.deepEqual(readdirSync(mine), [], 'also taking in the files leaves the place of the person alone');
});

test('a scan is found by its name first, and what is fetched is only what is needed', () => {
  const rock = { name: 'Mossy Rock', categories: ['nature'], tags: ['boulder'], description: 'On a beach' };
  assert.deepEqual([['rock'], ['rocks'], ['nature'], ['beach'], ['chair']].map(w => score(w, 'rock_moss_01', rock)), [4, 4, 2, 1, 0]);
  assert.equal(score(['rock'], 'coast', { ...rock, polycount: 2e6 }), 2);
  const f = (size) => ({ url: 'https://dl.polyhaven.org/x', md5: '', size });
  assert.deepEqual(filesOf('model', 'rock', { gltf: { '1k': { gltf: { ...f(1), include: { 'rock.bin': f(2) } } } } }, '1k').map(([p]) => p), ['rock.gltf', 'rock.bin']);
  assert.deepEqual(filesOf('surface', 'mud', { Diffuse: { '1k': { jpg: f(1) } }, nor_gl: { '1k': { jpg: f(1) } } }, '1k').map(([p]) => p), ['colour.jpg', 'relief.jpg']);
  assert.throws(() => filesOf('sky', 'dusk', {}, '2k'), /can't be had at 2k/);
  assert.equal(triangles({ meshes: [{ primitives: [{ indices: 0, attributes: { POSITION: 1 } }, { attributes: { POSITION: 1 } }] }], accessors: [{ count: 30 }, { count: 9 }] }), 13);
  const once = noted('', { name: 'mud', kind: 'surface', title: 'Mud', by: 'Rob' });
  assert.match(once, /CC0[\s\S]*\| \[Mud\]\(https:\/\/polyhaven\.com\/a\/mud\) \| surface \| Rob \|\n$/);
  assert.equal(noted(once, { name: 'mud', kind: 'surface', title: 'Mud', by: 'Rob' }), once);
});

const shade = code => JSON.stringify({ nodes: [{ new: 'MeshInstance3D', material_override: { new: 'ShaderMaterial', shader: { new: 'Shader', code } } }] });
const REFUSED = {
  include: '#include "/tmp/x.tres"\nvoid fragment(){}', 'include after a space': '  # include "res://x.gd"\nvoid fragment(){}', 'include in a comment': '/* */#include "x"\nvoid fragment(){}', define: '#define A while\nvoid fragment(){}',
  while: 'void fragment(){while(true){}}', 'while after a comment': 'void fragment(){while/**/(true){}}', do: 'void fragment(){do {} while(true);}',
  'while behind a comment mark in a text': 'uniform int x : hint_enum("//","b") = 0; void fragment(){while(true){}}',
};
const RIGHT = 'float n(vec2 p){float v=0.0;for(int i = 0; i < 5; i++){v+=sin(p.x*float(i));}return v;} // do it while you can\nvoid fragment(){ALBEDO=vec3(n(UV));}';

test('a scene is only data: a shader opens no file and always ends', async () => {
  const { dataOnly } = await import('../templates/plugins/godot/skills/godot/play.mjs');
  for (const [name, code] of Object.entries(REFUSED)) assert.throws(() => dataOnly(shade(code)), /shader can't be used/, name);
  assert.throws(() => dataOnly(shade(['#include "x"'])), /shader can't be used/);
  assert.throws(() => dataOnly('{ nodes: }'), /no JSON/);
  assert.equal(dataOnly(shade(RIGHT)), shade(RIGHT.replace(/\/\/.*/, ' ')));
  // a comment inside a word leaves two words, which Godot can't read as one
  assert.equal(dataOnly(shade('void fragment(){whi/**/le(true){}}')), shade('void fragment(){whi le(true){}}'));
  assert.equal(dataOnly(shade('a//\r{\nb')), shade('a \nb'));
});

const engine = [process.env.GODOT, ...(process.env.PATH ?? '').split(delimiter).map(d => join(d, 'godot'))].find(f => f && existsSync(f));
test('Godot itself refuses them too, and a model that names other files', { skip: !engine && 'there is no Godot here' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'godot-scene-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const refused = { ...REFUSED,
    'a counter that goes back': 'void fragment(){for(int i=0;i<8;i++){if(true){}else (i)=0;}}',
    'a counter in many brackets': `void fragment(){for(int i=0;i<8;i++){${'('.repeat(30)}i${')'.repeat(30)}--;}}`,
    'a counter set back by a function': 'void fragment(){for(int i=0;i<8;i++){float a=frexp(0.0,i);}}',
    'work hidden after a return': 'void fragment(){float a=0.0;for(int i=0;i<64;i++){//\r}\nfor(int j=0;j<64;j++){//\r}\nfor(int k=0;k<64;k++){a+=0.1;}}}}',
    'a comment that never ends': 'void fragment(){} /* while',
    'calls that double': `${Array.from({ length: 26 }, (_, i) => `float f${i}(float x, float a[(2)]){return ${i ? `f${i - 1}(f${i - 1}(x,a),a)` : 'x'};}`).join('\n')}\nvoid fragment(){}` };
  const good = [RIGHT, `void fragment(){float a=0.0;${'for(int i=0;i<32;i++){a+=0.01;}'.repeat(3)}ALBEDO=vec3(a);}`, 'float h(vec2 p){vec2 i=floor(p);return i.x;}\nvoid fragment(){float a=0.0;for(int i=0;i<8;i++){a+=h(UV);}ALBEDO=vec3(a);}'];
  const uris = { 'a.png': true, 'textures/a%20b.jpg': true, 'a.bin': true, 'data:image/png;base64,AA': true, 'x.tres': false, '../a.png': false, '%2e%2e/a.png': false, '/a.png': false, 'res://a.png': false, 'x.gd': false, 'gone.png': false };
  mkdirSync(join(dir, 'textures'));
  for (const f of ['a.png', 'textures/a b.jpg', 'a.bin', 'x.tres', 'x.gd']) writeFileSync(join(dir, f), 'x');
  const glb = json => { const b = Buffer.from(json), h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(b.length, 12); h.write('JSON', 16); return Buffer.concat([h, b]); };
  const models = Object.entries(uris).flatMap(([uri, ok], i) => { const text = JSON.stringify({ images: [{ uri }] }); writeFileSync(join(dir, `${i}.gltf`), text); writeFileSync(join(dir, `${i}.glb`), glb(text)); return [[join(dir, `${i}.gltf`), ok], [join(dir, `${i}.glb`), ok]]; });
  // plain text that calls itself a glb is read as what it is
  writeFileSync(join(dir, 'text.glb'), `{"aaaaaaaaaa    ": {}, "images":[{"uri":"../x.tres"}]}`);
  models.push([join(dir, 'text.glb'), false]);
  writeFileSync(join(dir, 'project.godot'), 'config_version=5\n');
  writeFileSync(join(dir, 'ask.json'), JSON.stringify({ codes: [...Object.values(refused), ...good], models: models.map(([f]) => f) }));
  writeFileSync(join(dir, 'ask.gd'), `extends SceneTree
func _initialize():
	var s = load(${JSON.stringify(join(kit, 'templates/plugins/godot/skills/godot/scene.gd'))})
	var ask = JSON.parse_string(FileAccess.get_file_as_string("res://ask.json"))
	print("@", JSON.stringify([ask.codes.map(func(c): return s._harmless(s._bare(c))), ask.models.map(func(m):
		var all = s._whole(m)
		return all.size() > 0 and all.get_string_from_ascii().count('"uri":"data:') + (1 if m.ends_with('.glb') else 0) > 0)]))
	quit()
`);
  const ran = spawnSync(engine, ['--headless', '--path', dir, '--script', join(dir, 'ask.gd')], { encoding: 'utf8', env: { ...process.env, XDG_DATA_HOME: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir } });
  const said = /^@(.*)$/m.exec(ran.stdout)?.[1];
  assert.ok(said, ran.stdout + ran.stderr);
  const [codes, alone] = JSON.parse(said);
  assert.deepEqual(Object.fromEntries(Object.keys(refused).map((k, i) => [k, codes[i]])), Object.fromEntries(Object.keys(refused).map(k => [k, false])));
  assert.deepEqual(codes.slice(-good.length), good.map(() => true));
  assert.deepEqual(models.map(([f], i) => [f, alone[i]]), models);
});

/** A zip with these files, as other programs make them. */
function zipOf(files) {
  const parts = [], list = [];
  let at = 0;
  for (const [path, text, bad] of files) {
    const data = Buffer.from(text), packed = deflateRawSync(data), name = Buffer.from(path), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(8, 8); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(5, 28);
    row.writeUInt32LE(0x02014b50); row.writeUInt16LE(8, 10); row.writeUInt32LE(bad ? 1 : crc32(data), 16); row.writeUInt32LE(packed.length, 20); row.writeUInt32LE(data.length, 24); row.writeUInt16LE(name.length, 28); row.writeUInt32LE(at, 42);
    const one = Buffer.concat([head, name, Buffer.alloc(5), packed]);
    parts.push(one); list.push(row, name); at += one.length;
  }
  const all = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, all, end]);
}

test('only the piece that Godot needs comes out of its big download', async () => {
  const { fromZip, versionOf } = await import('../templates/plugins/godot/skills/godot/windows.mjs');
  const big = Array.from({ length: 200_000 }, (_, i) => i).join(' '), zip = zipOf([['templates/big.zip', big], ['templates/windows.exe', 'the engine'], ['templates/broken.exe', 'x', true]]);
  let asked = 0;
  const read = async range => { const [a, b] = range.split('-').map(Number); assert.ok(a <= b && b < zip.length, range); asked += b - a + 1; return { bytes: zip.subarray(a, b + 1), size: zip.length }; };
  assert.equal((await fromZip(read, ['windows.exe'])).get('windows.exe').toString(), 'the engine');
  assert.ok(asked < 70_000 && zip.length > 300_000);
  await assert.rejects(fromZip(read, ['broken.exe']), /didn't arrive whole/);
  await assert.rejects(fromZip(read, ['mac.zip']), /not in it/);
  assert.deepEqual(versionOf('4.7.stable.official.5b4e0cb0f\n'), { folder: '4.7.stable', url: 'https://github.com/godotengine/godot/releases/download/4.7-stable/Godot_v4.7-stable_export_templates.tpz' });
  assert.deepEqual(versionOf('4.5.1.stable.mono.official.f62fdbde1'), { folder: '4.5.1.stable.mono', url: 'https://github.com/godotengine/godot/releases/download/4.5.1-stable/Godot_v4.5.1-stable_mono_export_templates.tpz' });
  assert.match(versionOf('4.8.rc1.official.abc').url, /godot-builds\/releases\/download\/4\.8-rc1\//);
  assert.throws(() => versionOf('4.8.dev.custom_build'), /no ready-made parts/);
});

test('a test version for a player is made from a copy, and the game itself stays as it is', async () => {
  const { withPeople, withWindows } = await import('../templates/plugins/godot/skills/godot/windows.mjs');
  const root = mkdtempSync(join(tmpdir(), 'people-')), game = join(root, 'game'), copy = join(root, 'copy');
  try {
    mkdirSync(join(game, 'dist', 'windows'), { recursive: true }); mkdirSync(join(game, '.git')); mkdirSync(copy);
    writeFileSync(join(game, 'dist', 'windows', '.gdignore'), ''); writeFileSync(join(game, 'dist', 'windows', 'old.exe'), 'x'); writeFileSync(join(game, '.git', 'HEAD'), 'x');
    const was = 'config_version=5\n\n[autoload]\n\nSave="*res://save.gd"\n\n[display]\n\nwindow/size/viewport_width=640\n';
    writeFileSync(join(game, 'project.godot'), was);
    mkdirSync(join(game, 'tests')); writeFileSync(join(game, 'tests', 'play.gd'), 'extends RefCounted\n'); writeFileSync(join(game, 'tests', 'account.json'), '{}');
    withPeople(game, copy, 'abc');
    assert.equal(readFileSync(join(game, 'project.godot'), 'utf8'), was);
    assert.ok(!existsSync(join(game, 'cairvio_people.gd')));
    const now = readFileSync(join(copy, 'project.godot'), 'utf8');
    assert.match(now, /\[autoload\]\n\nSave="\*res:\/\/save\.gd"\nCairvioPeople="\*res:\/\/cairvio_people\.gd"\n\n\[display\]/);
    assert.match(now, /\[cairvio\]\n\npeople\/version="abc"/);
    assert.ok(existsSync(join(copy, 'cairvio_people.gd')) && !existsSync(join(copy, '.git')) && !existsSync(join(copy, 'dist', 'windows')));
    // what says where a player is comes along under a name that is exported, and the rest of the tests stays out as always
    assert.ok(existsSync(join(copy, 'cairvio_play.gd')) && !existsSync(join(copy, 'tests', 'play.gd')) && existsSync(join(game, 'tests', 'play.gd')));
    assert.match(withWindows('').cfg, /exclude_filter="[^"]*tests\/\*/);
    assert.match(now, /\[debug\]\n\ngdscript\/warnings\/enable=false/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a Windows version keeps the exports of the project, and stands outside git in the project itself', { skip: process.platform === 'win32' }, async t => {
  const { withWindows, fileName } = await import('../templates/plugins/godot/skills/godot/windows.mjs');
  const web = '[preset.0]\n\nname="Web"\nplatform="Web"\n\n[preset.0.options]\n\na=1\n', added = withWindows(web);
  assert.equal(added.name, 'Windows');
  assert.ok(added.cfg.startsWith(web) && /^\[preset\.1\]$/m.test(added.cfg));
  assert.equal(withWindows(added.cfg).cfg, added.cfg);
  assert.equal(withWindows('[preset.3]\n\nname="My \\"PC\\""\nplatform="Windows Desktop"\n').name, 'My "PC"');
  assert.equal(withWindows('[preset.0]\nname="Windows"\nplatform="Linux"\n').name, 'Windows 2');
  assert.equal(withWindows('[preset.0]\nname="PC"\nplatform="Windows Desktop"\n[preset.0.options]\nbinary_format/architecture="arm64"\n').chip, 'arm64');
  assert.equal(withWindows('[preset.0]\nname="PC"\nplatform="Windows Desktop"\n[preset.0.options]\ncustom_template/release="x.exe"\n').chip, null);
  assert.deepEqual(['Bad: one?', ' .. ', 'CON', 'Ridge Runner.'].map(fileName), ['Bad one', 'Game', 'Game', 'Ridge Runner']);

  const { withExport, withMacPictures } = await import('../templates/plugins/godot/skills/godot/windows.mjs');
  const both = withExport(added.cfg, 'linux');
  assert.ok(both.cfg.startsWith(added.cfg.trimEnd()) && /^\[preset\.2\]\n\nname="Linux"\nplatform="Linux"$/m.test(both.cfg) && both.chip === 'x86_64');
  assert.deepEqual([withExport(both.cfg, 'linux').cfg === both.cfg, withExport('[preset.0]\nname="Old"\nplatform="Linux/X11"\n', 'linux').name], [true, 'Old']);
  assert.equal(withExport('', 'mac').nameless, true);
  const mac = withExport(both.cfg, 'mac', 'com.ana.boat');
  assert.match(mac.cfg, /\[preset\.3\.options\][^[]*codesign\/codesign=1\n[^[]*application\/bundle_identifier="com\.ana\.boat"\n$/);
  assert.deepEqual([withExport(mac.cfg, 'mac').cfg === mac.cfg, withExport(mac.cfg, 'mac').nameless, mac.chip], [true, undefined, 'universal']);
  const empty = withExport('[preset.0]\nname="M"\nplatform="macOS"\n[preset.0.options]\na=1\napplication/bundle_identifier=""\n', 'mac', 'com.ana.boat');
  assert.equal(empty.cfg, '[preset.0]\nname="M"\nplatform="macOS"\n[preset.0.options]\na=1\napplication/bundle_identifier="com.ana.boat"\n');
  const wide = 'textures/vram_compression/import_etc2_astc=true';
  assert.deepEqual([withMacPictures('a=1\n'), withMacPictures('[rendering]\nb=1\n'), withMacPictures(`[rendering]\n${wide}\n`)], [`a=1\n\n[rendering]\n\n${wide}\n`, `[rendering]\n\n${wide}\nb=1\n`, `[rendering]\n${wide}\n`]);

  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'godot-windows-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // stands in for Godot: makes a file, or says why not
  writeFileSync(join(dir, 'godot'), `#!${process.execPath}
const fs = require('node:fs'), a = process.argv;
if (a.includes('--version')) { console.log('4.7.stable.official.5b4e0cb0f'); process.exit(0); }
if (!a.includes('--export-release')) process.exit(0);
if (fs.existsSync(a[a.indexOf('--path') + 1] + '/broken')) { console.error('ERROR: Cannot export project.\\n   at: x (editor/a.cpp:1)\\nNo template found.'); process.exit(1); }
if (a.at(-1).endsWith('.x86_64')) fs.writeFileSync(a.at(-1), '#!/bin/sh\\necho started', { mode: 0o755 });
else fs.writeFileSync(a.at(-1), a[a.indexOf('--export-release') + 1]);
`, { mode: 0o755 });
  const data = join(dir, 'data'), env = { ...process.env, GODOT: join(dir, 'godot'), XDG_DATA_HOME: data, HOME: data };
  const parts = join(data, process.platform === 'darwin' ? 'Library/Application Support/Godot' : 'godot', 'export_templates/4.7.stable');
  mkdirSync(parts, { recursive: true }); for (const f of ['windows_release_x86_64.exe', 'linux_release.x86_64', 'macos.zip']) writeFileSync(join(parts, f), '');
  const main = join(dir, 'main'), work = join(dir, 'work'), git = (...a) => assert.equal(spawnSync('git', ['-C', main, '-c', 'user.name=x', '-c', 'user.email=x@x', ...a]).status, 0);
  mkdirSync(join(main, 'game'), { recursive: true });
  writeFileSync(join(main, 'game', 'project.godot'), '[application]\nconfig/name="Moon: \\"One\\""\n');
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x'); git('worktree', 'add', '-q', work);
  const run = (...a) => spawnSync(process.execPath, [join(kit, 'templates/plugins/godot/skills/godot/windows.mjs'), ...a], { env, encoding: 'utf8' });
  const good = run(join(work, 'game'));
  assert.equal(good.status, 0, good.stderr);
  // the folder of the session goes away, the project stays
  assert.equal(readFileSync(join(main, 'dist/windows/Moon One.exe'), 'utf8'), 'Windows');
  assert.match(good.stdout, /not started here/);
  assert.equal(spawnSync('git', ['-C', main, 'status', '--porcelain'], { encoding: 'utf8' }).stdout, '');
  const deck = run(join(work, 'game'), '--for', 'linux');
  assert.equal(deck.status, 0, deck.stderr);
  if (process.platform === 'linux' && process.arch === 'x64') assert.match(deck.stdout, /It was started once/);
  assert.ok(statSync(join(main, 'dist/linux/Moon One.x86_64')).mode & 0o100, 'it stays a program');
  assert.match(run(join(work, 'game'), '--for', 'mac').stderr, /--id com\.name\.game/);
  assert.match(run(join(work, 'game'), '--for', 'mac', '--id', 'boat').stderr, /letters, digits/);
  const apple = run(join(work, 'game'), '--for', 'mac', '--id', 'com.ana.boat');
  assert.equal(apple.status, 0, apple.stderr);
  assert.equal(readFileSync(join(main, 'dist/mac/Moon One.zip'), 'utf8'), 'macOS');
  assert.match(readFileSync(join(work, 'game', 'project.godot'), 'utf8'), /import_etc2_astc=true/);
  assert.match(run(join(work, 'game'), '--for', 'linux', '--people', 'v1').stderr, /for Windows only/);
  // a folder with things of the game is never one that Godot passes over
  mkdirSync(join(work, 'game', 'builds')); writeFileSync(join(work, 'game', 'builds', 'm.tscn'), '');
  assert.match(run(join(work, 'game'), '--out', join(work, 'game', 'builds')).stderr, /folder of the game itself/);
  assert.ok(!existsSync(join(work, 'game', 'builds', '.gdignore')));
  assert.ok(existsSync(join(work, 'game', '.godot', '.gitignore')));
  writeFileSync(join(work, 'game', 'broken'), '');
  const bad = run(join(work, 'game'), '--out', join(dir, 'other'));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Cannot export project[\s\S]*No template found/);
  assert.ok(!existsSync(join(dir, 'other')) && existsSync(join(main, 'dist/windows/Moon One.exe')), 'the one that worked stays');
});

test('a key that is held stays down when the window loses attention, and a menu of the game is no such loss', { skip: !engine && 'there is no Godot here' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'godot-held-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'project.godot'), 'config_version=5\n[application]\nconfig/name="h"\nrun/main_scene="res://m.tscn"\n');
  writeFileSync(join(dir, 'm.tscn'), '[gd_scene load_steps=2 format=3]\n[ext_resource type="Script" path="res://m.gd" id="1"]\n[node name="M" type="Node2D"]\nscript = ExtResource("1")\n');
  // at frame 30 the keys are let go, the way Godot does it then; at 60 only the attention goes, the way a menu takes it
  writeFileSync(join(dir, 'm.gd'), `extends Node2D
var n := 0
var held := 0
var pressed := 0
func _input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed: pressed += 1
func _process(_d: float) -> void:
	n += 1
	if Input.is_physical_key_pressed(KEY_RIGHT): held += 1
	if n == 30:
		var k := InputEventKey.new()
		k.keycode = KEY_RIGHT
		k.physical_keycode = KEY_RIGHT
		Input.parse_input_event(k)
	if n == 30 or n == 60: get_window().focus_exited.emit()
`);
  writeFileSync(join(dir, 'play.gd'), 'extends RefCounted\nfunc state(g: Node) -> Dictionary: return { "held": g.held, "pressed": g.pressed, "end": "done" if g.n > 100 else "" }\nfunc by(_g: Node, _how: String) -> Array: return ["Right"]\n');
  const { stdout } = await promisify(execFile)(process.execPath, [join(kit, 'templates/plugins/godot/skills/godot/play.mjs'), 'runs', dir, '--times', '1']);
  assert.match(stdout, /pressed 2\b/, stdout);
  assert.ok(Number(/held (\d+)/.exec(stdout)?.[1]) > 90, stdout);
});

test('a character stands in a scene of its game, and nothing in the game changes', { skip: !engine && 'there is no Godot here' }, async t => {
  const { show } = await import('../templates/plugins/godot/skills/godot/ingame.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'godot-ingame-')), had = process.env.GODOT;
  process.env.GODOT = engine;
  t.after(() => { if (had === undefined) delete process.env.GODOT; else process.env.GODOT = had; rmSync(dir, { recursive: true, force: true }); });
  mkdirSync(join(dir, 'characters'));
  const box = '[gd_scene load_steps=2 format=3]\n[sub_resource type="BoxMesh" id="b"]\nsize = Vector3(1, 2, 1)\n[node name="N" type="Node3D"]\n[node name="M" type="MeshInstance3D" parent="."]\nmesh = SubResource("b")\n';
  const files = { 'project.godot': 'config_version=5\n', 'level.tscn': box, 'flat.tscn': '[gd_scene format=3]\n[node name="A" type="Node2D"]\n', 'characters/nel.tscn': box };
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
  const out = join(dir, 'nel.webp');
  const { columns, frames, width, height, by } = await show(dir, 'res://characters/nel.tscn', 'res://level.tscn', out);
  assert.deepEqual([columns, frames, width, height], [6, 24, 480, 600]);
  assert.match(by, /^Godot 4\./);
  assert.equal(readFileSync(out).toString('latin1', 8, 12), 'WEBP');
  for (const [f, text] of Object.entries(files)) assert.equal(readFileSync(join(dir, f), 'utf8'), text);
  await assert.rejects(show(dir, 'res://characters/nel.tscn', 'res://flat.tscn', out), /nothing in 3D/);
  // one of its movements, as a film
  await assert.rejects(show(dir, 'res://characters/nel.tscn', 'res://level.tscn', out, 'walk'), /no movement with the name walk/);
  writeFileSync(join(dir, 'characters/bo.tscn'), `${box.replace('[node name="N"', '[sub_resource type="Animation" id="w"]\nlength = 0.8\ntracks/0/type = "value"\ntracks/0/path = NodePath("M:position")\ntracks/0/keys = { "times": PackedFloat32Array(0, 0.8), "transitions": PackedFloat32Array(1, 1), "update": 0, "values": [Vector3(0, 0, 0), Vector3(0, 1, 0)] }\n[sub_resource type="AnimationLibrary" id="l"]\n_data = { &"walk": SubResource("w") }\n[node name="N"')}[node name="P" type="AnimationPlayer" parent="."]\nlibraries = { &"": SubResource("l") }\n`);
  const film = await show(dir, 'res://characters/bo.tscn', 'res://level.tscn', out, 'walk', '0.6');
  assert.deepEqual([film.frames, Math.round(film.seconds * 10)], [24, 8]);
  await assert.rejects(show(dir, 'res://../nel.tscn', 'res://level.tscn', out), /There is no/);
});

test('without Blender, or with its window open, a movement is not put in a model', { skip: process.platform === 'win32' && 'it uses a shell script' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'put-move-')), script = join(kit, 'templates/plugins/characters/skills/characters/put.mjs');
  try {
    for (const f of ['nel.blend', 'move.json', 'nel.glb']) writeFileSync(join(dir, f), 'as it was');
    const run = (body, name = 'stand-in') => { if (body) writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 }); return spawnSync(process.execPath, [script, ...['nel.blend', 'move.json', 'nel.glb'].map(f => join(dir, f))], { encoding: 'utf8', env: { ...process.env, PATH: '/usr/bin:/bin', BLENDER: body ? join(dir, name) : '' } }); };
    if (!existsSync('/usr/bin/blender')) assert.match(run('').stderr, /not found/);
    assert.match(run('echo "@wrong There is no skeleton."; exit 1').stderr, /^There is no skeleton\.\n$/);
    assert.match(run('echo Traceback; exit 1').stderr, /couldn’t do this[^]*Traceback/);
    assert.deepEqual(JSON.parse(run('echo "@done {\\"by\\": \\"Blender 5\\"}"').stdout), { by: 'Blender 5' });
    assert.equal(readFileSync(join(dir, 'nel.glb'), 'utf8'), 'as it was');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

/** Blender itself, or its Python package (`BPY` names a Python that has it), which gets the same words. */
function realBlender(dir) {
  const python = [process.env.BPY, 'python3'].filter(Boolean).find(p => spawnSync(p, ['-c', 'import bpy'], { timeout: 60_000 }).status === 0);
  if (!python || process.platform === 'win32') return process.env.BLENDER && existsSync(process.env.BLENDER) ? process.env.BLENDER : '';
  const file = join(dir, 'stand-in');
  writeFileSync(join(dir, 'stand-in.py'), "import bpy, runpy, sys\na = sys.argv\nfor f in a:\n    if f.endswith('.blend') and a.index(f) < a.index('--python'): bpy.ops.wm.open_mainfile(filepath=f)\nrunpy.run_path(a[a.index('--python') + 1])\n");
  writeFileSync(file, `#!/bin/sh\nexec "${python}" "${join(dir, 'stand-in.py')}" "$@"\n`, { mode: 0o755 });
  return file;
}
// Someone with an eye that hangs on the body, a face that blinks, half a hat with a mirror, a hidden sketch, a walk an agent made, and a run and a nod
// in bones that turn each in another way
const SOMEONE = `import bpy, sys
from math import sin
blend, glb = sys.argv[sys.argv.index('--') + 1:]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
arm = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', arm); bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for n, z in (('hips', 1), ('thigh.L', .9), ('head', 1.5)):
    b = arm.edit_bones.new(n); b.head = (0, 0, z); b.tail = (0, .1, z + .3)
bpy.ops.object.mode_set(mode='OBJECT')
rig.pose.bones['thigh.L'].rotation_mode = 'XYZ'; rig.pose.bones['head'].rotation_mode = 'AXIS_ANGLE'
def part(name, parent, skin=True):
    m = bpy.data.meshes.new(name); m.from_pydata([(0, 0, 0), (1, 0, 0), (0, 0, 1)], [], [(0, 1, 2)]); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); o.parent = parent
    if skin: o.modifiers.new('A', 'ARMATURE').object = rig; o.vertex_groups.new(name='hips').add([0, 1, 2], 1, 'REPLACE')
    return o
body = part('body', rig); part('eye', body, False); face = part('face', rig); hat = part('hat', rig); hat.modifiers.new('M', 'MIRROR'); sketch = part('sketch', rig); part('tree', None, False)
face.shape_key_add(name='Basis'); face.shape_key_add(name='blink').data[0].co.z = .5
rig.animation_data_create()
def act(name, bone, path, value):
    a = bpy.data.actions.new(name); a.use_fake_user = True; rig.animation_data.action = a; b = rig.pose.bones[bone]
    for i in range(11): setattr(b, path, value(i)); b.keyframe_insert(path, frame=i * 2)
act('walk', 'thigh.L', 'rotation_euler', lambda i: (sin(i) * .2, 0, 0)); act('run', 'thigh.L', 'rotation_euler', lambda i: (sin(i), 0, 0)); act('nod', 'head', 'rotation_axis_angle', lambda i: (sin(i) * .5, 1, 0, 0))
for o in bpy.context.scene.objects: o.select_set(o.name not in ('sketch', 'tree'))
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_force_sampling=True)
sketch.hide_set(True)
bpy.ops.wm.save_as_mainfile(filepath=blend)
`;
/** What a model holds: its parts, their corners, and the turns of each movement. */
function glbOf(file) {
  const b = readFileSync(file), long = b.readUInt32LE(12), g = JSON.parse(b.toString('utf8', 20, 20 + long)), from = 28 + long;
  const read = i => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], at = from + (v.byteOffset ?? 0) + (a.byteOffset ?? 0); return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, x) => b.readFloatLE(at + (k * n + x) * 4))); };
  return {
    parts: Object.fromEntries(g.nodes.filter(n => 'mesh' in n).map(n => { const [p] = g.meshes[n.mesh].primitives; return [n.name, { corners: g.accessors[p.attributes.POSITION].count, shapes: p.targets?.length ?? 0 }]; })),
    moves: Object.fromEntries(g.animations.map(a => [a.name, Object.fromEntries(a.channels.filter(c => c.target.path === 'rotation').map(c => [g.nodes[c.target.node].name, read(a.samplers[c.sampler].output)]))])),
  };
}
test('Blender puts a walk in, and everything else in the model stays as it was', { timeout: 170_000 }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'put-real-')), script = join(kit, 'templates/plugins/characters/skills/characters/put.mjs'), [blend, glb, move, make] = ['nel.blend', 'nel.glb', 'move.json', 'make.py'].map(f => join(dir, f));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const program = realBlender(dir);
  if (!program) return t.skip('there is no Blender here');
  writeFileSync(make, SOMEONE);
  const made = spawnSync(program, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', make, '--', blend, glb], { encoding: 'utf8' });
  assert.ok(existsSync(blend) && existsSync(glb), made.stdout + made.stderr);
  const put = swing => {
    const turns = Array.from({ length: 13 }, (_, i) => { const a = Math.sin(i / 12 * 2 * Math.PI) * swing / 2; return [Math.cos(a), Math.sin(a), 0, 0]; });
    writeFileSync(move, JSON.stringify({ name: 'walk', fps: 30, frames: 24, metres: .6, bones: { hips: turns, 'thigh.L': turns, head: turns }, hips: turns.map(() => [0, 0, .01]) }));
    const { stdout, stderr } = spawnSync(process.execPath, [script, blend, move, glb], { encoding: 'utf8', env: { ...process.env, BLENDER: program } });
    assert.ok(stdout, stderr);
    return JSON.parse(stdout);
  };
  const near = (a, b, what) => { assert.equal(a.length, b.length, what); a.forEach((q, i) => assert.ok(Math.abs(Math.abs(q.reduce((n, v, k) => n + v * b[i][k], 0)) - 1) < 1e-4, `${what} at ${i}`)); };
  const was = glbOf(glb), first = put(.8), now = glbOf(glb);
  assert.deepEqual([first.kept, Object.keys(now.moves).sort()], ['walk_before', ['nod', 'run', 'walk', 'walk_before']]);
  assert.deepEqual(now.parts, { body: { corners: 3, shapes: 0 }, eye: { corners: 3, shapes: 0 }, face: { corners: 3, shapes: 1 }, hat: { corners: 4, shapes: 0 } });
  for (const [a, b, bone] of [['run', 'run', 'thigh.L'], ['nod', 'nod', 'head'], ['walk', 'walk_before', 'thigh.L']]) near(now.moves[b][bone], was.moves[a][bone], b);
  // each bone does the same, whatever way it turns in
  const most = bone => Math.max(...now.moves.walk[bone].map(q => 2 * Math.acos(Math.min(1, Math.abs(q.reduce((n, v, k) => n + v * now.moves.walk[bone][0][k], 0))))));
  for (const bone of ['hips', 'thigh.L', 'head']) assert.ok(Math.abs(most(bone) - .8) < .02, `${bone} turns ${most(bone)}`);
  // its own walk makes way, and the one from before stays
  const second = put(.4), last = glbOf(glb);
  assert.deepEqual([second.kept, Object.keys(last.moves).sort()], [undefined, ['nod', 'run', 'walk', 'walk_before']]);
  near(last.moves.run['thigh.L'], was.moves.run['thigh.L'], 'run, after the second time');
  near(last.moves.walk_before['thigh.L'], was.moves.walk['thigh.L'], 'the walk from before');
});

test('a finished sound from another program takes the place of a sketch, and what is the person’s stays', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-take-')), sounds = join(dir, 'sounds'), at = f => join(sounds, f), git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(sounds); mkdirSync(join(dir, 'music')); git('init', '-q');
  const notes = song({ loop: true }), done = join(dir, 'done.wav'), next = join(dir, 'next.wav');
  writeFileSync(at('theme.json'), JSON.stringify(notes)); writeFileSync(at('theme.wav'), (await make(notes)).wav);
  writeFileSync(done, wav(play(song({ bpm: 90 })).sound)); writeFileSync(next, wav(play(song({ bpm: 80 })).sound));
  const how = { by: 'Synkopa', project: join(dir, 'music/theme.synkopa'), loop: true };
  const first = await take(at('theme.wav'), done, how), card = () => JSON.parse(readFileSync(at('theme.from.json'), 'utf8'));
  assert.equal(first.sketch, true);
  assert.ok(readWav(readFileSync(at('theme.wav'))).loops);
  assert.equal(readWav(readFileSync(at('theme.wav'))).frames, readWav(readFileSync(done)).frames);
  assert.deepEqual([card().by, card().project, card().sketch, existsSync(at('theme.json'))], ['Synkopa', '../music/theme.synkopa', notes, false]);
  // a newer one from the same program goes over it, and the first notes stay known
  await take(at('theme.wav'), next, how);
  assert.deepEqual(card().sketch, notes);
  // changed by hand since: only after a yes, and only when git has it
  writeFileSync(at('theme.wav'), wav(play(song({ bpm: 70 })).sound));
  await assert.rejects(take(at('theme.wav'), done, how), /person's own/);
  await assert.rejects(take(at('theme.wav'), done, { ...how, replace: true }), /Commit it first/);
  git('add', '.'); git('commit', '-qm', 'mine');
  await take(at('theme.wav'), done, { ...how, replace: true });
  // a sketch that somebody changed is theirs too
  writeFileSync(at('rock.json'), JSON.stringify(song())); writeFileSync(at('rock.wav'), readFileSync(next));
  await assert.rejects(take(at('rock.wav'), done, how), /person's own/);
  assert.ok(existsSync(at('rock.json')));
  // nothing silent, broken or of another kind gets in
  writeFileSync(join(dir, 'still.wav'), wav(new Float32Array(500))); writeFileSync(join(dir, 'bad.wav'), 'no sound');
  await assert.rejects(take(at('new.wav'), join(dir, 'still.wav'), how), /nothing to hear/);
  await assert.rejects(take(at('new.wav'), join(dir, 'bad.wav'), how), /no WAV/);
  await assert.rejects(take(at('theme.ogg'), done, how), /should be a .ogg/);
  await assert.rejects(take(at('Theme 2.wav'), done, how), /small letters/);
  assert.ok(!existsSync(at('new.wav')));
  const said = spawnSync(process.execPath, [join(kit, 'templates/plugins/music/skills/music/take.mjs'), at('new.wav'), done, '--from', 'FL', 'Studio', '--loop'], { encoding: 'utf8' });
  assert.equal(said.status, 0, said.stderr);
  assert.equal(JSON.parse(readFileSync(at('new.from.json'), 'utf8')).by, 'FL Studio');
});
