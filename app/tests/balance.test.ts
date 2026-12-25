import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { countOf, fitting, gameRounds, jobFor, keepBalance, readBalance, roundFrom, whoFrom } from '../src/engine/balance';
import { practiceRounds } from '../src/engine/practice-balance';
import { handleBalance } from '../src/main/balance';
import { around, busiest, differs, endsIn, room, stands, type Job, type Played, type Round, type RoundNow } from '../src/shared/balance';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio balance ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const at = (path: string) => join(dir, path), text = (path: string) => readFileSync(at(path), 'utf8');
const put = (path: string, body: string) => { mkdirSync(join(at(path), '..'), { recursive: true }); writeFileSync(at(path), body); };
const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
const HELPER = ['state', 'turn', 'by', 'players'].map((f) => `func ${f}(game):\n\tpass\n`).join('');
const BALANCE = '{\n  "storm": { "name": "Storm", "value": 75, "min": 30, "max": 240, "step": 5, "unit": "s" },\n  "crow_hits": { "name": "Breaks", "row": "Storm crow", "under": "Dangers", "value": 3, "min": 0, "max": 12, "step": 1 }\n}\n';
const FEEL = '{ "speed": { "name": "Top speed", "value": 15, "min": 5, "max": 35, "step": 1 } }\r\n';
const game = () => { put('game/project.godot', ''); put('game/balance.json', BALANCE); put('game/feel.json', FEEL); put('game/play.gd', HELPER); git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.com'); git('add', '.'); git('commit', '-qm', 'x'); };
const round = (by: string, end: string, more: Partial<Round> = {}): Round => ({ by, end, seconds: 10, values: {}, ...more });
const many = (by: string, ends: Record<string, number>) => Object.entries(ends).flatMap(([end, n]) => Array.from({ length: n }, (_, i) => round(by, end, { seconds: i })));

describe('the numbers in the game', () => {
  test('both files make one table, and a project without a game has none', async () => {
    expect(await readBalance(dir)).toMatchObject({ game: null, nums: [], ready: false });
    game();
    const b = await readBalance(dir);
    expect(b).toMatchObject({ game: 'game', ready: true });
    expect(b.nums.map((n) => [n.key, n.row, n.file, n.value])).toEqual([['storm', undefined, 'balance', 75], ['crow_hits', 'Storm crow', 'balance', 3], ['speed', undefined, 'feel', 15]]);
  });
  test('keeping changes only those numbers, and commits only those files', async () => {
    game();
    put('other.txt', 'not mine');
    const b = await readBalance(dir), after = await keepBalance(dir, { storm: 60, speed: 15, nothing: 3 }, b.mark);
    expect(text('game/balance.json')).toBe(BALANCE.replace('75', '60'));
    expect(text('game/feel.json')).toBe(FEEL);
    expect(after.nums[0]!.value).toBe(60);
    expect(git('log', '-1', '--format=%s', '--name-only').trim().split('\n').filter(Boolean)).toEqual(['Balance: Storm 60', 'game/balance.json']);
    expect(git('status', '--porcelain')).toContain('other.txt');
  });
  test('on another branch it is written and not committed', async () => {
    game();
    git('switch', '-qc', 'work');
    await keepBalance(dir, { storm: 60 }, (await readBalance(dir)).mark);
    expect(git('status', '--porcelain').trim()).toBe('M game/balance.json');
  });
  test('what somebody else changed meanwhile is never written over, and a value stays between its limits', async () => {
    game();
    const { mark } = await readBalance(dir);
    put('game/balance.json', BALANCE.replace('75', '90'));
    await expect(keepBalance(dir, { storm: 60 }, mark)).rejects.toThrow('changed in your game');
    expect(text('game/balance.json')).toContain('90');
    expect((await keepBalance(dir, { storm: 9999 }, (await readBalance(dir)).mark)).nums[0]!.value).toBe(240);
  });
  test('a damaged file, a number that stands twice and a file elsewhere are told', async () => {
    game();
    put('game/feel.json', '{ "storm": { "value": 1 } }');
    expect(await readBalance(dir)).toMatchObject({ odd: [expect.stringContaining('stands in both')] });
    put('game/feel.json', '{ oops');
    const b = await readBalance(dir);
    expect(b.odd).toEqual([expect.stringContaining('feel.json can’t be read')]);
    expect(b.nums).toHaveLength(2);
    if (process.platform === 'win32') return;
    const away = mkdtempSync(join(tmpdir(), 'away '));
    writeFileSync(join(away, 'b.json'), BALANCE);
    rmSync(at('game/balance.json'));
    symlinkSync(join(away, 'b.json'), at('game/balance.json'));
    expect((await readBalance(dir)).odd![0]).toContain('outside this project');
    rmSync(away, { recursive: true });
  });
  test('without players the numbers are there, and rounds wait', async () => {
    game();
    put('game/play.gd', HELPER.replace('func players', 'func nobody'));
    expect(await readBalance(dir)).toMatchObject({ ready: false, nums: [{}, {}, {}] });
  });
});

describe('a job', () => {
  test('takes only what the game has, and never more than can be played', async () => {
    game();
    const { nums } = await readBalance(dir);
    expect(jobFor(nums, { values: { storm: 7, 'a b': 1 }, times: 9e9 })).toEqual({ values: { storm: 30 }, times: 100 });
    expect(jobFor(nums, { values: { storm: 60, speed: 20 }, times: 25, vary: { key: 'storm', at: [45, 45, 75, 9999] } })).toEqual({ values: { speed: 20 }, times: 25, vary: { key: 'storm', at: [45, 75, 240] } });
    const players = 'abcdefgh'.split('').map((key) => ({ key, name: key }));
    expect(countOf(players, fitting(players, { values: {}, times: 200 }))).toBe(1000);
  });
  test('around a number stays on its steps and between its limits', () => {
    expect(around({ min: 30, max: 240, step: 5 }, 75)).toEqual([55, 75, 95]);
    expect(around({ min: 0, max: 5, step: 1 }, 0)).toEqual([0, 1]);
    expect(around({ min: 0, max: 1, step: 0.125 }, 0.5)).toEqual([0.375, 0.5, 0.625]);
    expect(around({ min: 0.4, max: 4, step: 0.1 }, 1.5)).toEqual([1.1, 1.5, 1.9]);
  });
  test('what the game says is only taken in when it fits', () => {
    expect(whoFrom({ players: { new: 'New\nplayer', 'a,b': 'x', bold: 3 }, map: [{ x: 1, y: 2, r: -1, name: 'Rock' }, { x: 'a' }, null] })).toEqual({ players: [{ key: 'new', name: 'New player' }], things: [{ x: 1, y: 2, r: 0, name: 'Rock' }] });
    expect(roundFrom('{"by":"new","end":"Won","seconds":3,"turns":{"storm":60},"state":{"at":[1,2]}}')).toEqual({ by: 'new', end: 'won', seconds: 3, at: [1, 2], values: { storm: 60 } });
    expect([roundFrom('{'), roundFrom('{"by":"new"}'), whoFrom(null)]).toEqual([null, null, { players: [], things: [] }]);
  });
});

describe('what stands out', () => {
  const four = ['new', 'careful', 'bold', 'practised'].map((key) => ({ key, name: `${key} player` }));
  const say = (rounds: Round[]) => stands({ players: four, rounds, things: [] }).map((s) => s.title);
  test('counts, and says nothing when there is little to count', () => {
    expect(say([...many('new', { won: 69, sunk: 27, storm: 4 }), ...many('careful', { won: 50, sunk: 50 }), ...many('bold', { won: 60, sunk: 40 }), ...many('practised', { won: 100 })])).toEqual(['practised player always wins', 'Taking care doesn’t pay', 'Almost every loss is “sunk”']);
    expect(say(four.flatMap((p) => many(p.key, { won: 3, sunk: 2 })))).toEqual([]);
    expect(say(four.flatMap((p) => many(p.key, { sunk: 20 })))).toEqual(['Nobody won a round']);
    expect(say(four.flatMap((p) => Array.from({ length: 30 }, () => round(p.key, 'won'))))).toEqual(['Every round went the same']);
    expect(say([])).toEqual([]);
  });
  test('luck is not a difference', () => {
    expect([differs(69, 100, 75, 100), differs(85, 100, 96, 100), differs(0, 25, 0, 25), differs(25, 25, 25, 25)]).toEqual([false, true, false, false]);
  });
  test('winning comes first, and a round without an end has a name', () => {
    expect(endsIn([round('a', ''), round('a', 'sunk'), round('a', 'sunk'), round('a', 'won')])).toEqual(['won', 'sunk', 'time was up']);
  });
  test('the place where most rounds end is found, and the map holds everything', () => {
    const spread = Array.from({ length: 20 }, (_, i) => round('a', 'sunk', { seconds: i, at: [i * 10, 0] })), close = Array.from({ length: 20 }, (_, i) => round('a', 'sunk', { seconds: i, at: [100 + (i % 3), 100] }));
    expect(busiest([...spread, ...close], [])).toMatchObject({ many: 20, of: 40, y: 100 });
    expect(busiest(close.slice(1), [])).toBe(null);
    expect(busiest([...spread, ...close.map((r) => ({ ...r, end: 'storm', seconds: 45 }))], [])).toMatchObject({ of: 20 });
    expect(room([round('a', 'x', { at: [0, 0] })], [{ x: 100, y: 50, r: 10, name: '' }])!.size).toBeCloseTo(118.8);
    expect(room([round('a', 'x')], [])).toBe(null);
  });
});

/** The program side, with everything the window would hear. */
function program(rounds = practiceRounds()) {
  const calls = new Map<string, (...a: never[]) => unknown>(), heard: RoundNow[] = [];
  const end = handleBalance((name, run) => { calls.set(name, run as never); }, { rounds, known: (p) => p, mayChange: (p) => p, start: (_p, _w, title) => title, tell: (n) => heard.push(n) });
  return { end, heard, ask: <T>(name: string, ...a: unknown[]) => Promise.resolve().then(() => calls.get(name)!(...a as never[])) as Promise<T> };
}
test('rounds come in one by one, the last ones stay, and one at a time is played', async () => {
  const p = program(), job: Job = { values: { storm: 60 }, times: 25 };
  const first = p.ask<Played>('balance-play', 'a', job);
  await expect(p.ask('balance-play', 'b', job)).rejects.toThrow('another project');
  expect(await p.ask('balance', 'a')).toHaveProperty('busy');
  const played = await first;
  expect(played.rounds).toHaveLength(100);
  expect([p.heard.at(0)!.done, p.heard.at(-1), played.all.storm]).toEqual([0, { project: 'a', done: 100, all: 100, over: true }, 60]);
  expect(await p.ask('balance', 'a')).toMatchObject({ last: { job } });
  await p.ask('balance-play', 'a', { ...job, vary: { key: 'storm', at: [45, 60] } });
  expect((await p.ask<{ last: Played }>('balance', 'a')).last.job.vary).toBeUndefined();
});
test('stopping gives nothing back, and the next can start', async () => {
  const p = program(), first = p.ask('balance-play', 'a', { values: {}, times: 200 });
  await new Promise((r) => setTimeout(r, 40));
  await p.ask('balance-stop', 'b');
  await p.ask('balance-stop', 'a');
  expect(await first).toBe(null);
  expect(p.heard.at(-1)).toHaveProperty('over', true);
  expect(await p.ask('balance', 'a')).not.toHaveProperty('last');
  expect((await p.ask<Played>('balance-play', 'a', { values: {}, times: 25 })).rounds).toHaveLength(100);
});

const SCRIPT = resolve(__dirname, '../../templates/plugins/godot/skills/godot/play.mjs');
/** Stands in for Godot: says what play.gd would say. */
const FAKE = `#!/usr/bin/env node
const job = process.env.CAIRVIO_PLAY && JSON.parse(process.env.CAIRVIO_PLAY);
if (process.argv.includes('--import')) process.exit(0);
const say = (kind, what) => console.log('@play ' + JSON.stringify({ kind, what }));
if (job.who) say('who', { players: { new: 'New', bold: 'Bold' }, map: [{ x: 1, y: 2, r: 3, name: 'Rock' }] });
else if (job.turns.some(([k, v]) => k === 'storm' && v === 240)) { require('node:fs').writeFileSync(process.env.PIDS + '/' + process.pid, ''); setTimeout(() => {}, 60000); }
else say('run', { seconds: job.seed, end: job.by === 'new' ? 'sunk' : 'won', state: { at: [job.seed, 0] } });
`;
test.skipIf(process.platform === 'win32')('it plays through play.mjs, and stopping ends the game', async () => {
  game();
  put('bin/godot', FAKE);
  chmodSync(at('bin/godot'), 0o755);
  mkdirSync(at('pids')); mkdirSync(at('tmp'));
  const rounds = gameRounds(SCRIPT, () => ({ ...process.env, GODOT: at('bin/godot'), PIDS: at('pids'), TMPDIR: at('tmp') })), stop = new AbortController(), folder = at('game');
  const { players, things } = await rounds.who(folder, stop.signal);
  expect([players.map((p) => p.key), things]).toEqual([['new', 'bold'], [{ x: 1, y: 2, r: 3, name: 'Rock' }]]);
  const got: Round[] = [];
  await rounds.play(folder, players, { values: { speed: 20 }, times: 3, vary: { key: 'storm', at: [60, 75] } }, (r) => got.push(r), stop.signal);
  expect(got).toHaveLength(12);
  expect(got.filter((r) => r.by === 'bold' && r.values.storm === 60)).toHaveLength(3);
  expect(got[0]).toMatchObject({ values: { speed: 20 }, at: [expect.any(Number), 0] });
  const from = Date.now(), long = rounds.play(folder, players, { values: { storm: 240 }, times: 3 }, () => undefined, stop.signal);
  await expect.poll(() => readdirSync(at('pids')).length, { timeout: 10_000 }).toBeGreaterThan(0);
  stop.abort();
  await long;
  expect(Date.now() - from).toBeLessThan(10_000);
  // no game goes on by itself, and none leaves its folder behind
  await expect.poll(() => readdirSync(at('pids')).filter((pid) => { try { process.kill(Number(pid), 0); return true; } catch { return false; } }), { timeout: 3000 }).toEqual([]);
  expect(readdirSync(at('tmp'))).toEqual([]);
}, 30_000);
test.skipIf(process.platform === 'win32')('without Godot it says where to get it', async () => {
  game();
  await expect(gameRounds(SCRIPT, () => ({ PATH: join(process.execPath, '..') })).who(at('game'), new AbortController().signal)).rejects.toThrow('Settings, Plugins');
});
