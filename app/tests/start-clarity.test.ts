import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { productPage } from '../src/engine/starting';
import { QUESTIONS } from '../src/shared/starting';
import type { Again, BigChoice, Start } from '../src/shared/types';

(globalThis as { window?: unknown }).window = { cairvio: { starting: { starts: async () => [] } } };
const { StartSummary, summaryItems } = await import('../src/renderer/StartSummary');
const { useStackRow } = await import('../src/renderer/StackAdvice');

const base = (over: Partial<Start> = {}): Start => ({
  id: 's1',
  at: 1,
  words: 'An app for dinners',
  name: 'Dinner plan',
  wishes: [
    { label: 'Pick meals', part: 'Week planner', does: 'one meal a day' },
    { label: 'Make a list', part: 'List maker', does: 'what to buy' },
  ],
  answers: {},
  ...over,
});

const ALL: Start['answers'] = { who: 'house', where: 'phone', offline: 'yes', first: 'Pick meals' };

const againItem = (over: Partial<Again> = {}): Again => ({
  key: 'p1:timer', name: 'Dinner timer', app: 'Kitchen', does: 'counts down', why: 'Fits meal prep', kind: 'part', ...over,
});

const bigChoice = (over: Partial<BigChoice> = {}): BigChoice => ({
  id: 'c1', about: 'Where data lives', ask: 'Where should recipes live?', why: 'Hard to move later',
  ways: [{ label: 'In one file', means: 'Simple and local', parts: ['App', 'File'], again: 'Too many recipes' }, { label: 'On a server', means: 'Shared everywhere', parts: ['App', 'Server'], again: 'Offline' }],
  because: 'Fits a single household', undo: 'Moving saved recipes', ...over,
});

const noop = () => undefined;
const renderSummary = (s: Start, extra?: Parameters<typeof StartSummary>[0]['extra']) => renderToStaticMarkup(createElement(StartSummary, {
  s, off: [], onAnswer: noop, onBrief: async () => undefined, onOff: noop, onAgainOpen: noop, onChoice: noop, onFeelChange: noop, onSession: noop,
  ...(extra ? { extra } : {}),
}));

test('question 4 uses plain-English smallest first version wording', () => {
  const first = QUESTIONS.find((q) => q.id === 'first');
  expect(first).toEqual({
    id: 'first',
    ask: 'What’s the smallest first version you want to build?',
    why: 'Pick what belongs in version 1. Everything else stays as ideas for later.',
    choices: [],
  });
  expect(productPage(base({ answers: ALL }))).toContain('**What’s the smallest first version you want to build?** Pick meals');
});

test('summaryItems omits unanswered sections and returns no empty rows', () => {
  // Unsure kind with zero answers produces no rows and renders no empty card
  const empty = base({ heard: { kind: 'unsure', says: 'Something with birds', told: {}, skip: [], asks: [] }, answers: {} });
  expect(summaryItems(empty)).toEqual([]);
  expect(renderSummary(empty)).toBe('');

  // Partial answers only show Answers and How it fits together (no brief, again, choices, design)
  const partial = base({ answers: { who: 'house' } });
  const rows = summaryItems(partial);
  expect(rows.map((r) => [r.id, r.defaultOpen])).toEqual([['answers', true], ['fits', false]]);
  expect(rows[0]!.summary).toBe('Our house');
  expect(rows[1]!.summary).toBe('Shared storage · House code');

  // Unanswered big choices or busy weighing never create an empty Big choices row (even after a failed reweigh)
  const weighing = base({ answers: ALL, weighed: { busy: true, big: [], small: [] } });
  expect(summaryItems(weighing).map((r) => r.id)).toEqual(['answers', 'fits']);
  const openBig = base({ answers: ALL, weighed: { big: [bigChoice()], small: [] } });
  expect(summaryItems(openBig).map((r) => r.id)).toEqual(['answers', 'fits']);
  const openBigFailed = base({ answers: ALL, weighed: { big: [bigChoice()], small: [], failed: true } });
  expect(summaryItems(openBigFailed).map((r) => r.id)).toEqual(['answers', 'fits']);
  // Only when there are no big choices at all does failed: true summarize as "Skipped for now"
  const skippedBig = base({ answers: ALL, weighed: { big: [], small: [], failed: true } });
  expect(summaryItems(skippedBig).find((r) => r.id === 'choices')).toMatchObject({ label: 'Big choices', summary: 'Skipped for now', defaultOpen: false });
});

