import { expect, it } from 'vitest';
import { agentNow, busyLine } from '../src/shared/agent-now';
import { FIRST_TEAM } from '../src/shared/roles';
import { NO_INK, type MapInk, type MapMark } from '../src/shared/mapink';

const mark = (id: string, m: Partial<MapMark> = {}): MapMark => ({ id, on: ['town'], layer: '', at: [0, 0], near: [], said: [{ by: 'you', text: 'Look' }], no: [], ...m });
const ink = (now: Partial<MapInk>): MapInk => ({ ...NO_INK, ...now }), name = (k: string) => ({ town: 'Town', sea: 'Sea' })[k];
const asks = (id: string, m: Partial<MapMark> = {}) => mark(id, { said: [{ by: 'maker', text: 'Which one?', ask: ['This', 'That'] }], ...m });

it('says what an agent does now, and what of it waits for the person', () => {
  expect(agentNow(ink({ marks: [mark('a')] }), 'maker', name)).toBeUndefined();
  expect(agentNow(ink({ looking: true }), 'maker', name)).toEqual({ is: 'busy', says: 'Looks at your map' });
  expect(agentNow(ink({ looking: true }), 'doubter', name)).toBeUndefined();
  // what runs goes before what waits, and an answer goes before a question
  const both = ink({ marks: [asks('a'), mark('b', { on: ['town', 'sea'] })], busy: { b: { by: 'maker', runs: true } } });
  expect(agentNow(both, 'maker', name)).toMatchObject({ is: 'busy', says: 'Answers on Town and Sea', mark: { id: 'b' } });
  expect(agentNow(ink({ marks: [mark('b')], busy: { b: { by: 'maker' } } }), 'maker', name)).toMatchObject({ is: 'next' });
  expect(agentNow(ink({ marks: [asks('a'), asks('c', { on: ['sea'] })] }), 'maker', name)).toMatchObject({ is: 'asks', says: 'Asks you something on Sea' });
  const offer = { by: 'dreamer' as const, kind: 'place', name: 'Rope bridge', is: 'x', uses: [] };
  expect(agentNow(ink({ marks: [mark('a', { said: [{ by: 'dreamer', text: 'This?' }], offer })] }), 'dreamer', name)).toMatchObject({ is: 'offers', says: 'Suggests “Rope bridge”' });
});

it('says nothing about a question that was answered, or that stood on a part that is gone', () => {
  expect(agentNow(ink({ marks: [asks('a', { said: [{ by: 'maker', text: 'Which?', ask: ['This'] }, { by: 'you', text: 'This' }] })] }), 'maker', name)).toBeUndefined();
  expect(agentNow(ink({ marks: [asks('a', { on: ['gone'] })] }), 'maker', name)).toBeUndefined();
});

it('says in one line who is at work', () => {
  const runs = (by: 'maker' | 'dreamer' | 'doubter') => ({ by, runs: true as const }), line = (now: Partial<MapInk>) => busyLine(ink(now), true, FIRST_TEAM, name);
  expect(line({ marks: [mark('a')], busy: { a: { by: 'maker' } } })).toBe('');
  expect(line({ marks: [mark('a')], busy: { a: runs('maker') } })).toBe('The maker answers on Town');
  expect(line({ marks: [mark('a'), mark('b', { on: ['sea'] })], busy: { a: runs('maker'), b: runs('dreamer') } })).toBe('The maker answers on Town, and the dreamer answers on Sea');
  expect(line({ marks: ['a', 'b', 'c'].map((id) => mark(id)), busy: { a: runs('maker'), b: runs('dreamer'), c: runs('doubter') } })).toBe('The maker answers on Town, and 2 others are at work too');
});
