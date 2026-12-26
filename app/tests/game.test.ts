import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CLOCK, clockSource, type GameClock } from '../src/engine/clock';
import { feelFile, feelOf, keepFeel, lookFeel, readFeel, turnFeel, withValues } from '../src/engine/feel';
import { MAKE_FEEL } from '../src/engine/feel-words';
import { startsAsGame } from '../src/engine/fitting';
import { isForGame, isGame, projectIsGame } from '../src/engine/menus';
import { pathFacts } from '../src/engine/path';
import { firstPage } from '../src/engine/quick';
import { pagesOf, productPage } from '../src/engine/starting';
import { handlePartMap } from '../src/main/partmap';
import type { MapNow } from '../src/shared/partmap';
import type { Start } from '../src/shared/types';
import { withoutPointed } from '../src/engine/pointed';
import { playtester, spread, type Hands, type PlayWork } from '../src/engine/playtest';
import { keyOf } from '../src/shared/keys';
import { practiceGame } from '../src/engine/practice-game';
import { ring, Tape } from '../src/engine/tape';
import { frameAt, type Found } from '../src/shared/game';

/** A page without a browser: its real clock goes on only when a test says so. */
function page() {
  let now = 0, id = 1;
  const frames = new Map<number, () => void>(), errors: unknown[] = [];
  const w: Record<string, any> = {
    requestAnimationFrame: (f: () => void) => { frames.set(id, f); return id++; }, cancelAnimationFrame: () => undefined,
    setTimeout: () => 0, setInterval: () => 0, clearTimeout: () => undefined, clearInterval: () => undefined,
    performance: { now: () => now }, reportError: (e: unknown) => errors.push(e), console,
  };
  createContext(w);
  runInContext(clockSource(), w);
  const real = (ms: number) => { for (let i = 0; i < ms / 20; i++) { now += 20; const all = [...frames.values()]; frames.clear(); for (const f of all) f(); } };
  return { w, real, errors, clock: w[CLOCK] as GameClock, js: (code: string) => runInContext(code, w) };
}

describe('the clock of a game', () => {
  it('stands still while the tester thinks, and runs exactly as long as was asked', async () => {
    const { js, real, clock } = page();
    js('var seen = 0, late = 0, ticks = 0; (function f(){ seen++; requestAnimationFrame(f) })(); setTimeout(() => late++, 1000); setInterval(() => ticks++, 100); var from = Date.now(), p = performance.now()');
    clock.hold();
    real(5000);
    expect(js('[seen, late, ticks, Date.now() - from, performance.now() - p]')).toEqual([1, 0, 0, 0, 0]);
    let over = false;
    const run = clock.run(500).then((t) => { over = true; return t; });
    real(400); await Promise.resolve();
    expect(over).toBe(false);
    real(400);
    expect(await run).toBeCloseTo(500, 0);
    expect(js('ticks')).toBeGreaterThanOrEqual(4);
    expect(js('late')).toBe(0);
    expect(js('performance.now() - p')).toBeCloseTo(500, 0);
    const more = clock.run(700); real(1000); await more;
    expect(js('late')).toBe(1);
  });
  it('runs like any other clock until it is held, so a game gets past its start', () => {
    const { js, real } = page();
    js('var late = 0; setTimeout(() => late++, 1000)');
    real(1200);
    expect(js('late')).toBe(1);
  });
  it('lets a waiting thing be called off, and goes on after a mistake of the game', () => {
    const { js, real, errors } = page();
    js('var a = 0; clearTimeout(setTimeout(() => a++, 50)); cancelAnimationFrame(requestAnimationFrame(() => a++)); setTimeout(() => { throw Error("oops") }, 50); setTimeout(() => { a = 9 }, 60)');
    real(200);
    expect(js('a')).toBe(9);
    expect(errors).toHaveLength(1);
  });
  it('keeps dates that were asked for as they are', () => {
    const { js } = page();
    expect(js('new Date(2020, 0, 5).getFullYear()')).toBe(2020);
    expect(js('new Date() instanceof Date')).toBe(true);
  });
});

