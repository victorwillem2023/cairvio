import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { afterSave, coveredIn } from '../src/engine/covered';
import { productPage } from '../src/engine/starting';
import { firstCards } from '../src/renderer/board';
import type { FirstCard, SessionInfo, Start } from '../src/shared/types';

const cards: FirstCard[] = [
  { title: 'Split a bill into equal shares', what: 'You see what each person pays.', size: 'Large', session: 'one' },
  { title: 'Show who pays the extra cents', what: 'You see how many people pay one cent more.', size: 'Small' },
  { title: 'Explain mistakes in what you type', what: 'You see what to fix, and are done with guessing.', size: 'Medium' },
];
const start = { id: 's', at: 0, words: 'A page that splits a bill', name: 'Bill', answers: { who: 'me', where: 'computer', offline: 'no', first: 'Split' }, wishes: [], cards } as unknown as Start;
/** The page as Cairvio writes it, with what the agent put behind the second card. */
const page = productPage(start).replace('one cent more.', 'one cent more. Done with “Split a bill into equal shares”.');
const session = (more: Partial<SessionInfo> = {}) => ({ id: 'one', stages: ['plan', 'build', 'commit'], state: 'quiet', ...more }) as SessionInfo;

it('knows from the page which first card other work did too', () => {
  expect(coveredIn(productPage(start), cards)).toEqual([]);
  expect(coveredIn(page, cards)).toEqual(['Show who pays the extra cents']);
  expect(coveredIn(page.replaceAll('\n', '\r\n'), cards)).toEqual(['Show who pays the extra cents']);
});

it('no longer offers that card as the one to start with, once the work is saved', () => {
  const path = mkdtempSync(join(tmpdir(), 'cairvio-covered-'));
  mkdirSync(join(path, 'docs')); writeFileSync(join(path, 'docs/PRODUCT.md'), page);
  const s = { ...start, path } as Start;
  expect(firstCards(s, [session()]).next?.title).toBe('Show who pays the extra cents');
  expect(afterSave(s, session({ stages: ['plan', 'build'] }))).toBeNull();
  expect(afterSave(s, session({ state: 'working' }))).toBeNull();
  expect(afterSave(s, session({ id: 'other' }))).toBeNull();
  const after = { ...s, cards: afterSave(s, session())! };
  expect(after.cards.map((c) => c.covered)).toEqual([undefined, 'one', undefined]);
  const now = firstCards(after, [session()]);
  expect([now.next?.title, now.cards.map((c) => c.done)]).toEqual(['Explain mistakes in what you type', [true, true, false]]);
  // said once, and work of its own goes before it
  expect(afterSave(after, session())).toBeNull();
  expect(firstCards({ ...after, cards: after.cards.map((c, i) => (i === 1 ? { ...c, session: 'two' } : c)) }, [session()]).cards[1]!.done).toBe(false);
});
