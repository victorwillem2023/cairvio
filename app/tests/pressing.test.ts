import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'vite';
import { expect, test } from 'vitest';
import { careOf, type Button } from '../src/shared/pressing';
import type { Scene } from '../src/shared/spoken';
import { next, pick } from '../src/shared/talking';

const b = (id: string, name: string, more: Partial<Button> = {}): Button => ({ id, name, care: careOf(name), ...more });
const buttons = [b('press 1', 'Show the board'), b('press 2', 'Make the plan'), b('press 3', 'Throw it away'), b('press 4', 'Keep', { also: ['Keep Quiet roads'], show: 'Keep · Quiet roads' }), b('press 5', 'Keep', { also: ['Keep The map'], show: 'Keep · The map' }), b('press 6', 'Save and commit'), b('press 7', 'Allow it', { care: 'hand' }), b('press 8', 'Measure now', { off: true })];
const scene: Scene = { things: [{ id: 'map', name: 'The map' }, { id: 'roads', name: 'Quiet roads' }], places: [{ id: 'studio', name: 'Studio' }], roles: [{ id: 'maker', name: 'Maker' }], kinds: [], buttons, picked: [], last: [] };
const press = (on: string) => ({ do: 'press', on });

test.each(['Press show the board', 'Click on the show the board button please', 'Show the board.', 'Bess show the board.'])('%s', (t) => expect(next(t, scene, null)).toEqual({ then: 'do', all: [press('press 1')] }));
test('what does more than show is asked first', () => {
  const n = next('Make the plan.', scene, null);
  expect(n).toMatchObject({ then: 'ask', asks: { ask: 'sure', all: [press('press 2')], hard: false } });
  expect(next('Yes', scene, n.then === 'ask' ? n.asks : null)).toMatchObject({ then: 'do', all: [press('press 2')] });
});
test('a bare yes isn’t enough for what can’t be taken back', () => {
  const n = next('Press save and commit', { ...scene, buttons: [...buttons, b('press 9', 'Publish it')] }, null), hard = next('Press throw it away', scene, null);
  expect(n).toMatchObject({ then: 'ask', asks: { ask: 'sure', all: [press('press 6')] } });
  expect(hard).toMatchObject({ then: 'ask', asks: { hard: true } });
  const waits = hard.then === 'ask' ? hard.asks : null;
  expect(next('Yes', scene, waits)).toMatchObject({ then: 'ask' });
  expect(next('Yes, press it', scene, waits)).toMatchObject({ then: 'do', all: [press('press 3')] });
});
test('“not now” sends a question away, and is a button when nothing is asked', () => {
  const s = { ...scene, buttons: [...buttons, b('press 11', 'Not now')] }, n = next('Make the plan', s, null);
  expect(next('Not now.', s, n.then === 'ask' ? n.asks : null)).toEqual({ then: 'let go' });
  expect(next('Not now.', s, null)).toEqual({ then: 'do', all: [press('press 11')] });
});
test('two with the same name are asked about, and the one that is picked is still asked first', () => {
  const n = next('Press keep', scene, null);
  expect(n).toMatchObject({ then: 'ask', asks: { ask: 'which', of: [{ id: 'press 4' }, { id: 'press 5' }] } });
  if (n.then === 'ask' && n.asks.ask === 'which') expect(pick('press 5', scene, n.asks)).toMatchObject({ then: 'ask', asks: { ask: 'sure', all: [press('press 5')] } });
});
test('a voice alone never gives something free, and says so', () => expect(next('Press allow it', scene, null)).toMatchObject({ then: 'cannot', why: expect.stringContaining('press it yourself') }));
test('one that can’t be pressed now says that', () => expect(next('Measure now', scene, null)).toEqual({ then: 'cannot', why: '“Measure now” can’t be pressed now.' }));
test('no button takes over what is said to the board', () => {
  expect(next('Circle the map', scene, null)).toEqual({ then: 'do', all: [{ do: 'ring', on: ['map'] }] });
  expect(next('Go to the studio', { ...scene, buttons: [...buttons, b('press 10', 'Studio')] }, null)).toEqual({ then: 'do', all: [{ do: 'go', to: 'studio' }] });
  expect(next('Something about the weather tomorrow', scene, null)).toMatchObject({ then: 'ask', asks: { ask: 'free' } });
});
test('a button nobody marked is asked, unless it only shows something', () => {
  for (const n of ['Open it', 'Show all', 'Back to the board', 'Not now']) expect(careOf(n), n).toBe('free');
  for (const n of ['Make the app', 'Start', 'Look it up for me', 'Stop']) expect(careOf(n), n).toBe('ask');
  for (const n of ['Delete it', 'Push', 'Release 6.11', 'Send my answer', 'Yes, for good', 'Take it away', 'Remove']) expect(careOf(n, { shows: true }), n).toBe('hard');
  expect(careOf('Show all', { hand: true })).toBe('hand');
});

