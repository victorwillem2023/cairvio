import { expect, test } from 'vitest';
import { lineIn, practiceDraws } from '../src/engine/spoken-draw';
import { signLine } from '../src/shared/sign-lines';
import { SIGNS, type Scene } from '../src/shared/spoken';
import { isNothing, next, pick, type Asks } from '../src/shared/talking';

const scene: Scene = { things: [{ id: 'boat', name: 'The boat that sings' }, { id: 'broken', name: 'Boat with a broken mast' }, { id: 'market', name: 'Night market' }], places: [], roles: [], kinds: [{ id: 'place', name: 'Places' }, { id: 'character', name: 'Characters' }], picked: [], last: [] };
/** A whole talk: what every sentence leads to. */
const talk = (...lines: string[]) => { let waits: Asks | null = null; return lines.map((l) => { const n = next(l, scene, waits); waits = n.then === 'ask' ? n.asks : null; return n; }); };

test('deleting is asked first, and a bare yes isn’t enough', () => {
  const [a, b, c] = talk('Delete the night market', 'Yes', 'Yes, delete it');
  expect(a).toMatchObject({ then: 'ask', asks: { ask: 'sure', hard: true } });
  expect(b).toMatchObject({ then: 'ask' });
  expect(c).toEqual({ then: 'do', all: [{ do: 'drop', on: 'market' }] });
});
test('a misheard answer leaves the question standing', () => expect(talk('Delete the night market', 'Yes do eat it', 'Yes, delete it')[2]).toEqual({ then: 'do', all: [{ do: 'drop', on: 'market' }] }));
test('after a no nothing is left of it', () => {
  const [, b, c] = talk('Delete the night market', 'No', 'Yes, delete it');
  expect(b).toEqual({ then: 'let go' });
  expect(c).toEqual({ then: 'do', all: [{ do: 'yes', sure: true }] });
});
test('another order takes the place of a question', () => expect(talk('Delete the night market', 'Circle the night market')[1]).toEqual({ then: 'do', all: [{ do: 'ring', on: ['market'] }] }));
test('which one, by its place or its name', () => {
  for (const said of ['The second one', 'Two', 'The broken one']) {
    const [a, b] = talk('Put a note on the boat saying it needs a rope', said);
    expect(a).toMatchObject({ then: 'ask', asks: { ask: 'which' } });
    expect(b).toMatchObject({ then: 'do', all: [{ do: 'note', text: 'It needs a rope' }] });
  }
  expect(talk('Circle the boat', 'The broken one')[1]).toEqual({ then: 'do', all: [{ do: 'ring', on: ['broken'] }] });
});
test('pressed instead of said', () => {
  const [a] = talk('Delete the boat');
  if (a?.then !== 'ask' || a.asks.ask !== 'which') throw Error('It should ask which one');
  expect(pick('broken', scene, a.asks)).toMatchObject({ then: 'ask', asks: { ask: 'sure', all: [{ do: 'drop', on: 'broken' }] } });
});
test('the rest of a sentence that stopped halfway', () => {
  expect(talk('Put a note on the night market', 'It should smell of fish')[1]).toEqual({ then: 'do', all: [{ do: 'note', on: 'market', text: 'It should smell of fish' }] });
  expect(talk('Put a note on the night market', 'Never mind')[1]).toEqual({ then: 'let go' });
  expect(talk('Circle it', 'The night market')[1]).toEqual({ then: 'do', all: [{ do: 'ring', on: ['market'] }] });
});
test('a new part, in the group that was named', () => {
  expect(talk('Make a character called Old Mara')[0]).toEqual({ then: 'do', all: [{ do: 'part', kind: 'character', text: 'Old Mara' }] });
  expect(talk('Make a new part called rope puzzle.')[0]).toEqual({ then: 'do', all: [{ do: 'part', kind: '', text: 'Rope puzzle' }] });
  expect(talk('Make a new park called Rope Bridge.')[0]).toEqual({ then: 'do', all: [{ do: 'part', kind: '', text: 'Rope Bridge' }] });
});
test('a hum is nothing', () => { expect(isNothing('Um.')).toBe(true); expect(isNothing('Undo')).toBe(false); });
test('every sign is one line that fits on its card', () => { for (const s of SIGNS) { const line = signLine(s, { wide: 172, tall: 116 }); expect(line.length).toBeGreaterThan(10); expect(line.length).toBeLessThanOrEqual(600); expect(Math.max(...line)).toBeLessThan(200); expect(Math.min(...line)).toBeGreaterThan(-20); } });
test('only a real line of an agent is drawn', () => {
  expect(() => lineIn([{ x: 1, y: 2 }])).toThrow();
  expect(lineIn(Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: -5 }))).every((n) => n >= 0 && n <= 100)).toBe(true);
});
test('practice never calls a boat something else', async () => {
  await expect(practiceDraws()('', 'A lighthouse')).rejects.toThrow('only draw a boat');
  expect((await practiceDraws()('', 'A little boat')).length).toBeGreaterThan(16);
});
test('a new name wins over what the one before it was asked', () => {
  const s: Scene = { things: [], places: [], picked: [], last: [], roles: [{ id: 'dreamer', name: 'Dreamer' }, { id: 'doubter', name: 'Doubter' }] }, waits = { ask: 'more' as const, say: 'What should the dreamer do?', again: 'ask the Dreamer to …' };
  expect(next('Doubter, what goes wrong with this', s, waits)).toMatchObject({ then: 'do', all: [{ do: 'call', role: 'doubter' }] });
  expect(next('think of a name', s, waits)).toMatchObject({ then: 'do', all: [{ do: 'call', role: 'dreamer' }] });
});
