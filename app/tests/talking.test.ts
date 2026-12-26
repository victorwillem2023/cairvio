import { expect, test } from 'vitest';
import { lineIn, practiceDraws } from '../src/engine/spoken-draw';
import { signLine } from '../src/shared/sign-lines';
import { SIGNS, type Scene } from '../src/shared/spoken';
import { onDark, PLAIN, recoloured, stretches } from '../src/shared/colours';
import { writtenOf } from '../src/shared/strokes';
import { drawnIn } from '../src/shared/strokes';
import { surely } from '../src/shared/sure';
import { isFiller, isNothing, next, pick, type Asks } from '../src/shared/talking';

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
  expect(() => lineIn('I can’t draw that, sorry. 1,2')).toThrow();
  const { line } = lineIn(Array.from({ length: 20 }, (_, i) => `${i * 7},${(i * 13) % 100}`).join(' '));
  expect(line.length).toBeGreaterThan(40);
  expect(line.length).toBeLessThanOrEqual(600);
  expect(line.every((n) => n >= 0 && n <= 100)).toBe(true);
});
test('a drawing has parts with a colour, that begin where they were said to', () => {
  const said = '[walls] 10,90 10,45 90,45 90,90 10,90 [roof #c0392b] 10,45 50,8 90,45 10,45 40,45', raw = drawnIn(said, true), { line, parts } = lineIn(said);
  expect(raw.parts).toEqual([{ name: 'walls', from: 0 }, { name: 'roof', from: 5, hue: '#c0392b', up: true }]);
  // each part is a stroke of its own: no line runs from the walls to the roof, and each closes on itself
  expect(stretches([[0, 0], [9, 0], [9, 9], [0, 0], [50, 50], [60, 50]], { parts: [{ name: 'a', from: 0, hue: 'red' }, { name: 'b', from: 4, up: true }] }, 'own').map((x) => x.points.length)).toEqual([4, 2]);
  expect(writtenOf([100, 100, 200, 100, 200, 300], [{ name: 'a', from: 0 }, { name: 'b', from: 2, hue: '#ff0000' }])).toBe('[a] 0,0 50,0 [b #ff0000] 50,100');
  expect(parts![1]!.from).toBeGreaterThan(5);
  expect(line.slice(parts![1]!.from * 2, parts![1]!.from * 2 + 2)).toEqual([10, 45]);
  // half a point and half a name wait for the rest
  expect(drawnIn('[walls] 10,90 10,4').line).toEqual([10, 90]);
  expect(drawnIn('[walls] 10,90 [ro')).toEqual({ line: [10, 90], parts: [{ name: 'walls', from: 0 }] });
});
test('a colour goes to all of it, or to one part', () => {
  const house = { parts: [{ name: 'walls', from: 0, hue: '#111111' }, { name: 'left window', from: 9 }] };
  expect(recoloured(house, '#5fae62')).toEqual({ hue: '#5fae62', parts: [{ name: 'walls', from: 0 }, { name: 'left window', from: 9 }] });
  expect(recoloured(house, '#5fae62', 'windows')?.parts?.[1]).toEqual({ name: 'left window', from: 9, hue: '#5fae62' });
  expect(recoloured(house, '#5fae62', 'chimney')).toBeNull();
  expect(stretches([0, 1, 2, 3, 4], { parts: [{ name: 'a', from: 0 }, { name: 'b', from: 3, hue: 'red' }] }, 'own')).toEqual([{ points: [0, 1, 2, 3], hue: PLAIN }, { points: [3, 4], hue: 'red' }]);
  // a drawing without colours has the colour of who drew it, and a coloured shape that closes is coloured inside
  expect(stretches([0, 1, 2], {}, 'own')[0]!.hue).toBe('own');
  expect(stretches([[0, 0], [9, 0], [9, 9], [0, 9], [0, 0], [20, 20]], { hue: 'red' }, 'own')[0]!.full).toBe(true);
  expect(stretches([[0, 0], [9, 0], [9, 9], [20, 20]], { hue: 'red' }, 'own')[0]!.full).toBeUndefined();
  expect(onDark('#5fae62')).toBe('#5fae62');
  expect(onDark('#000000')).not.toBe('#000000');
});
test('practice never calls a boat something else', async () => {
  await expect(practiceDraws()('A lighthouse', () => undefined)).rejects.toThrow('only draw a boat');
  expect((await practiceDraws()('A little boat', () => undefined)).line.length).toBeGreaterThan(16);
});
test('what is said to nobody is no order', () => { for (const t of ['Okay.', 'Yeah, right.', 'Thank you']) expect(isFiller(t)).toBe(true); for (const t of ['Okay, undo', 'Circle it', '']) expect(isFiller(t)).toBe(false); });
test('only what is plain in every word is done without Claude', () => {
  const s: Scene = { things: [{ id: 'm', name: 'The map' }, { id: 'q', name: 'Quiet roads' }], places: [{ id: 'project', name: 'Project', also: ['map'] }, { id: 'studio', name: 'Studio' }], picked: [], last: [], roles: [] };
  expect(surely('Circle quiet roads.', s)).toEqual([{ do: 'ring', on: ['q'] }]);
  expect(surely('Go back to the map', s)).toEqual([{ do: 'go', to: 'project' }]);
  expect(surely('Go to the Studio', s)).toEqual([{ do: 'go', to: 'studio' }]);
  expect(surely('Draw a sailing boat', s)).toMatchObject([{ do: 'draw' }]);
  for (const t of ['Circle quiet roads and the map', 'Circle the quiet road that is new', 'Take me to the Studio and back to the map', 'Draw a green house with a red roof', 'Why is it not green?', 'Circle it']) expect(surely(t, s)).toBeNull();
});
test('a new name wins over what the one before it was asked', () => {
  const s: Scene = { things: [], places: [], picked: [], last: [], roles: [{ id: 'dreamer', name: 'Dreamer' }, { id: 'doubter', name: 'Doubter' }] }, waits = { ask: 'more' as const, say: 'What should the dreamer do?', again: 'ask the Dreamer to …' };
  expect(next('Doubter, what goes wrong with this', s, waits)).toMatchObject({ then: 'do', all: [{ do: 'call', role: 'doubter' }] });
  expect(next('think of a name', s, waits)).toMatchObject({ then: 'do', all: [{ do: 'call', role: 'dreamer' }] });
});
