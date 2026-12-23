import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { drawer, drawPrompt } from '../src/engine/draw';
import { Models } from '../src/engine/models';
import { act, readScene, writeScene, type Scene } from '../src/shared/scene';

const shipped = join(import.meta.dirname, '..', 'models');
const GLTF = JSON.stringify({ materials: [{ name: 'leather' }, { name: 'wood' }] });
const file = (path: string, body: string, over = {}) => ({ url: `https://dl.polyhaven.org/${path}`, md5: createHash('md5').update(body).digest('hex'), size: body.length, ...over });
/** Poly Haven, with one sofa and one floor. `over` changes what it says about the files of the sofa. */
function web(over: (f: ReturnType<typeof sofa>) => unknown = (f) => f) {
  const asked: string[] = [];
  const answers: Record<string, () => string> = {
    '/assets?type=models': () => JSON.stringify({ sofa_02: { name: 'Sofa 02', categories: ['seating'], tags: ['leather'], description: 'A sofa', dimensions: [1800, 820, 710] }, lamp_01: { name: 'Lamp 01', tags: ['sofa'], dimensions: [100, 100, 400] } }),
    '/assets?type=textures': () => JSON.stringify({ oak: { name: 'Oak floor', dimensions: [2000, 2000] } }),
    '/assets?type=hdris': () => JSON.stringify({ dusk: { name: 'Dusk', tags: ['evening'] } }), '/files/dusk': () => JSON.stringify({ hdri: { '2k': { hdr: file('dusk.hdr', 'light') } } }), '/dusk.hdr': () => 'light',
    '/files/sofa_02': () => JSON.stringify(over(sofa())),
    '/files/oak': () => JSON.stringify({ Diffuse: { '1k': { jpg: file('oak.jpg', 'brown') } } }),
    '/sofa.gltf': () => GLTF, '/sofa.bin': () => 'shape', '/sofa.jpg': () => 'look', '/oak.jpg': () => 'brown',
  };
  const get = vi.fn(async (url: string) => {
    asked.push(url);
    const { host, pathname, search } = new URL(url);
    const a = ['api.polyhaven.com', 'dl.polyhaven.org', 'elsewhere.example'].includes(host) ? answers[pathname + search] : undefined;
    return a ? new Response(a()) : new Response('', { status: 404 });
  });
  const folder = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
  return { asked, folder, get, models: new Models(shipped, folder, get as unknown as typeof fetch) };
}
const sofa = () => ({ gltf: { '1k': { gltf: { ...file('sofa.gltf', GLTF), include: { 'sofa.bin': file('sofa.bin', 'shape'), 'textures/sofa.jpg': file('sofa.jpg', 'look') } as Record<string, ReturnType<typeof file>> } } } });
const scene = (from: string, name: string): Scene => readScene(JSON.stringify({ blueprints: { sofa: { name: 'Sofa', model: { from, name } } }, things: [{ id: 1, blueprint: 'sofa', at: [0, 0, 0] }] }));

