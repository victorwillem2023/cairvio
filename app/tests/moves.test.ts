import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readCast } from '../src/engine/cast';
import { keepMoves, modelOf, moveCard, putWalk, readMoves, saveMoves, toWalk, walkIn } from '../src/engine/moves';
import { fewColours } from '../src/renderer/modelstage';
import { FEELS, GAIT, inModel, NUDGES, printOf, SKELETON, soundWalk, walkOf, type Baked } from '../src/shared/moves';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio moves ')); put('characters/nel.md', '# Nel\n\n## Looks\n\n```yaml\nheight_cm: 128\n```\n'); put('project.godot', ''); put('characters/nel.glb', 'model'); put('art/nel.blend', 'blend'); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const at = (path: string) => join(dir, path), text = (path: string) => readFileSync(at(path), 'utf8');
const put = (path: string, body: string) => { mkdirSync(join(at(path), '..'), { recursive: true }); writeFileSync(at(path), body); };
const nel = () => readCast(dir).people[0]!;
const baked: Baked = { name: 'walk', fps: 30, frames: 24, metres: .6, bones: { hips: [[1, 0, 0, 0], [1, 0, 0, 0]], 'thigh.L': [[1, 0, 0, 0], [1, 0, 0, 0]] }, hips: [[0, 0, 0], [0, 0, 0]] };

const heavy = printOf(walkOf('heavy'));
/** The smallest model with these movements: one bone that turns. */
function glb(moves: Record<string, number>): Buffer {
  const names = Object.keys(moves), data = Buffer.concat(names.map((n) => Buffer.from(new Float32Array([0, 1, 0, 0, 0, 1, moves[n]!, 0, 0, 1]).buffer)));
  const json = Buffer.from(JSON.stringify({ nodes: [{ name: 'hips' }], bufferViews: names.flatMap((_, i) => [{ byteOffset: i * 40, byteLength: 8 }, { byteOffset: i * 40 + 8, byteLength: 32 }]), accessors: names.flatMap((_, i) => [{ bufferView: i * 2, count: 2, type: 'SCALAR' }, { bufferView: i * 2 + 1, count: 2, type: 'VEC4' }]),
    animations: names.map((name, i) => ({ name, samplers: [{ input: i * 2, output: i * 2 + 1 }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] })) })), head = Buffer.alloc(20), bin = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(json.length, 12); bin.writeUInt32LE(data.length);
  return Buffer.concat([head, json, bin, data]);
}

test('a walk comes back as it was kept, and what somebody else wrote is not written over', () => {
  const first = readMoves(dir, 'nel');
  expect(first).toMatchObject({ walk: null, asked: {} });
  const walk = { ...walkOf('heavy'), pulled: { 2: { handL: [1, 2, 3] as [number, number, number] } } }, kept = saveMoves(dir, 'nel', { ...first, walk, asked: { run: 7 } });
  expect(kept).toMatchObject({ walk, asked: { run: 7 } });
  expect(() => saveMoves(dir, 'nel', first)).toThrow(/changed somewhere else/);
  put('characters/moves/nel.json', JSON.stringify({ ...JSON.parse(text('characters/moves/nel.json')), notes: 'mine' }));
  saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('brave') });
  expect(JSON.parse(text('characters/moves/nel.json')).notes).toBe('mine');
  put('characters/moves/nel.json', '{ half');
  const lost = readMoves(dir, 'nel');
  expect(lost.odd).toHaveLength(1);
  expect(() => saveMoves(dir, 'nel', lost)).toThrow(/doesn’t write over/);
  expect(text('characters/moves/nel.json')).toBe('{ half');
});

test('Blender gets the walk, and the page knows which one is in the model', async () => {
  const open = saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('heavy') });
  let got: unknown, asked: string[] = [];
  const { moves: now, kept } = await putWalk(dir, nel(), baked, heavy, (args) => { asked = args; got = JSON.parse(readFileSync(args[1]!, 'utf8')); return Promise.resolve('{"kept":"walk_before"}\n'); });
  expect(kept).toBe('walk_before');
  expect([asked[0], asked[2]]).toEqual([at('art/nel.blend'), at('characters/nel.glb')]);
  expect(got).toEqual(baked);
  expect(existsSync(asked[1]!)).toBe(false);
  expect([now.print, now.mark]).toEqual([printOf(walkOf('heavy')), open.mark]);
  // it is no reason to refuse what the person changed meanwhile
  expect(saveMoves(dir, 'nel', { ...open, walk: walkOf('brave') }).print).toBe(printOf(walkOf('heavy')));
});

