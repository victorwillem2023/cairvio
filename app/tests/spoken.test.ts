import { expect, test } from 'vitest';
import { choiceOf, understand, type Scene } from '../src/shared/spoken';

const scene: Scene = {
  things: [{ id: 'lantern', name: 'A lantern that dims when you lie' }, { id: 'boat', name: 'The boat that sings' }, { id: 'broken', name: 'Boat with a broken mast' }, { id: 'market', name: 'Night market on the water' }, { id: 'salt', name: 'Salt and pepper islands' }],
  places: [{ id: 'studio', name: 'Studio' }, { id: 'board', name: 'What’s next', also: ['the board', 'my cards'] }, { id: 'sounds', name: 'Sounds' }, { id: 'may', name: 'What it may do' }, { id: 'project', name: 'Project', also: ['map'] }],
  roles: [{ id: 'maker', name: 'Maker', also: ['creator'] }, { id: 'doubter', name: 'Doubter', also: ['critic'] }, { id: 'seller', name: 'Salesman', also: ['salesperson'] }],
  picked: [], last: [],
};
const say = (text: string, s: Partial<Scene> = {}) => { const h = understand(text, { ...scene, ...s }); return h.is === 'do' ? (h.all.length === 1 ? h.all[0] : h.all) : h; };

test.each([
  ['And do that.', { do: 'undo' }],
  ['What s next?', { do: 'go', to: 'board' }],
  ['Circle the lantern idea.', { do: 'ring', on: ['lantern'] }],
  ['Okay, can you circle the lantern and the night market please?', { do: 'ring', on: ['lantern', 'market'] }],
  ['Circle salt and pepper islands', { do: 'ring', on: ['salt'] }],
  ['Connect the lantern with the singing boat', { do: 'tie', a: 'lantern', b: 'boat' }],
  ['Draw an arrow from the night market to the broken mast.', { do: 'tie', a: 'market', b: 'broken' }],
  ['Cross out the night market', { do: 'sign', sign: 'cross', on: 'market' }],
  ['Draw a star on the lantern', { do: 'sign', sign: 'star', on: 'lantern' }],
  ['Draw a fish with a hat on the lantern', { do: 'draw', text: 'Fish with a hat', on: 'lantern' }],
  ['Put a note on the lantern: it should glow green.', { do: 'note', on: 'lantern', text: 'It should glow green.' }],
  ['Put a note on the lantern saying it should glow green', { do: 'note', on: 'lantern', text: 'It should glow green' }],
  ['Leave a note on the night market that nobody sells fish', { do: 'note', on: 'market', text: 'Nobody sells fish' }],
  ['New idea: a whale that carries the village and moves at night', { do: 'idea', text: 'A whale that carries the village and moves at night' }],
  ['What if the sea was made of paper?', { do: 'idea', text: 'What if the sea was made of paper?' }],
  ['Make a card to fix the save button', { do: 'card', text: 'Fix the save button' }],
  ['Move the lantern next to the night market', { do: 'move', on: 'lantern', to: { by: 'market' } }],
  ['Move the lantern a bit to the left', { do: 'move', on: 'lantern', to: { way: 'left' } }],
  ['Delete the night market', { do: 'drop', on: 'market' }],
  ['Go to the studio', { do: 'go', to: 'studio' }],
  ['Open what’s next', { do: 'go', to: 'board' }],
  ['Type hello there, this is a test', { do: 'type', text: 'Hello there, this is a test' }],
  ['Undo that.', { do: 'undo' }],
  ['Creator, please give your input.', { do: 'call', role: 'maker', text: 'Give your input.', on: [] }],
  ['Salesman, please help me think of a sales pitch for the lantern', { do: 'call', role: 'seller', text: 'Help me think of a sales pitch for the lantern', on: ['lantern'] }],
  ['Ask the critic what is wrong with the night market', { do: 'call', role: 'doubter', text: 'What is wrong with the night market', on: ['market'] }],
  ['Sales man, help me with a pitch', { do: 'call', role: 'seller', text: 'Help me with a pitch', on: [] }],
])('%s', (text, means) => expect(say(text)).toEqual(means));

test('“it” is what was picked, or what the last sentence was about', () => {
  expect(say('Circle it', { picked: ['boat'] })).toEqual({ do: 'ring', on: ['boat'] });
  expect(say('Put a note on it saying louder', { last: ['boat'] })).toEqual({ do: 'note', on: 'boat', text: 'Louder' });
  expect(say('Circle it')).toMatchObject({ is: 'more', again: 'circle …' });
});
test('two things in one sentence', () => expect(say('Circle the lantern and connect it to the night market')).toEqual([{ do: 'ring', on: ['lantern'] }, { do: 'tie', a: 'lantern', b: 'market' }]));
test('a name that fits two things is asked about, never guessed', () => {
  const h = understand('Circle the boat', scene);
  expect(h).toMatchObject({ is: 'which', again: 'circle …' });
  if (h.is !== 'which') return;
  expect(choiceOf('the second one', h.of)).toBe(h.of[1]!.id);
  expect(choiceOf('the broken one', h.of)).toBe('broken');
});
test('what is missing is asked for', () => {
  expect(say('Put a note on the lantern')).toMatchObject({ is: 'more', again: 'put a note on the lantern saying …' });
  expect(say('Put a note on the lantern saying')).toMatchObject({ is: 'more' });
  expect(say('Make a card')).toMatchObject({ is: 'more' });
});
test('a name that isn’t there does nothing', () => expect(say('Delete the kitchen')).toMatchObject({ is: 'none', name: 'the kitchen' }));
test('a name that was heard wrong is offered, not done', () => expect(say('Circle the lander')).toMatchObject({ is: 'which', unsure: true, of: [{ id: 'lantern' }] }));
test.each([['And do that', { do: 'undo' }], ['And a card for a bigger map', { do: 'card', text: 'A bigger map' }], ['Raw a star on the lantern', { do: 'sign', sign: 'star', on: 'lantern' }], ['But a note on the lantern saying louder', { do: 'note', on: 'lantern', text: 'Louder' }]])('misheard at the start: %s', (t, means) => expect(say(t)).toEqual(means));
test.each(['I was thinking about dinner tonight', 'Yeah and then he said it was fine', 'The market was closed yesterday', 'Maybe we should delete some of these later', 'No I don’t think that is right', 'So the creator of that game is really good', 'It keeps raining here'])('just talking does nothing: %s', (t) => expect(understand(t, scene).is).not.toBe('do'));
