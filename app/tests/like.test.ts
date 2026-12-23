import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { drawer, drawPrompt, type Drawer, type DrawWork } from '../src/engine/draw';
import { found, Keep } from '../src/engine/keep';
import { Models } from '../src/engine/models';
import { Studio } from '../src/engine/studio';
import { coloursOf } from '../src/shared/like';
import { act, alone, FLOOR, readScene, WALLS, writeScene, type Material, type Scene } from '../src/shared/scene';

const stuff = (name: string, colour: string): Material => ({ name, colour, metal: 0, rough: 0.7, clear: 0, shine: 0, grain: 'none', photo: null });
const part = (material: string) => ({ form: 'box' as const, size: [1, 1, 1] as [number, number, number], at: [0, 0, 0] as [number, number, number], turn: [0, 0, 0] as [number, number, number], material });
const ROOM: Scene = {
  style: 'soft', room: { size: [5, 2.6, 4], floor: 'oak', walls: 'chalk' }, materials: { oak: stuff('Oak', '#b5814f'), chalk: stuff('Chalk', '#eeeeee'), brass: stuff('Brass', '#c9973f') },
  effects: { glow: { name: 'Glow', kind: 'glow', colour: '#ffcf70', amount: 0.6, size: 1.6, speed: 1 } },
  blueprints: { lamp: { name: 'Floor lamp', does: 'On when the real lamp is on', model: null, parts: [part('brass')], effects: [{ effect: 'glow', at: [0, 1, 0] }] }, crate: { name: 'Crate', does: '', model: null, parts: [part('oak')], effects: [] } },
  things: [{ id: 1, blueprint: 'lamp', at: [1, 0, 1], turn: 0, scale: 1.5, on: true }, { id: 2, blueprint: 'crate', at: [0, 0, 0], turn: 0, scale: 1, on: true }], last: 2,
};
const folder = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe('the floor and the walls', () => {
  it('get another material of their own, and nothing else changes with it', () => {
    const slate = stuff('Slate', '#445566');
    const next = act(ROOM, { do: 'room', part: 'floor', to: 'slate', own: slate });
    expect(next.room).toEqual({ ...ROOM.room, floor: 'slate' });
    expect(next.materials.slate).toEqual(slate);
    expect(next.blueprints).toEqual(ROOM.blueprints);
    expect(() => act(ROOM, { do: 'room', part: 'walls', to: 'nowhere' })).toThrow(/nowhere/);
  });
  it('get the material you chose, also when the scene has another one by that name', () => {
    const photo: Material = { ...stuff('Real oak', '#ffffff'), photo: { from: 'polyhaven', name: 'oak', across: 2 } };
    const next = act(ROOM, { do: 'room', part: 'walls', to: 'oak', own: photo });
    expect(next.materials[next.room!.walls]).toEqual(photo);
    expect(next.materials[next.room!.floor]).toEqual(ROOM.materials.oak);
    // and what you tried and left again doesn't stay behind
    let s = ROOM;
    for (let i = 0; i < 80; i++) s = act(s, { do: 'room', part: 'walls', to: `try-${i}`, own: { ...photo, name: `Try ${i}` } });
    expect(Object.keys(s.materials).sort()).toEqual(['brass', 'chalk', 'oak', 'try-79']);
  });
  it('are named to the agent, and never taken for a thing', () => {
    const prompt = drawPrompt({ shape: 'scene', words: '', three: false, notes: [{ part: 'Floor', at: [FLOOR], text: 'Darker' }, { part: 'Walls', at: [WALLS], text: 'Green' }], from: { letter: 'A', name: 'Room', idea: '', html: writeScene(ROOM) } });
    expect(prompt).toContain('the floor of the room');
    expect(prompt).toContain('the walls of the room');
    expect(prompt).not.toMatch(/thing with id (0|-1)/);
  });
});

describe('your shelf', () => {
  it('keeps a thing with only what it is made of, once, also after a restart', () => {
    const at = folder(), keep = new Keep(at);
    keep.add(ROOM, 'thing', '1');
    keep.add(ROOM, 'thing', '1');
    const [k, ...more] = new Keep(at).list();
    expect(more).toEqual([]);
    expect(k).toMatchObject({ name: 'Floor lamp', what: 'thing' });
    expect(Object.keys(k!.scene.materials)).toEqual(['brass']);
    expect(k!.scene.room).toBeNull();
    // changed since, so it is another one
    keep.add(act(ROOM, { do: 'material', key: 'brass', set: { colour: '#cc0000' } }), 'thing', '1');
    expect(keep.list()).toHaveLength(2);
    for (const x of keep.list()) keep.drop(x.id);
    expect(keep.list()).toEqual([]);
  });
  it('leaves files alone that it can’t read, and never reaches outside its folder', () => {
    const at = folder(), keep = new Keep(at);
    keep.add(ROOM, 'material', 'oak');
    writeFileSync(join(at, '11111111-1111-1111-1111-111111111111.json'), '{"half');
    expect(keep.list().map((k) => k.name)).toEqual(['Oak']);
    writeFileSync(join(at, '..', 'cairvio-outside.json'), '{}');
    keep.drop('../cairvio-outside');
    expect(readdirSync(join(at, '..'))).toContain('cairvio-outside.json');
    expect(readdirSync(at)).toHaveLength(2);
    expect(() => keep.text('../secret')).toThrow();
    expect(() => keep.add(ROOM, 'material', 'constructor')).toThrow();
  });
  it('a kept thing comes into another scene whole, without changing what has the same name there', () => {
    const lamp = alone(ROOM, 1);
    const other = { ...ROOM, materials: { ...ROOM.materials, brass: stuff('Painted brass', '#112233') } };
    const next = act(other, { do: 'bring', scene: lamp });
    const came = next.things.at(-1)!, b = next.blueprints[came.blueprint]!;
    expect(next.things).toHaveLength(3);
    expect(came).toMatchObject({ id: 3, scale: 1.5 });
    expect(next.materials[b.parts[0]!.material]).toEqual(ROOM.materials.brass);
    expect(next.materials.brass).toEqual(other.materials.brass);
    expect(next.blueprints.lamp).toEqual(other.blueprints.lamp);
    // the same thing twice is one blueprint
    const twice = act(act(ROOM, { do: 'bring', scene: lamp }), { do: 'bring', scene: lamp });
    expect(Object.keys(twice.blueprints)).toEqual(Object.keys(ROOM.blueprints));
  });
  it('is found by the words an agent looks for', () => {
    const keep = new Keep(folder());
    keep.add(ROOM, 'thing', '1'); keep.add(ROOM, 'material', 'oak');
    expect(found(keep.list(), 'lamps for a floor', 'model').map((k) => k.name)).toEqual(['Floor lamp']);
    expect(found(keep.list(), 'oak planks', 'surface').map((k) => k.name)).toEqual(['Oak']);
    expect(found(keep.list(), 'sofa', 'model')).toEqual([]);
  });
});

