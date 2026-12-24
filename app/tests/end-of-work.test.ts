import { expect, it } from 'vitest';
import { endingOf, gotWorse, meaning, simplerOf } from '../src/shared/ending';
import type { Effect, SessionView } from '../src/shared/types';

const effect = (code: string, more: Partial<Effect> = {}): Effect => ({ topic: 'walk', code, result: 'tangled', moved: [{ what: 'Very long functions', before: 0, after: 1, where: ['Stage'] }], links: [], parts: ['Web'], usedBy: [], ...more });
const eyes = { agent: 'claude' as const };
const view = (more: Record<string, unknown> = {}, code = 'new') => ({
  id: 's', state: 'needs-you', stages: ['plan', 'build', 'check'], question: { kind: 'reply', id: 'q', title: 'Say "done"?', choices: [{ key: 'done', label: 'Done, commit it' }] },
  changes: [{ topic: 'walk', tree: 'new', base: 'b', areas: [], map: [] }], items: [{ id: 'e', kind: 'effect', effect: effect(code) }, { id: 'a', kind: 'say', text: 'You can walk again.' }], other: eyes, ...more,
}) as unknown as SessionView;

it('stands at the end once the work stands still, and only about the code as it is now', () => {
  expect(endingOf(view())).toMatchObject({ effects: [{ code: 'new' }], other: eyes });
  // another question about the finished work leaves it where it is
  expect(endingOf(view({ question: { kind: 'reach' } }))).toMatchObject({ effects: [{ code: 'new' }] });
  // the agent went on after it was measured: the old warning is gone, and the check is about the new code
  expect(endingOf(view({}, 'old'))).toEqual({ effects: [], other: eyes });
  expect(endingOf(view({ other: undefined }, 'old'))).toBeNull();
  for (const [why, more] of Object.entries({ 'it works': { state: 'working' }, 'it is committed': { stages: ['commit'] }, 'it asks for a tool halfway': { question: { kind: 'allow' } }, 'nothing changed': { changes: [] } })) expect(endingOf(view(more)), why).toBeNull();
});

it('offers no check while one is on its way', () => {
  expect(endingOf(view({ verdict: { state: 'busy', look: 0, lines: [{ id: 'second', tone: 'busy', say: '' }] } }))).toEqual({ effects: [expect.anything()] });
});

it('explains what got worse, and asks the agent to solve only that', () => {
  expect([gotWorse({ result: 'tangled' }), gotWorse({ result: 'mixed' }), gotWorse({ result: 'same' }), gotWorse({ result: 'simpler' })]).toEqual([true, true, false, false]);
  for (const what of ['Files tied in a circle', 'Very long functions', 'Copied functions']) expect(meaning(what), what).not.toBe('');
  const mixed = effect('new', { result: 'mixed', moved: [...effect('new').moved, { what: 'Copied functions', before: 2, after: 1, where: ['List'] }] });
  const act = simplerOf(view(), mixed);
  expect(act).toMatchObject({ do: 'say', text: expect.stringContaining('- Very long functions: 0 to 1 ("Stage")') });
  expect(JSON.stringify(act)).not.toMatch(/Copied|\bdone\b|\bcommit\b|\byes\b/i);
  expect(simplerOf(view(), effect('new', { result: 'same', moved: [] }))).toBeNull();
  expect(simplerOf(view({ state: 'working' }), mixed)).toBeNull();
});
