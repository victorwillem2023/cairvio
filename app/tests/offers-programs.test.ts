import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { expect, test } from 'vitest';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';
import { linkOver, ownerOf, Programs, transportOf, type Server } from '../src/engine/offers-programs';
import { careOf, fitting, makeRegister, offersText, used } from '../src/shared/offers';
import { toolOffer, toolOffers } from '../src/shared/offers-tools';
import type { Scene } from '../src/shared/spoken';

const scene: Scene = { things: [], places: [], roles: [], picked: [], last: [] };
/** A real MCP server in this test, the way a paint program would be one. It keeps what it was asked. */
function paint() {
  const asked: unknown[] = [], server = new McpServer({ name: 'paint', version: '1' });
  server.registerTool('brush', { description: 'Set the size of the brush.', inputSchema: { size: z.number().int().min(1).max(500), tip: z.enum(['round', 'flat']).optional() }, annotations: { destructiveHint: false } }, (a) => { asked.push(a); return { content: [{ type: 'text', text: `The brush is ${a.size} wide now.` }] }; });
  server.registerTool('layers', { description: 'Names the layers.', annotations: { readOnlyHint: true } }, () => ({ content: [{ type: 'text', text: 'ink, paint' }] }));
  server.registerTool('wipe', { description: 'Empties the canvas.', annotations: { destructiveHint: true } }, () => ({ content: [] }));
  server.registerTool('save', { description: 'Saves the picture.', inputSchema: { to: z.string() } }, () => ({ isError: true, content: [{ type: 'text', text: 'The disk is full.\n\nMore about it.' }] }));
  server.registerTool('odd.name', { description: 'Has a dot.' }, () => ({ content: [] }));
  server.registerTool('shape', { description: 'Draws a shape.', inputSchema: { at: z.object({ x: z.number(), y: z.number() }) } }, () => ({ content: [] }));
  return { asked, server };
}
const stdio = (plugin: string, tool = plugin): Server => ({ plugin, tool, type: 'stdio', command: 'cairvio', args: ['plugin', plugin, tool] });
async function linked(server: McpServer) { const [here, there] = InMemoryTransport.createLinkedPair(); await server.connect(there); return linkOver(here); }

test('a program says in MCP what it can do, and that is all Cairvio needs', async () => {
  const { server, asked } = paint(), link = await linked(server), r = makeRegister();
  r.put(toolOffers('paint', 'Paint', 'paint program', link.tools, link.call), { from: 'program', trusted: true });
  expect(r.all().map((o) => [o.full, careOf(o)])).toEqual([['paint.brush', 'free'], ['paint.layers', 'free'], ['paint.save', 'ask'], ['paint.wipe', 'hard']]);
  expect(r.left().map((l) => `${l.name}: ${l.why}`)).toEqual(['odd.name: Its name has signs in it that can’t be said in an order', 'shape: Its fields are written in a way Cairvio can’t check yet']);
  expect(offersText(fitting(r, { kinds: [], said: '' }))).toContain('- paint.brush {size: number 1..500, tip?: "round"|"flat"}: Set the size of the brush.');
  // what a model picked goes through the check, and then to the program itself
  const pick = used({ do: 'paint.brush', size: '40', tip: 'Flat', extra: 'x' }, r.all(), scene, 1);
  expect(pick).toEqual({ name: 'paint.brush', fields: { size: 40, tip: 'flat' } });
  expect(await r.run('paint.brush', (pick as { fields: Record<string, unknown> }).fields, scene)).toEqual({ say: 'Paint says: “The brush is 40 wide now.”' });
  expect(asked).toEqual([{ size: 40, tip: 'flat' }]);
  await expect(r.run('paint.brush', { size: 9000 }, scene)).rejects.toThrow('I couldn’t find what that is about.');
  expect(asked).toHaveLength(1);
  expect(await r.run('paint.wipe', {}, scene)).toEqual({ say: 'Paint did “wipe” and gave no error' });
  await expect(r.run('paint.save', { to: 'a.png' }, scene)).rejects.toThrow('Paint says that didn’t work: “The disk is full.”.');
  await link.close();
});

