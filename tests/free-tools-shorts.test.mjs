// The free tool that films an app (templates/plugins/shorts): its clock, its limits and what it refuses. No browser is started.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { isHere } from '../src/free-tools.mjs';
import { CLOCK, findBrowser, hostRules, localUrl } from '../templates/plugins/shorts/skills/shorts/browser.mjs';
import { flawsOf, planOf } from '../templates/plugins/shorts/skills/shorts/film.mjs';
import { keyOf, lookOf, outOf, readTime } from '../templates/plugins/shorts/skills/shorts/stage.mjs';

/** A page with a clock of its own, that only goes on when the test says so. */
function page() {
  let real = 100;
  const animations = [], errors = [], due = new Map();
  let n = 0;
  const box = { performance: { now: () => real }, document: { timeline: 'usual', getAnimations: () => animations }, reportError: e => errors.push(e.message),
    requestAnimationFrame: fn => { due.set(++n, { fn: () => fn(real), at: real + 16 }); return n; }, cancelAnimationFrame: id => due.delete(id),
    setTimeout: (fn, ms) => { due.set(++n, { fn, at: real + ms }); return n; }, clearTimeout: id => due.delete(id) };
  box.window = box;
  vm.runInNewContext(CLOCK, vm.createContext(box));
  const pass = ms => { real += ms; for (const [id, d] of [...due]) if (d.at <= real) { due.delete(id); d.fn(); } };
  return { box, pass, animations, errors };
}

test('time in the app stands still while it is filmed, and moves by what is asked', () => {
  const { box, pass, errors } = page(), got = [];
  box.setTimeout(() => got.push('early'), 50);
  pass(60);
  box.setTimeout(() => got.push('late'), 100);
  const every = box.setInterval(() => got.push('tick'), 40), day = box.Date.now(), at = box.performance.now();
  box.__hold();
  pass(5000);
  assert.deepEqual([got.join(), box.performance.now()], ['early', at]);
  box.requestAnimationFrame(t => got.push(t - at));
  box.__step(50);
  assert.deepEqual(got, ['early', 'tick', 50]);
  box.__step(50);
  assert.deepEqual(got.slice(3).sort(), ['late', 'tick']);
  box.clearInterval(every);
  box.setTimeout(() => { throw Error('planted'); }, 0);
  box.__step(100);
  assert.deepEqual([errors.join(), got.length, box.Date.now() - day, box.performance.now() - at], ['planted', 5, 200, 200]);
  assert.ok(new box.Date() instanceof box.Date);
  assert.equal(new box.Date(2020, 1, 3).getDate(), 3);
});

test('a timer that starts itself again never stops the film', () => {
  const { box } = page();
  let n = 0;
  const again = () => { n++; box.setTimeout(again, 0); };
  box.__hold(); again(); box.__step(16); box.__step(16);
  assert.equal(n, 3);
});

test('an animation of the app moves with the clock, ends, and one that was paused is left alone', () => {
  const { box, animations } = page();
  const one = (state, endTime) => ({ timeline: 'usual', playState: state, currentTime: 0, playbackRate: 1, effect: { getComputedTiming: () => ({ endTime }) }, pause() { this.playState = 'paused'; }, finish() { this.playState = 'finished'; } });
  const short = one('running', 30), forever = one('running', Infinity), still = one('paused', 30);
  animations.push(short, forever, still);
  box.__hold(); box.__step(20); box.__step(20);
  assert.deepEqual([short.playState, forever.currentTime, still.currentTime], ['finished', 40, 0]);
});

test('only an app on this computer is filmed, and it reaches nothing else unasked', () => {
  for (const ok of ['http://localhost:5173', 'http://127.0.0.1:80/x', 'http://[::1]:4000', 'https://shop.localhost']) assert.ok(localUrl(ok));
  for (const no of ['https://example.com', 'http://localhost.example.com', 'http://127.0.0.1@example.com', 'file:///C:/x.html', 'recipes', 'http://192.168.0.2']) assert.throws(() => localUrl(no), Error, no);
  assert.equal(hostRules(['tiles.example.com']), 'MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE *.localhost , EXCLUDE 127.0.0.1 , EXCLUDE [::1] , EXCLUDE tiles.example.com');
  for (const no of ['*', 'a.com , EXCLUDE *', 'https://a.com', '']) assert.throws(() => hostRules([no]), /no host name/, no);
  assert.throws(() => findBrowser({ PATH: '' }, () => false), /CHROME_PATH/);
  assert.match(findBrowser({ PATH: '' }, f => /Edge/.test(f)), /Microsoft Edge/);
});

