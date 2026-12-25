import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { countOf, fitting, gameRounds, jobFor, keepBalance, readBalance, roundFrom, whoFrom } from '../src/engine/balance';
import { practiceRounds } from '../src/engine/practice-balance';
import { handleBalance } from '../src/main/balance';
import { around, busiest, differ, differs, endsIn, hadBy, room, stands, type Job, type Played, type Round, type RoundNow } from '../src/shared/balance';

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
  test('a file with other open changes keeps them open: only the number is written, and it is said', async () => {
    game();
    const theirs = BALANCE.replace('"Breaks"', '"Bites"');
    put('game/balance.json', theirs);
    const after = await keepBalance(dir, { storm: 60 }, (await readBalance(dir)).mark);
    expect(text('game/balance.json')).toBe(theirs.replace('75', '60'));
    expect(after.note).toMatch(/balance\.json already had changes/);
    expect(git('log', '--format=%s').trim()).toBe('x');
    // the other file is nobody's work, so it is committed
    expect((await keepBalance(dir, { storm: 90, speed: 20 }, after.mark)).note).not.toContain('feel');
    expect(git('status', '--porcelain').trim()).toBe('M game/balance.json');
    expect(git('show', 'HEAD:game/feel.json')).toContain('20');
  });
  test('a file that isn’t UTF-8 is told, and never written', async () => {
    game();
    const old = Buffer.from(BALANCE.replace('Storm crow', 'Tempête'), 'latin1');
    writeFileSync(at('game/balance.json'), old);
    const b = await readBalance(dir);
    expect(b.odd).toEqual([expect.stringContaining('balance.json isn’t saved as UTF-8')]);
    expect(b.nums.map((n) => n.key)).toEqual(['speed']);
    await keepBalance(dir, { storm: 60, speed: 20 }, b.mark);
    expect(readFileSync(at('game/balance.json')).equals(old)).toBe(true);
  });
  test.skipIf(process.platform === 'win32')('a link inside the project stays a link, and the file behind it gets the number', async () => {
    game();
    put('numbers/hard.json', BALANCE);
    rmSync(at('game/balance.json'));
    symlinkSync('../numbers/hard.json', at('game/balance.json'));
    git('add', '.'); git('commit', '-qm', 'link');
    await keepBalance(dir, { storm: 60 }, (await readBalance(dir)).mark);
    expect(lstatSync(at('game/balance.json')).isSymbolicLink()).toBe(true);
    expect(text('numbers/hard.json')).toBe(BALANCE.replace('75', '60'));
    expect(git('log', '-1', '--format=%s', '--name-only').trim().split('\n').filter(Boolean)).toEqual(['Balance: Storm 60', 'numbers/hard.json']);
    expect(git('status', '--porcelain')).toBe('');
  });
  test('a number in a file of the game itself stays there: each enemy a row, and only that number is written', async () => {
    game();
    const foes = '{\n  "wolf": { "name": "Grey wolf", "hp": 16, "drops": [{ "item": "hide", "chance": 0.6 }] },\n  "rat": { "hp": 8 }\n}\n', shops = '[{ "id": "inn", "name": "Inn", "stock": [{ "item": "potion", "price": 12 }, { "item": "rope", "price": 4 }] }]\n';
    put('game/data/foes.json', foes); put('game/data/shops.json', shops);
    put('game/towers/fort.tres', '[gd_resource type="Resource" format=3]\n\n[sub_resource type="Resource" id="1"]\ndamage = 99\n\n[resource]\nname = "Old fort"\ndamage = 5.0\n'); put('game/towers/keep.tres', '[gd_resource type="Resource" format=3]\n\n[resource]\ndamage = 7\n');
    put('game/balance.json', JSON.stringify({ hp: { name: 'Health', at: 'data/foes.json *.hp', min: 1, max: 100, step: 1 }, price: { name: 'Price', at: 'data/shops.json *.stock.*.price', min: 1, max: 100, step: 1 }, damage: { name: 'Damage', at: 'towers/*.tres damage', min: 0, max: 50, step: 1 }, lost: { name: 'Speed', at: 'data/foes.json *.speed' } }));
    git('add', '.'); git('commit', '-qm', 'data');
    const b = await readBalance(dir);
    expect(b.nums.filter((n) => n.file === 'balance').map((n) => [n.key, n.row, n.value])).toEqual([['hp.wolf', 'Grey wolf', 16], ['hp.rat', 'Rat', 8], ['price.inn.potion', 'Inn, Potion', 12], ['price.inn.rope', 'Inn, Rope', 4], ['damage.fort', 'Old fort', 5], ['damage.keep', 'Keep', 7]]);
    expect(b.odd).toEqual([expect.stringContaining('“Speed” is said to stand in data/foes.json *.speed')]);
    const after = await keepBalance(dir, { 'hp.wolf': 120, 'hp.rat': 9, 'price.inn.rope': 6, 'damage.fort': 8 }, b.mark);
    expect(text('game/data/foes.json')).toBe(foes.replace('16', '100').replace('"hp": 8', '"hp": 9'));
    expect(text('game/data/shops.json')).toBe(shops.replace('"price": 4', '"price": 6'));
    expect(text('game/towers/fort.tres')).toContain('damage = 99\n\n[resource]\nname = "Old fort"\ndamage = 8.0\n');
    expect(after.nums.find((n) => n.key === 'hp.rat')!.value).toBe(9);
    expect(git('status', '--porcelain')).toBe('');
    // somebody changes that file: what the person saw is no longer so
    put('game/data/foes.json', foes);
    await expect(keepBalance(dir, { 'hp.rat': 3 }, after.mark)).rejects.toThrow('changed in your game');
  });
  test('two things with one name are left out, because a change could land on the wrong one', async () => {
    game();
    const foes = '[{"id":"wolf","hp":10},{"id":"wolf","hp":77},{"id":"cave bat","hp":5},{"id":"cave_bat","hp":6},{"id":"rat","hp":3}]';
    put('game/data/foes.json', foes); put('game/balance.json', '{ "hp": { "at": "data/foes.json *.hp" } }');
    const b = await readBalance(dir);
    expect(b.nums.filter((n) => n.key.startsWith('hp.')).map((n) => n.key)).toEqual(['hp.rat']);
    expect(b.odd!.join()).toContain('“hp.wolf”');
    await keepBalance(dir, { 'hp.wolf': 20, 'hp.rat': 4 }, b.mark);
    expect(text('game/data/foes.json')).toBe(foes.replace('"hp":3', '"hp":4'));
  });
  test('a data file somebody is half way through is named, and the other numbers stay', async () => {
    game();
    put('game/data/foes.json', '{"wolves": [1, 2}'); put('game/balance.json', '{ "hp": { "at": "data/foes.json *.hp" }, "gold": { "value": 5 } }');
    const b = await readBalance(dir);
    expect(b.nums.map((n) => n.key)).toContain('gold');
    expect(b.odd).toEqual(['data/foes.json can’t be read, so its numbers aren’t here. Ask your agent to repair it.']);
  });
  test.skipIf(process.platform === 'win32')('a number is never read from a file outside the project', async () => {
    game();
    const away = mkdtempSync(join(tmpdir(), 'away '));
    writeFileSync(join(away, 'x.json'), '{ "a": { "hp": 1 } }');
    symlinkSync(join(away, 'x.json'), at('game/x.json'));
    put('game/balance.json', '{ "hp": { "at": "x.json *.hp" } }');
    expect((await readBalance(dir)).odd![0]).toContain('outside this project');
    rmSync(away, { recursive: true });
  });
  test('a big game shows every number, and names what can’t be shown', async () => {
    game();
    const big = Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['health', 'speed', 'damage', 'worth'].map((k) => [`foe${i}_${k}`, { name: k, row: `Foe ${i}`, value: 5 }])).flat());
    put('game/balance.json', JSON.stringify({ _about: 'words', ...big, 'two words': { value: 1 }, gold: 5, text: { value: 'x' } }));
    const b = await readBalance(dir);
    expect([b.nums.length, b.nums.at(-2)!.key]).toEqual([1201, 'foe299_worth']);
    expect(b.odd).toEqual([expect.stringMatching(/^Not shown here from balance\.json: “two words”, “gold”, “text”\./)]);
    const after = await keepBalance(dir, { foe299_worth: 9 }, b.mark);
    expect(after.nums.find((n) => n.key === 'foe299_worth')!.value).toBe(9);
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
    expect(say([...many('new', { won: 69, sunk: 27, storm: 4 }), ...many('careful', { won: 45, sunk: 55 }), ...many('bold', { won: 60, sunk: 40 }), ...many('practised', { won: 100 })])).toEqual(['practised player always wins', 'Taking care doesn’t pay', 'Almost every loss is “sunk”']);
    expect(say(four.flatMap((p) => many(p.key, { won: 3, sunk: 2 })))).toEqual([]);
    expect(say(four.flatMap((p) => many(p.key, { sunk: 20 })))).toEqual(['Nobody won a round']);
    expect(say(four.flatMap((p) => Array.from({ length: 30 }, () => round(p.key, 'won'))))).toEqual(['Every round went the same']);
    expect(say([])).toEqual([]);
  });
  test('luck is not a difference', () => {
    const pay = (careful: number, bold: number) => say([...many('new', { won: 50, sunk: 50 }), ...many('careful', { won: careful, sunk: 100 - careful }), ...many('bold', { won: bold, sunk: 100 - bold }), ...many('practised', { won: 90, sunk: 10 })]).includes('Taking care doesn’t pay');
    expect([pay(100, 100), pay(58, 60), pay(45, 60), pay(60, 45)]).toEqual([false, false, true, false]);
    // one of four that stands out a little is not enough, all of them is
    expect(differs(5, 25, 12, 25)).toBe(true);
    expect(differ([[5, 25, 12, 25], [12, 25, 11, 25], [13, 25, 12, 25], [20, 25, 20, 25]])).toBe(false);
    expect(differ([[7, 25, 14, 25], [9, 25, 16, 25], [11, 25, 18, 25], [15, 25, 21, 25]])).toBe(true);
    // good for one and bad for another is no luck either
    expect(differ([[5, 25, 22, 25], [22, 25, 5, 25], [12, 25, 12, 25], [25, 25, 25, 25]])).toBe(true);
    expect(differ([[0, 0, 5, 25], [0, 25, 0, 25]])).toBe(false);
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
test('what lies outside the count of a place is told', () => {
  const near = Array.from({ length: 11 }, (_, i) => round('a', 'sunk', { seconds: i, at: [100, 100] })), far = Array.from({ length: 9 }, (_, i) => round('a', 'sunk', { seconds: i, at: [i * 30, 0] })), late = Array.from({ length: 80 }, (_, i) => round('a', 'storm', { seconds: 75, at: [i, 50] }));
  const place = (rounds: Round[]) => stands({ players: [{ key: 'a', name: 'A' }], rounds, things: [] }).find((s) => s.title.startsWith('One place'))!.text;
  expect(place([...near, ...far, ...late])).toMatch(/^11 of 20 .* Not counted here: 80 of all 100 lost rounds/);
  expect(place([...near, ...far])).not.toContain('Not counted');
});
test('rounds with two sets of numbers in them don’t count, and nothing is kept meanwhile', async () => {
  const own = practiceRounds();
  let mark = 'a', end: (() => void) | undefined;
  const p = program({ ...own, read: async (x) => ({ ...await own.read(x), mark }), play: (...a) => own.play(...a).then(() => new Promise<void>((r) => { end = r; if (a[4].aborted) r(); a[4].addEventListener('abort', () => r()); })) });
  const job: Job = { values: {}, times: 25 }, first = p.ask('balance-play', 'a', job);
  await expect.poll(() => end).toBeDefined();
  await expect(p.ask('balance-keep', 'a', { storm: 60 }, 'a')).rejects.toThrow('Rounds are being played');
  mark = 'b';
  end!();
  await expect(first).rejects.toThrow('don’t count');
  // a page that opened meanwhile hears it too, once
  expect(await p.ask('balance', 'a')).toMatchObject({ note: expect.stringContaining('don’t count') });
  expect(Object.keys(await p.ask('balance', 'a'))).not.toEqual(expect.arrayContaining(['note']));
  expect(await p.ask('balance', 'a')).not.toHaveProperty('last');
  // seen halfway, so nobody waits for rounds that are dropped anyway
  const long = p.ask('balance-play', 'a', { ...job, times: 200 }), said = expect(long).rejects.toThrow('don’t count');
  await expect.poll(() => p.heard.at(-1)?.done, { timeout: 3000 }).toBeGreaterThan(0);
  mark = 'c';
  await said;
  expect(p.heard.at(-1)!.done).toBeLessThan(800);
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
test.skipIf(process.platform === 'win32')('two that play one game at the same moment take in its files one after the other', async () => {
  game();
  // says when it starts and ends taking in the files
  put('bin/godot', FAKE.replace("if (process.argv.includes('--import')) process.exit(0);", "const fs = require('node:fs'), log = (t) => fs.appendFileSync(process.env.PIDS + '/log', t);\nif (process.argv.includes('--import')) { log('('); setTimeout(() => { log(')'); process.exit(0); }, 600); return; }"));
  chmodSync(at('bin/godot'), 0o755);
  mkdirSync(at('pids'));
  const who = () => promisify(execFile)(process.execPath, [SCRIPT, 'who', at('game')], { env: { ...process.env, GODOT: at('bin/godot'), PIDS: at('pids') } });
  const both = await Promise.all([who(), who(), who()]);
  expect(both.every((b) => b.stdout.includes('Rock'))).toBe(true);
  expect(text('pids/log')).toBe('()');
  // one that was cut off leaves its lock: the next takes over
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  for (let i = 1; i < 5; i++) {
    put('game/.godot/play.lock', `${gone} x`);
    put(`game/new${i}.gd`, '');
    await Promise.all([who(), who(), who()]);
    expect(text('pids/log')).toBe('()'.repeat(i + 1));
  }
  expect(readdirSync(at('game/.godot')).filter((f) => f.startsWith('play.lock'))).toEqual([]);
}, 30_000);
test.skipIf(process.platform === 'win32')('without Godot it says where to get it', async () => {
  game();
  await expect(gameRounds(SCRIPT, () => ({ PATH: join(process.execPath, '..') })).who(at('game'), new AbortController().signal)).rejects.toThrow('Settings, Plugins');
});

describe('what somebody had at the end', () => {
  test('comes from the state of the game, as the middle for each player', () => {
    const r = roundFrom(JSON.stringify({ by: 'new', end: 'won', seconds: 3, state: { end: 'won', at: [1, 2], gold: 40, level_up: 2, name: 'x' } }))!;
    expect(r).toMatchObject({ at: [1, 2], had: { gold: 40, 'level up': 2 } });
    const rounds = [r, round('new', 'won', { had: { gold: 10 } }), round('new', 'lost', { had: { gold: 12 } }), round('bold', 'won')];
    expect(hadBy({ players: [{ key: 'new', name: 'New' }, { key: 'bold', name: 'Bold' }], rounds })).toEqual([{ name: 'gold', each: [12, null] }, { name: 'level up', each: [2, null] }]);
  });
});
