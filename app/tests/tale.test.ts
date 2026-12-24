import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Compiler } from 'inkjs/full';
import { expect, test } from 'vitest';
import { check, fixed, inkOf, lay, namesIn, scenesIn, waysOf, withScenes, type Person, type Scene } from '../src/shared/tale';

const scene = (key: string, more: Partial<Scene> = {}): Scene => ({ key, title: key, place: '', hear: '', sound: '', under: '', text: '', say: [], go: [], end: false, ...more });
const play = (ink: string) => { const s = new Compiler(ink).Compile(); return { text: s.ContinueMaximally(), tags: s.currentTags, story: s }; };
const person = (key: string, name: string): Person => ({ key, name, who: '', talk: '', like: '' });

test('a fixed name is one every tool can use', () => {
  expect(fixed('The Bell')).toBe('the_bell');
  expect(fixed('The Bell', ['the_bell'])).toBe('the_bell_2');
  expect(fixed('Eén 2 nacht')).toBe('een_2_nacht');
  expect(fixed('2 nights')).toBe('n2_nights');
  expect(fixed('None')).toBe('none_2');
  expect(fixed('!!!')).toBe('scene');
});

test('what is written comes back the same, and Ink reads the same words', () => {
  const odd = 'Is [this] {fine} | or <not> ~ 50% #1? // see /* it */ a\\b -> there';
  const s = scene('start', { title: 'A [b] #1', place: 'Pier', hear: 'Wind', sound: 'bell', text: `${odd}\n- a dash\nNote: this is told`, say: [{ who: 'bram', line: odd, as: 'A man' }, { who: '', line: 'He waits.' }], go: [{ label: 'Go [now]', to: 'two' }, { label: 'Wait', to: 'two' }] });
  const two = scene('two', { text: 'End.', end: true });
  const ink = withScenes('', [s, two], ['bram']);
  expect(scenesIn(ink, ['bram'])).toEqual([s, two]);
  const { text, story } = play(ink);
  expect(text).toContain(odd);
  expect(text).toContain(`bram: ${odd}`);
  expect(text).toContain('- a dash');
  expect(story.currentChoices.map((c) => c.text)).toEqual(['Go [now]', 'Wait']);
});

test('every scene has the same five tags', () => {
  expect(inkOf(scene('a')).split('\n').filter((l) => l.startsWith('# '))).toHaveLength(5);
});

test('what was written by hand keeps every letter', () => {
  const ink = 'VAR seen = false\n-> a\n\n=== a ===\n# scene: A\nHello.\n{ seen: Again. }\n* [Go] -> b\n\n=== b ===\n# scene: B\nBye.\n-> END\n\n=== function twice(x) ===\n~ return x * 2\n';
  const scenes = scenesIn(ink);
  expect(scenes.map((s) => [s.key, s.own])).toEqual([['a', true], ['b', undefined]]);
  expect(withScenes(ink, scenes)).toBe(ink);
  const next = withScenes(ink, scenes.map((s) => (s.key === 'b' ? { ...s, text: 'Good night.' } : s)));
  expect(next).toContain('{ seen: Again. }');
  expect(next).toContain('~ return x * 2');
  expect(next).toContain('Good night.');
  // taking it off the board doesn't throw away work done by hand
  expect(withScenes(ink, scenes.slice(1))).toContain('{ seen: Again. }');
});

test('the story of Lantern Boat goes round without a change', () => {
  const ink = readFileSync(join(import.meta.dirname, 'fixtures/lantern-boat.ink'), 'utf8');
  const scenes = scenesIn(ink, ['bram', 'mira']);
  expect(scenes.length).toBeGreaterThan(5);
  expect(scenes.filter((s) => s.own)).toEqual([]);
  expect(withScenes(ink, scenes, ['bram', 'mira'])).toBe(ink);
  const again = scenes.map((s) => `${inkOf(s)}\n`).join('\n');
  expect(scenesIn(again, ['bram', 'mira'])).toEqual(scenes);
});

test('the check finds what is loose, and nothing in a whole story', () => {
  const kinds = (scenes: Scene[], people: Person[] = []) => check(scenes, people).map((l) => `${l.kind} ${l.at}`);
  expect(kinds([scene('a', { go: [{ label: '', to: 'b' }] }), scene('b', { end: true })])).toEqual([]);
  expect(kinds([scene('a')])).toEqual(['stop a']);
  expect(kinds([scene('a', { end: true }), scene('b', { end: true })])).toEqual(['lost b']);
  expect(kinds([scene('a', { go: [{ label: 'x', to: '' }, { label: 'y', to: 'b' }] }), scene('b', { end: true })])).toEqual(['open a']);
  expect(kinds([scene('a', { go: [{ label: '', to: 'b' }] }), scene('b', { go: [{ label: '', to: 'a' }] })])).toEqual(['round a']);
  expect(kinds([scene('a', { end: true, say: [{ who: 'ann', line: 'Hi' }] })])).toEqual(['stranger a']);
  const early = [scene('a', { text: 'Bram waves.', say: [{ who: 'bram', line: 'Hi', as: 'A man' }], go: [{ label: '', to: 'b' }] }), scene('b', { end: true, say: [{ who: 'bram', line: 'I am Bram.' }] })];
  expect(kinds(early, [person('bram', 'Bram')])).toEqual(['knows a']);
});

