import { execFile, spawn } from 'node:child_process';
import { access, readdir, readFile } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { MOST_EVENTS, type ExpoApp, type PhoneEvent, type PhoneState } from '../shared/phone';
import { lanAddress, type Door } from './phone';
import { short } from './phone-log';
import { endTree } from './workshop';

const there = (path: string) => access(path).then(() => true, () => false);
const json = async (path: string) => { try { return JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>; } catch { return null; } };
const needs = (pack: Record<string, unknown> | null) => Object.keys((pack?.dependencies ?? {}) as Record<string, string>);

/** The Expo app of a project: the project itself, or one part of it. */
export async function findExpo(root: string): Promise<{ folder: string; whole: boolean } | null> {
  const parts = await Promise.all(['apps', 'packages'].map((d) => readdir(join(root, d), { withFileTypes: true }).then((l) => l.filter((e) => e.isDirectory()).map((e) => join(d, e.name)), () => [])));
  for (const part of ['', 'mobile', 'app', ...parts.flat()]) {
    const folder = join(root, part);
    if (!needs(await json(join(folder, 'package.json'))).includes('expo')) continue;
    if ((await Promise.all(['app.json', 'app.config.js', 'app.config.ts'].map((f) => there(join(folder, f))))).some(Boolean)) return { folder, whole: !part };
  }
  return null;
}
/** A package can be installed beside the app, or higher up in a project with more parts. */
async function installed(name: string, from: string): Promise<string | null> {
  for (let at = from; ; at = dirname(at)) {
    const path = join(at, 'node_modules', name);
    if (await there(join(path, 'package.json'))) return path;
    if (dirname(at) === at) return null;
  }
}
/** Expo knows the right version of these, but Expo Go doesn't have them in it. */
const NOT_IN_GO = new Set(['expo-dev-client', 'expo-maps', 'expo-widgets', 'expo-brownfield', 'react-native-bootsplash']);

/** What Expo Go can't run of this app: parts with code for the phone itself that are not in Expo Go. */
export async function ownNative(folder: string): Promise<string[]> {
  const expo = await installed('expo', folder);
  const known = new Set(Object.keys((expo && await json(join(expo, 'bundledNativeModules.json'))) ?? {}));
  const native = async (path: string) => { const files = await readdir(path).catch(() => [] as string[]); return files.some((f) => f === 'ios' || f === 'android' || f === 'expo-module.config.json' || f.endsWith('.podspec')); };
  const packages = await Promise.all(needs(await json(join(folder, 'package.json'))).filter((n) => n !== 'expo' && (!known.has(n) || NOT_IN_GO.has(n))).map(async (n) => {
    const path = NOT_IN_GO.has(n) ? null : await installed(n, folder);
    return NOT_IN_GO.has(n) || (path && await native(path)) ? n : null;
  }));
  const own = await readdir(join(folder, 'modules')).catch(() => [] as string[]);
  const mine = await Promise.all(own.map(async (n) => (await there(join(folder, 'modules', n, 'expo-module.config.json')) ? n : null)));
  return [...packages, ...mine].filter((n) => n !== null);
}

/** The Expo SDK that Expo Go in Apple's App Store runs now: the first number of its version. Apple only hears which app is asked for. */
export async function goOnIphone(): Promise<number | null> {
  try {
    const r = await fetch('https://itunes.apple.com/lookup?id=982107779', { signal: AbortSignal.timeout(4000) });
    const major = Number(/^(\d+)\./.exec(String((await r.json() as { results?: { version?: unknown }[] }).results?.[0]?.version))?.[1]);
    return Number.isInteger(major) ? major : null;
  } catch { return null; }
}

const LEVEL = { LOG: 'info', INFO: 'info', DEBUG: 'info', WARN: 'warn', ERROR: 'error' } as const;
export type Said = { kind: 'log'; level: 'info' | 'warn' | 'error'; text: string } | { kind: 'built'; device: string; ms: number };
/** What the dev server printed, as whole messages. A message can run over more lines; its own lines start the next one. */
export function readExpo(output: string): Said[] {
  const out: Said[] = [];
  let last: Extract<Said, { kind: 'log' }> | null = null;
  for (const line of output.replace(/\x1b\[[\d;]*[A-Za-z]/g, '').split(/\r?\n/)) {
    const log = /^ (LOG|INFO|DEBUG|WARN|ERROR) {2}(.*)$/.exec(line);
    const built = /^\W*(iOS|Android) Bundled (\d+)ms/.exec(line), failed = /^\W*(?:iOS|Android) Bundling failed/.test(line);
    if (built) { out.push({ kind: 'built', device: built[1] === 'iOS' ? 'iPhone' : 'Android phone', ms: Number(built[2]) }); last = null; }
    else if (log || failed) out.push(last = { kind: 'log', level: log ? LEVEL[log[1] as keyof typeof LEVEL] : 'error', text: log ? log[2]! : 'The app could not be built' });
    else if (last && line.trim()) last.text += `\n${line}`;
  }
  return out;
}

const freePort = () => new Promise<number>((ok, no) => {
  const s = createServer().once('error', no).listen(0, () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); });
});
const run = (folder: string, cli: string, args: string[]) => new Promise<boolean>((ok) => { execFile('node', [cli, ...args], { cwd: folder, windowsHide: true, timeout: 20_000 }, (e) => ok(!e)); });

