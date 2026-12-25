import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cardAnswer, CARDS_FILE, takeCards } from '../src/engine/chatcards';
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
  expect(choose.from.map((o) => o.piece)).toEqual(['rudder.ts', 'rope.ts', 'wind.ts']);
  for (const o of choose.from) {
    expect(readFileSync(join(folder, o.piece!), 'utf8')).toContain('export default');
    expect((await packNow({ look: folder, root: folder, piece: o.piece!, modules: [] })).code.length).toBeGreaterThan(1000);
  }
  expect(cardAnswer(card!, { 0: ['Pull and let go'], 1: 'The wind' })).toBe('On your card “Which boat feels right?” I answered:\n- “Steering”: “Pull and let go”\n- “What would you take along from the others?”: “The wind”');
});
