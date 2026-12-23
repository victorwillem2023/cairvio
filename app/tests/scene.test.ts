import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { drawer, drawPrompt, type Drawer, type Sheet } from '../src/engine/draw';
import { practiceDrawer } from '../src/engine/practice';
import { Stills } from '../src/engine/stills';
import { NO_3D, Studio } from '../src/engine/studio';
import { keepLast } from '../src/shared/kinds';
import { act, readScene, readView, viewText, writeScene, type Scene } from '../src/shared/scene';

const LAMP: Scene = {
  style: 'soft',
  room: null,
  materials: { brass: { name: 'Brass', colour: '#c9973f', metal: 1, rough: 0.3, clear: 0, shine: 0, grain: 'none', photo: null }, linen: { name: 'Linen', colour: '#f3dcae', metal: 0, rough: 0.9, clear: 0, shine: 0.6, grain: 'cloth', photo: null } },
  effects: { glow: { name: 'Warm glow', kind: 'glow', colour: '#ffcf70', amount: 0.6, size: 1.6, speed: 1 } },
  blueprints: { lamp: { name: 'Floor lamp', does: 'On when the real lamp is on', model: null, parts: [{ form: 'cylinder', size: [0.03, 1.4, 0.03], at: [0, 0, 0], turn: [0, 0, 0], material: 'brass' }, { form: 'shade', size: [0.4, 0.3, 0.4], at: [0, 1.4, 0], turn: [0, 0, 0], material: 'linen' }], effects: [{ effect: 'glow', at: [0, 1.5, 0] }] } },
  things: [{ id: 1, blueprint: 'lamp', at: [0, 0, 0], turn: 0, scale: 1, on: true }, { id: 4, blueprint: 'lamp', at: [2, 0, 0], turn: 0, scale: 1, on: false }],
  last: 4,
};
const text = writeScene(LAMP);
const broken = (how: (s: any) => void) => { const s = structuredClone(LAMP); how(s); return () => readScene(JSON.stringify(s)); };
const studioWith = (draw: Drawer, shots = vi.fn(async () => [])) => { const at = mkdtempSync(join(tmpdir(), 'cairvio-test-')); return { at, shots, studio: new Studio(at, draw, shots, () => {}) }; };
const quiet = (studio: Studio, id: string) => vi.waitFor(() => { expect(studio.get(id).state).not.toBe('drawing'); });

describe('a 3D scene', () => {
  it('is read as it was written, and what was left out gets its usual value', () => {
    expect(readScene(text)).toEqual(LAMP);
    const small = { materials: { oak: { name: 'Oak', colour: '#B5814F' } }, blueprints: { box: { name: 'Box', parts: [{ form: 'box', size: [1, 1, 1], material: 'oak' }] } }, things: [{ id: 1, blueprint: 'box', at: [0, 0, 0] }] };
    expect(readScene(JSON.stringify(small))).toMatchObject({ room: null, effects: {}, materials: { oak: { colour: '#b5814f', grain: 'none', shine: 0 } }, things: [{ turn: 0, scale: 1, on: true }] });
  });

  it('keeps only what belongs in one, and says where it is wrong', () => {
    const more = { ...LAMP, script: 'steal()', things: [{ ...LAMP.things[0], onclick: 'steal()' }] };
    expect(writeScene(readScene(JSON.stringify(more)))).not.toContain('steal');
    expect(() => readScene('{')).toThrow(/not JSON/);
    expect(broken((s) => { s.things[1].id = 1; })).toThrow(/things\[1\]\.id/);
    expect(broken((s) => { s.things[0].blueprint = 'constructor'; })).toThrow(/things\[0\]\.blueprint/);
    expect(broken((s) => { s.materials.brass.colour = 'url(https://x)'; })).toThrow(/materials\.brass\.colour/);
    expect(broken((s) => { s.blueprints.lamp.parts[1].size[1] = 1e9; })).toThrow(/parts\[1\]\.size\[1\]/);
    expect(broken((s) => { s.blueprints.lamp.parts[0].material = 'gold'; })).toThrow(/gold/);
  });

  it('can’t be made so heavy that the window stands still', () => {
    expect(broken((s) => { s.things = Array.from({ length: 30 }, (_, i) => ({ ...LAMP.things[0], id: i + 1 })); })).toThrow(/effects together/);
    const many = (things: number, parts: number) => broken((s) => { s.blueprints.lamp.effects = []; s.blueprints.lamp.parts = Array(parts).fill(s.blueprints.lamp.parts[0]); s.things = Array.from({ length: things }, (_, i) => ({ ...LAMP.things[0], id: i + 1 })); });
    expect(many(200, 15)).not.toThrow();
    expect(many(201, 1)).toThrow(/more than 200/);
    expect(many(200, 16)).toThrow(/parts together/);
  });

  it('that can be kept can be read again', () => {
    const big = structuredClone(LAMP);
    big.blueprints = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`lamp-${i}`, { ...LAMP.blueprints.lamp!, parts: Array(60).fill(LAMP.blueprints.lamp!.parts[0]) }]));
    big.things = [{ ...LAMP.things[0]!, blueprint: 'lamp-1' }];
    expect(() => writeScene(big)).toThrow(/too big/);
  });

  it('never gives the number of a thing that is gone to another, because a note may hang on it', () => {
    const left = readScene(writeScene(act(LAMP, { do: 'remove', id: 4 })));
    expect(act(left, { do: 'place', blueprint: 'lamp' }).things.map((t) => t.id)).toEqual([1, 5]);
  });

  it('changes one thing, or everything made from the same blueprint', () => {
    expect(act(LAMP, { do: 'size', id: 4, by: 2 }).things.map((t) => t.scale)).toEqual([1, 2]);
    expect(act(LAMP, { do: 'switch', id: 1 }).things.map((t) => t.on)).toEqual([false, false]);
    expect(act(LAMP, { do: 'copy', id: 4 }).things.at(-1)).toMatchObject({ id: 5, blueprint: 'lamp', on: false });
    const dressed = act(LAMP, { do: 'dress', blueprint: 'lamp', from: 'brass', to: 'oak' });
    expect(dressed.blueprints.lamp!.parts.map((p) => p.material)).toEqual(['oak', 'linen']);
    expect(dressed.materials.oak!.name).toBe('Oak');
    expect(LAMP.blueprints.lamp!.parts[0]!.material).toBe('brass');
  });

  it('always keeps one thing, and refuses a change that would break it', () => {
    const last = act(LAMP, { do: 'remove', id: 1 });
    expect(act(last, { do: 'remove', id: 4 }).things).toHaveLength(1);
    expect(() => act(LAMP, { do: 'place', blueprint: 'sofa' })).toThrow();
    expect(() => act(LAMP, { do: 'material', key: 'brass', set: { rough: 7 } })).toThrow(/rough/);
  });

  it('is looked at from a place that fits in an address', () => {
    const view = { around: 45, above: 30.5, far: 6, at: [0, 1, -0.25] as [number, number, number] };
    expect(readView(viewText(view))).toEqual(view);
    for (const bad of ['', null, '1,2,3', '1,2,0,0,0,0', '1,2,3,4,5,x&dark']) expect(readView(bad)).toBeNull();
  });
});