/** Starts the project's own Expo dev server for Expo Go on a phone in the same network. The phone talks to that server itself, so only what the server tells can be shown. */
export async function openExpo(o: { folder: string; address?: string; changed: (s: PhoneState) => void; go?: () => Promise<number | null>; wait?: number; /** The person stopped it before it was ready. */ signal?: AbortSignal }): Promise<Door> {
  const address = o.address ?? lanAddress();
  if (!address) throw new Error('This computer is on no network that a phone can reach.');
  const expo = await installed('expo', o.folder), cli = expo && join(expo, 'bin', 'cli');
  if (!cli || !(await there(cli))) throw new Error('The packages of this app are not installed yet.');
  const [version, native, store, account, port] = await Promise.all([json(join(expo, 'package.json')), ownNative(o.folder), (o.go ?? goOnIphone)(), run(o.folder, cli, ['whoami']), freePort()]);
  const app: ExpoApp = { sdk: parseInt(String(version?.version), 10) || null, store, native, account };
  let events: PhoneEvent[] = [], phone: PhoneState['phone'] = null, count = 0, closed = false, tick: ReturnType<typeof setTimeout> | null = null;
  const state = (): PhoneState => ({ url: `exp://${address}:${port}`, phone, events: [...events], errors: events.filter((e) => e.kind === 'log' && e.level === 'error').length, expo: app });
  const tell = () => { if (!closed) tick ??= setTimeout(() => { tick = null; if (!closed) o.changed(state()); }, 100); };
  const clear = () => { events = []; tell(); };
  // Expo Go can't open it at all, so there is nothing to start
  if (native.length) return { state, clear, close: async () => { closed = true; } };

  // what this program runs as says nothing about the app: Expo sets that itself
  const { NODE_ENV: _own, ...env } = process.env;
  if (o.signal?.aborted) throw new Error('It was stopped.');
  const child = spawn('node', [cli, 'start', '--go', '--lan', '--port', String(port)], { cwd: o.folder, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, REACT_NATIVE_PACKAGER_HOSTNAME: address, FORCE_COLOR: '0', BROWSER: 'none' } });
  let gone = false, words = '', cutOff = false, held = '', heard = 0, since = 0, quiet: ReturnType<typeof setTimeout> | null = null;
  const ended = new Promise<void>((ok) => { const end = () => { gone = true; ok(); }; child.once('exit', end); child.once('error', (e) => { words += e.message; end(); }); });
  let closing: Promise<void> | null = null;
  const close = () => closing ??= (async () => {
    closed = true;
    if (tick) clearTimeout(tick);
    if (quiet) clearTimeout(quiet);
    if (gone || !child.pid) return;
    // it starts helpers of its own, and those have to go too
    endTree(child);
    await Promise.race([ended, new Promise((ok) => { setTimeout(ok, 5000); })]);
  })();
  o.signal?.addEventListener('abort', () => { void close(); }, { once: true });
  const read = () => {
    quiet = null;
    // an app that never stops talking is read as it goes, without the last message: that may not be whole yet
    const cut = Date.now() - heard < 150 ? held.search(/\n(?= (?:LOG|INFO|DEBUG|WARN|ERROR) {2}(?![\s\S]*\n (?:LOG|INFO|DEBUG|WARN|ERROR) {2}))/) : -1;
    const all = readExpo(cut < 0 ? held : held.slice(0, cut));
    held = cut < 0 ? '' : held.slice(cut + 1);
    since = held ? Date.now() : 0;
    if (held) quiet = setTimeout(read, 150);
    for (const s of all) {
      const at = Date.now(), id = `x${++count}`;
      if (s.kind === 'built') { phone = { device: s.device, live: true }; events.push({ id, at, kind: 'log', level: 'info', text: `App built for the ${s.device} in ${(s.ms / 1000).toFixed(1)} s` }); continue; }
      const text = short(s.text), e = events.at(-1);
      if (e?.kind === 'log' && e.text === text && e.level === s.level) events[events.length - 1] = { ...e, times: (e.times ?? 1) + 1 };
      else events.push({ id, at, kind: 'log', level: s.level, text });
    }
    events = events.slice(-MOST_EVENTS);
    if (all.length) tell();
  };
  // a message can come in pieces: it is whole once it stays quiet for a moment
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (d: string) => {
    words += d;
    if (words.length > 8000) { words = words.slice(-4000); cutOff = true; }
    held = (held + d).slice(-200_000);
    heard = Date.now();
    since ||= heard;
    if (quiet) clearTimeout(quiet);
    quiet = setTimeout(read, Math.min(150, Math.max(0, since + 500 - heard)));
  });
  const until = Date.now() + (o.wait ?? 60_000);
  for (;;) {
    // a line that lost its start can hold the last half of a secret
    if (gone) throw new Error(short((cutOff ? words.slice(words.indexOf('\n') + 1 || words.length) : words).trim()) || 'The app’s dev server stopped.');
    if (await fetch(`http://${address}:${port}/status`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false)) break;
    if (Date.now() > until) { await close(); throw new Error('The app’s dev server didn’t answer within a minute.'); }
    await new Promise((ok) => { setTimeout(ok, 300); });
  }
  // from here on, an end nobody asked for is news
  void ended.then(() => { if (!closed) { if (phone) phone = { ...phone, live: false }; events.push({ id: `x${++count}`, at: Date.now(), kind: 'log', level: 'error', text: 'The app’s dev server stopped.' }); tell(); } });
  return { state, clear, close };
}