describe('the recording', () => {
  const pic = (n: number) => Buffer.alloc(100, n);
  it('keeps the last minutes and no more than fits', () => {
    const t = new Tape('you', 1000, 1050);
    for (let i = 0; i < 30; i++) t.add(i * 100, pic(i));
    expect(t.frames[0]!.at).toBeGreaterThanOrEqual(1900);
    expect(t.frames.length).toBeLessThanOrEqual(10);
    const still = new Tape('you', 1e9, 250);
    for (let i = 0; i < 50; i++) still.add(i, pic(1));
    expect(still.frames).toHaveLength(50);
  });
  it('tells what was pressed and said around a moment, counted from it', () => {
    const t = new Tape('you');
    for (let i = 0; i <= 40; i++) t.add(i * 100, pic(i));
    t.key(1000, 'ArrowRight', true); t.key(1100, 'ArrowRight', true); t.key(2500, 'ArrowRight', false); t.key(1900, 'Space', true);
    t.state(500, { lives: 3 }); t.state(2000, { lives: 2 });
    t.fault(1950, 'boom'); t.fault(1960, 'boom');
    const about = t.about(20);
    expect(about.keysAndMouse).toEqual([{ what: 'ArrowRight', from: -1, to: 0.5 }, { what: 'Space', from: -0.1, to: 'still down' }]);
    expect(about.whatTheGameSaidThen).toEqual({ lives: 2 });
    expect(about.aLittleBefore).toEqual({ seconds: -1.5, lives: 3 });
    expect(t.told().marks).toEqual([{ at: 1950, kind: 'error', say: 'boom' }]);
    expect(t.strip(20).map((s) => s.off)).toEqual([-1.6, -0.8, -0.3, 0.4]);
  });
  it('stays as it was while somebody looks back at it', () => {
    const t = new Tape('you');
    t.add(0, pic(0)); t.key(0, 'A', true);
    const held = t.held();
    t.add(100, pic(1)); t.key(100, 'A', false);
    expect(held.frames).toHaveLength(1);
    expect(held.downs[0]!.to).toBeNull();
  });
  it('finds the picture of a moment, and draws a ring only around the spot', () => {
    expect([-5, 0, 149, 150, 999].map((x) => frameAt([0, 150, 300], x))).toEqual([0, 0, 0, 1, 2]);
    const w = 100, h = 60, out = ring(Buffer.alloc(w * h * 4, 100), w, h, 0.5, 0.5);
    const at = (x: number, y: number) => out[(y * w + x) * 4];
    expect([at(50, 30), at(50 + 12, 30), at(5, 5)]).toEqual([100, 255, 100]);
    expect(() => ring(Buffer.alloc(w * h * 4), w, h, 0, 1)).not.toThrow();
  });
});

const FEEL = '{\r\n  "speed": { "name": "Speed", "value": 5,   "min": 1, "max": 20, "step": 0.1 },\r\n  "value": { "name": "Odd \\" one", "deep": { "value": 1 }, "value": 2e1 },\r\n  "gravity": { "value": -9.8 }\r\n}\r\n';
function repo(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-game-'));
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  for (const [f, t] of Object.entries(files)) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), t); }
  return dir;
}
const inPage = (feel: unknown, more = {}) => { const w: Record<string, any> = { __cairvio: { feel, ...more } }; w.window = w; createContext(w); return { w, js: (c: string) => runInContext(c, w) }; };