describe('ready-made models', () => {
  it('are found by what they are, the best match first, with their real size', async () => {
    const { models } = web();
    const found = await models.find('sofa', 'model');
    expect(found.map((f) => f.name)).toEqual(expect.arrayContaining(['couch', 'couch_pillows', 'sofa_02', 'lamp_01']));
    expect(found.at(-1)!.name).toBe('lamp_01');
    expect(found.find((f) => f.name === 'sofa_02')!.size).toEqual([1.8, 0.71, 0.82]);
    expect((await models.find('floor', 'surface'))[0]).toMatchObject({ name: 'oak', size: [2, 0, 2] });
    expect(await models.find('submarine', 'model')).toEqual([]);
  });

  it('and skies stand at one place, by their name alone', async () => {
    const { models, folder } = web();
    expect(await models.find('evening', 'sky')).toMatchObject([{ name: 'dusk', what: 'sky' }]);
    expect(await models.placeOf('dusk', 'sky')).toBe(join(folder, 'skys', 'dusk', 'sky.hdr'));
    expect(await models.placeOf('sofa_02', 'model')).toBe(join(folder, 'models', 'sofa_02', 'model.gltf'));
    expect(await models.placeOf('oak', 'surface')).toBe(join(folder, 'surfaces', 'oak', 'colour.jpg'));
    expect(await models.placeOf('couch', 'model')).toBe(join(shipped, 'kaykit', 'couch.glb'));
    await expect(models.placeOf('../x', 'model')).rejects.toThrow(/no model/);
  });

  it('that come with the program are all there, and need no web', async () => {
    const get = vi.fn(async () => { throw Error('no web'); });
    const models = new Models(shipped, mkdtempSync(join(tmpdir(), 'cairvio-test-')), get as unknown as typeof fetch);
    expect((await models.find('sofa', 'model')).map((f) => f.name).sort()).toEqual(['couch', 'couch_pillows']);
    await expect(models.find('sofa', 'model', 'polyhaven')).rejects.toThrow(/internet/);
    get.mockClear();
    for (const f of readdirSync(join(shipped, 'kaykit')).filter((x) => x.endsWith('.glb'))) await models.ready(scene('kaykit', f.slice(0, -4)));
    expect(await models.surfaces(scene('kaykit', 'couch'))).toEqual(['couch: "furniture_texture"']);
    expect(get).not.toHaveBeenCalled();
  });

  it('are fetched once, and then stay on this computer', async () => {
    const { models, asked, folder } = web();
    await Promise.all([models.ready(scene('polyhaven', 'sofa_02')), models.file('polyhaven', 'sofa_02', 'textures/sofa.jpg')]);
    expect(String(await models.file('polyhaven', 'sofa_02', 'sofa.bin'))).toBe('shape');
    expect(String(await models.file('polyhaven', 'oak', 'colour.jpg'))).toBe('brown');
    expect(asked.filter((u) => u.endsWith('/sofa.gltf'))).toHaveLength(1);
    expect(await models.surfaces(scene('polyhaven', 'sofa_02'))).toEqual(['sofa_02: "leather", "wood"']);
    expect(readdirSync(join(folder, 'models'))).toEqual(['sofa_02']);
  });

  it('that are damaged, come from elsewhere or want to leave their folder are not kept', async () => {
    const change = (how: (i: Record<string, ReturnType<typeof file>>) => void) => web((f) => { how(f.gltf['1k'].gltf.include); return f; });
    for (const { models, folder } of [
      change((i) => { i['sofa.bin']!.md5 = '0'; }), change((i) => { i['sofa.bin']!.url = 'https://elsewhere.example/sofa.bin'; }),
      change((i) => { i['../../../out.txt'] = file('sofa.bin', 'shape'); }), change((i) => { i['sofa.bin']!.size = 1e9; }),
    ]) {
      await expect(models.ready(scene('polyhaven', 'sofa_02'))).rejects.toThrow();
      expect(existsSync(join(folder, 'models')) ? readdirSync(join(folder, 'models')) : []).toEqual([]);
      expect(existsSync(join(folder, 'out.txt'))).toBe(false);
    }
    const { models } = web();
    for (const [from, name, path] of [['polyhaven', 'sofa_02', '../../models.json'], ['polyhaven', '..', 'x'], ['kaykit', 'list', 'model.glb'], ['other', 'x', 'y']] as const) await expect(models.file(from, name, path)).rejects.toThrow();
  });
});