describe('a 3D scene in the studio', () => {
  it('has the same rounds, notes and way back as any drawing', async () => {
    const { at, studio, shots } = studioWith(practiceDrawer(0));
    const id = studio.make('/p', 'scene', 'My living room');
    await quiet(studio, id);
    const first = studio.get(id).rounds[0]!.versions;
    expect(first).toHaveLength(3);
    expect(readdirSync(join(at, id)).filter((f) => f.endsWith('.html'))).toEqual([]);
    // the agent sees it by day and in the evening
    expect(shots.mock.calls.every((c) => (c as unknown[])[3] === true)).toBe(true);

    const v = first[0]!, was = await studio.html(id, v.id);
    await studio.edit(id, v.id, writeScene(act(readScene(was), { do: 'switch', id: 1 })));
    expect(readScene(await studio.html(id, v.id)).things[0]!.on).toBe(false);
    await expect(studio.edit(id, v.id, '<html></html>')).rejects.toThrow();
    studio.undo(id, v.id);
    expect(await studio.html(id, v.id)).toBe(was);
    // closed before the first drawing of a new round: the earlier ones are still what you see
    const file = join(at, id, 'drawing.json'), kept = readFileSync(file, 'utf8'), d = JSON.parse(kept);
    writeFileSync(file, JSON.stringify({ ...d, state: 'drawing', rounds: [...d.rounds, { id: 'x', asked: 'more', versions: [] }] }));
    expect(new Studio(at, practiceDrawer(0), async () => [], () => {}).get(id).rounds.map((r) => r.versions.length)).toEqual([3]);
    writeFileSync(file, kept);

    studio.note(id, { version: v.id, part: 'Floor lamp', at: [1], text: 'Taller' });
    await studio.again(id, v.id, '', false);
    await quiet(studio, id);
    const next = readScene(await studio.html(id, studio.get(id).rounds[1]!.versions[0]!.id));
    expect(next.things[0]!.scale).toBeGreaterThan(1);
    expect(next.things.slice(1)).toEqual(readScene(was).things.slice(1));
    expect(studio.get(id).notes).toEqual([]);
  });

  it('stops with the reason when this computer can’t show 3D, and goes on without a picture for anything else', async () => {
    const can = vi.fn(async (): Promise<never[]> => { throw Error(NO_3D); });
    const { studio } = studioWith(practiceDrawer(0), can);
    const id = studio.make('/p', 'scene', 'My living room');
    await quiet(studio, id);
    expect(studio.get(id)).toMatchObject({ state: 'stopped', why: NO_3D });
    expect(can).toHaveBeenCalledTimes(1);
    const slow = studioWith(practiceDrawer(0), vi.fn(async (): Promise<never[]> => { throw Error('The scene took too long to draw.'); })).studio;
    const other = slow.make('/p', 'scene', 'My living room');
    await quiet(slow, other);
    expect(slow.get(other).state).toBe('ready');
    expect(slow.get(other).rounds[0]!.versions).toHaveLength(3);
  });

  it('has one still picture for the lists, made again only when the scene changed', async () => {
    const { at, studio } = studioWith(practiceDrawer(0));
    const id = studio.make('/p', 'scene', 'My living room');
    await quiet(studio, id);
    const [a, b] = studio.get(id).rounds[0]!.versions, names = () => readdirSync(join(at, id)).filter((f) => f.endsWith('.jpg'));
    let now = 0, most = 0, here = true, during = async () => {};
    const draw = vi.fn(async (_id: string, version: string, dark: boolean) => { most = Math.max(most, ++now); await during(); await new Promise((r) => setTimeout(r, 5)); now--; return Buffer.from(`${version} ${dark} ${draw.mock.calls.length}`); });
    const stills = () => new Stills((i, v) => studio.file(i, v), draw, () => here);
    const one = stills();
    const [first, same] = await Promise.all([one.of(id, a!.id, false), one.of(id, a!.id, false), one.of(id, a!.id, true), one.of(id, b!.id, false)]);
    expect([draw.mock.calls.length, most, String(same)]).toEqual([3, 1, String(first)]);
    // also after the program was closed
    expect(await stills().of(id, a!.id, false)).toEqual(first);
    expect(draw).toHaveBeenCalledTimes(3);

    const change = async () => studio.edit(id, a!.id, writeScene(act(readScene(await studio.html(id, a!.id)), { do: 'turn', id: 1, by: 15 })));
    await change();
    expect(await one.of(id, a!.id, false)).not.toEqual(first);
    expect(names()).toHaveLength(3);
    // a picture with something missing in it, or of a scene that changed under its hands, is not kept
    await change();
    here = false;
    await one.of(id, a!.id, false);
    here = true;
    during = change;
    await one.of(id, a!.id, false);
    during = async () => {};
    const calls = draw.mock.calls.length;
    await one.of(id, a!.id, false);
    expect(draw).toHaveBeenCalledTimes(calls + 1);
  });

  it('is made by an agent that hears what is wrong with it', async () => {
    const show = vi.fn(async (_s: Sheet) => []);
    const answers: { isError?: boolean; content: { text?: string }[] }[] = [];
    const draw = drawer(async function* ({ options }: { options?: Options }) {
      const tools = (options!.mcpServers!.easel as unknown as { instance: { _registeredTools: Record<string, { handler: (a: unknown, x: unknown) => Promise<never> }> } }).instance._registeredTools;
      answers.push(await tools.show!.handler({ letter: 'A', name: 'Lamp', idea: 'Close', html: text.replace('"material": "brass"', '"material": "gold"') }, {}));
      answers.push(await tools.show!.handler({ letter: 'A', name: 'Lamp', idea: 'Close', html: text }, {}));
      answers.push(await tools.fix!.handler({ letter: 'A', changes: [{ find: '"colour": "#c9973f"', replace: '"colour": "gold"' }] }, {}));
      answers.push(await tools.fix!.handler({ letter: 'A', changes: [{ find: '#c9973f', replace: '#111111' }] }, {}));
      yield { type: 'result', subtype: 'success', is_error: false } as never;
    } as never);
    await draw({ folder: '/p', shape: 'scene', words: 'A lamp', notes: [], three: false, stop: new AbortController(), show, doing: () => {} });
    expect(answers.map((a) => !!a.isError)).toEqual([true, false, true, false]);
    expect(answers[0]!.content[0]!.text).toContain('gold');
    expect(readScene(show.mock.calls.at(-1)![0].html).materials.brass!.colour).toBe('#111111');
  });

  it('tells the agent which thing a note is about', () => {
    const asked = drawPrompt({ shape: 'scene', words: '', three: false, notes: [{ part: 'Floor lamp', at: [4], text: 'Taller' }], from: { letter: 'A', name: 'Lamp', idea: '', html: text } });
    expect(asked).toMatch(/Floor lamp" \(the thing with id 4\): Taller/);
  });
});

it('never gives the number of an undone thing to another one, because a note can hang on it', () => {
  const now = act(LAMP, { do: 'copy', id: 1 });
  expect(now.last).toBe(5);
  expect(readScene(keepLast('scene', text, writeScene(now)))).toEqual({ ...LAMP, last: 5 });
});
