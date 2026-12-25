import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readInside } from '../src/engine/inside';
import { readSent, Visits, Watching } from '../src/engine/visits';
import { ASKS, KEEPS, KEEPS_NOT, lasted, placeIn, quietIn, stopsOf, WHYS, type Visit } from '../src/shared/players';

const jpeg = (n = 0) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, n]), Buffer.alloc(200, n)]);
const at = (level: unknown, more = {}) => readInside({ state: { part: [['level', level], ...Object.entries(more)] } });
const visit = (more: Partial<Visit> = {}): Visit => ({ id: 'a', name: 'Player 1', when: 1, ms: 60_000, from: 'here', says: {}, notes: [], pictures: [], quiet: [], places: [], last: [], faults: [], ...more });

describe('what is kept while somebody plays', () => {
  it('keeps where they were, what they wrote and when they did nothing', () => {
    const w = new Watching(1000);
    w.says(1000, at(1)); w.press(2000); w.picture(3000, jpeg());
    w.says(20_000, at(2, { lives: 3 })); w.press(21_000);
    w.hold(25_000); w.note(40_000, '  Where do\nI go? '); w.goOn(40_000);
    w.press(41_000); w.stop(45_000);
    const { visit: v, jpegs } = w.given({ why: 'dull', says: { best: ' The jump ', bad: '' } }, 'tree');
    expect(v).toMatchObject({ ms: 29_000, why: 'dull', says: { best: 'The jump' }, print: 'tree', places: [{ at: 0, name: 'Level: 1' }, { at: 19_000, name: 'Level: 2' }], quiet: [{ from: 1000, to: 20_000 }] });
    // the note belongs to the moment they began to write
    expect(v.notes).toEqual([{ at: 24_000, text: 'Where do I go?' }]);
    expect(v.last).toEqual([{ name: 'Level', value: '2' }, { name: 'Lives', value: '3' }]);
    expect(jpegs).toHaveLength(1);
  });
  it('spreads its pictures when somebody plays for hours, and keeps the newest', () => {
    const w = new Watching(0);
    for (let t = 0; t < 4 * 3_600_000; t += 500) if (w.wants(t)) w.picture(t, jpeg());
    w.stop(4 * 3_600_000);
    const { pictures } = w.given({ says: {} }, null).visit;
    expect(pictures.length).toBeLessThanOrEqual(1800);
    expect(pictures.length).toBeGreaterThan(800);
    expect(pictures.at(-1)).toBeGreaterThan(4 * 3_600_000 - 20_000);
  });
  it('takes no answer it never offered', () => {
    const w = new Watching(0); w.stop(10);
    expect(w.given({ why: 'toString' as never, says: { other: 'x' } as never }, null).visit).toMatchObject({ says: {} });
    expect(w.given({ why: 'toString' as never, says: {} }, null).visit.why).toBeUndefined();
  });
});

describe('where players stopped', () => {
  it('counts the places, and sets apart who finished or had no time', () => {
    const on = (name: string, why?: Visit['why']) => visit({ id: name + why, places: [{ at: 0, name: 'Level: 1' }, { at: 9000, name }], ...(why ? { why } : {}) });
    const s = stopsOf([on('Level: 2', 'dull'), on('Level: 3', 'hard'), on('Level: 2', 'dull'), on('Level: 2'), on('Level: 9', 'done'), on('Level: 4', 'time')]);
    expect(s).toMatchObject({ done: 1, time: 1, stops: [{ where: 'Level: 2', whys: [['dull', 2]] }, { where: 'Level: 3' }] });
    expect(s.stops[0]!.players).toHaveLength(3);
  });
  it('goes by the clock for a game that doesn’t say where you are', () => {
    expect(stopsOf([visit({ ms: 40_000 }), visit({ ms: 200_000 }), visit({ ms: 5 * 3_600_000 })]).stops.map((s) => s.where)).toEqual(['In the first minute', 'Between 2 and 5 minutes', 'After more than an hour']);
    expect(placeIn([{ name: 'Health', value: 3 }])).toBeNull();
    expect(placeIn([{ name: 'Screen', value: 'play' }, { name: 'Room', value: 'Cellar' }])).toBe('Room: Cellar');
    expect([lasted(20_000), lasted(61_000), lasted(600_000)]).toEqual(['20 seconds', '1 minute', '10 minutes']);
  });
  it('calls nothing quiet that is only a breath', () => expect(quietIn([1000, 5000, 30_000], 33_000)).toEqual([{ from: 5000, to: 30_000 }]));
});

