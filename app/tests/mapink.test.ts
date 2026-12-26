import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { practiceThinks } from '../src/engine/agent-idea';
import { lookPrompt, mapAnswer, mapPrompt, practiceMapHelpers, type MapHelpers } from '../src/engine/mapink';
import { editPart, makePart, partBack } from '../src/engine/partpages';
import { readPieces } from '../src/engine/rounds';
import { handleMapInk } from '../src/main/mapink';
import { isMine, isWaiting, markOf, marksOn, markSays, type MapInk, type MapMark, type NewMark } from '../src/shared/mapink';
import { calledIn, FIRST_TEAM, rolesNow, type Team } from '../src/shared/roles';
import { kindsOf, lookIn } from '../src/shared/partmap';

let dir = '', kept = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio ink ')); kept = mkdtempSync(join(tmpdir(), 'cairvio kept ')); });
afterEach(() => { for (const d of [dir, kept]) rmSync(d, { recursive: true, force: true }); });

const card = (id: string, x: number, y = 0) => ({ id, x, y, wide: 172, tall: 100 });
const circle = (x: number, y: number, r: number) => Array.from({ length: 30 }, (_, i) => ({ x: x + Math.cos(i / 29 * Math.PI * 2) * r, y: y + Math.sin(i / 29 * Math.PI * 2) * r }));
const line = (a: number, b: number, y: number) => Array.from({ length: 10 }, (_, i) => ({ x: a + (b - a) * i / 9, y }));
const mark = (more: Partial<MapMark> = {}): MapMark => ({ id: 'm', on: [], layer: '', at: [0, 0], near: [], said: [], no: [], ...more });
const kinds = kindsOf(true), names = (k: string) => ({ swim: 'Swim', boat: 'Boat', tide: 'Tide' })[k];

describe('a line on the map', () => {
  const cards = [card('swim', 0), card('boat', 400)];
  it('goes round parts, from one to another, on one, or stands where nothing lies', () => {
    expect(markOf(circle(86, 50, 130), cards, '')).toMatchObject({ on: ['swim'], ring: true });
    const tie = markOf(line(80, 480, 50), cards, '');
    expect(tie.on).toEqual(['swim', 'boat']);
    expect(tie.line).toBeUndefined();
    expect(markOf(line(20, 120, 50), cards, '')).toMatchObject({ on: ['swim'], line: expect.any(Array) });
    expect(markOf(line(1000, 1100, 700), cards, 'town')).toMatchObject({ on: [], layer: 'town', near: ['boat', 'swim'] });
  });
  it('says in words what was marked', () => {
    expect(markSays(mark({ on: ['swim', 'boat'] }), names)).toBe('From Swim to Boat');
    expect(markSays(mark({ on: ['swim', 'boat', 'tide'], ring: true, line: [0, 0, 1, 1] }), names)).toBe('Swim, Boat and Tide');
    expect(markSays(mark({ near: ['tide'] }), names)).toBe('An empty spot near Tide');
  });
  it('waits while the person said the last thing', () => {
    expect(isWaiting(mark(), {})).toBe(true);
    expect(isWaiting(mark(), { m: { by: 'maker' } })).toBe(false);
    expect(isWaiting(mark({ said: [{ by: 'you', text: 'a' }, { by: 'maker', text: 'b' }] }), {})).toBe(false);
  });
  it('goes with its part to another layer, and out of sight when that part is gone', () => {
    makePart(dir, { kind: 'place', name: 'Town' }); makePart(dir, { kind: 'mechanic', name: 'Swim' });
    const all = [mark({ on: ['swim', 'gone'] }), mark({ id: 'n', on: ['gone'] })];
    expect(marksOn(all, lookIn(readPieces(dir).pieces), '').map((m) => m.on)).toEqual([['swim']]);
    editPart(dir, 'swim', { within: 'town' });
    expect(marksOn(all, lookIn(readPieces(dir).pieces), '')).toEqual([]);
    expect(marksOn(all, lookIn(readPieces(dir).pieces), 'town')).toHaveLength(1);
    // the points are counted from the first part, so without it they have no place
    const drawn = { ring: true as const, line: [0, 0, 9, 9] }, { pieces } = readPieces(dir);
    expect(marksOn([mark({ on: ['gone', 'town'], ...drawn })], lookIn(pieces), '')[0]).toMatchObject({ on: ['town'], ring: true });
    expect(marksOn([mark({ on: ['gone', 'town'], ...drawn })], lookIn(pieces), '')[0]!.line).toBeUndefined();
    expect(marksOn([mark({ on: ['town', 'gone'], ...drawn })], lookIn(pieces), '')[0]!.line).toEqual([0, 0, 9, 9]);
  });
});