describe('make it like this', () => {
  it('measures the colours a picture has most of', () => {
    const pixels = [...Array(60).fill([120, 80, 40, 255]), ...Array(30).fill([20, 60, 200, 255]), ...Array(200).fill([255, 0, 0, 0])].flat();
    expect(coloursOf(pixels)).toEqual(['#785028', '#143cc8']);
    expect(coloursOf([])).toEqual([]);
  });

  const studioWith = (draw: Drawer) => new Studio(folder(), draw, vi.fn(async () => []), () => {});
  const quiet = (studio: Studio, id: string) => vi.waitFor(() => { expect(studio.get(id).state).not.toBe('drawing'); });
  it('gives the agent the picture of a note, and refuses one that isn’t beside the drawing', async () => {
    const got: DrawWork[] = [];
    const studio = studioWith(async (w) => { got.push(w); await w.show({ letter: 'A', name: 'Room', idea: '', html: writeScene(ROOM) }); });
    const id = studio.make('/p', 'scene', 'A room');
    await quiet(studio, id);
    const version = studio.get(id).rounds[0]!.versions[0]!.id, note = { version, part: 'Floor', at: [FLOOR], text: '' };
    for (const file of ['../../drawing.json', 'a/0123456789abcdef.jpg']) expect(() => studio.note(id, { ...note, like: { file, name: 'x', take: [], measured: '' } })).toThrow();
    studio.note(id, { ...note, like: { file: studio.keep(id, JPG, 'jpg'), name: 'my floor.jpg', take: ['Colour'], measured: 'the colours #785028' } });
    studio.note(id, { ...note, like: { file: '', name: 'a song', take: ['Mood'], measured: '96 beats a minute' } });
    await studio.again(id, version, '', false);
    await quiet(studio, id);
    const [picture, song] = got[1]!.notes;
    expect(picture!.like!.picture).toEqual({ data: JPG.toString('base64'), mimeType: 'image/jpeg' });
    expect(song!.like).toMatchObject({ picture: null, measured: '96 beats a minute' });
    const prompt = drawPrompt(got[1]!);
    expect(prompt).toContain('#785028');
    expect(prompt).toContain('96 beats a minute');
    expect(prompt.match(/call "look"/g)).toHaveLength(1);
  });

  it('lets the agent look at that picture and at what it finds, your shelf first', async () => {
    const THUMB = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG....')]);
    const get = vi.fn(async (url: string) => (String(url).includes('/thumbs/') ? new Response(new Uint8Array(THUMB)) : new Response(JSON.stringify({ oak_floor: { name: 'Oak Floor', dimensions: [2000, 2000], tags: ['wood'] } }))));
    const keep = new Keep(folder());
    keep.add(ROOM, 'material', 'oak');
    const said: { content: { type: string; text?: string; data?: string }[]; isError?: boolean }[] = [];
    const draw = drawer(async function* ({ options }: { options?: Options }) {
      const tools = (options!.mcpServers!.easel as unknown as { instance: { _registeredTools: Record<string, { handler: (a: unknown, e: unknown) => Promise<(typeof said)[number]> }> } }).instance._registeredTools;
      for (const [name, a] of [['look', { note: 1 }], ['look', { note: 9 }], ['find', { words: 'oak', what: 'surface' }], ['show', { letter: 'A', name: 'Room', idea: '', html: writeScene(ROOM) }]] as const) said.push(await tools[name]!.handler(a, {}));
      yield { type: 'result', subtype: 'success' } as never;
    } as never, undefined, new Models(join(__dirname, '../models'), folder(), get as never), keep);
    await draw({ folder: '/p', shape: 'scene', words: '', three: false, stop: new AbortController(), show: async () => [], doing: () => {}, from: { letter: 'A', name: 'Room', idea: '', html: writeScene(ROOM) },
      notes: [{ part: 'Floor', at: [FLOOR], text: 'Like this', like: { file: 'a/x.jpg', name: 'x', take: [], measured: '', picture: { data: 'cGljdHVyZQ==', mimeType: 'image/jpeg' } } }] });
    expect(said[0]!.content[0]).toMatchObject({ type: 'image', data: 'cGljdHVyZQ==' });
    expect(said[1]!.isError).toBe(true);
    const seen = said[2]!.content;
    expect(seen[0]!.text).toContain(JSON.stringify(readScene(writeScene(ROOM)).materials.oak));
    expect(seen.find((c) => c.type === 'image')!.data).toBe(THUMB.toString('base64'));
    expect(seen.at(-1)!.text).toContain('oak_floor');
  });
});