test('a mistake in short.mjs is said before anything is filmed', () => {
  const good = { name: 'my-short', url: 'http://localhost:1', scenes: { a: () => {} }, short: ['a'] };
  assert.equal(planOf(good).width, 432);
  for (const [more, why] of [[{ url: 'https://example.com' }, /somewhere else/], [{ width: 400 }, /360, 432, 540/], [{ short: ['b'] }, /no scene "b"/], [{ short: ['toString'] }, /no scene/], [{ scenes: { '../a': () => {} } }, /small letters/], [{ name: '../x' }, /name of the video/], [{ name: 'a' }, /can't have the name/], [{ look: { accent: 'red;}' } }, /colour/], [{ scenes: {} }, /no scenes/]]) assert.throws(() => planOf({ ...good, ...more }), why);
  assert.throws(() => planOf(undefined), /export default/);
  assert.equal(lookOf({ ink: '#000' }).ink, '#000');
});

test('words stay clear of the buttons of the apps, and long enough to read', () => {
  const box = { left: 40, right: 500, top: 92, bottom: 180 };
  assert.equal(outOf(box), null);
  assert.deepEqual([{ top: 20 }, { bottom: 900 }, { left: 5 }, { right: 530 }, { bottom: 600 }].map(m => outOf({ ...box, ...m })), ['too high', 'too low', 'too wide', 'under the buttons on the right', 'under the buttons on the right']);
  assert.ok(readTime('Walk through it before it is built') > readTime('Look') && readTime('Look') === 0.8);
});

test('a key is told to the app as a real keyboard does', () => {
  const said = k => { const { code, windowsVirtualKeyCode: n } = keyOf(k); return [code, n]; };
  assert.deepEqual(['1', 'w', 'W', 'Shift', 'Backspace', ' ', 'Enter'].map(said), [['Digit1', 49], ['KeyW', 87], ['KeyW', 87], ['ShiftLeft', 16], ['Backspace', 8], ['Space', 32], ['Enter', 13]]);
  assert.throws(() => keyOf('Hyper'), /no key/);
});

test('it also starts through a link to its folder', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio shorts ')), link = join(dir, 'link');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(fileURLToPath(new URL('../templates/plugins/shorts/skills/shorts', import.meta.url)), link, 'junction');
  const r = spawnSync(process.execPath, [join(link, 'film.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Use: node film\.mjs/);
});

test('Edge in its usual folder on Windows counts as a browser', t => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio shorts '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'Microsoft/Edge/Application'), { recursive: true });
  writeFileSync(join(dir, 'Microsoft/Edge/Application/msedge.exe'), '');
  assert.ok(isHere({ places: ['%ProgramFiles(x86)%/Microsoft/Edge/Application/msedge.exe'] }, { 'ProgramFiles(x86)': dir }));
});

test('what stands still and what jumps is read from FFmpeg', () => {
  assert.deepEqual(flawsOf('[freezedetect @ 1] lavfi.freezedetect.freeze_start: 1.5\n[freezedetect @ 1] lavfi.freezedetect.freeze_duration: 0.9\n[freezedetect @ 1] lavfi.freezedetect.freeze_start: 4\n[Parsed_showinfo_1 @ 2] n: 0 pts: 1 pts_time:2.25 duration: 1\n'), { stills: [[1.5, 0.9], [4, null]], jumps: [2.25], rushes: [] });
  // a swipe is no jump, and a flash is one
  assert.deepEqual(flawsOf([1, 1.0167, 1.0333, 3, 3.05].map(t => `[Parsed_showinfo_1 @ 2] n: 0 pts_time:${t} x`).join('\n')).jumps, [3]);
  assert.deepEqual(flawsOf([1, 1.0625, 1.125].map(t => `[Parsed_showinfo_1 @ 2] n: 0 pts_time:${t} x`).join('\n')).rushes, [[1, 0.125]]);
});

test('a film that is stopped takes along what it started and what was half written', { skip: process.platform === 'win32' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-leave-')), part = join(dir, 'a.part.mp4');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const leave = new URL('../templates/plugins/shorts/skills/shorts/leave.mjs', import.meta.url).href;
  // sh stands for Chrome, and the sleep for one of the programs Chrome starts itself
  writeFileSync(join(dir, 'film.mjs'), `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { endsWithUs, goesWithUs } from ${JSON.stringify(leave)};
goesWithUs(${JSON.stringify(part)}); writeFileSync(${JSON.stringify(part)}, 'half'); const c = endsWithUs(spawn('sh', ['-c', 'sleep 60 & echo $!; wait'], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] })); c.stdout.pipe(process.stdout);`);
  const film = spawn(process.execPath, [join(dir, 'film.mjs')], { stdio: ['ignore', 'pipe', 'inherit'] });
  const pid = Number(String((await once(film.stdout, 'data'))[0]).trim());
  assert.ok(pid > 0 && existsSync(part));
  film.kill('SIGTERM');
  await once(film, 'exit');
  assert.equal(existsSync(part), false);
  // it is gone, or a dead one that nobody took away yet
  const runs = () => { try { process.kill(pid, 0); return !/^State:\s+Z/m.test(existsSync(`/proc/${pid}/status`) ? readFileSync(`/proc/${pid}/status`, 'utf8') : ''); } catch { return false; } };
  for (let i = 0; i < 20 && runs(); i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(runs(), false);
});
