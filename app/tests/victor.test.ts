import { describe, expect, test } from 'vitest';
import type { Do, Scene } from '../src/shared/spoken';
import { next, type Asks, type Next } from '../src/shared/talking';

// Everything that was said to the first try-out, with the map as it was then: three parts in three groups, a circle and a boat.
const map: Scene = {
  things: [
    { id: 'pick', name: 'Pick a loop' }, { id: 'map', name: 'The map' }, { id: 'roads', name: 'Quiet roads' },
    { id: 'group do', name: 'What you do', also: ['What you do 1'], sort: 'group' }, { id: 'group screen', name: 'Screens', also: ['Screens 1'], sort: 'group' }, { id: 'group below', name: 'What runs below', also: ['What runs below 1'], sort: 'group' },
    { id: 'mark ring', name: 'circle', sort: 'mark' }, { id: 'mark boat', name: 'boat', sort: 'mark' },
  ],
  places: [{ id: 'studio', name: 'Studio' }], roles: [{ id: 'maker', name: 'Maker', also: ['creator'] }], kinds: [{ id: 'screen', name: 'Screens', also: ['screen'] }], picked: [], last: [],
};
/** A talk in which everything works out. `made`: what a drawing or a part is called once it is there. */
function talk(...lines: string[]) {
  let waits: Asks | null = null, scene = map;
  const out: Next[] = [], did: Do[] = [];
  const go = (n: Next) => {
    out.push(n); waits = n.then === 'ask' ? n.asks : null;
    if (n.then === 'missed') { go(next(n.rest, scene, null)); return; }
    if (n.then !== 'do') return;
    for (const d of n.all) { did.push(d); if (d.do === 'draw') scene = { ...scene, things: [...scene.things, { id: 'mark new', name: 'boat', sort: 'mark' }], last: ['mark new'], made: d }; if (d.do !== 'undo') scene = { ...scene, before: d }; }
    if (n.rest) go(next(n.rest, scene, null));
  };
  for (const l of lines) go(next(l, scene, waits));
  return { did, last: out.at(-1)!, out };
}

