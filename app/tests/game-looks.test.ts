import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { expect, test, vi } from 'vitest';
import { drawer, drawPrompt, type DrawWork } from '../src/engine/draw';
import { besideIn, godotEngine, godotIn, hasGodot, namesIn, type Engine } from '../src/engine/engine';
import { Starts } from '../src/engine/starting';
import { Studio } from '../src/engine/studio';

const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-engine-'));
const SCENE = JSON.stringify({ nodes: [{ model: 'rock_07' }, { scatter: 'fern_02' }, { scatter: { new: 'BoxMesh', material: { surface: 'mud', across: 2 } } }, { new: 'WorldEnvironment', environment: { sky: { sky_material: { sky: 'dusk' } } } }, { model: 'rock_07' }] });

test('a scene says which ready-made things it needs, each once', () => {
  expect(namesIn(SCENE)).toEqual([{ name: 'rock_07', what: 'model' }, { name: 'fern_02', what: 'model' }, { name: 'mud', what: 'surface' }, { name: 'dusk', what: 'sky' }]);
  expect(besideIn('<img src="a/0123456789abcdef.jpg"><i style="background:url(a/0123456789abcdef.jpg)"></i><img src="data/x.jpg">')).toEqual(['0123456789abcdef.jpg']);
});

test('a game of Godot is found in its own folder or at the top', () => {
  const dir = temp();
  expect(godotIn(dir)).toBeNull();
  mkdirSync(join(dir, 'game'));
  writeFileSync(join(dir, 'game', 'project.godot'), '');
  expect(godotIn(dir)).toBe(join(dir, 'game'));
});

test('the engine gets the scene and where its things stand, and what is missing is told', async () => {
  const script = join(temp(), 'play.mjs');
  // stands in for the script of the Godot tool: the picture is what it was given
  writeFileSync(script, `import { readFileSync, writeFileSync } from 'node:fs';
const [what, scene, out, , things, , size] = process.argv.slice(2);
if (what === 'where') process.exit(1);
if (readFileSync(scene, 'utf8').includes('broken')) { console.error('No picture came out of it.'); process.exit(1); }
writeFileSync(out, JSON.stringify({ things: JSON.parse(readFileSync(things, 'utf8')), size }));
console.log(out + '\\n- Label has no "foo".');`);
  const make = godotEngine(script, async (name) => { if (name === 'mud') throw Error('Poly Haven has no surface "mud".'); return `/shelf/${name}`; });
  const { png, trouble } = await make(SCENE);
  expect(JSON.parse(png.toString())).toEqual({ things: { 'model rock_07': '/shelf/rock_07', 'model fern_02': '/shelf/fern_02', 'sky dusk': '/shelf/dusk' }, size: '1280x800' });
  expect(trouble).toEqual(['Poly Haven has no surface "mud".', 'Label has no "foo".']);
  await expect(make('{"nodes":["broken"]}')).rejects.toThrow('No picture came out of it.');
  await expect(make('{')).rejects.toThrow(/no JSON/);
  expect(await hasGodot(script)).toBe(false);
});

type Tool = { name: string; handler: (a: Record<string, unknown>) => Promise<{ isError?: boolean; content: { type: string; text?: string }[] }> };
/** An agent that does what `act` says with the tools it gets. */
const agent = (act: (use: (name: string, a: Record<string, unknown>) => ReturnType<Tool['handler']>, prompt: string, options: Options) => Promise<void>) => drawer(async function* ({ prompt, options }: { prompt: string; options?: Options }) {
  const server = (options!.mcpServers!.easel as unknown as { instance: { _registeredTools: Record<string, Tool> } }).instance._registeredTools;
  await act((name, a) => server[name]!.handler(a), prompt, options!);
  yield { type: 'result', subtype: 'success', is_error: false } as never;
} as never);
const page = (at: string, more = '') => `<!doctype html><html><body><img data-part="The world" src="${at}">${more}</body></html>`;