describe('the file a player sends back', () => {
  const sent = (more = {}) => JSON.stringify({ cairvioPlayed: 1, game: 'Hop', version: 'abc', when: 1.8e12, ms: 30_000, why: 'stuck', says: { bad: 'The door' }, notes: [{ at: 4000, text: 'Hm' }], pressed: [100, 200], states: [{ at: 0, scene: 'Main', state: {} }, { at: 9000, scene: 'Main', state: { level: 2, player: { x: 4 } } }], pictures: [{ at: 1000, jpg: jpeg().toString('base64') }], ...more });
  it('becomes a player like any other', () => {
    const { visit: v, jpegs } = readSent(sent());
    expect(v).toMatchObject({ from: 'home', print: 'abc', why: 'stuck', ms: 30_000, says: { bad: 'The door' }, notes: [{ at: 4000, text: 'Hm' }], pictures: [1000], places: [{ at: 0, name: 'Scene: Main' }, { at: 9000, name: 'Level: 2' }], quiet: [{ from: 200, to: 30_000 }] });
    expect(v.last).toContainEqual({ name: 'Player, x', value: '4' });
    expect(jpegs).toHaveLength(1);
  });
  it('lets nothing in but words, times and pictures', () => {
    for (const bad of ['', '{}', '[]', 'null', '{"cairvioPlayed":2}']) expect(() => readSent(bad)).toThrow('isn’t a file from a player');
    const { visit: v, jpegs } = readSent(sent({ ms: 'x', why: 'constructor', says: { bad: { a: 1 }, __proto__: 'x' }, notes: [{ at: -4, text: 'no' }, 7, null], pictures: [{ at: 0, jpg: Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64') }, { at: 0 }], states: [null, 4, { at: 0, state: { level: 'a@b.com' } }] }));
    expect(v).toMatchObject({ ms: 0, says: {}, notes: [], pictures: [] });
    expect(v.why).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain('a@b.com');
    expect(jpegs).toEqual([]);
  });
  it('asks at home what it asks here, in the same words', () => {
    const gd = readFileSync(join(__dirname, '../../templates/plugins/godot/skills/godot/people.gd'), 'utf8');
    for (const [k, words] of [...Object.entries(WHYS), ...Object.entries(ASKS)]) expect(gd).toContain(`"${k}": "${words}"`);
    for (const words of [...KEEPS, KEEPS_NOT]) expect(gd).toContain(words);
  });
});

describe('where it stands', () => {
  let folder = '';
  beforeEach(() => { folder = mkdtempSync(join(tmpdir(), 'visits-')); });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));
  const { id: _id, name: _name, ...one } = visit();
  it('is one folder for each player, and goes with them', () => {
    const v = new Visits(folder), a = v.add('/game', { ...one, pictures: [5] }, [jpeg(3)]), b = v.add('/game', { ...one, when: 2 }, []);
    expect([a.name, b.name]).toEqual(['Player 1', 'Player 2']);
    expect(v.picture('/game', a.id, 0)).toEqual(jpeg(3));
    expect(v.picture('/game', a.id, 1)).toBeNull();
    expect(v.list('/other')).toEqual([]);
    v.rename('/game', a.id, ' Sam '); v.remove('/game', b.id);
    expect(v.list('/game').map((x) => x.name)).toEqual(['Sam']);
    expect(() => v.remove('/game', '../../x')).toThrow('isn’t here anymore');
    v.forget('/game');
    expect(existsSync(folder) ? readdirSync(folder) : []).toEqual([]);
  });
  it('takes the same file once', () => {
    const v = new Visits(folder), home = { ...one, from: 'home' as const };
    v.add('/game', home, []);
    expect(() => v.add('/game', home, [])).toThrow('already');
  });
});