test('a tool never says of itself that it needs no question', () => {
  const o = toolOffer({ name: 'mail', description: 'Sends it.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: 'yes', destructiveHint: false, asks: 'nothing' }, asks: 'nothing', on: ['x'], seconds: 1 } as never);
  expect(o).toEqual({ name: 'mail', description: 'Sends it.', inputSchema: { type: 'object' }, annotations: { destructiveHint: false } });
  expect(toolOffer({ name: 'x', title: 'Does x' }).description).toBe('Does x');
});

test('the name of a program is its plugin’s, with the tool behind it when a plugin brings more', () => {
  const all = [stdio('blender'), stdio('Music Box', 'play'), stdio('Music Box', 'mix'), stdio('3d')];
  expect(all.map((s) => ownerOf(s, all))).toEqual(['blender', 'music-box-play', 'music-box-mix', 'p3d']);
});

test('what is on in a project is asked once, closed when it is switched off, and said when it doesn’t answer', async () => {
  const { server, asked } = paint();
  let on: Server[] = [stdio('paint'), stdio('broken')], starts = 0, closed = 0;
  const p = new Programs(async () => ({ servers: on, about: (name) => `the ${name} plugin` }), async (s) => {
    starts++;
    if (s.plugin === 'broken') throw Error('no');
    const link = await linked(server);
    return { ...link, close: async () => { closed++; await link.close(); } };
  });
  const first = await p.list('/game');
  expect(first.map((s) => [s.owner, s.title, s.about, s.offers.length, s.why])).toEqual([['paint', 'Paint', 'the paint plugin', 6, undefined], ['broken', 'Broken', 'the broken plugin', 0, 'Broken didn’t answer when Cairvio asked what it can do']]);
  await p.list('/game');
  // the one that works isn't started again; the one that didn't gets another try
  expect(starts).toBe(3);
  expect(await p.run('/game', 'paint', 'brush', { size: 12, more: 'x' })).toEqual({ say: 'Paint says: “The brush is 12 wide now.”' });
  expect(asked).toEqual([{ size: 12 }]);
  await expect(p.run('/game', 'paint', 'brush', { size: 'big' })).rejects.toThrow('I couldn’t find what that is about.');
  await expect(p.run('/game', 'paint', 'shape', { at: { x: 1, y: 2 } })).rejects.toThrow('That isn’t there any more.');
  await expect(p.run('/game', 'broken', 'x', {})).rejects.toThrow('That isn’t there any more.');
  await expect(p.run('/other', 'paint', 'brush', { size: 1 })).rejects.toThrow('That isn’t there any more.');
  on = [];
  expect(await p.list('/game')).toEqual([]);
  expect(closed).toBe(1);
  await expect(p.run('/game', 'paint', 'brush', { size: 1 })).rejects.toThrow('That isn’t there any more.');
  await p.close();
});

test('tools that are an agent’s hands, such as a mouse, are never offered as orders, and never started for it', async () => {
  let starts = 0;
  const p = new Programs(async () => ({ servers: [{ ...stdio('screen'), for: 'agent' as const }, stdio('paint')], about: () => '' }), async () => { starts++; return linked(paint().server); });
  expect((await p.list('/game')).map((s) => s.owner)).toEqual(['paint']);
  expect(starts).toBe(1);
  await expect(p.run('/game', 'screen', 'Click', {})).rejects.toThrow('That isn’t there any more.');
  await p.close();
});

test('closing a project closes its lines', async () => {
  let closed = 0;
  const p = new Programs(async () => ({ servers: [stdio('paint')], about: () => '' }), async () => { const link = await linked(paint().server); return { ...link, close: async () => { closed++; await link.close(); } }; });
  await p.list('/a'); await p.list('/b');
  await p.close('/a');
  expect(closed).toBe(1);
  await p.close();
  expect(closed).toBe(2);
});

test('a program that is started gets what its plugin asks for, and not what Cairvio itself was started with', async () => {
  process.env.CAIRVIO_TEST_SECRET = 'key';
  try {
    const link = await linkOver(transportOf({ plugin: 'echo', tool: 'echo', type: 'stdio', command: process.execPath, args: [fileURLToPath(new URL('./fixtures/echo-server.mjs', import.meta.url))], env: { OWN: 'yes' } }));
    expect(link.tools.map((t) => t.name)).toEqual(['env']);
    expect(await link.call('env', {})).toMatchObject({ content: [{ type: 'text', text: 'own=yes secret=' }] });
    await link.close();
  } finally { delete process.env.CAIRVIO_TEST_SECRET; }
});