describe('a found model in a scene', () => {
  it('becomes your own: another colour, a material of ours, or another model', () => {
    let s = scene('kaykit', 'couch');
    s = act(s, { do: 'surface', blueprint: 'sofa', surface: 'furniture_texture', tint: '#ff0000', material: null });
    expect(s.blueprints.sofa!.model!.changed).toEqual({ furniture_texture: { tint: '#ff0000', material: null } });
    s = act(s, { do: 'surface', blueprint: 'sofa', surface: 'furniture_texture', tint: null, material: 'linen' });
    expect(readScene(writeScene(s)).materials.linen!.name).toBe('Linen');
    expect(act(s, { do: 'surface', blueprint: 'sofa', surface: 'furniture_texture', tint: null, material: null }).blueprints.sofa!.model!.changed).toEqual({});
    expect(act(s, { do: 'swap', blueprint: 'sofa', model: { from: 'polyhaven', name: 'sofa_02', title: 'Sofa 02' } }).blueprints.sofa!.model).toEqual({ from: 'polyhaven', name: 'sofa_02', title: 'Sofa 02', changed: {} });
    expect(() => scene('polyhaven', '../secret')).toThrow(/model\.name/);
    expect(() => scene('elsewhere', 'sofa')).toThrow(/model\.from/);
  });

  it('is looked for by the agent, which hears when a name does not exist', async () => {
    const { models } = web();
    const answers: { isError?: boolean; content: { text?: string }[] }[] = [];
    const show = vi.fn(async () => []);
    let given: Options = {};
    const draw = drawer(async function* ({ options }: { options?: Options }) {
      given = options!;
      const tools = (options!.mcpServers!.easel as unknown as { instance: { _registeredTools: Record<string, { handler: (a: unknown, x: unknown) => Promise<never> }> } }).instance._registeredTools;
      answers.push(await tools.find!.handler({ words: 'leather sofa', what: 'model' }, {}));
      for (const name of ['sofa_99', 'sofa_02']) answers.push(await tools.show!.handler({ letter: 'A', name: 'Sofa', idea: '', html: writeScene(scene('polyhaven', name)) }, {}));
      yield { type: 'result', subtype: 'success', is_error: false } as never;
    } as never, undefined, models);
    await draw({ folder: '/p', shape: 'scene', words: 'A sofa', notes: [], three: false, stop: new AbortController(), show, doing: () => {} });
    expect(given.allowedTools).toContain('mcp__easel__find');
    expect(answers[0]!.content[0]!.text).toMatch(/^polyhaven sofa_02/);
    expect(answers[1]).toMatchObject({ isError: true });
    expect(answers[2]!.content[0]!.text).toContain('"leather"');
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('goes with the style the person chose', () => {
    const ask = (style?: 'cartoon' | 'real') => drawPrompt({ shape: 'scene', words: 'A room', three: true, notes: [], ...(style ? { style } : {}) });
    expect(ask('real')).toContain('They chose "real"');
    expect(ask('real')).not.toContain('They chose "cartoon"');
    expect(ask()).not.toContain('They chose');
    // later on, what they say goes before what they chose at the start
    expect(drawPrompt({ shape: 'scene', words: 'Make it cartoony', three: false, notes: [], style: 'real', from: { letter: 'A', name: '', idea: '', html: '{}' } })).not.toContain('They chose');
  });

  it('of the person are found by their name, with their real size, and used in a scene', async () => {
    const mine = mkdtempSync(join(tmpdir(), 'cairvio-test-')), no = vi.fn(async () => { throw Error('no web'); });
    const glb = (over = {}) => {
      const text = Buffer.from(JSON.stringify({ scenes: [{ nodes: [0] }], nodes: [{ translation: [1, 0, 0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], children: [1] }, { mesh: 0, scale: [2, 1, 1] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] }], materials: [{ name: 'iron' }], ...over }));
      const head = Buffer.alloc(20); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + text.length, 8); head.writeUInt32LE(text.length, 12); head.write('JSON', 16);
      return Buffer.concat([head, text]);
    };
    writeFileSync(join(mine, 'old-chest.glb'), glb());
    writeFileSync(join(mine, 'broken-chest.glb'), 'no');
    writeFileSync(join(mine, 'odd-chest.glb'), glb({ scenes: [{ nodes: 5 }] }));
    writeFileSync(join(mine, 'loose-chest.glb'), glb({ images: [{ uri: 'https://elsewhere.example/x.png' }] }));
    writeFileSync(join(mine, 'packed-chest.glb'), glb({ extensionsUsed: ['KHR_draco_mesh_compression'] }));
    const models = new Models(shipped, mkdtempSync(join(tmpdir(), 'cairvio-test-')), no as unknown as typeof fetch, mine);
    expect(await models.find('chest', 'model')).toEqual([{ from: 'own', name: 'old-chest', title: 'Old chest', about: 'Made by the person', size: [1, 1, 2], what: 'model' }]);
    expect(await models.find('chest', 'model', 'kaykit')).toEqual([]);
    // a name in another language is found when only the person's own are asked for
    expect((await models.find('coffin', 'model', 'own')).map((f) => f.name)).toEqual(['old-chest']);
    await models.ready(scene('own', 'old-chest'));
    expect(await models.surfaces(scene('own', 'old-chest'))).toEqual(['old-chest: "iron"']);
    expect((await models.file('own', 'old-chest', 'model.glb')).toString('latin1', 0, 4)).toBe('glTF');
    await expect(models.ready(scene('own', 'loose-chest'))).rejects.toThrow(/files beside it/);
    await expect(models.ready(scene('own', 'packed-chest'))).rejects.toThrow(/without compression/);
    await expect(models.ready(scene('own', 'gone'))).rejects.toThrow(/isn’t there/);
    await expect(models.file('own', '../x', 'model.glb')).rejects.toThrow(/no such file/);
    await expect(web().models.ready(scene('own', 'old-chest'))).rejects.toThrow(/isn’t there/);
  });
});