describe('how a game feels', () => {
  it('writes only the numbers that moved, and leaves the rest of the file as it was', () => {
    expect(withValues(FEEL, { speed: 7.5, value: 3 })).toBe(FEEL.replace('"value": 5,  ', '"value": 7.5,  ').replace('2e1', '3'));
    expect(() => withValues(FEEL, { nothing: 1 })).toThrow('isn’t in the file');
  });
  it('makes a slider of what the game says, with limits when it gives none', () => {
    const all = readFeel(runFeel({ gravity: { value: -9.8 }, jumpHeight: { value: 3, min: 5, max: 1 }, bad: { value: 'x' }, none: null }))!;
    expect(all.map((k) => k.name)).toEqual(['Gravity', 'Jump height']);
    for (const k of all) { expect(k.min).toBeLessThanOrEqual(k.value); expect(k.max).toBeGreaterThanOrEqual(k.value); expect(k.step).toBeGreaterThan(0); }
    expect(readFeel(null)).toBeNull();
    expect(readFeel([])).toBeNull();
  });
  it('changes the running game and its code, and nothing that wasn’t touched', async () => {
    const dir = repo({ 'src/feel.json': FEEL, 'old/feel.json': '{ "speed": { "value": 1 } }', 'broken/feel.json': '{' });
    const heard: string[] = [], { js } = inPage(JSON.parse(FEEL), { felt: (k: string) => heard.push(k) });
    expect((await feelFile(dir, ['speed', 'gravity']))!.path).toBe('src/feel.json');
    expect(js(turnFeel('speed', 7.300000001))).toBe(true);
    expect(js(turnFeel('constructor', 1))).toBe(false);
    expect(heard).toEqual(['speed']);
    expect((await feelOf(dir, js(lookFeel())))!.knobs[0]).toMatchObject({ value: 7.300000001, kept: 5 });
    // without a file it is what it was before it was moved
    expect((await feelOf(null, js(lookFeel()), new Map([['speed', 6]])))!.knobs[0]).toMatchObject({ value: 7.300000001, kept: 6 });
    const { feel: kept, missing } = await keepFeel(dir, js(lookFeel()), new Map([['speed', 7.300000001], ['glide', 2]]));
    // a slider the file doesn't have is said, never called kept
    expect(missing).toEqual(['glide']);
    expect(kept.knobs[0]).toMatchObject({ value: 7.3, kept: 7.3 });
    expect(readFileSync(join(dir, 'src/feel.json'), 'utf8')).toBe(FEEL.replace('"value": 5,  ', '"value": 7.3,  '));
  });
  it('leaves alone what the agent changed in the file while the game still had the old number', async () => {
    const dir = repo({ 'feel.json': FEEL.replace('-9.8', '-20') }), { js } = inPage(JSON.parse(FEEL));
    js(turnFeel('speed', 9));
    await keepFeel(dir, js(lookFeel()), new Map([['speed', 9]]));
    expect(readFileSync(join(dir, 'feel.json'), 'utf8')).toBe(FEEL.replace('-9.8', '-20').replace('"value": 5,  ', '"value": 9,  '));
  });
  it('writes what the person chose, also when the game has the old number again', async () => {
    const dir = repo({ 'feel.json': FEEL }), { js } = inPage(JSON.parse(FEEL));
    expect((await keepFeel(dir, js(lookFeel()), new Map([['speed', 9]]))).feel.knobs[0]).toMatchObject({ value: 9, kept: 9 });
    expect(readFileSync(join(dir, 'feel.json'), 'utf8')).toBe(FEEL.replace('"value": 5,  ', '"value": 9,  '));
  });
  it.skipIf(process.platform === 'win32')('leaves a file outside the game alone when feel.json is a link to it', async () => {
    const other = repo({ 'mine.json': FEEL }), dir = repo({ 'a.txt': '' }), { js } = inPage(JSON.parse(FEEL));
    symlinkSync(join(other, 'mine.json'), join(dir, 'feel.json'));
    await expect(keepFeel(dir, js(lookFeel()), new Map([['speed', 9]]))).rejects.toThrow('feel.json');
    expect(readFileSync(join(other, 'mine.json'), 'utf8')).toBe(FEEL);
  });
  it('says so when there is no file to keep them in', async () => {
    const { js } = inPage({ speed: { value: 5 } });
    await expect(keepFeel(repo({ 'a.txt': '' }), js(lookFeel()), new Map([['speed', 6]]))).rejects.toThrow('feel.json');
    await expect(keepFeel(repo({}), null, new Map())).rejects.toThrow('Try it again');
  });
  it('shows only the one sentence of what the button asks', () => { expect(withoutPointed(MAKE_FEEL)).toMatch(/^Give my game sliders[^\n]+$/); });
});
const runFeel = (feel: unknown) => inPage(feel).js(lookFeel());

