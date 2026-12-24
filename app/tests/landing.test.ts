import { describe, expect, it } from 'vitest';
import { layBoard } from '../src/renderer/board';
import { fills, goOn, lookable } from '../src/renderer/landing';
import type { Card, Drawing, MadeBy, SessionInfo, Start } from '../src/shared/types';

const session = (id: string, state: SessionInfo['state'], more: Partial<SessionInfo> = {}): SessionInfo => ({ id, project: '/p', title: `Session ${id}`, state, stages: [], updated: 0, ...more });
const card = (number: number): Card => ({ number, title: `Card ${number}`, labels: [], summary: 'What it is.' });
const start = { id: 's', cards: [{ title: 'One', what: 'First.', session: 'a' }, { title: 'Two', what: 'Second.' }] } as unknown as Start;

describe('the one thing to go on with', () => {
  it('is what waits for the person, before what runs', () => {
    expect(goOn([session('a', 'working'), session('b', 'needs-you')], null)).toMatchObject({ tag: 'Needs you', session: 'b' });
    expect(goOn([session('a', 'working')], null, start)).toMatchObject({ tag: 'Working on it', session: 'a' });
  });
  it('passes over a session that was closed', () => {
    expect(goOn([session('b', 'needs-you', { closed: 1 as never })], null)).toBeNull();
  });
  it('is the first card of the start that has no session yet', () => {
    expect(goOn([session('a', 'quiet')], null, start)).toMatchObject({ title: 'Two', first: 1, button: 'Start' });
  });
  it('is the card the board points at, and else what was left', () => {
    expect(goOn([], layBoard([card(7)], { order: [{ number: 7, reasons: [] }], urgent: [], unlocked: [], waits: {}, elsewhere: {} }, []))?.card?.number).toBe(7);
    expect(goOn([session('a', 'quiet')], null)).toMatchObject({ tag: 'Where you left off', session: 'a' });
    expect(goOn([session('a', 'quiet', { stages: ['commit'] })], null)).toBeNull();
  });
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