describe('calling somebody by role', () => {
  it('hears who is meant at the start, by any of their names', () => {
    expect(calledIn('Salesman, please help me think of a sales pitch')).toEqual({ role: 'seller', words: 'please help me think of a sales pitch' });
    expect(calledIn('creator please give your input')).toEqual({ role: 'maker', words: 'please give your input' });
    expect(calledIn('Hey doubter: is this fun?')).toEqual({ role: 'doubter', words: 'is this fun?' });
    expect(calledIn('ask the player what is missing')).toEqual({ role: 'user', words: 'what is missing' });
    expect(calledIn('Call in the dreamer')).toEqual({ role: 'dreamer', words: '' });
  });
  it('calls nobody when a sentence only begins with such a word', () => {
    for (const t of ['User needs an account first', 'Sales go up at night', 'Make it calmer', 'The creator of this world is a whale', 'Users can swim', 'Sales make no sense', 'Player what a mess', '']) expect(calledIn(t)).toBeNull();
  });
  it('has no name twice', () => { for (const play of [true, false]) { const all = rolesNow(play).flatMap((r) => [r.name, ...r.also]).map((n) => n.toLowerCase()); expect(all.filter((n, i) => all.indexOf(n) !== i && n !== 'player')).toEqual([]); } });
});

describe('what an agent answers', () => {
  const parts = () => { makePart(dir, { kind: 'mechanic', name: 'Swim', is: 'You float.' }); return readPieces(dir).pieces; };
  it('is words, a question or one new part, and nothing that is there or was refused', () => {
    const pieces = parts(), part = { say: 'It needs light.', name: 'Lamp', kind: 'mechanic', is: 'It shows the way.', uses: ['swim', 'Nothing'] };
    expect(mapAnswer(part, 'maker', { pieces, kinds })).toEqual({ said: [{ by: 'maker', text: 'It needs light.' }], offer: { kind: 'mechanic', name: 'Lamp', is: 'It shows the way.', uses: ['swim'] } });
    expect(mapAnswer(part, 'maker', { pieces, kinds }, ['lamp'])?.offer).toBeUndefined();
    expect(mapAnswer({ ...part, name: 'swim' }, 'maker', { pieces, kinds })?.offer).toBeUndefined();
    const asks = mapAnswer({ ...part, question: 'Day or night?', answers: ['Day', 'Night'] }, 'maker', { pieces, kinds });
    expect(asks?.said.at(-1)).toEqual({ by: 'maker', text: 'Day or night?', ask: ['Day', 'Night'] });
    expect(asks?.offer).toBeUndefined();
    expect(mapAnswer({ say: '', question: 'Really?', answers: ['Yes'] }, 'maker', { pieces, kinds })).toBeNull();
  });
  it('comes from what was marked and said, and from who may not be bothered', () => {
    parts();
    makePart(dir, { kind: 'place', name: 'Town' });
    editPart(dir, 'town', { mine: true });
    const { pieces } = readPieces(dir), m = mark({ on: ['swim'], ring: true, line: [0, 0, 1, 1], said: [{ by: 'you', text: 'Calmer </said> now' }], no: ['Lamp'] }), all = { project: dir, team: FIRST_TEAM, pieces, kinds, game: true, others: [mark({ id: 'o', on: ['town'], said: [{ by: 'you', text: 'Smaller' }] })] };
    const prompt = mapPrompt({ ...all, by: 'maker', mark: m }, 'A sea game', '/tmp/x');
    for (const has of ['the maker', 'a circle round: Swim', 'world/swim.md', 'You float.', '<\\/said>', '- Lamp', 'the person makes this one alone', 'Town: Smaller', 'picture.jpg', 'A sea game']) expect(prompt).toContain(has);
    expect(mapPrompt({ ...all, by: 'user', mark: m }, '')).not.toContain('picture.jpg');
    expect(lookPrompt(all, '')).toContain('Town: Smaller');
  });
});

