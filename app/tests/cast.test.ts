import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { castCard, keepCast, readCast, saveCast, toChange, toProposals } from '../src/engine/cast';
import { scenesOf, Shots } from '../src/engine/ingame';
import { readTale, saveTale } from '../src/engine/tale';
import { changesIn, drawLook, isOlder, markOf, soundLook, START, tall, type Cast, type Look, type Member } from '../src/shared/cast';
import { COATS, drawFigure, EXTRAS, HAIRS, HATS, VIEWS } from '../src/shared/figure';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio cast ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const at = (path: string) => join(dir, path), text = (path: string) => readFileSync(at(path), 'utf8');
const put = (path: string, body: string) => { mkdirSync(join(at(path), '..'), { recursive: true }); writeFileSync(at(path), body); };
const nel: Look = soundLook({ height: 128, head: 40, shoulders: 30, shapes: { hat: 'point', hair: 'bob', coat: 'long', beard: 'none', extra: 'scarf' }, colours: { coat: '#3f7f76' }, always: ['Never without the scarf.'] });
const box = (part: string, y: number) => ({ d: `M10 ${y}H90V${y + 20}H10Z`, part, shade: 0 });
const cat: Look = soundLook({ height: 40, colours: { body: '#333333', eye: '#ffcc00' }, drawn: { front: [box('body', 0), box('body', 40), box('eye', 80)], side: [box('body', 0), box('body', 30), box('body', 80)], back: [box('body', 0), box('body', 20), box('body', 80)] } });
const member = (key: string, look: Look | null, more: Partial<Member> = {}): Member => ({ key, name: key, who: '', look, cards: {}, ...more });
const save = (...people: Member[]): Cast => saveCast(dir, { ...readCast(dir), people });

test('a look comes back from its file as it was, for a person and for a cat', () => {
  const c = save(member('cat', cat, { name: 'Mister Cat' }), member('nel', nel, { who: 'Ten.\n## no heading', cards: { model: { number: 12, mark: markOf(nel) } } }));
  expect(c.people).toEqual([member('cat', cat, { name: 'Mister Cat' }), member('nel', nel, { who: 'Ten.\n## no heading', cards: { model: { number: 12, mark: markOf(nel) } } })]);
  expect(text('characters/nel.md')).toMatch(/hat: Pointed hat/);
  expect(existsSync(at('characters/concept/.gdignore'))).toBe(true);
  for (const v of VIEWS) expect(text(`characters/concept/nel/${v}.svg`)).toMatch(/^<svg [^>]+>\n[\s\S]+<\/svg>\n$/);
  expect(saveCast(dir, c).mark).toBe(c.mark);
});

test('what somebody else wrote on the page stays, and what they changed meanwhile is never written over', () => {
  put('characters/nel.md', '# Nel\n\nBy hand.\n\n## How they talk\n\nLoud.\n\n## Looks\n\nFreckles in summer.\n\n```yaml\nheight_cm: 128 # with boots\nvoice: high\nmade_from: abc123\ncolours:\n  coat: "#112233"\n```\n\nAlways the same:\n\n- The scarf\n  is yellow.\n\n## Notes\n\nMine.\n');
  const c = readCast(dir), [m] = c.people;
  expect(m).toMatchObject({ name: 'Nel', from: 'abc123', story: true, look: { height: 128, always: ['The scarf is yellow.'], colours: { coat: '#112233' } } });
  saveCast(dir, { ...c, people: [{ ...m!, look: { ...m!.look!, height: 130 } }] });
  const page = text('characters/nel.md');
  for (const t of ['By hand.', 'Loud.', 'Freckles in summer.', 'voice: high', 'made_from: abc123', 'height_cm: 130', '## Notes\n\nMine.']) expect(page).toContain(t);
  expect(() => saveCast(dir, c)).toThrow(/changed somewhere else/);
  expect(() => saveCast(dir, { ...readCast(dir), people: [] })).toThrow(/something of the story/);
});

test('taking a look away leaves the story and what somebody else drew', () => {
  save(member('nel', nel));
  const t = readTale(dir);
  expect(t.people[0]).toMatchObject({ key: 'nel', looks: true });
  saveTale(dir, { ...t, people: [{ ...t.people[0]!, talk: 'Loud.' }] });
  put('characters/concept/nel/mine.png', 'x');
  const c = readCast(dir);
  expect(c.people[0]!.look).toEqual(nel);
  saveCast(dir, { ...c, people: [{ ...c.people[0]!, look: null }] });
  expect(text('characters/nel.md')).toBe('# nel\n\n## How they talk\n\nLoud.\n');
  expect([existsSync(at('characters/concept/nel/front.svg')), existsSync(at('characters/concept/nel/mine.png'))]).toEqual([false, true]);
});