test('summaryItems groups all six setup sections with calm defaults and concise 1-line summaries', () => {
  const full = base({
    answers: ALL,
    brief: { for: 'Plan dinners for our house', good: 'Picking meals takes two minutes', not: 'A calorie tracker' },
    again: { settled: true, found: [againItem({ use: true }), againItem({ key: 'p2:list', name: 'Shopping list', use: false })] },
    weighed: { big: [bigChoice({ picked: 'In one file' })], small: [{ about: 'Old weeks', chose: 'They stay' }] },
    feel: { kinds: ['calm'], words: 'warm paper' },
  });

  const rows = summaryItems(full);
  expect(rows.map((r) => ({ id: r.id, label: r.label, summary: r.summary, defaultOpen: r.defaultOpen }))).toEqual([
    { id: 'answers', label: 'Answers', summary: 'Our house · On a phone · Yes, and catch up later · Pick meals', defaultOpen: false },
    { id: 'brief', label: 'In short', summary: 'Plan dinners for our house', defaultOpen: true },
    { id: 'again', label: 'Builds on', summary: 'Dinner timer', defaultOpen: false },
    { id: 'fits', label: 'How it fits together', summary: 'Phone screens · Week planner · Shared storage · House code · Offline copy', defaultOpen: false },
    { id: 'choices', label: 'Big choices', summary: 'In one file', defaultOpen: false },
    { id: 'design', label: 'Design', summary: 'Calm and minimal, “warm paper”', defaultOpen: false },
  ]);

  const html = renderSummary(full);
  expect(html).toContain('Your setup so far');
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('aria-expanded="false"');
  // In short is expanded by default so the editable brief is immediately reachable
  expect(html).toContain('Plan dinners for our house');
  expect(html).toContain('Picking meals takes two minutes');
  // How it fits together diagram is collapsed by default so the setup screen stays calm
  expect(html).not.toContain('class="fits"');
  // Unsettled "again" stays folded while questions are still open, then opens when AskAgain is active
  const earlyAgain = base({ answers: { who: 'house' }, again: { found: [againItem()] } });
  expect(summaryItems(earlyAgain).find((r) => r.id === 'again')).toMatchObject({ label: 'You already have this', summary: 'Dinner timer', defaultOpen: false });
  const unsettled = base({ answers: ALL, again: { found: [againItem()] } });
  expect(summaryItems(unsettled).find((r) => r.id === 'again')).toMatchObject({ label: 'You already have this', summary: 'Dinner timer', defaultOpen: true });
  const without = base({ answers: ALL, again: { settled: true, found: [againItem({ use: false })] } });
  expect(summaryItems(without).find((r) => r.id === 'again')).toMatchObject({ label: 'Builds on', summary: 'Starting without them', defaultOpen: false });
});

test('StartSummary switches to Project setup with all rows folded once created, and accepts extra rows', () => {
  const created = base({
    path: '/projects/dinner-plan',
    answers: ALL,
    brief: { for: 'Plan dinners for our house', good: 'Fast', not: 'Bloated' },
    feel: { kinds: ['warm'] },
  });
  expect(summaryItems(created).every((r) => !r.defaultOpen)).toBe(true);
  const html = renderSummary(created, [{
    id: 'stack', icon: 'settings', label: 'Tech stack', summary: 'React + SQLite',
    body: createElement('p', null, 'Local SQLite database'),
  }]);
  expect(html).toContain('Project setup');
  expect(html).toContain('Kept in your docs');
  expect(html).toContain('Tech stack');
  expect(html).toContain('React + SQLite');
  expect(html).not.toContain('aria-expanded="true"');
});

test('useStackRow slots stack-advisor into StartSummary without rendering an empty row', () => {
  function Harness({ s }: { s: Start }) {
    const row = useStackRow(s, noop);
    return createElement(StartSummary, {
      s, off: [], extra: row ? [row] : undefined,
      onAnswer: noop, onBrief: async () => undefined, onOff: noop, onAgainOpen: noop, onChoice: noop, onFeelChange: noop, onSession: noop,
    });
  }
  const empty = base({ heard: { kind: 'unsure', says: 'Something with birds', told: {}, skip: [], asks: [] }, answers: {} });
  expect(renderToStaticMarkup(createElement(Harness, { s: empty }))).toBe('');

  const answered = base({ answers: ALL });
  const html = renderToStaticMarkup(createElement(Harness, { s: answered }));
  expect(html).toContain('Your setup so far');
  expect(html).toContain('Built with');
  expect(html).toContain('pin to your phone');
});
