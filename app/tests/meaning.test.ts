import { expect, test } from 'vitest';
import { ACTIONS } from '../src/shared/actions';
import { quick, type Warm } from '../src/engine/warm';
import { exactly } from '../src/shared/exact';
import { isFaint, isUnheard } from '../src/shared/loudness';
import { arrowLine, inSight, over, wayBetween, type Box } from '../src/shared/maproom';
import { filled, LIST, meantBy, promptOf, screenOf } from '../src/shared/meaning';
import type { Do, Scene } from '../src/shared/spoken';
import { weighed, type Asks } from '../src/shared/talking';

const scene: Scene = {
  things: [{ id: 'map', name: 'The map' }, { id: 'loop', name: 'Pick a loop' }, { id: 'mark 1', name: 'too big', sort: 'mark', kind: 'note', about: 'by you, on The map' }, { id: 'mark 2', name: 'nice', sort: 'mark', kind: 'note', about: 'by the maker' }, { id: 'mark 3', name: 'boat', sort: 'mark', kind: 'drawing' }],
  places: [{ id: 'board', name: 'What’s next' }], roles: [{ id: 'maker', name: 'Maker' }], kinds: [{ id: 'screen', name: 'Screens' }], picked: [], last: ['mark 3'],
  settings: [{ id: 'tips', name: 'Tips', now: 'on', options: [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }] }], buttons: [{ id: 'x9', name: 'Start now', care: 'ask' }, { id: 'x1', name: 'The map', care: 'free' }],
} as Scene;
const read = (answer: unknown) => meantBy(JSON.stringify(answer), scene);

