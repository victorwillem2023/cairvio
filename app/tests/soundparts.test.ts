import { expect, test } from 'vitest';
import { areasOf, belowAll, DEPENDS, finds, placesIn } from '../src/shared/soundparts';
import type { Sound, Used } from '../src/shared/sounds';
import { lay, type Placed } from '../src/shared/tale';

const scene = (key: string, place: string, under = '', ...to: string[]): Placed => lay([{ key, title: key, place, hear: '', sound: '', under, text: '', say: [], go: to.map((t) => ({ label: '', to: t })), end: !to.length }])[0]!;
const code = (name: string, ...files: string[]): Sound => ({ name, used: files.map((at): Used => ({ how: 'code', at })) });
const short = <T,>(parts: { name: string; all: T[] }[], of: (it: T) => string) => parts.map((p) => `${p.name}: ${p.all.map(of).join(' ')}`);

test('a story falls into the places it happens in, and no scene gets lost', () => {
  const all = [scene('a', 'Harbour'), scene('b', 'Mill'), scene('c', ' harbour'), scene('d', ''), scene('e', 'Cave'), scene('f', 'Mill')];
  expect(short(placesIn(all), (s) => s.key)).toEqual(['Harbour: a c', 'Mill: b f', 'Other places: d e']);
  expect(short(placesIn([scene('a', ''), scene('b', 'Cave')]), (s) => s.key)).toEqual(['The story: a b']);
  expect(placesIn([])).toEqual([]);
});

test('a place with the name of the rest takes the rest in', () => {
  const parts = placesIn([scene('a', 'Other places'), scene('b', 'Other places'), scene('c', 'Cave')]);
  expect(parts.flatMap((p) => p.all)).toHaveLength(3);
  expect(new Set(parts.map((p) => p.name)).size).toBe(parts.length);
});

test('sounds stand with the part of the game that plays them', () => {
  const all = [code('bark', 'game/scripts/enemies/wolf.gd'), code('step', 'game/player/walk.gd', 'game/scripts/enemies/wolf.gd'), code('boom', 'game/main.gd'), { name: 'old', file: 'game/sounds/old.wav', used: [] }];
  expect(short(areasOf(all), (s) => s.name)).toEqual(['Enemies: bark step', 'Everywhere: boom', 'Player: step', 'Not used yet: old']);
  // all in one folder: then the files say more
  expect(short(areasOf([code('a', 'game/big_boat.gd'), code('b', 'game/rock.gd')]), (s) => s.name)).toEqual(['Big boat: a', 'Rock: b']);
});

test('what goes on below a scene comes from the scene before it, also in another place', () => {
  const low = belowAll([scene('a', 'x', 'sea', 'b'), scene('b', 'y', '', 'c'), scene('c', 'y', 'none', 'a'), scene('lost', 'y')]);
  expect([...low]).toEqual([['a', 'sea'], ['b', 'sea'], ['c', ''], ['lost', '']]);
});

test('a scene with two ways to it says so when they bring another sound', () => {
  const at = (u: string) => belowAll([scene('a', '', 'sea', 'b', 'c'), scene('b', '', u, 'd'), scene('c', '', '', 'd'), scene('d', '', '', 'c')]).get('d');
  expect([at('wind'), at('none'), at('sea'), at('')]).toEqual([DEPENDS, DEPENDS, 'sea', 'sea']);
});

test('a long part is cut in pieces, with every scene in one of them', () => {
  const parts = placesIn(Array.from({ length: 50 }, (_, i) => scene(`s${i}`, '')));
  expect(parts.map((p) => [p.name, p.all.length])).toEqual([['The story, 1 to 24', 24], ['The story, 25 to 48', 24], ['The story, 49 to 50', 2]]);
});

test('a sound that only the story plays is used', () => {
  expect(short(areasOf([{ name: 'sea', used: [{ how: 'under', at: 'A', key: 'a' }] }, { name: 'old', used: [] }]), (s) => s.name)).toEqual(['In the story: sea', 'Not used yet: old']);
});

test('every word has to be somewhere', () => {
  expect(finds('rock HIT', 'rock_hit', 'game/boat.gd')).toBe(true);
  expect(finds('boat hit', 'rock_hit', 'game/boat.gd')).toBe(true);
  expect(finds('rock bell', 'rock_hit')).toBe(false);
});
