import { expect, it } from 'vitest';
import { askedOf, endingOf, gotWorse, heavyFolds, ideaOf, meaning, moreOf, offerNow, quietOf, warnsOnTop } from '../src/shared/ending';
import { flowOf, simplerOf } from '../src/shared/flow';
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
  const act = simplerOf(view(), [mixed]);
  expect(act).toMatchObject({ do: 'say', text: expect.stringContaining('- Very long functions: 0 to 1 ("Stage")') });
  expect(JSON.stringify(act)).not.toMatch(/Copied|\bdone\b|\bcommit\b|\byes\b/i);
  expect(simplerOf(view(), [effect('new', { result: 'same', moved: [] })])).toBeNull();
  expect(simplerOf(view({ state: 'working' }), [mixed])).toBeNull();
});

it('says in one line what waits behind it', () => {
  const some = { decided: [{}, {}], handy: { list: [{}] } } as unknown as SessionView;
  expect(quietOf(some, [{ result: 'simpler' }])).toEqual(['Your code got simpler', '2 small choices made for you', '1 script you can save']);
  expect(quietOf({}, [{ result: 'same' }])).toEqual(['Your code stayed as simple as it was']);
  expect(quietOf({}, [])).toEqual([]);
});

it('counts what was asked for, without what was found beside it', () => {
  const rows = [{ id: 'p1', stage: 'proven' }, { id: 'p2', stage: 'settled' }, { id: 'p3', stage: 'look' }, { id: 'x1', stage: 'proven', extra: true }];
  expect(askedOf(view({ promised: { rows, open: false } }))).toEqual({ done: 2, of: 3 });
  expect(askedOf(view({ promised: { rows, open: false }, state: 'working' }))).toBeNull();
  expect(askedOf(view())).toBeNull();
});

it('warns in the bar on top, and behind the quiet line while something else goes first there', () => {
  const shape = { id: 'shape', tone: 'look', say: 'Your code got harder to follow' }, now = (...lines: object[]) => view({ card: 1, verdict: { state: 'look', look: lines.length, lines } });
  expect(flowOf(now(shape))!.stop).toMatchObject({ say: shape.say, button: { label: 'Make it simpler', act: { do: 'say' } }, also: { act: { do: 'show', step: 'checks', row: 'shape' } } });
  expect(warnsOnTop(now(shape))).toBe(true);
  expect(warnsOnTop(now({ id: 'checks', tone: 'look', say: 'The checks didn’t run yet' }, shape))).toBe(false);
  expect(quietOf({}, [], true)).toEqual(['Your code got harder to follow']);
});

it('offers one thing at a time after the commit, and what the person asked for goes first', () => {
  const idea = { id: 'i', title: 'Combo meter', blocks: [], button: 'board', idea: { why: 'x', lives: 'game' } }, asks = { id: 'c', title: 'Which one?', blocks: [], button: 'answer' };
  const done = (more: Record<string, unknown> = {}) => view({ state: 'quiet', stages: ['commit'], question: null, chatCards: [idea], ...more });
  expect(offerNow(done(), { keep: true, next: true })).toBe('keep');
  expect(offerNow(done(), { next: true })).toBe('next');
  expect(offerNow(done(), {})).toBe('idea');
  expect(offerNow(done({ chatCards: [{ ...idea, choice: 'yes' }] }), {})).toBe('rest');
  // an open question keeps back what wasn't asked for
  expect([offerNow(done({ question: { kind: 'reply' } }), { next: true }), offerNow(done({ question: { kind: 'reply' } }), { keep: true })]).toEqual([null, 'keep']);
  for (const more of [{ state: 'working' }, { stages: ['build'] }, { chatCards: [idea, asks] }, { cardLost: 'why' }]) expect(offerNow(done(more), { keep: true, next: true })).toBeNull();
  expect(ideaOf(done())).toBe(idea);
  expect(quietOf({}, [], false, 'Combo meter')).toEqual(['An idea for this game: Combo meter']);
});

it('offers what they chose to keep, and then the next card, also while an idea for Cairvio has no answer', () => {
  const view = { state: 'quiet', stages: ['commit'], wanted: { id: 'w', name: 'Route poster' } } as unknown as Parameters<typeof offerNow>[0];
  expect(offerNow(view, { next: true })).toBe('next');
  expect(offerNow(view, {})).toBeNull();
  expect(offerNow(view, { keep: true, next: true })).toBe('keep');
});

it('offers nothing new while the pull request needs a press, and the next card while it waits for others', () => {
  const done = (state: string, more: Record<string, unknown> = {}) => view({ state: 'quiet', stages: ['commit', 'push'], question: null, pull: { url: 'https://github.com/a/b/pull/1', state }, ...more });
  for (const state of ['ready', 'failed', 'asks', 'behind', 'merged']) expect(offerNow(done(state, { pull: { url: 'x', state, checks: { of: 1, done: 1, failed: ['test'] }, asks: ['Kim'] } }), { next: true }), state).toBeNull();
  for (const state of ['busy', 'waits', 'draft', 'held', 'closed']) expect(offerNow(done(state), { next: true }), state).toBe('next');
  expect(offerNow(done('merged', { landed: 'main' }), { next: true })).toBe('next');
  expect(offerNow(done('ready'), { keep: true, next: true })).toBe('keep');
});

it('keeps all but the result and the question behind one line, with how much was shown to work first', () => {
  const small = { decided: [{}] } as unknown as SessionView;
  expect(moreOf(small, [{ result: 'simpler' }], { asked: { done: 2, of: 5 }, other: 'Codex' })).toEqual(['2 of 5 shown to work', 'Your code got simpler', '1 small choice made for you', 'Codex can check it']);
  expect(moreOf({}, [], {})).toEqual([]);
});

it('folds a choice that isn’t small only while another question goes first', () => {
  expect(heavyFolds(view())).toBe(false);
  expect(heavyFolds(view({ question: null }))).toBe(false);
  expect(heavyFolds(view({ question: { kind: 'differs' } }))).toBe(true);
});