test('a look of a game has a picture from the engine, and a change goes on from its scene', async () => {
  const project = temp();
  mkdirSync(join(project, 'game'));
  writeFileSync(join(project, 'game', 'project.godot'), '');
  const made: string[] = [], prompts: string[] = [];
  const make: Engine = async (scene) => { made.push(scene); return { png: Buffer.from(scene), trouble: [] }; };
  let nth = 0;
  const studio = new Studio(temp(), agent(async (use, prompt, options) => {
    prompts.push(prompt);
    expect(options.allowedTools).toContain('mcp__easel__picture');
    if (nth++) {
      const of = /The picture (a\/\S+) was made/.exec(prompt)![1]!;
      expect((await use('picture', { of: 'a/none.jpg', changes: [] })).isError).toBe(true);
      const said = (await use('picture', { of, changes: [{ find: '"fog":1', replace: '"fog":2' }] })).content[0]!.text!;
      await use('fix', { letter: 'B', changes: [{ find: of, replace: /a\/\w+\.jpg/.exec(said)![0] }] });
      return;
    }
    for (const letter of ['A', 'B', 'C']) {
      const said = (await use('picture', { scene: `{"nodes":[],"fog":1,"look":"${letter}"}` })).content[0]!.text!;
      await use('show', { letter, name: letter, idea: 'x', html: page(/a\/\w+\.jpg/.exec(said)![0]) });
    }
  }), async () => [], () => undefined, undefined, undefined, async () => ({ make, jpeg: (png) => png }));
  const id = studio.make(project, 'screen', 'A game', 'The first screen');
  await vi.waitFor(() => expect(studio.get(id)).toMatchObject({ state: 'ready' }));
  const [a, b] = studio.get(id).rounds[0]!.versions;
  const [name] = besideIn(await studio.html(id, b!.id));
  expect(studio.sceneOf(id, name!)).toBe('{"nodes":[],"fog":1,"look":"B"}');
  expect((await studio.kept(id, name!)).kind).toBe('image/jpeg');
  expect(studio.sceneOf(id, '../drawing.json')).toBeNull();
  await studio.again(id, b!.id, 'More fog', false);
  await vi.waitFor(() => expect(studio.get(id)).toMatchObject({ state: 'ready', rounds: [{}, {}] }));
  expect(made.at(-1)).toBe('{"nodes":[],"fog":2,"look":"B"}');
  expect(prompts[1]).toContain('"look":"B"');
  // the ones before it stay as they were
  expect(studio.sceneOf(id, besideIn(await studio.html(id, a!.id))[0]!)).toContain('"fog":1');
});

test('a page needs a picture that is there, and an engine that never works is left alone', async () => {
  const project = temp();
  writeFileSync(join(project, 'project.godot'), '');
  const make = vi.fn<Engine>(async () => { throw Error('No card.'); }), said: string[] = [];
  const studio = new Studio(temp(), agent(async (use) => {
    said.push((await use('show', { letter: 'A', name: 'A', idea: 'x', html: page('a/0123456789abcdef.jpg') })).content[0]!.text!);
    for (let i = 0; i < 4; i++) said.push((await use('picture', { scene: '{"nodes":[]}' })).content[0]!.text!);
    await use('show', { letter: 'A', name: 'A', idea: 'x', html: page('x') });
  }), async () => [], () => undefined, undefined, undefined, async () => ({ make, jpeg: (png) => png }));
  const id = studio.make(project, 'screen', 'A game', 'The first screen');
  await vi.waitFor(() => expect(said).toHaveLength(5));
  expect(said[0]).toContain('no picture at a/0123456789abcdef.jpg');
  expect(said[2]).toBe('No card.');
  expect(said[3]).toContain('stop asking');
  expect(said[4]).toContain('stop asking');
  expect(make).toHaveBeenCalledTimes(3);
  await studio.halt(id);
});

test('without the engine, or for another project, looks are drawn as before', async () => {
  const project = temp(), work: DrawWork[] = [], engine = vi.fn(async () => null);
  const studio = new Studio(temp(), async (w) => { work.push(w); await w.show({ letter: 'A', name: 'A', idea: '', html: page('x') }); }, async () => [], () => undefined, undefined, undefined, engine);
  const go = async () => { const id = studio.make(project, 'screen', 'A game', 'The first screen'); await vi.waitFor(() => expect(studio.get(id).state).toBe('ready')); };
  await go();
  expect(engine).not.toHaveBeenCalled();
  writeFileSync(join(project, 'project.godot'), '');
  await go();
  expect(engine).toHaveBeenCalled();
  expect(work.map((w) => w.engine)).toEqual([undefined, undefined]);
  expect(existsSync(project)).toBe(true);
  expect(drawPrompt(work[1]!)).not.toContain('Godot');
});

test('the look that was picked brings its picture and its scene into the project', async () => {
  const name = '0123456789abcdef.jpg', kept: Record<string, string | Buffer> = {}, file = join(temp(), 'starts.json');
  writeFileSync(file, JSON.stringify([{ id: 's', at: 0, words: 'A game', name: 'Game', wishes: [], cards: [{ title: 'Drive', what: 'x', size: 'Small' }], answers: { who: 'me', where: 'computer', offline: 'no', first: 'Drive' }, path: '/p', drawing: 'd', picked: { version: 'v' } }]));
  const version = { id: 'v', letter: 'A', name: 'Pine light', idea: 'x', stamp: 1 };
  const all = new Starts(file, {
    think: { wishes: vi.fn(), cards: vi.fn() } as never, made: () => undefined, changed: () => undefined, place: async () => undefined, first: {} as never,
    maker: { make: vi.fn(), keep: async (_s: unknown, files: Record<string, string | Buffer>) => { Object.assign(kept, files); } } as never,
    draw: { get: () => ({ rounds: [{ id: 'r', versions: [version] }] }), html: async () => page(`a/${name}`), beside: async () => ({ bytes: Buffer.from([1, 2]), scene: '{"nodes":[]}' }) } as never,
  });
  await all.agree('s');
  expect(kept[`docs/design/a/${name}`]).toEqual(Buffer.from([1, 2]));
  expect(kept[`docs/design/a/${name}.scene.json`]).toBe('{"nodes":[]}');
  expect(kept['docs/STYLE.md']).toContain(`docs/design/a/${name}.scene.json`);
});
