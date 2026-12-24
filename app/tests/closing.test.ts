import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { expect, it, onTestFinished, vi } from 'vitest';
import { answers } from '../src/engine/live';
import { freePort } from '../src/engine/ports';
import { closedBy, Closer, comesBack, mainWay, startHint } from '../src/engine/closing';
import { doesToApp } from '../src/engine/steps';
import { standsStill, Workshop } from '../src/engine/workshop';
import type { Item } from '../src/shared/types';

it('knows what a command does to the running app', () => {
  for (const c of ['cairvio session --finish card-1 --subject "x"', 'node workflow/scripts/session.mjs --finish a', 'npm run session -- --drop a']) expect(doesToApp(c), c).toBe('ended');
  for (const c of ['cairvio session --rest a', 'kill 123', 'taskkill /PID 4 /F', 'Stop-Process -Id 4', 'npx kill-port 8788', 'lsof -ti:3000 | xargs kill -9', 'fuser -k 3000/tcp', 'powershell -Command "Stop-Process -Id 4"']) expect(doesToApp(c), c).toBe('stopped');
  for (const c of ['cairvio session --serve a', 'kill 12; npm run dev &']) expect(doesToApp(c), c).toBe('started');
  for (const c of ['git commit -m "kill the app"', 'npm test', 'cat skill.md']) expect(doesToApp(c), c).toBeNull();
});

it('counts only what the agent closed since the person last spoke, and didn’t start again', () => {
  const you = (heard?: 'read'): Item => ({ id: 'y', kind: 'you', text: 'yes', ...(heard ? { heard } : {}) });
  const step = (more: object): Item => ({ id: 'w', kind: 'work', steps: [{ id: 's', kind: 'run', label: 'x', state: 'ok', ...more }] }) as Item;
  const ran = (detail: string, state = 'busy') => step({ detail, state }), end = 'cairvio session --finish a';
  const how = (items: Item[]) => closedBy(items)?.how ?? null;
  expect([how([you(), ran(end)]), how([ran(end), you()]), how([you(), ran('kill 1')]), how([you(), ran('ls')])]).toEqual(['ended', null, 'stopped', null]);
  expect([how([you(), ran(end), you('read')]), how([you(), ran(end, 'failed')]), how([you(), ran('kill 1'), ran('npm run dev')])]).toEqual(['ended', null, null]);
  expect(how([you(), step({ kind: 'other', label: 'KillShell' })])).toBe('stopped');
});

it('starts the finished app with its plain start too, and tells the agent', () => {
  const of = (scripts: object) => { const dir = mkdtempSync(join(tmpdir(), 'closing-')); writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts })); return dir; };
  const plain = of({ start: 'node server.js' });
  expect([mainWay(plain)?.command, mainWay(of({ dev: 'vite', start: 'node x' }))?.command, mainWay(of({ start: 'electron .' })), mainWay(of({}))]).toEqual(['npm run start', 'npm run dev', null, null]);
  writeFileSync(join(plain, 'cairvio.json'), '{}');
  const named = of({ start: 'node x' });
  writeFileSync(join(named, 'cairvio.json'), '{"session":{"mainPort":9100}}');
  expect([mainWay(plain)?.port, mainWay(named)?.port, mainWay(of({ dev: 'vite' }))?.port]).toEqual([8787, 9100, undefined]);
  expect(standsStill(plain, { command: 'npm run start' })).toBe(true);
  expect([startHint(plain).includes('terminal'), startHint(of({}))]).toEqual([true, '']);
});

it('opens the finished app at the address it always has, and elsewhere when another app is there', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'closing-')), port = await freePort('127.0.0.1');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { start: 'node server.mjs' } }));
  writeFileSync(join(dir, 'server.mjs'), "import { createServer } from 'node:http'; createServer((q, a) => a.end('hi')).listen(Number(process.env.PORT), '127.0.0.1');");
  writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ session: { mainPort: port } }));
  const shop = new Workshop(() => process.env, 15_000);
  onTestFinished(() => shop.stopAll());
  expect(await shop.start('a', dir, mainWay(dir)!)).toEqual({ url: `http://127.0.0.1:${port}/` });
  shop.stop('a');
  await vi.waitFor(async () => expect(await answers(`http://127.0.0.1:${port}/`)).toBe(false), 5000);
  const other = createServer((_q, a) => a.end('other')).listen(port, '127.0.0.1');
  onTestFinished(() => { other.close(); });
  await new Promise((r) => other.once('listening', r));
  const got = await shop.start('b', dir, mainWay(dir)!);
  expect('url' in got && got.url !== `http://127.0.0.1:${port}/`).toBe(true);
}, 40_000);

it('doesn’t blame a step that closed something else for a crash later', () => {
  const by = (step: string, over = true) => ({ how: 'stopped' as const, step, over });
  const one = new Closer();
  // it can take a moment to close, and then it was that step
  one.up(by('a', false), 0); one.up(by('a'), 1000); one.up(by('a'), 2000);
  expect(one.gone(by('a'), false)).toBe('stopped');
  one.up(by('a'), 4000);
  expect([one.gone(by('a'), false), one.gone(by('b'), false), one.gone(null, false)]).toEqual([null, 'stopped', null]);
  // it waits for a yes, or is at it
  expect([one.gone(by('c', false), false), one.gone(by('c', false), true)]).toEqual([null, 'stopped']);
  // it came back from it
  const two = new Closer();
  two.up(by('a'), 0, true);
  expect(two.gone(by('a'), false)).toBeNull();
});

it('says that the app is gone when nobody is bringing it back, also beside a talk that isn’t committed', () => {
  const is = (more: Partial<Parameters<typeof comesBack>[0]>) => comesBack({ down: 9000, meant: false, watched: false, committed: false, working: false, starting: false, ...more });
  expect([is({}), is({ down: 7000 }), is({ working: true }), is({ starting: true }), is({ working: true, committed: true })]).toEqual([false, true, true, true, false]);
  expect([is({ watched: true }), is({ watched: true, down: 21_000 }), is({ meant: true, down: 1000 }), is({ meant: true, working: true })]).toEqual([true, false, true, false]);
});

it('starts an app again that is gone while what watches it still runs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-fell-')), way = { command: 'node watcher.js' }, shop = new Workshop(() => process.env, 15_000);
  onTestFinished(() => { shop.stop('a'); });
  writeFileSync(join(dir, 'app.js'), "require('http').createServer((_q, a) => a.end('here')).listen(Number(process.env.PORT), '127.0.0.1'); require('fs').writeFileSync('pid', String(process.pid));");
  writeFileSync(join(dir, 'watcher.js'), "require('child_process').spawn(process.execPath, ['app.js'], { stdio: 'inherit' }); setInterval(() => {}, 1000);");
  const starting = shop.start('a', dir, way);
  await vi.waitFor(() => expect(shop.comes('a')).toBe(true));
  const got = await starting as { url: string };
  expect([shop.comes('a'), await shop.fell('a')]).toEqual([false, false]);
  process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')));
  await vi.waitFor(async () => expect(await shop.fell('a')).toBe(true), 5000);
  expect(await shop.revive('a', dir, way)).toEqual(got);
  expect(await answers(got.url)).toBe(true);
  expect(await shop.fell('a')).toBe(false);
}, 40_000);