type Node = { type: string; start: number; [key: string]: unknown };
type Tag = Node & { openingElement: { name: { name?: string }; attributes: { name?: { name: string } }[] }; children: Node[] };
const isNode = (v: unknown): v is Node => typeof (v as Node | null)?.type === 'string';
/** Only pictures and empty things: nothing that somebody could say. */
const says = (n: Node): boolean => {
  if (n.type === 'JSXText') return Boolean((n.value as string).trim());
  if (n.type === 'JSXExpressionContainer') return says(n.expression as Node);
  if (n.type === 'LogicalExpression') return says(n.right as Node);
  if (n.type === 'ConditionalExpression') return says(n.consequent as Node) && says(n.alternate as Node);
  if (n.type === 'JSXFragment') return (n.children as Node[]).some(says);
  if (n.type === 'JSXElement') return !['Icon', 'i', 'img', 'svg'].includes((n as Tag).openingElement.name.name ?? '') && (/^[A-Z]/.test((n as Tag).openingElement.name.name ?? '') || (n as Tag).children.some(says));
  return n.type !== 'JSXEmptyExpression' && !(n.type === 'Literal' && !n.value);
};
function nameless(file: string, text: string): string[] {
  const found: string[] = [], { program } = parseSync(file, text);
  const visit = (n: Node) => {
    if (n.type === 'JSXElement') {
      const { openingElement: o, children } = n as Tag, has = o.attributes.map((a) => a.name?.name ?? '…');
      const button = ['button', 'summary'].includes(o.name.name ?? '') && !has.some((a) => ['aria-label', 'aria-labelledby', 'title', '…'].includes(a));
      if (button && !children.some(says)) found.push(`${file}:${text.slice(0, n.start).split('\n').length}`);
    }
    Object.values(n).flat().filter(isNode).forEach(visit);
  };
  visit(program as unknown as Node);
  return found;
}
test('it finds a button without a name', () => {
  expect(nameless('a.tsx', '<div><button><Icon name="up" /></button><button aria-label="Up"><Icon name="up" /></button><button>{busy && <i />}Go</button></div>')).toEqual(['a.tsx:1']);
  expect(nameless('b.tsx', '<button>{on ? <Icon name="a" /> : "Off"}</button>')).toEqual(['b.tsx:1']);
});
test('every button in the window has a name that can be said', () => {
  const dir = join(import.meta.dirname, '../src/renderer'), files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
  expect(files.length).toBeGreaterThan(30);
  expect(files.flatMap((f) => nameless(f, readFileSync(join(dir, f), 'utf8')))).toEqual([]);
});
test('what guards the work is marked for the hand', () => {
  for (const f of ['Ask', 'Allow', 'HowFree', 'LetIn', 'Settings', 'settings/General', 'settings/Plugins']) expect(readFileSync(join(import.meta.dirname, `../src/renderer/${f}.tsx`), 'utf8'), f).toContain('data-by-hand');
});
