import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { findExpo, openExpo, ownNative, readExpo } from '../src/engine/expo';
import type { PhoneState } from '../src/shared/phone';

const made: string[] = [];
function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'cairvio-expo-'));
  made.push(root);
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
  return root;
}
afterEach(() => { for (const m of made.splice(0)) rmSync(m, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
const pack = (...names: string[]) => JSON.stringify({ dependencies: Object.fromEntries(names.map((n) => [n, '1'])) });
/** A dev server that says what the real one says. */
const CLI = `const http = require('http'); const a = process.argv.slice(2);
if (a[0] === 'whoami') process.exit(1);
if (process.env.EXPO_FAILS) { console.error('CommandError: port is taken token=S3CRET'); process.exit(1); }
http.createServer((q, r) => { if (q.url === '/ios') { console.log('iOS Bundled 4785ms index.ts (703 modules)'); console.log(' LOG  hello { a: 1 }\\n LOG  hello { a: 1 }'); console.log(' ERROR  TypeError: boom\\n    at App (App.tsx:3:4) password=S3CRET'); } if (q.url === '/busy') { let n = 0; console.log(' ERROR  first'); setInterval(() => console.log(' LOG  tick ' + n++), 40); } r.end('packager-status:running ' + a.join(' ') + ' ' + process.env.REACT_NATIVE_PACKAGER_HOSTNAME); }).listen(Number(a[a.indexOf('--port') + 1]));`;
const APP = { 'package.json': pack('expo', 'react-native'), 'app.json': '{}', 'node_modules/expo/package.json': '{"version":"57.0.34"}', 'node_modules/expo/bundledNativeModules.json': '{"react-native-svg":"1","expo-dev-client":"1"}', 'node_modules/expo/bin/cli': CLI };

it('finds the Expo app, also as a part of a project, and no other', async () => {
  const whole = project(APP), part = project({ 'package.json': pack('vite'), 'apps/mobile/package.json': pack('expo'), 'apps/mobile/app.config.ts': '' });
  expect(await findExpo(whole)).toEqual({ folder: whole, whole: true });
  expect(await findExpo(part)).toEqual({ folder: join(part, 'apps', 'mobile'), whole: false });
  expect(await findExpo(project({ 'package.json': pack('react-native') }))).toBeNull();
});
it('names what Expo Go does not have in it', async () => {
  const root = project({ ...APP, 'package.json': pack('expo', 'react-native-svg', 'left-pad', '@maplibre/maplibre-react-native', 'expo-dev-client'),
    'node_modules/react-native-svg/package.json': '{}', 'node_modules/react-native-svg/ios/a.m': '', 'node_modules/left-pad/package.json': '{}', 'node_modules/@maplibre/maplibre-react-native/package.json': '{}', 'node_modules/@maplibre/maplibre-react-native/android/build.gradle': '', 'modules/router/expo-module.config.json': '{}' });
  expect(await ownNative(root)).toEqual(['@maplibre/maplibre-react-native', 'expo-dev-client', 'router']);
});
it('reads what the dev server prints', () => {
  expect(readExpo('Starting Metro Bundler\n\x1b[32miOS\x1b[0m Bundled 90ms index.ts\n WARN  careful\nsecond\n LOG  ok\nAndroid Bundling failed 12ms\nUnable to resolve "x"')).toEqual([
    { kind: 'built', device: 'iPhone', ms: 90 }, { kind: 'log', level: 'warn', text: 'careful\nsecond' }, { kind: 'log', level: 'info', text: 'ok' }, { kind: 'log', level: 'error', text: 'The app could not be built\nUnable to resolve "x"' }]);
});
it('starts the dev server, shows what it tells, and stops it', async () => {
  let last: PhoneState | null = null;
  const door = await openExpo({ folder: project(APP), address: '127.0.0.1', go: async () => 58, changed: (s) => { last = s; } });
  const base = door.state().url.replace('exp:', 'http:');
  try {
    expect(door.state()).toMatchObject({ phone: null, expo: { sdk: 57, store: 58, native: [], account: false } });
    expect(await (await fetch(`${base}/`)).text()).toMatch(/start --go --lan --port \d+ 127\.0\.0\.1$/);
    await fetch(`${base}/ios`);
    await vi.waitFor(() => expect(last).toMatchObject({ phone: { device: 'iPhone', live: true }, errors: 1 }), { timeout: 3000 });
    expect(last!.events.map((e) => e.kind === 'log' && [e.text, e.times ?? 1])).toEqual([['App built for the iPhone in 4.8 s', 1], ['hello { a: 1 }', 2], ['TypeError: boom\n    at App (App.tsx:3:4) password=•••', 1]]);
  } finally { await door.close(); }
  await expect(fetch(base)).rejects.toThrow();
});
it('keeps up with an app that never stops talking', async () => {
  let last: PhoneState | null = null;
  const door = await openExpo({ folder: project(APP), address: '127.0.0.1', go: async () => null, changed: (s) => { last = s; } });
  try {
    await fetch(`${door.state().url.replace('exp:', 'http:')}/busy`);
    await vi.waitFor(() => expect(last!.events.length).toBeGreaterThan(20), { timeout: 4000 });
    expect(last!.events.slice(0, 20).map((e) => e.kind === 'log' && e.text)).toEqual(['first', ...Array.from({ length: 19 }, (_, i) => `tick ${i}`)]);
  } finally { await door.close(); }
});
it('leaves nothing running when it is stopped before it was ready', async () => {
  const stop = new AbortController(), slow = CLI.replace('http.createServer', "require('fs').writeFileSync('pid', String(process.pid)); setInterval(() => {}, 1000); if (0) http.createServer");
  const folder = project({ ...APP, 'node_modules/expo/bin/cli': slow });
  const opening = expect(openExpo({ folder, address: '127.0.0.1', go: async () => null, changed: () => {}, signal: stop.signal })).rejects.toThrow();
  const pid = await vi.waitFor(() => { const n = Number(readFileSync(join(folder, 'pid'), 'utf8')); expect(n).toBeGreaterThan(0); return n; }, { timeout: 5000 });
  stop.abort();
  await opening;
  await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 4000 });
});
it.runIf(process.platform === 'win32')('has ended its helpers too before the program itself can be gone', async () => {
  const helped = CLI.replace('http.createServer', "require('fs').writeFileSync('pid', String(require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }).pid)); http.createServer");
  const folder = project({ ...APP, 'node_modules/expo/bin/cli': helped });
  const door = await openExpo({ folder, address: '127.0.0.1', go: async () => null, changed: () => {} });
  const pid = Number(readFileSync(join(folder, 'pid'), 'utf8'));
  expect(() => process.kill(pid, 0)).not.toThrow();
  // not waited for: that is what a program that closes does
  const closing = door.close();
  const left = (() => { try { process.kill(pid, 0); return true; } catch { return false; } })();
  await closing;
  expect(left).toBe(false);
});
it('says why when it does not start, and starts nothing that cannot open', async () => {
  vi.stubEnv('EXPO_FAILS', '1');
  await expect(openExpo({ folder: project(APP), address: '127.0.0.1', go: async () => null, changed: () => {} })).rejects.toThrow('port is taken token=•••');
  const door = await openExpo({ folder: project({ ...APP, 'package.json': pack('expo', 'expo-dev-client') }), address: '127.0.0.1', go: async () => null, changed: () => {} });
  expect(door.state().expo!.native).toEqual(['expo-dev-client']);
  vi.unstubAllEnvs();
  await expect(openExpo({ folder: project({ 'package.json': pack('expo') }), address: '127.0.0.1', go: async () => null, changed: () => {} })).rejects.toThrow('not installed');
});
it('never shows the last half of a secret when a long talk is cut', async () => {
  const talks = CLI.replace('http.createServer', "process.stdout.write('password=' + 'kq7w'.repeat(2500) + '\\nport is taken\\n', () => process.exit(1)); if (0) http.createServer");
  const said = await openExpo({ folder: project({ ...APP, 'node_modules/expo/bin/cli': talks }), address: '127.0.0.1', go: async () => null, changed: () => {} }).then(() => '', (e: Error) => e.message);
  expect(said).toContain('port is taken');
  expect(said).not.toContain('kq7w');
});
