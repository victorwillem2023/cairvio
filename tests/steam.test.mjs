// Getting a game ready for Steam (templates/plugins/steam). No Steam account is used, and nothing is sent.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { buildFile, dates, finished, pictures, sizeOf, soonest, texts } from '../templates/plugins/steam/skills/steam/steam.mjs';

const script = join(import.meta.dirname, '../templates/plugins/steam/skills/steam/steam.mjs'), run = (...a) => { const r = spawnSync(process.execPath, [script, ...a], { encoding: 'utf8' }); return { ...r, said: r.stdout + r.stderr }; };
function project(t, files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cairvio steam '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, files);
  return root;
}
const put = (root, files) => { for (const [f, what] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), what); } };
const png = (w, h, clear = false) => { const b = Buffer.alloc(40); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b[24] = 8; b[25] = clear ? 6 : 2; return b; };
const jpg = (w, h) => { const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 0, 0, 0]); b.writeUInt16BE(h, 13); b.writeUInt16BE(w, 15); return b; };

test('the size of a picture is read from the picture', () => {
  assert.deepEqual([sizeOf(png(920, 430)), sizeOf(jpg(184, 184)), sizeOf(Buffer.from('no picture at all'))], [{ kind: 'png', w: 920, h: 430, clear: false }, { kind: 'jpg', w: 184, h: 184, clear: false }, null]);
});

test('pictures that are missing or have another size are named, and good ones pass', t => {
  const good = { 'header.png': png(920, 430), 'small.jpg': jpg(462, 174), 'main.png': png(1232, 706), 'vertical.png': png(748, 896), 'library-capsule.png': png(600, 900), 'library-header.png': png(920, 430), 'library-hero.png': png(3840, 1240), 'icon.jpg': jpg(184, 184), 'library-logo.png': png(1280, 400, true), 'shortcut.png': png(256, 256), ...Object.fromEntries([1, 2, 3, 4, 5].map(n => [`screenshots/${n}.jpg`, jpg(1920, 1080)])) };
  const root = project(t, good);
  assert.deepEqual(pictures(root), []);
  assert.equal(pictures(join(root, 'none')).length, 11);
  put(root, { 'header.png': png(460, 215), 'library-logo.png': png(1280, 400), 'screenshots/5.jpg': jpg(1920, 1200) });
  assert.deepEqual(pictures(root).map(p => p.split(' ')[0]), ['header.png', 'library-logo.png', 'screenshots/5.jpg']);
});

test('what Steam refuses in a text is named', () => {
  const of = (short, about = 'Sail home.', ai = 'None.') => texts(f => ({ 'short.txt': short, 'about.txt': about, 'ai.txt': ai })[f]);
  assert.deepEqual(of('A quiet game about sailing home.'), { out: [], look: [] });
  assert.equal(of(null, null, null).out.length, 3);
  const { out, look } = of('Out now!', 'See www.example.com, only 10€.');
  assert.match(out.join('\n'), /^about\.txt has a link, "www\.example\.com[^\n]*$/);
  assert.match(look.join('\n'), /"Out now"[^]*"10€"/);
  assert.match(of('a'.repeat(301)).out[0], /301 characters/);
});

test('a finished game with something in it that players should never get is stopped', t => {
  const root = project(t, { 'out/Boat.exe': 'MZ rest', 'out/Boat.pdb': 'x', 'out/data/words.json': '{}' }), say = () => finished(root, { depot: 1, folder: 'out', start: 'Boat.exe' });
  assert.deepEqual([say().out, say().notes.length, say().size], [[], 1, 9]);
  put(root, { 'out/steam_appid.txt': '480', 'out/.env': 'A=1', 'out/data/set.json': `{"key":"ghp_${'a'.repeat(36)}"}`, 'out/Boat_BurstDebugInformation_DoNotShip/a.txt': '', 'out/Boat.exe': 'no' });
  assert.equal(say().out.length, 5, say().out.join('\n'));
  const other = project(t, { 'out/bin/Boat.exe': 'MZ', 'out/lib/cacert.pem': '-----BEGIN CERTIFICATE-----\nabc', 'out/jose.js': 'x = "-----BEGIN PRIVATE KEY-----"', 'out/WinPixEventRuntime.dll': '' }), at = more => finished(other, { folder: 'out', start: '.\\bin\\Boat.exe', ...more }).out;
  assert.deepEqual(at(), [], 'a list of certificates, a library that names a key, and Unreal');
  put(other, { 'out/resources/app.asar': Buffer.concat([Buffer.alloc((4 << 20) - 10), Buffer.from(`ghp_${'a'.repeat(36)}`)]), 'out/Boat_BackUpThisFolder_ButDontShipItWithYourGame/a.cpp': '', 'out/UnityPlayer.dll': '' });
  assert.equal(at().length, 3, at().join('\n'));
  assert.equal(at({ allow: ['resources/app.asar'] }).length, 2);
  assert.match(finished(root, { folder: 'gone', start: 'a' }).out[0], /isn't in gone yet/);
});

test('the file to try sends nothing, and no version goes to all players by itself', () => {
  const set = { app: 1000, builds: [{ depot: 1002, folder: 'win' }, { depot: 1001, folder: 'mac' }], beta: 'testers' }, how = { root: '/a b', output: '/a b/log', version: 'v1' };
  const only = buildFile(set, { ...how, only: true }), real = buildFile(set, { ...how, only: false });
  assert.match(only, /"Preview" "1"/); assert.doesNotMatch(only, /SetLive/);
  assert.match(real, /"Preview" "0"/); assert.match(real, /"SetLive" "testers"/);
  assert.match(real, /"1002"\n\t\t\{\n\t\t\t"ContentRoot" "[^"]*win"\n\t\t\t"FileMapping"\n\t\t\t\{\n\t\t\t\t"LocalPath" "\*"/);
  assert.equal(real.split('{').length, real.split('}').length);
  assert.throws(() => buildFile({ ...set, beta: 'default' }, how), /never goes to all players/);
  assert.throws(() => buildFile(set, { ...how, version: 'a"b' }), /can't hold/);
});

test('each step has its last day, counted back from the release', () => {
  const all = dates('2027-05-03');
  assert.deepEqual(all.map(d => d.day), ['2027-03-22', '2027-04-03', '2027-04-08', '2027-04-19', '2027-04-19', '2027-05-03']);
  assert.throws(() => dates('2027-02-30'), /Give the release/);
  assert.equal(dates(soonest('2026-12-25'))[0].day >= '2026-12-25', true);
});

test('from a new project to the files for Steam', t => {
  const root = project(t);
  assert.match(run('check', root).stderr, /no steam\/steam\.json yet/);
  assert.equal(run('start', root).status, 0);
  assert.match(run('start', root).stderr, /there already/);
  assert.equal(run('check', root).status, 1);
  assert.match(run('files', root).stderr, /First repair this/);
  put(root, { 'dist/windows/Game.exe': 'MZ' });
  assert.match(run('files', root).stderr, /numbers of the app/);
  put(root, { 'steam/steam.json': JSON.stringify({ app: 10, builds: [{ depot: 11, folder: 'dist/windows', start: 'Game.exe' }] }) });
  const r = run('files', root);
  assert.equal(r.status, 0, r.said);
  assert.match(r.stdout, /only after the owner says yes/);
  assert.match(readFileSync(join(root, 'dist/steam/try.vdf'), 'utf8'), /"Preview" "1"/);
  assert.equal(readFileSync(join(root, 'dist/steam/.gitignore'), 'utf8'), '*\n');
  assert.equal(run('dates', root).status, 0);
});
