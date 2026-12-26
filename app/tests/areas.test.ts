import { expect, test } from 'vitest';
import { areaFiles, areasPart, toAreas } from '../src/engine/areas';
import { toFound } from '../src/engine/choices';
import { architecturePage, plainCards, productPage } from '../src/engine/starting';
import { firstOf, firstsSaid, piecesOf, said } from '../src/shared/starting';
import type { Start } from '../src/shared/types';

const part = (name: string, uses: string[] = [], folder = name.toLowerCase()) => ({ name, folder, does: `what ${name} decides`, uses });
const start = (words: string, more: Partial<Start> = {}): Start => ({ id: 'a', at: 0, words, name: 'Shop', wishes: [{ label: 'Take an order', part: 'Orders', does: 'who wants what' }, { label: 'Count the stock', part: 'Stock', does: 'what is left' }, { label: 'Send a bill', part: 'Bills', does: 'what to pay' }], answers: { who: 'me', where: 'computer', offline: 'no', first: 'Take an order' }, ...more }) as Start;

test('a small idea gets no parts, and a larger one gets them without a circle or a name that says nothing', () => {
  expect(toAreas([part('Orders'), part('Stock')])).toEqual([]);
  expect(toAreas([part('Orders'), part('Stock'), part('Helpers')])).toEqual([]);
  const all = toAreas([part('Orders', ['stock', 'orders', 'gone']), part('Stock', ['orders']), part('Bills', ['orders']), part('Two', [], 'stock')]);
  expect(all.map((a) => [a.folder, a.uses])).toEqual([['orders', ['stock']], ['stock', []], ['bills', ['orders']]]);
});

test('the parts are a small choice Cairvio made itself, and stand in the project as folders and as a map', () => {
  const found = toFound({ areas: [part('Orders', ['stock']), part('Stock'), part('Bills', ['orders'])], small: [{ about: 'x', chose: 'y' }] });
  expect(found.small).toMatchObject([{ about: 'How the code is divided', chose: expect.stringMatching(/^Orders, Stock and Bills each get a folder/) }, { about: 'x' }]);
  const s = start('An app for my shop', { weighed: { big: [], small: found.small, areas: found.areas } });
  const files = areaFiles(s);
  expect(Object.keys(files)).toEqual(['.cairvio/arch-modules.json', 'src/core/orders/CLAUDE.md', 'src/core/stock/CLAUDE.md', 'src/core/bills/CLAUDE.md']);
  expect(files['src/core/orders/CLAUDE.md']).toContain('May use: stock');
  expect(files['src/core/orders/CLAUDE.md']).toContain('`cairvio arch --propose`');
  expect(architecturePage(s)).toContain('| Orders | src/core/orders | what Orders decides | Stock |');
  expect(piecesOf(s).find((p) => p.id === 'rules')).toMatchObject({ name: '3 parts', does: 'Orders, Stock, Bills' });
  // in Godot scenes and scripts stand together, in names Godot uses itself
  const game = { ...s, words: 'A game in Godot', weighed: { ...s.weighed!, areas: toAreas([part('Boss fights', [], 'boss-fights'), part('Loot'), part('Town')]) } };
  expect(areasPart(game)).not.toContain('.cairvio/arch-modules.json');
  expect(Object.keys(areaFiles(game))).toEqual(['game/boss_fights/CLAUDE.md', 'game/loot/CLAUDE.md', 'game/town/CLAUDE.md']);
  expect(areaFiles(start('A list'))).toEqual({});
  expect(architecturePage(start('A list'))).not.toContain('How the code is divided');
});

test('more than one thing can come first, and the rest is kept as an idea', () => {
  const s = start('An app for my shop', { answers: { who: 'me', where: 'computer', offline: 'no', first: firstsSaid(['Take an order', 'Count the  stock', 'Something\nof my own']) } });
  expect(firstOf(s)).toBe('Take an order, Count the stock, Something of my own');
  expect(said(s, 'first')).toBe(firstOf(s));
  const page = productPage(s);
  expect(page).toContain('## What comes first\n- Take an order\n- Count the stock\n- Something of my own\n');
  expect(page).toContain('## Ideas for later\n- Send a bill\n');
  expect(page).not.toContain('smallest');
  expect(plainCards(s).map((c) => c.title)).toEqual(['Take an order', 'Count the stock', 'Something of my own', 'Keep a copy of what is in it']);
  // what the answers ask for stays, however much comes first
  expect(plainCards({ ...s, answers: { ...s.answers, offline: 'yes' } }).map((c) => c.title)).toContain('Use it without internet');
  expect(piecesOf(s).find((p) => p.id === 'rules')?.name).toBe('2 parts');
  const found = toFound({ big: [], small: [], areas: [], gone: [] });
  const afterWeigh = { ...s, weighed: { big: found.big, small: found.small, areas: found.areas } };
  expect(piecesOf(afterWeigh).find((p) => p.id === 'rules')).toMatchObject({ name: '2 parts', does: 'Orders, Stock' });
  expect(architecturePage(afterWeigh)).toContain('| 2 parts | Orders, Stock |');
});