describe('what counts as a game', () => {
  it('sees one that is made in an engine, also in a folder of its own', async () => {
    expect(await isGame(repo({ 'project.godot': 'config_version=5', 'main.gd': 'extends Node2D' }))).toBe(true);
    expect(await isGame(repo({ 'game/ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.3' }))).toBe(true);
    expect(await isGame(repo({ 'Lantern.uproject': '{}' }))).toBe(true);
    expect(await isGame(repo({ 'apps/lantern/project.godot': '' }))).toBe(true);
    for (const aside of ['Examples', 'fixtures', 'templates', 'vendor', 'apps/examples']) expect(await isGame(repo({ [`${aside}/project.godot`]: '' }))).toBe(false);
    expect(await isGame(repo({ 'examples/project.godot': '', 'packages/lib/demo/project.godot': '' }))).toBe(false);
    expect(await isGame(repo({ 'docs/project.godot.md': 'How to start' }))).toBe(false);
  });
  it('sees one, also when it is small and has no commit yet, and leaves other apps alone', async () => {
    expect(await isGame(practiceGame(join(mkdtempSync(join(tmpdir(), 'cairvio-game-')), 'g')))).toBe(true);
    expect(await isGame(repo({ 'index.html': '<canvas></canvas><script>let score = 0; c.getContext("2d")</script>' }))).toBe(true);
    expect(await isGame(repo({ 'package.json': '{"dependencies":{"phaser":"4"}}', 'src/main.js': '' }))).toBe(true);
    expect(await isGame(repo({ 'index.html': '<h1>Shop</h1>', 'src/chart.ts': 'c.getContext("2d")', 'src/list.ts': 'export const rows = 1' }))).toBe(false);
    // an app that rates routes has scores and levels too
    const files = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`src/route${i}.ts`, 'export const score = 1; const level = 2; c.getContext("2d")']));
    expect(await isGame(repo(files))).toBe(false);
    expect(await isGame(repo({ ...files, 'src/play.ts': 'if (gameOver) player.x = 0' }))).toBe(true);
    expect(await isGame(repo({ ...files, 'src/play.ts': 'if (isGameOver()) playerPos = 0' }))).toBe(true);
    expect(await isGame(repo({ ...files, 'src/sound.ts': 'player.position = 3; spawnSync("ls")' }))).toBe(false);
    // before there is code, its own page tells
    expect(await isForGame(repo({ 'docs/PRODUCT.md': '# Jump: the product\n\n## What it is\n> A game where you run and jump\n' }))).toBe(true);
    expect(await isForGame(repo({ 'docs/PRODUCT.md': '# Loops: the product\n\nNot a game.\n\n> Finds bike loops\n' }))).toBe(false);
    // "What is it?" in PRODUCT.md takes precedence over the quoted idea words
    const appAboutGames: Start = {
      id: 's1', at: 1, name: 'Balance', words: 'A tool that helps me balance my game', wishes: [],
      heard: { kind: 'app', says: 'A game balancing tool', told: {}, skip: [], asks: [] },
      answers: { kind: 'app', who: 'me', where: 'computer', offline: 'no', first: 'Edit unit stats' },
    };
    const gameWithoutWord: Start = {
      id: 's2', at: 1, name: 'Fox', words: 'A metroidvania about a deaf fox in a drowned city', wishes: [],
      heard: { kind: 'game', says: 'A metroidvania about a deaf fox', told: {}, skip: ['who', 'offline'], asks: [] },
      answers: { where: 'computer', first: 'Explore the drowned plaza' },
    };
    const appDir = repo({ 'docs/PRODUCT.md': productPage(appAboutGames) });
    const gameDir = repo({ 'docs/PRODUCT.md': productPage(gameWithoutWord) });
    expect(await isForGame(appDir)).toBe(false);
    expect(await isForGame(gameDir)).toBe(true);
    expect((await isForGame(appDir)) || startsAsGame(appAboutGames)).toBe(false);
    expect((await pathFacts(appDir, { start: appAboutGames, cairvio: true, pages: [], ideas: 0, built: 0, drawn: 0 })).game).toBe(false);
    // quick starts omit "What is it?" in PRODUCT.md, so pathFacts and projectIsGame trust the start's known kind
    const quickApp: Start = { ...appAboutGames, quick: { parent: appDir, versions: [] } };
    const quickDir = repo({ 'docs/PRODUCT.md': String(pagesOf(quickApp)['docs/PRODUCT.md']) });
    expect((await pathFacts(quickDir, { start: quickApp, cairvio: true, pages: [], ideas: 0, built: 0, drawn: 0 })).game).toBe(false);
    expect(await projectIsGame(quickDir, quickApp)).toBe(false);
    const quickGame: Start = { ...gameWithoutWord, quick: { parent: gameDir, versions: [] } };
    const quickGameDir = repo({ 'docs/PRODUCT.md': String(pagesOf(quickGame)['docs/PRODUCT.md']) });
    expect(await projectIsGame(quickGameDir, quickGame)).toBe(true);
    // settled quick starts write "What is it?" in firstPage so isForGame stays accurate even without a start record
    const settledLook = { session: 's1', key: 'k', open: true, advice: 'repair' as const, because: '', keeps: [], extras: [], weak: [] };
    expect(await isForGame(repo({ 'docs/PRODUCT.md': firstPage(quickApp, settledLook, 'v1') }))).toBe(false);
    expect(await isForGame(repo({ 'docs/PRODUCT.md': firstPage(quickGame, settledLook, 'v1') }))).toBe(true);
    // offline planned starts (no heard, no explicit kind) still write "What is it?" so isForGame never misclassifies them
    const offlineApp: Start = {
      id: 's3', at: 1, name: 'Nights', words: 'An app that tracks board game nights', wishes: [],
      answers: { who: 'house', where: 'both', offline: 'no', first: 'Log game scores' },
    };
    const offlineDir = repo({ 'docs/PRODUCT.md': productPage(offlineApp) });
    expect(await isForGame(offlineDir)).toBe(false);
    expect(await projectIsGame(offlineDir, offlineApp)).toBe(false);
    const run = new Map<string, (...a: unknown[]) => unknown>();
    handlePartMap((name, f) => { run.set(name, f as never); }, {
      file: join(appDir, 'map.json'), written: join(appDir, 'written.json'),
      known: (p) => p, mayChange: (p) => p, plays: () => [],
      start: () => appAboutGames, game: isForGame,
      think: () => Promise.resolve([]), family: (path) => Promise.resolve([{ name: 'app', path, root: true }]),
    });
    expect(((await run.get('map')!(appDir)) as MapNow).game).toBe(false);
  });
});

