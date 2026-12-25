import { describe, expect, it } from 'vitest';
import { groupOf, layBoard } from '../src/renderer/board';
import { fills, goOn, lookable } from '../src/renderer/landing';
import type { Card, CardList, Drawing, Linked, MadeBy, SessionInfo, Start } from '../src/shared/types';

const session = (id: string, state: SessionInfo['state'], more: Partial<SessionInfo> = {}): SessionInfo => ({ id, project: '/p', title: `Session ${id}`, state, stages: [], updated: 0, ...more });
const card = (number: number): Card => ({ number, title: `Card ${number}`, labels: [], summary: 'What it is.' });
const start = { id: 's', cards: [{ title: 'One', what: 'First.', session: 'a' }, { title: 'Two', what: 'Second.' }] } as unknown as Start;

const here: CardList = { ok: true, here: true, cards: [] }, online: CardList = { ok: true, cards: [] }, unread: CardList = { ok: false, why: 'x' };
const board = layBoard([card(7)], { order: [{ number: 7, reasons: [] }], urgent: [], unlocked: [], waits: {}, elsewhere: {} }, []);

describe('the one thing to go on with', () => {
  it('is what waits for the person, before what runs', () => {
    expect(goOn([session('a', 'working'), session('b', 'needs-you')], null, null)).toMatchObject({ tag: 'Needs you', session: 'b' });
    expect(goOn([session('a', 'working')], here, null, start)).toMatchObject({ tag: 'Working on it', session: 'a' });
  });
  it('passes over a session that was closed', () => {
    expect(goOn([session('b', 'needs-you', { closed: 1 as never })], online, null)).toBeNull();
  });
  it('is the next first card once the one before it is committed, and until then that one', () => {
    const done = session('a', 'quiet', { stages: ['commit'] });
    expect(goOn([done], here, null, start)).toMatchObject({ title: 'Two', first: 1, button: 'Start' });
    expect(goOn([done], unread, null, start)).toMatchObject({ first: 1 });
    expect(goOn([session('a', 'quiet')], here, board, start)).toMatchObject({ tag: 'Where you left off', session: 'a' });
  });
  it('is never an old first card when the board is online, nor while the cards are read', () => {
    const done = session('a', 'quiet', { stages: ['commit'] });
    expect(goOn([done], online, board, start)?.card?.number).toBe(7);
    expect(goOn([done], null, null, start)).toBeNull();
  });
  it('is the card the board points at, and else what was left', () => {
    expect(goOn([], online, board)?.card?.number).toBe(7);
    expect(goOn([session('a', 'quiet')], online, null)).toMatchObject({ tag: 'Where you left off', session: 'a' });
    expect(goOn([session('a', 'quiet', { stages: ['commit'] })], online, null)).toBeNull();
  });
  it('is a step of the path before new work, and never before what has to be finished', () => {
    const path = { id: 'people', step: 'people', title: 'Let one person play it', why: 'w', button: 'Open your game', act: { app: true }, print: '' } as const;
    expect(goOn([], online, board, undefined, path)).toMatchObject({ tag: 'Cairvio suggests', path });
    expect(goOn([session('b', 'needs-you')], online, board, undefined, path)).toMatchObject({ session: 'b' });
    expect(goOn([session('a', 'working')], online, board, undefined, path)).toMatchObject({ session: 'a' });
    expect(goOn([session('a', 'quiet')], here, null, start, path)).toMatchObject({ tag: 'Where you left off' });
  });
  it('passes over finished work that only waits for a last look, when there is a step to take', () => {
    const path = { id: 'people', step: 'people', title: 'x', why: 'w', button: 'b', act: { app: true }, print: '' } as const;
    const over = session('b', 'needs-you', { stages: ['commit'] });
    expect(goOn([over], online, null, undefined, path)).toMatchObject({ path });
    expect(goOn([over], online, null)).toMatchObject({ session: 'b' });
  });
});

it('a part its app plans for keeps the order of the whole, and a part of its own does not', () => {
  const linked = [{ path: '/app', root: true }, { path: '/engine', key: 'engine' }, { path: '/tool' }] as unknown as Linked[];
  expect(groupOf('/engine', linked, false)).toEqual({ group: true, top: '/app' });
  expect(groupOf('/tool', linked, false)).toEqual({ group: false, top: '/tool' });
  expect(groupOf('/tool', linked, true)).toEqual({ group: true, top: '/app' });
});

describe('what there is to look at', () => {
  const made: MadeBy[] = [{ session: 'a', title: 'A', at: 10, things: [{ id: '1', kind: 'picture', name: 'Before map' }, { id: '2', kind: 'plan', name: 'Plan' }, { id: '3', kind: 'picture', name: 'After map' }] }];
  const drawing = (id: string, at: number, versions: unknown[]) => ({ id, name: id, at, shape: 'screen', rounds: [{ versions }] }) as unknown as Drawing;
  const names = (...o: Parameters<typeof lookable>) => lookable(...o).map((s) => s.name);
  it('is every drawing with something in it, the newest first, and not what an agent looked at for a test', () => {
    expect(names(made, [drawing('new', 20, [{}]), drawing('empty', 30, []), drawing('old', 5, [{}])])).toEqual(['new', 'old']);
  });
  it('begins with the app as Cairvio saw it, but never with a look that found something broken', () => {
    const look = (id: string, at: number, faults?: number) => ({ id, at, state: 'done', ...(faults ? { faults } : {}) });
    const seen = (...l: unknown[]) => [session('a', 'quiet', { seen: l } as never)];
    expect(lookable(made, [drawing('new', 20, [{}])], seen(look('good', 8), look('bad', 9, 2)))[0]).toMatchObject({ name: 'How it looks now', look: 'good' });
    expect(names(made, [], seen(look('bad', 9, 2)))).toEqual([]);
  });
  it('puts the look the project began with before newer drawings, and what the person chose before all of it', () => {
    const drawings = [drawing('new', 20, [{ id: 'n' }]), drawing('first', 5, [{ id: 'one' }, { id: 'two' }])];
    const began = { id: 's', drawing: 'first', picked: { version: 'two' } } as unknown as Start;
    expect(lookable(made, drawings, [], { start: began })[0]).toMatchObject({ name: 'first', version: 'two' });
    expect(names(made, drawings, [], { start: began, cover: 'a 3' })).toEqual(['After map', 'first', 'new']);
    expect(names(made, drawings, [], { cover: 'not there anymore' })[0]).toBe('new');
  });
  it('can be any picture the person chose, also an earlier version', () => {
    expect(names(made, [], [], { cover: 'a 1' })).toEqual(['Before map']);
  });
  it('fills the page only with a wide, sharp picture', () => {
    expect([fills(1600, 900), fills(390, 844), fills(640, 360), fills(3000, 600)]).toEqual([true, false, false, false]);
  });
});