test('ways end where they come back on themselves, and cards never lie on each other', () => {
  const s = [scene('a', { go: [{ label: 'x', to: 'b' }, { label: 'y', to: 'c' }] }), scene('b', { go: [{ label: '', to: 'a' }] }), scene('c', { end: true })];
  expect(waysOf(s).map((w) => w.map((x) => x.key).join(''))).toEqual(['ab', 'ac']);
  const placed = lay(s);
  for (const a of placed) for (const b of placed) if (a !== b) expect(Math.abs(a.x - b.x) >= 220 || Math.abs(a.y - b.y) >= 194).toBe(true);
});

test('a file nobody changed stays as it is, letter for letter', () => {
  for (const ink of ['-> a\n=== a ===\nHi.\n-> b\n=== b ===  \nBye.   \n-> END', '=== a ===\nHi.\n\n\n\n=== b ===\n-> END\n\n\n', 'INCLUDE other.ink\n-> elsewhere\n\n=== a ===\nHi.\n-> END\n', 'INCLUDE other.ink\n-> chapter_one\n', '-> a ->\nDone.\n=== a ===\n->->\n', '-> b.part // start\n=== a ===\n-> END\n=== b ===\n= part\n-> END\n', '']) {
    expect(withScenes(ink, scenesIn(ink))).toBe(ink);
    expect(withScenes(ink, [...scenesIn(ink), scene('extra', { end: true })]).startsWith(ink.trimEnd())).toBe(true);
  }
});

test('beginning somewhere else changes only that line', () => {
  const ink = 'VAR x = 1\n-> a // start here\n\n=== a ===\nHi.\n-> END\n\n=== b ===\nBye.\n-> END\n', [a, b] = scenesIn(ink);
  expect(withScenes(ink, [b!, a!])).toBe(ink.replace('-> a //', '-> b //'));
  expect(withScenes(ink, [b!])).toBe('VAR x = 1\n-> b // start here\n\n=== b ===\nBye.\n-> END\n');
});

test('the scene that the skill shows to an agent can be changed on the storyboard', () => {
  const skill = readFileSync(join(import.meta.dirname, '../../templates/plugins/story/skills/story/SKILL.md'), 'utf8'), ink = /```\n([\s\S]*?)```/.exec(skill)![1]!;
  const [s] = scenesIn(ink, ['bram']);
  expect(s).toMatchObject({ key: 'the_bell', sound: 'bell', under: '', say: [{ who: 'bram', line: 'Evening!', as: 'A man on the rocks' }], go: [{ label: 'Go up', to: 'the_lamp' }, { label: 'Wait', to: 'END' }] });
  expect(s!.own).toBeUndefined();
  expect(`${inkOf(s!)}\n`).toBe(ink);
  expect(check([s!, scene('the_lamp', { end: true })], [person('bram', 'Bram')])).toEqual([]);
});

test('words that look like Ink are only words', () => {
  for (const line of ['INCLUDED in the price: a map.', 'INCLUDES', 'TODO later', '/*/', 'Bonjour\u00a0!', '=== no', '* star', '\\', '-> END', 'a // b', 'END']) {
    const s = scene('a', { text: line, end: true }), ink = withScenes('', [s]);
    expect(scenesIn(ink)).toEqual([s]);
    expect(play(ink).text.replace(/\n$/, '')).toBe(line);
  }
});

test('who speaks never changes by itself', () => {
  const told = scene('a', { text: 'Old Bram: stay here', say: [{ who: 'old_bram', line: 'Hi' }, { who: '', line: 'Old Bram: hm' }], end: true });
  expect(scenesIn(withScenes('', [told]), ['old_bram'])).toEqual([told]);
  const ink = '-> a\n\n=== a ===\nBram: Hi there.\n-> END\n';
  expect(withScenes(ink, scenesIn(ink), [])).toBe(ink);
  expect(scenesIn(ink, ['bram'])[0]!.say).toEqual([{ who: 'bram', line: 'Hi there.' }]);
});

test('names that something else has, and what a scene by hand leads to, are seen', () => {
  expect(namesIn('VAR bell = false\nLIST mood = calm, (wild)\n=== function twice(x) ===\n=== a\n= part\n')).toEqual(['bell', 'mood', 'calm', 'wild', 'twice', 'a', 'part']);
  const [a] = scenesIn('=== a ===\n{ x: -> b }\n{ y: -> part }\n{ z: -> far }\n= part\n-> END\n');
  expect(a!.own).toBe(true);
  expect(check([a!], [], ['far']).map((l) => l.kind)).toEqual(['open']);
  expect(scenesIn('=== a ===\n# place: One\n# place: Two\n-> END\n')[0]!.own).toBe(true);
  expect(scenesIn('=== a ===\n# sound: Bell-1\n-> END\n')[0]!.own).toBe(true);
});