test('Blender is not asked for anything that is no movement, or without its one file', async () => {
  saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('heavy') });
  const never = () => { throw Error('It was asked'); };
  for (const bad of [{ ...baked, name: '../x' }, { ...baked, bones: { 'a b': baked.bones.hips! } }, { ...baked, hips: [[0, 0, null]] }, { ...baked, frames: 1e9 }, null]) await expect(putWalk(dir, nel(), bad as Baked, heavy, never)).rejects.toThrow(/can’t be put/);
  await expect(putWalk(dir, nel(), baked, printOf(walkOf('brave')), never)).rejects.toThrow(/while it was being saved/);
  put('old/nel.blend', 'x');
  await expect(putWalk(dir, nel(), baked, heavy, never)).rejects.toThrow(/2 files/);
  rmSync(at('old'), { recursive: true }); rmSync(at('art'), { recursive: true });
  await expect(putWalk(dir, nel(), baked, heavy, never)).rejects.toThrow(/isn’t in this project/);
  expect(modelOf(dir, nel())).not.toHaveProperty('blend');
  await expect(putWalk(dir, { ...nel(), file: 'characters/nel.png' }, baked, heavy, never)).rejects.toThrow();
});

test('what Blender changed is committed with the walk, and nothing else', async () => {
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main'); git('config', 'user.email', 'a@b.c'); git('config', 'user.name', 'A'); git('add', '.'); git('commit', '-q', '-m', 'x');
  put('other.txt', 'x'); saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('heavy') });
  await putWalk(dir, nel(), baked, heavy, (args) => { writeFileSync(args[0]!, 'new'); writeFileSync(args[2]!, 'new'); return Promise.resolve(''); });
  expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['Nel: a new walk', 'art/nel.blend', 'characters/moves/nel.json', 'characters/nel.glb']);
  saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('brave') });
  await keepMoves(dir);
  expect(git('show', '--name-only', '--format=').trim()).toBe('characters/moves/nel.json');
  // an agent is halfway in the model: that stays theirs to commit
  put('art/nel.blend', 'half'); saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('heavy') });
  expect(await putWalk(dir, nel(), baked, heavy, (args) => { writeFileSync(args[0]!, 'half and a walk'); return Promise.resolve(''); })).toMatchObject({ open: true });
  await keepMoves(dir);
  expect(git('status', '--porcelain').trim().split('\n').map((l) => l.trim())).toEqual(['M art/nel.blend', '?? other.txt']);
});

test('an answer in words changes the walk, keeps the poses, and says so when nothing changed', () => {
  const was = { ...walkOf('cheerful'), pulled: { 1: { hips: [0, 0, 4] as [number, number, number] } } }, row = { said: 'Heavier now.', frames: 40, ...was.gait };
  const { walk, said } = toWalk({ points: [{ ...row, weight: 99 }] }, was);
  expect([said, walk.frames, walk.gait.weight, walk.pulled]).toEqual(['Heavier now.', 40, GAIT.weight[1], was.pulled]);
  expect(() => toWalk({ points: [{ ...row, said: 'A walk can’t hold a cup.', frames: was.frames }] }, was)).toThrow('A walk can’t hold a cup.');
  expect(() => toWalk({}, was)).toThrow(/Nothing changed/);
});

test('a card asks for one movement, or for the bones', () => {
  expect(moveCard(nel(), 'run', 'Late for school').title).toBe('Make “Run” for Nel');
  expect(moveCard(nel(), 'run', 'Late for school').body).toMatch(/`run`[^]*Late for school/);
  expect(moveCard(nel(), SKELETON, '').title).toMatch(/skeleton/);
  expect(() => moveCard(nel(), '../x', '')).toThrow();
});

test('a picture keeps its few real colours, also a small spot', () => {
  const all = [...Array.from({ length: 500 }, () => [30, 120, 90]), ...Array.from({ length: 300 }, () => [32, 122, 92]), [240, 60, 60], [240, 60, 60]], { colours, keyOf } = fewColours(all, 2);
  expect(Object.keys(colours)).toHaveLength(2);
  expect(keyOf([240, 60, 60])).not.toBe(keyOf([30, 120, 90]));
});

test('the page knows whose walk is in the model, also when the rest of the model changed', async () => {
  const state = () => { const is = readMoves(dir, 'nel'); return inModel(is, modelOf(dir, nel()), printOf(is.walk ?? walkOf('cheerful'))); };
  expect(state()).toBe('none');
  writeFileSync(at('characters/nel.glb'), glb({ walk: .1 }));
  expect(state()).toBe('theirs');
  saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('heavy') });
  await putWalk(dir, nel(), baked, heavy, (args) => { writeFileSync(args[2]!, glb({ walk_before: .1, walk: .2 })); return Promise.resolve('{}'); });
  expect(state()).toBe('same');
  writeFileSync(at('characters/nel.glb'), glb({ run: .5, walk: .2 }));
  expect(state()).toBe('same');
  saveMoves(dir, 'nel', { ...readMoves(dir, 'nel'), walk: walkOf('brave') });
  expect(state()).toBe('since');
  writeFileSync(at('characters/nel.glb'), glb({ run: .5, walk: .3 }));
  expect(state()).toBe('touched');
  expect(walkIn(Buffer.from('no model'))).toBeUndefined();
});

test('what the person turns has the same print as what is kept of it', () => {
  for (const [label, how] of NUDGES) { const w = soundWalk(how(walkOf('cheerful'))); expect(printOf(soundWalk(JSON.parse(JSON.stringify(w)))), label).toBe(printOf(w)); }
  const w = soundWalk(FEELS[2]!.set(walkOf('cheerful'), 3.3));
  expect(printOf(soundWalk(w))).toBe(printOf(w));
});
