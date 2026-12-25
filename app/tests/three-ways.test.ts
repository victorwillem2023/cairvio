import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cardAnswer, CARDS_FILE, takeCards, toCard } from '../src/engine/chatcards';
import { withoutPointed } from '../src/engine/pointed';
import { waysInPractice } from '../src/engine/practice-wanted';
import { threeWays } from '../src/engine/three-ways';
import { packNow } from '../src/main/panes';

it('shows the person only their own words, and tells the agent how', () => {
  const said = threeWays('  how the boat steers\n');
  expect(withoutPointed(said)).toBe('Let me feel this in three ways: how the boat steers');
  expect(said).toContain('three small working versions');
  expect(said).toContain('Build nothing in the project yet');
});
it('makes one card in practice, with three that can be put together', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'ways-'));
  waysInPractice({ additionalDirectories: [folder] });
  const [card] = takeCards(join(folder, CARDS_FILE), [], false), choose = card!.blocks[0]!;
  expect(existsSync(join(folder, CARDS_FILE))).toBe(false);
  if (choose.is !== 'choose') throw Error('no choice');
  expect(choose.advise).toBeUndefined();
  expect(choose.from.map((o) => o.piece)).toEqual(['boat.js', 'boat.js', 'boat.js']);
  expect((await packNow({ look: folder, root: folder, piece: 'boat.js', modules: [] })).code).toContain('hashchange');
  expect(cardAnswer(card!, { 0: ['Pull and let go'], likes: ['0.2.0', '0.1.0', '1.1.0', 'push it'] })).toBe('On your card “Which boat feels right?” I answered:\n- “Steering”: “Pull and let go”\n- What I liked, to take along: “This long glide” (in “Pull and let go”), “Waiting for the gust” (in “Catch the wind”)');
  // liking something is no answer yet
  expect(cardAnswer(card!, { likes: ['0.1.0'] })).toBe('');
});
it('takes only short things to like, and only with a version to try', () => {
  const of = (o: object) => { const c = toCard({ title: 'T', show: [{ choose: 'Q', from: [{ name: 'A', ...o }, { name: 'B' }] }], button: 'answer' }, '/n')!.blocks[0]!; return c.is === 'choose' ? c.from[0] : null; };
  expect(of({ try: 'a.ts', likes: ['One', 'One', '', 3, 'Two', 'Three', 'Four'] })).toMatchObject({ likes: ['One', 'Two', 'Three'] });
  expect(of({ likes: ['One'] })).toEqual({ name: 'A' });
  expect(of({ try: 'a.ts', likes: 'One' })).toEqual({ name: 'A', piece: 'a.ts' });
});