test('a group has a name too, also with its number', () => {
  for (const t of ['Uh circle what you do one?', 'Circle what you do', 'Circle the what you do group', 'Can you circle screens?']) expect(talk(t).did, t).toMatchObject([{ do: 'ring', on: [t.includes('screens') ? 'group screen' : 'group do'] }]);
});
test('“circle the map, yeah” is one order', () => { for (const t of ['Circle the map. Yeah.', 'Circle the map yeah']) expect(talk(t).did, t).toEqual([{ do: 'ring', on: ['map'] }]); });
test('an extra item gets a name in the next sentence', () => {
  const t = talk('Can you add an extra item please?', 'Rope bridge');
  expect(t.out[0]).toMatchObject({ then: 'ask', asks: { ask: 'more', say: 'A new part? What should it be called?' } });
  expect(t.did).toEqual([{ do: 'part', kind: '', text: 'Rope bridge' }]);
  for (const a of ['Call it rope bridge.', 'It should be called rope bridge please', 'Um, rope bridge.']) expect(talk('Add a new item', a).did[0], a).toMatchObject({ do: 'part', text: expect.stringMatching(/^rope bridge$/i) });
});
test('“keep it” chooses what was offered', () => {
  const said = 'The lighthouse keeper sleeps at noon';
  expect(talk(said).last).toMatchObject({ then: 'ask', asks: { ask: 'free', text: said } });
  for (const a of ['Keep it.', 'keep it as an idea', 'Yes, keep that please', 'The first one', 'Save it']) expect(talk(said, a).did, a).toEqual([{ do: 'idea', text: said }]);
  for (const a of ['Type it', 'No, type it.', 'The second one', 'Put it in the prompt']) expect(talk(said, a).did, a).toEqual([{ do: 'type', text: said }]);
  expect(talk(said, 'Never mind').last).toEqual({ then: 'let go' });
});
test('another one', () => {
  expect(talk('Draw a boat', 'Uh another one?').did).toEqual([{ do: 'draw', text: 'Boat' }, { do: 'draw', text: 'Boat' }]);
  expect(talk('Circle the map', 'Another one', 'Quiet roads').did).toEqual([{ do: 'ring', on: ['map'] }, { do: 'ring', on: ['roads'] }]);
  expect(talk('Circle the map', 'And quiet roads').did[1]).toEqual({ do: 'ring', on: ['roads'] });
  expect(talk('Draw a star on the map', 'Quiet roads too').did[1]).toEqual({ do: 'sign', sign: 'star', on: 'roads' });
  expect(talk('Circle the map', 'No, I meant quiet roads').did.slice(1)).toEqual([{ do: 'undo' }, { do: 'ring', on: ['roads'] }]);
});
test('every step of a sentence is done, also on what the first one made', () => {
  expect(talk('Uh can you draw another boat and connect it to the boat on the screen?').did).toEqual([{ do: 'draw', text: 'Boat' }, { do: 'tie', a: 'mark new', b: 'mark boat' }]);
  expect(talk('Circle the map and draw a star on quiet roads and zoom out').did).toHaveLength(3);
  expect(talk('Circle the map. Then go to the studio.').did).toEqual([{ do: 'ring', on: ['map'] }, { do: 'go', to: 'studio' }]);
});
test('a step nobody understands is given back, never dropped', () => {
  const t = talk('Circle the map and make the birds sing louder tomorrow');
  expect(t.did).toEqual([{ do: 'ring', on: ['map'] }]);
  expect(t.last.then).not.toBe('do');
});
test('a question in the middle keeps what comes after it', () => expect(talk('Add a new part and circle the map', 'Rope bridge').did).toEqual([{ do: 'part', kind: '', text: 'Rope bridge' }, { do: 'ring', on: ['map'] }]));
test('what was drawn can be named, moved, sized and thrown away', () => {
  expect(talk('Make the boat bigger').did).toEqual([{ do: 'size', on: 'mark boat', to: 'bigger' }]);
  expect(talk('Draw a boat', 'Make it a bit smaller').did[1]).toEqual({ do: 'size', on: 'mark new', to: 'smaller' });
  expect(talk('Put the boat next to quiet roads').did).toEqual([{ do: 'move', on: 'mark boat', to: { by: 'roads' } }]);
  expect(talk('Remove the boat').did).toEqual([{ do: 'drop', on: 'mark boat' }]);
  expect(talk('Draw a boat next to the map').did).toEqual([{ do: 'draw', text: 'Boat', by: 'map' }]);
  expect(talk('Delete quiet roads').last).toMatchObject({ then: 'ask', asks: { ask: 'sure', hard: true } });
});
test('no dead ends', () => {
  expect(talk('Circle the banana').last).toMatchObject({ then: 'ask', asks: { ask: 'which', unsure: true } });
  expect(talk('Circle the banana', 'The map').did).toEqual([{ do: 'ring', on: ['map'] }]);
  expect(talk('Something about quiet roads maybe', 'Circle it').did).toEqual([{ do: 'ring', on: ['roads'] }]);
  expect(talk('Add a lighthouse').last).toMatchObject({ then: 'ask', asks: { ask: 'sure', all: [{ do: 'part', text: 'Lighthouse' }] } });
  expect(talk('Add a lighthouse', 'Yes please').did).toEqual([{ do: 'part', kind: '', text: 'Lighthouse' }]);
});
describe('what can’t be done says so, with what comes closest', () => test.each([['Make the map red', 'circle the map'], ['Rename quiet roads to calm roads', 'put a note on quiet roads saying it needs another name'], ['Copy the map', 'put a note on the map saying make one more like this']])('%s', (t, instead) => {
  const { last } = talk(t);
  expect(last).toMatchObject({ then: 'cannot', instead });
  expect(next(instead, map, null).then).toBe('do');
}));
test('more of what a hand can do', () => {
  expect(talk('Open the map').did).toEqual([{ do: 'open', on: 'map' }]);
  expect(talk('Go inside the map').did).toEqual([{ do: 'enter', on: 'map' }]);
  expect(talk('Put quiet roads inside the map').did).toEqual([{ do: 'into', on: 'roads', to: 'map' }]);
  expect(talk('Quiet roads uses the map').did).toEqual([{ do: 'uses', a: 'roads', b: 'map' }]);
  expect(talk('I will do quiet roads myself').did).toEqual([{ do: 'mine', on: 'roads' }]);
  expect(talk('Where is quiet roads').did).toEqual([{ do: 'pick', on: ['roads'] }]);
});
test('three wishes in one go, as they came from the phone', () => {
  const t = talk('Hello, uh circle the map please. Can you circle screen one? Can you uh add a boat?');
  expect(t.did).toEqual([{ do: 'ring', on: ['map'] }, { do: 'ring', on: ['group screen'] }]);
  expect(t.last).toMatchObject({ then: 'ask', asks: { ask: 'sure', all: [{ do: 'part', text: 'Boat' }] } });
});
test('one boat can’t be connected with itself', () => {
  const s: Scene = { ...map, last: ['mark boat'] };
  expect(next('Connect it to the boat on the screen', s, null)).toMatchObject({ then: 'ask', asks: { ask: 'more', say: 'There is only one boat. Connect it with what else?' } });
  expect(next('Draw it', s, null)).toMatchObject({ then: 'ask', asks: { ask: 'more' } });
});
test('a whole order is no answer to “what should I draw?”, but it can be what a note says', () => {
  expect(talk('Draw it', 'Can you draw another boat and connect it to the boat on the screen?').did[0]).toEqual({ do: 'draw', text: 'Boat' });
  expect(talk('Draw it', 'Maker, what do you think of the map?').did).toMatchObject([{ do: 'call', role: 'maker' }]);
  expect(talk('Put a note on the map', 'Make the boat bigger').did).toEqual([{ do: 'note', on: 'map', text: 'Make the boat bigger' }]);
  expect(talk('Draw a star', 'The map').did).toEqual([{ do: 'sign', sign: 'star', on: 'map' }]);
});
test('what is offered instead always works', () => expect(talk('Turn off S before each step').last).toMatchObject({ then: 'ask', asks: { ask: 'free' } }));