test('every order that Cairvio knows is on the list, except the answers to its own questions', () => {
  for (const [name, a] of Object.entries(ACTIONS)) expect(LIST.includes(`- ${name} {`), name).toBe(a !== null);
  expect(Object.entries(ACTIONS).filter(([, a]) => !a).map(([n]) => n)).toEqual(['yes', 'no', 'use']);
});
test('the model reads what is on the screen, with short names, and nothing twice', () => {
  const { text } = screenOf(scene);
  expect(text).toContain('t3 note "too big", by you, on The map');
  expect(text).toContain('The last turn was about: t5');
  expect(text).toContain('b1 "Start now"');
  expect(text.match(/"The map"/g)).toHaveLength(1);
  expect(promptOf('remove “it”', scene, [{ said: 'draw a boat', came: 'Drew a boat' }])).toMatch(/They said: "draw a boat"\nCairvio: Drew a boat[\s\S]*Now they say: "remove “it”"$/);
});
test('only what is on the list and on the screen comes through', () => {
  expect(read({ do: [{ do: 'ring', on: ['t1'] }, { do: 'drop', on: ['t3', 't4'] }] }).do).toEqual([{ do: 'ring', on: ['map'] }, { do: 'drop', on: 'mark 1' }, { do: 'drop', on: 'mark 2' }]);
  expect(read({ do: [{ do: 'format disk' }, { do: 'drop', on: 't99' }, { do: 'constructor' }, { do: 'yes' }] })).toMatchObject({ do: [], not: [expect.any(String), expect.any(String)] });
  expect(read({ do: [{ do: 'call', role: 'Maker', text: 'look', on: ['t1'] }, { do: 'set', what: 's1', to: 'off' }] }).do).toEqual([{ do: 'call', role: 'maker', text: 'look', on: ['map'] }, { do: 'set', what: 'tips', to: 'off' }]);
  expect(read({ do: [{ do: 'set', what: 's1', to: 'purple' }], not: ['Cairvio can’t change colours yet.'] }).not[0]).toBe('Cairvio can’t change colours yet');
  expect(read({ say: 'The businessman is already out of your team.' }).say).toBe('The businessman is already out of your team.');
  expect(read({ ask: 'Which one?', of: ['t1', 't77'] })).toEqual({ do: [], not: [], ask: 'Which one?', of: ['map'] });
  expect(() => meantBy('Sure, I did it!', scene)).toThrow('make out');
});
test('a later step can be about what an earlier one makes, also when a step between them falls away', () => {
  const all = read({ do: [{ do: 'nothing' }, { do: 'draw', text: 'boat' }, { do: 'size', on: '$2', to: 'bigger' }, { do: 'drop', on: '$1' }] });
  expect(all.do).toEqual([{ do: 'draw', text: 'boat' }, { do: 'size', on: '$1', to: 'bigger' }]);
  expect(filled(all.do[1]!, ['mark 9', ''])).toEqual({ do: 'size', on: 'mark 9', to: 'bigger' });
  expect(() => filled(all.do[1]!, [''])).toThrow('wasn’t made');
  expect(filled({ do: 'note', on: 'map', text: 'costs $1' }, [])).toEqual({ do: 'note', on: 'map', text: 'costs $1' });
});
test('what is removed is asked first, and only one line that was drawn isn’t', () => {
  const drop = (...on: string[]) => weighed(on.map((x): Do => ({ do: 'drop', on: x })), scene);
  expect(drop('mark 3').then).toBe('do');
  expect(drop('mark 1')).toMatchObject({ then: 'ask', asks: { ask: 'sure', hard: false } });
  expect(drop('mark 1', 'mark 3')).toMatchObject({ then: 'ask', asks: { hard: false } });
  expect(drop('map')).toMatchObject({ then: 'ask', asks: { hard: true } });
  expect(weighed([{ do: 'send' }], scene)).toMatchObject({ then: 'ask', asks: { hard: true } });
  expect(weighed([{ do: 'press', on: 'x9' }], scene).then).toBe('ask');
});
test('stop, undo, yes, no and send work without a model, and nothing else does', () => {
  const sure: Asks = { ask: 'sure', all: [{ do: 'drop', on: 'map' }], hard: true };
  expect(exactly('Stop.', null)).toEqual({ is: 'do', d: { do: 'off' } });
  expect(exactly('Undo that, please.', null)).toEqual({ is: 'do', d: { do: 'undo' } });
  expect(exactly('Yes', sure)).toEqual({ is: 'yes', sure: false });
  expect(exactly('Yes, remove them.', sure)).toEqual({ is: 'yes', sure: true });
  expect(exactly('No, thanks.', sure)).toEqual({ is: 'no' });
  for (const t of ['Yes, and circle the map', 'Yes but only the first one', 'No, the other one', 'Stop the game', 'Send it to the maker', 'Undo the boat', 'remove the notes']) expect(exactly(t, sure), t).toBe(null);
  expect(exactly('Yes', null)).toBe(null);
});
const answer = (result: string) => async function* () { await Promise.resolve(); yield { type: 'result', subtype: 'success', is_error: false, result } as never; };
test('a Claude waits already for the next sentence, each is used once, and all of them close', async () => {
  const all: { asked: string[]; closed: number }[] = [];
  const q = quick(() => { const me = { asked: [] as string[], closed: 0 }; all.push(me); return Promise.resolve<Warm>({ query: (p) => { me.asked.push(p); return answer('ok')(); }, close: () => { me.closed++; } }); }, { rules: 'r', model: 'm', cwd: '/' });
  q.warm(); q.warm();
  expect(all).toHaveLength(1);
  expect(await q.ask('one')).toBe('ok');
  expect(await q.ask('two')).toBe('ok');
  expect(all.map((x) => x.asked)).toEqual([['one'], ['two'], []]);
  q.close();
  await new Promise((d) => setTimeout(d, 0));
  expect(all.map((x) => x.closed)).toEqual([1, 1, 1]);
});
test('whoever talks doesn’t wait for ever, and hears why when Claude can’t start', async () => {
  const slow = quick(() => Promise.resolve<Warm>({ query: async function* () { await new Promise(() => undefined); yield {} as never; }, close: () => undefined }), { rules: '', model: '', cwd: '/', most: 20 });
  await expect(slow.ask('x')).rejects.toThrow('too long'); slow.close();
  let n = 0;
  const off = quick(() => (n++ ? Promise.resolve<Warm>({ query: answer('back'), close: () => undefined }) : Promise.reject(Error('You aren’t signed in.'))), { rules: '', model: '', cwd: '/' });
  await expect(off.ask('x')).rejects.toThrow('signed in');
  expect(await off.ask('x')).toBe('back'); off.close();
});
const box = (left: number, top: number, wide = 100, tall = 60): Box => ({ left, top, right: left + wide, bottom: top + tall });
test('an arrow runs from edge to edge, and round what lies between', () => {
  const a = box(0, 0), b = box(500, 0), mid = box(250, 0), way = wayBetween(a, b, [mid]);
  for (const [x, y] of way) for (const o of [a, b, mid]) expect(x > o.left && x < o.right && y > o.top && y < o.bottom).toBe(false);
  expect(way[0]![0]).toBeLessThan(170); expect(way.at(-1)![0]).toBeGreaterThan(430);
  expect(arrowLine(a, b).length).toBeGreaterThan(20);
  expect(wayBetween(a, box(20, 10)).length).toBeGreaterThan(1);
});
test('what was made comes in sight, and the map moves no more than it has to', () => {
  const free = box(0, 0, 1000, 600), cam = { x: 0, y: 0, k: 1 };
  expect(inSight(cam, box(100, 100), free)).toEqual(cam);
  expect(inSight(cam, box(1100, 100), free)).toEqual({ x: -200, y: 0, k: 1 });
  const far = inSight(cam, box(-1000, 0, 4000, 100), free);
  expect(far.k).toBe(.25); expect(-1000 * far.k + far.x).toBeCloseTo(0); expect(3000 * far.k + far.x).toBeCloseTo(1000);
  expect(over(box(0, 0), box(50, 30))).toBe(1500); expect(over(box(0, 0), box(100, 0))).toBe(0);
});
test('a voice that hardly stands above the room is too faint', () => {
  const talk = (voice: number, room: number) => Array.from({ length: 30 }, (_, i) => (i % 3 ? voice : room));
  expect(isFaint(talk(.08, .002))).toBe(false);
  expect(isFaint(talk(.05, .02))).toBe(false);
  expect(isFaint(talk(.004, .0005))).toBe(true);
  expect(isFaint(talk(.015, .008))).toBe(true);
  expect(isFaint([.001])).toBe(false);
  // one short word after a long silence is heard well
  expect(isFaint([...Array<number>(70).fill(.0004), ...Array<number>(8).fill(.08)])).toBe(false);
  expect(isUnheard([...Array<number>(40).fill(.0004), ...Array<number>(12).fill(.003)])).toBe(true);
  expect(isUnheard(Array<number>(60).fill(.003))).toBe(false);
  expect(isUnheard([...Array<number>(40).fill(.0004), ...Array<number>(12).fill(.05)])).toBe(false);
});
test('what an action is about is found, also when the model calls it “on”', () => {
  const s: Scene = { things: [], places: [], roles: [], picked: [], last: [], staff: [{ id: 'doubter', name: 'Doubter' }], settings: [{ id: 'tips', name: 'Tips', options: [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }], now: 'on' }], fields: [{ id: 'press 4', name: 'Find a card', now: '' }] };
  expect(meantBy('{"do":[{"do":"staff","on":["m1"],"to":"pause"},{"do":"set","on":"s1","to":"off"},{"do":"fill","on":"f1","text":"dark"}]}', s)).toEqual({ do: [{ do: 'staff', role: 'doubter', to: 'pause' }, { do: 'set', what: 'tips', to: 'off' }, { do: 'fill', on: 'press 4', text: 'dark' }], not: [] });
  expect(meantBy('{"do":[{"do":"go","to":"g1"}],"later":"circle the map"}', { ...s, places: [{ id: 'studio', name: 'Studio' }] })).toMatchObject({ do: [{ do: 'go', to: 'studio' }], later: 'circle the map' });
});
test('when an answer is slow to begin, a second one is asked, and the first to begin counts', async () => {
  let n = 0;
  const q = quick(async () => { const mine = ++n; return { close: () => undefined, async *query() { await new Promise((d) => setTimeout(d, mine === 1 ? 400 : 10)); yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: `from ${mine}` } } } as never; yield { type: 'result', subtype: 'success', is_error: false, result: `from ${mine}` } as never; } }; }, { rules: '', model: 'x', cwd: '.', slowAt: 60 }), heard: string[] = [];
  expect(await q.ask('hello', (t) => heard.push(t))).toBe('from 2');
  expect(heard).toEqual(['from 2']);
  q.close();
});