describe('the playtester', () => {
  it('knows the keys by the names people use', () => {
    expect(keyOf('left')).toMatchObject({ key: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    expect(keyOf('space')).toMatchObject({ key: ' ', code: 'Space', text: ' ' });
    expect(keyOf('KeyW')).toMatchObject({ name: 'W', key: 'w', code: 'KeyW' });
    expect(keyOf('3')).toMatchObject({ code: 'Digit3' });
    expect(keyOf('Banana')).toBeNull();
    expect(keyOf('constructor')).toBeNull();
  });
  it('hands over pictures from the whole stretch, and always the last one', () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7, 8, 9], 3)).toEqual([3, 6, 9]);
    expect(spread([1, 2], 3)).toEqual([1, 2]);
    expect(spread([1, 2], 0)).toEqual([]);
  });
  const work = (found: Omit<Found, 'id'>[]): PlayWork => ({ folder: '.', hands: {} as Hands, stop: new AbortController(), doing: () => undefined, found: (f) => { found.push(f); } });
  it('has only the game: no files, no commands, no web', async () => {
    let options: Record<string, any> = {};
    const end = await playtester(async function* (p) { options = p.options!; yield { type: 'result', subtype: 'success', is_error: false, result: ' It was\n fun. ' } as never; })(work([]));
    expect(end).toBe('It was fun.');
    expect(options.tools).toEqual([]);
    expect(options.permissionMode).toBe('dontAsk');
    expect(options.allowedTools.every((t: string) => t.startsWith('mcp__game__'))).toBe(true);
  });
  it('says in plain words why it stopped', async () => {
    const out = playtester(async function* () { yield { type: 'assistant', error: 'rate_limit' } as never; yield { type: 'result', subtype: 'success', is_error: true, result: '' } as never; });
    await expect(out(work([]))).rejects.toThrow('used up');
  });
});
