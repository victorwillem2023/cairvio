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
  it('is every picture as it is now and every drawing with something in it, the newest first', () => {
    expect(lookable(made, [drawing('new', 20, [{}]), drawing('empty', 30, []), drawing('old', 5, [{}])]).map((s) => s.name)).toEqual(['new', 'After map', 'old']);
  });
  it('fills the page only with a wide, sharp picture', () => {
    expect([fills(1600, 900), fills(390, 844), fills(640, 360), fills(3000, 600)]).toEqual([true, false, false, false]);
  });
});