test('an animal whose drawing is gone is not turned into a person, and its colours stay', () => {
  save(member('cat', cat));
  rmSync(at('characters/concept/cat/side.svg'));
  const c = readCast(dir);
  expect([c.people[0]!.look, c.odd?.length]).toEqual([null, 1]);
  saveCast(dir, { ...c, people: [{ ...c.people[0]!, name: 'Tom' }] });
  expect(text('characters/cat.md')).toMatch(/^# Tom\n[^]*eye: "#ffcc00"/);
});

test('someone who speaks in the story can not be removed here', () => {
  save(member('nel', nel));
  put('story/story.ink', '=== a ===\nnel: Hello.\n-> END\n');
  expect(readCast(dir).people[0]!.story).toBe(true);
});

test('names that lead out of the folder are refused', () => {
  for (const key of ['../x', 'A', 'a/b', '']) expect(() => save(member(key, nel))).toThrow(/can’t have the name/);
});

test('a model that was made from another look is older', () => {
  put('characters/nel.glb', 'x');
  const m = save(member('nel', nel, { from: markOf(nel) })).people[0]!;
  expect([m.file, isOlder(m)]).toEqual(['characters/nel.glb', false]);
  expect(castCard(m, 'model').title).toBe('Make the 3D model of nel');
  const later = { ...m, look: { ...nel, colours: { ...nel.colours, coat: '#000000' } } };
  expect(isOlder(later)).toBe(true);
  expect(castCard(later, 'model').title).toMatch(/up to date/);
  expect(isOlder({ ...m, look: { ...nel, always: [] } })).toBe(false);
});

test('only what a look can hold gets in, from a file or from an agent', () => {
  const l = soundLook({ height: 1e9, head: 'x', shapes: { hat: 'Crown', coat: '"/><script>' }, colours: { coat: 'url(x)', 'a"b': '#111111', wheel: '#111111' } });
  expect([l.height, l.shapes.hat, l.shapes.coat, l.colours.coat, Object.keys(l.colours).length]).toEqual([400, 'crown', START.shapes.coat, START.colours.coat, 7]);
  const bad = { front: [{ d: 'M0 0"/><script>', part: 'body', shade: 0 }], side: [], back: [] };
  expect(soundLook({ drawn: bad }).drawn).toBeUndefined();
  expect(drawLook(cat)).not.toMatch(/undefined|NaN/);
  expect(toProposals({ points: [{ title: 'A', why: '', kind: 'person', height: 100, colours: [{ part: 'coat', colour: '#ABCDEF' }], hat: 'cap' }, { title: 'No drawing', kind: 'drawn', front: [] }] }).map((p) => [p.title, p.look.shapes.hat, p.look.colours.coat])).toEqual([['A', 'cap', '#abcdef']]);
  expect(() => toChange({ points: [{ said: 'That can’t be drawn.', kind: 'person' }] }, nel)).toThrow('That can’t be drawn.');
  expect(toChange({ points: [{ said: 'Taller.', kind: 'person', height: 140 }] }, nel).look.always).toEqual(nel.always);
});

test('every choice can be drawn from every side', () => {
  for (const hat of Object.keys(HATS)) for (const hair of Object.keys(HAIRS)) for (const v of VIEWS) expect(drawFigure({ ...nel, shapes: { ...nel.shapes, hat, hair } }, v)).not.toMatch(/undefined|NaN/);
  for (const coat of Object.keys(COATS)) for (const extra of Object.keys(EXTRAS)) for (const v of VIEWS) expect(drawFigure({ ...nel, shapes: { ...nel.shapes, coat, extra } }, v)).not.toMatch(/undefined|NaN/);
});

test('what changed is said in words', () => {
  expect(changesIn(nel, nel)).toEqual([]);
  expect(changesIn(nel, tall(nel, 140))).toEqual(['Taller: 140 cm, and it was 128 cm.']);
  expect(changesIn(nel, { ...nel, shapes: { ...nel.shapes, hat: 'none' } })).toEqual(['On the head: nothing, and it was pointed hat.']);
});

test('leaving commits the characters and nothing else', async () => {
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main'); git('config', 'user.email', 'a@b.c'); git('config', 'user.name', 'A'); git('commit', '-q', '--allow-empty', '-m', 'x');
  save(member('nel', nel));
  put('other.txt', 'x'); put('characters/nel.glb', 'x');
  await keepCast(dir);
  expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['Characters: 1 character', 'characters/concept/.gdignore', 'characters/concept/nel/back.svg', 'characters/concept/nel/front.svg', 'characters/concept/nel/side.svg', 'characters/nel.md']);
});

test('a picture from the game is only the engine’s, and one from before a change is old', async () => {
  put('game/project.godot', 'config_version=5\nrun/main_scene="res://b.tscn"\n'); put('game/a.tscn', 'a'); put('game/b.tscn', 'b'); put('game/addons/c.tscn', 'c'); put('game/characters/nel.glb', 'x');
  save(member('nel', nel));
  expect(scenesOf(at('game'))).toEqual(['b.tscn', 'a.tscn']);
  const asked: string[][] = [], shots = new Shots(at('kept'), (args) => { asked.push(args); writeFileSync(args[3]!, 'webp'); return Promise.resolve(`${JSON.stringify({ columns: 6, frames: 24, width: 480, height: 600, by: 'Godot 4.8', note: '', errors: [] })}\n`); });
  expect(await shots.of(dir, 'nel', '', false)).toEqual({ scenes: ['b.tscn', 'a.tscn'], scene: 'b.tscn' });
  const { shot } = await shots.of(dir, 'nel', '../x', true);
  expect(asked[0]!.slice(1, 3)).toEqual(['res://characters/nel.glb', 'res://b.tscn']);
  expect(shot).toMatchObject({ by: 'Godot 4.8', frames: 24 });
  expect(shot!.old).toBeUndefined();
  put('game/characters/nel.glb', 'y');
  expect((await shots.of(dir, 'nel', 'b.tscn', false)).shot!.old).toBe(true);
  await expect(new Shots(at('kept'), () => Promise.reject(Error('No Godot'))).of(dir, 'nel', '', true)).rejects.toThrow('No Godot');
  expect((await shots.of(dir, 'nel', 'b.tscn', false)).shot!.old).toBe(true);
});