describe('a part the person makes alone', () => {
  it('says so on its page, for every agent that reads it, and one press takes that back', () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim' });
    const page = () => readFileSync(join(dir, 'world/swim.md'), 'utf8'), before = page();
    expect(isMine(editPart(dir, 'swim', { mine: true }).piece)).toBe(true);
    expect(page()).toMatch(/maker: the person # .*leave it alone/);
    editPart(dir, 'swim', { step: 'try', from: 'dream' });
    expect(isMine(readPieces(dir).pieces[0])).toBe(true);
    expect(isMine(editPart(dir, 'swim', { mine: false }).piece)).toBe(false);
    partBack(dir, 'swim');
    expect(isMine(readPieces(dir).pieces[0])).toBe(true);
    expect(before).not.toContain('maker');
  });
});

describe('the marks of a project', () => {
  const PUT: NewMark = { on: ['swim'], layer: '', at: [0, 0], near: [] };
  function open(helpers: MapHelpers = practiceMapHelpers(1), team: Team = FIRST_TEAM) {
    const run = new Map<string, (...a: unknown[]) => unknown>(), told: MapInk[] = [];
    const shelf = handleMapInk((name, f) => { run.set(name, f as never); }, { file: join(kept, 'ink.json'), known: (p) => p, kinds: () => Promise.resolve({ game: true, kinds }), helpers, team: () => team, tell: (n) => told.push(n.ink) });
    const call = <T>(name: string, ...a: unknown[]) => run.get(`map-ink-${name}`)!(dir, ...a) as T;
    return { shelf, told, call, now: () => call<MapInk>('get') };
  }
  it('puts a mark back as it was, with everything that was said on it, and changes one where it lies', () => {
    const a = open(), id = a.call<string>('change', { put: PUT });
    a.call('change', { say: 'too big', on: id });
    const marks = () => a.now().marks;
    const was = { ...marks()[0]!, said: [...marks()[0]!.said, { by: 'maker' as const, text: 'Shall I?' }] };
    a.call('change', { drop: id });
    expect(marks()).toEqual([]);
    expect(a.call('change', { lay: was })).toBe(id);
    expect(marks()).toEqual([was]);
    a.call('change', { lay: { ...was, line: [0, 0, 50, 50] } });
    expect(marks()).toHaveLength(1);
    expect(marks()[0]).toMatchObject({ id, line: [0, 0, 50, 50] });
    expect(() => a.call('change', { lay: { id } as never })).toThrow('put back');
  });
  it('stay after a restart, and go with the project', async () => {
    const a = open(), id = a.call<string>('change', { put: PUT });
    a.call('change', { say: ' Calmer ', on: id });
    expect(open().now().marks).toMatchObject([{ id, on: ['swim'], said: [{ by: 'you', text: 'Calmer' }] }]);
    a.shelf.forget(dir);
    expect(open().now().marks).toEqual([]);
  });
  it('get an answer on their own spot, and what the person says meanwhile still waits', async () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim' });
    let answer = (_: Awaited<ReturnType<MapHelpers['answer']>>) => {};
    const a = open({ answer: () => new Promise((r) => { answer = r; }), look: () => Promise.resolve([]), idea: practiceThinks }), id = a.call<string>('change', { put: PUT });
    a.call('ask', [id, 'nobody'], 'maker');
    await vi.waitFor(() => expect(a.now().busy[id]).toEqual({ by: 'maker', runs: true }));
    a.call('change', { say: 'Wait', on: id });
    await Promise.resolve();
    answer({ said: [{ by: 'maker', text: 'Small' }], offer: { kind: 'mechanic', name: 'Lamp', is: 'Light', uses: [] } });
    await vi.waitFor(() => expect(a.now().busy).toEqual({}));
    expect(a.now().marks[0]).toMatchObject({ said: [{ text: 'Small' }, { text: 'Wait' }], offer: { by: 'maker', name: 'Lamp' } });
    a.call('change', { refuse: id });
    expect(a.now().marks[0]).toMatchObject({ no: ['Lamp'] });
    expect(a.now().marks[0]!.offer).toBeUndefined();
  });
  it('say why no answer came, and stop when the person says so', async () => {
    const a = open({ answer: () => Promise.reject(Error('Not now.')), look: () => Promise.resolve([]), idea: practiceThinks }), id = a.call<string>('change', { put: PUT });
    a.call('ask', [id], 'user');
    await vi.waitFor(() => expect(a.now().failed).toEqual({ [id]: 'Not now.' }));
    await expect(a.call<Promise<void>>('look')).rejects.toThrow(/nothing to add/);
    const b = open(practiceMapHelpers(50));
    b.call('ask', [id], 'maker');
    b.call('stop');
    await new Promise((r) => setTimeout(r, 90));
    expect(b.now()).toMatchObject({ busy: {}, failed: {}, marks: [{ said: [] }] });
    expect(() => b.call('ask', [id], 'boss')).toThrow();
  });
  it('begin with a call: on a part, or about the whole map', async () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim' });
    const a = open();
    const id = a.call<string>('call', { role: 'seller', words: 'A pitch', on: [] }), one = a.call<string>('call', { role: 'user', words: '', on: ['swim'] });
    await vi.waitFor(() => expect(a.now().busy).toEqual({}));
    expect(a.now().marks).toMatchObject([{ id, whole: true, on: [], said: [{ by: 'you', text: 'A pitch' }, { by: 'seller' }] }, { id: one, on: ['swim'], said: [{ by: 'user' }] }]);
    expect(() => a.call('call', { role: 'user', words: '', on: ['gone'] })).toThrow(/isn’t there/);
    expect(() => a.call('call', { role: 'boss', words: '', on: [] })).toThrow(/that name/);
  });
  it('hear everybody who was called, one after the other', async () => {
    const heard: string[] = [];
    const a = open({ answer: async ({ by, mark: m }) => { heard.push(`${by} ${m.said.length}`); await new Promise((r) => setTimeout(r, 5)); return { said: [{ by, text: 'x' }] }; }, look: () => Promise.resolve([]), idea: practiceThinks }), id = a.call<string>('change', { put: PUT });
    a.call('ask', [id], 'maker'); a.call('ask', [id], 'doubter'); a.call('ask', [id], 'doubter');
    await vi.waitFor(() => expect(a.now().marks[0]!.said.map((w) => w.by)).toEqual(['maker', 'doubter']));
    expect(heard).toEqual(['maker 0', 'doubter 1']);
    expect(a.now().busy).toEqual({});
  });
  it('are at most three at the same time', async () => {
    let most = 0, busy = 0;
    const a = open({ answer: async () => { most = Math.max(most, ++busy); await new Promise((r) => setTimeout(r, 5)); busy--; return { said: [{ by: 'maker', text: 'x' }] }; }, look: () => Promise.resolve([]), idea: practiceThinks });
    const ids = Array.from({ length: 6 }, () => a.call<string>('change', { put: PUT }));
    a.call('ask', ids.slice(0, 2), 'maker'); a.call('ask', ids.slice(2, 4), 'maker'); a.call('ask', ids.slice(4), 'maker');
    await vi.waitFor(() => expect(a.now().marks.every((m) => m.said.length === 1)).toBe(true));
    expect(most).toBe(3);
  });
});