describe('a chain of steps', () => {
  const boat = { do: 'draw', text: 'Boat' }, bigger = { do: 'size', on: 'mark new', to: 'bigger' };
  test.each([
    'draw a boat, then make it bigger, then another one.', 'Draw a boat and then make it bigger and then another one', 'Draw a boat. After that make it bigger. After that another one.',
    'First draw a boat, make it bigger, another one', 'Can you draw a boat, then can you make it bigger, and then draw another one please?', 'Draw a boat then make it bigger then one more',
  ])('%s', (t) => expect(talk(t).did).toEqual([boat, bigger, boat]));
  test('four and five steps', () => {
    expect(talk('Draw a boat, make it smaller, put it next to quiet roads, then circle the map').did).toEqual([boat, { ...bigger, to: 'smaller' }, { do: 'move', on: 'mark new', to: { by: 'roads' } }, { do: 'ring', on: ['map'] }]);
    expect(talk('Circle the map, then draw a star on it, then draw a boat, after that connect it to quiet roads, and finally zoom out').did).toEqual([{ do: 'ring', on: ['map'] }, { do: 'sign', sign: 'star', on: 'map' }, boat, { do: 'tie', a: 'mark new', b: 'roads' }, { do: 'zoom', to: 'out' }]);
  });
  test('the verb is said once', () => {
    expect(talk('Draw a boat, then a tree').did).toEqual([boat, { do: 'draw', text: 'Tree' }]);
    expect(talk('Circle the map, then quiet roads').did).toEqual([{ do: 'ring', on: ['map'] }, { do: 'ring', on: ['roads'] }]);
  });
  test('“again” is the last step, “another one” the last thing', () => expect(talk('Draw a boat, then make it bigger, then again').did).toEqual([boat, bigger, bigger]));
  test('a new part keeps its own name', () => expect(talk('Make a part called rope bridge, then circle the map').did).toEqual([{ do: 'part', kind: '', text: 'Rope bridge' }, { do: 'ring', on: ['map'] }]));
  test('a step nobody understands leaves the others', () => {
    const t = talk('Circle the map, then sing a song about tomorrow, then zoom out');
    expect(t.did).toEqual([{ do: 'ring', on: ['map'] }, { do: 'zoom', to: 'out' }]);
    expect(t.out).toContainEqual({ then: 'missed', step: 'sing a song about tomorrow,', rest: 'zoom out' });
    expect(talk('Make the map red, then circle quiet roads').out[0]).toMatchObject({ then: 'missed', why: 'I can’t give things a colour here.' });
  });
  test('a text keeps its commas, and thinking aloud stays one text', () => {
    expect(talk('Put a note on the map saying first the boat, then the bridge').did).toMatchObject([{ do: 'note', on: 'map' }]);
    expect(talk('I was thinking about the weather, then about the birds').last).toMatchObject({ then: 'ask', asks: { ask: 'free' } });
  });
});

test('a small wrong word in front breaks no order', () => {
  for (const t of ['No another one.', 'Now another one', 'And another one', 'Know another one']) expect(talk('Draw a boat', t).did, t).toHaveLength(2);
  expect(talk('No circle the map').did).toEqual([{ do: 'ring', on: ['map'] }]);
});
test('a first word that sounds like an order is asked', () => {
  const t = talk('Conned the map with quiet roads');
  expect(t.did).toEqual([]);
  expect(t.last).toMatchObject({ then: 'ask', asks: { ask: 'sure', say: 'connect the map with quiet roads' } });
  expect(talk('Conned the map with quiet roads', 'Yes').did).toEqual([{ do: 'tie', a: 'map', b: 'roads' }]);
  expect(talk('Something about the weather tomorrow').last).toMatchObject({ asks: { ask: 'free' } });
});
