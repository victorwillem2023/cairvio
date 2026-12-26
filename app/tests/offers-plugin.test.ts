import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { Programs, type Server } from '../src/engine/offers-programs';
import { askPlugins, listPlugins, toolsOn } from '../src/engine/plugins';
import { careOf, makeRegister } from '../src/shared/offers';

// A real plugin with a tool of its own, added and switched on the way a person does it, and then asked what it can do.

const bin = join(import.meta.dirname, '../../bin/cairvio.mjs'), at = mkdtempSync(join(tmpdir(), 'cairvio-offers-')), home = join(at, 'home'), project = join(at, 'game'), plugin = join(at, 'lamp');
const before = process.env.CAIRVIO_HOME;
afterAll(() => { if (before === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = before; rmSync(at, { recursive: true, force: true }); });

/** An MCP server without anything around it: it answers three questions over stdin and stdout. */
const SERVER = `import { createInterface } from 'node:readline';
let on = false;
const say = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.method === 'initialize') say(m.id, { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'lamp', version: '1' } });
  if (m.method === 'tools/list') say(m.id, { tools: [
    { name: 'switch', description: 'Switches the lamp on or off.', inputSchema: { type: 'object', properties: { to: { type: 'string', enum: ['on', 'off'] } }, required: ['to'] }, annotations: { destructiveHint: false } },
    { name: 'smash', description: 'Breaks the lamp.', inputSchema: { type: 'object' } },
  ] });
  if (m.method === 'tools/call') { if (m.params.name === 'switch') on = m.params.arguments.to === 'on'; say(m.id, { content: [{ type: 'text', text: 'The lamp is ' + (on ? 'on' : 'off') + '. Home: ' + (process.env.CAIRVIO_HOME ? 'given' : 'none') + '. Key: ' + (process.env.CAIRVIO_TEST_SECRET ?? 'none') }] }); }
});
`;

test('a plugin the person switched on offers its tools, and one they didn’t offers nothing', async () => {
  for (const d of [home, project, plugin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: 'lamp', version: '1.0.0', description: 'A lamp on your desk.', license: 'MIT' }));
  writeFileSync(join(plugin, 'mcp.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { lamp: { type: 'stdio', command: 'node', args: ['${PLUGIN_ROOT}/server.mjs'] } } }));
  writeFileSync(join(plugin, 'server.mjs'), SERVER);
  execFileSync('git', ['init', '-q'], { cwd: project });
  process.env.CAIRVIO_HOME = home; process.env.CAIRVIO_TEST_SECRET = 'a key of the person';
  const ask = askPlugins(bin), find = async (p: string) => { const [servers, plugins] = await Promise.all([toolsOn(ask, p) as Promise<Server[]>, listPlugins(ask, p)]); return { servers, about: (name: string) => plugins.find((x) => x.name === name)?.description ?? '' }; };
  const programs = new Programs(find);
  try {
    const added = JSON.parse(await ask(project, ['plugin', 'add', plugin, '--json'])) as { print: string };
    // added, and not switched on: nothing of it is started or offered
    expect(await programs.list(project)).toEqual([]);
    await ask(project, ['plugin', 'on', 'lamp', '--as', added.print]);
    const [lamp] = await programs.list(project);
    expect(lamp).toMatchObject({ owner: 'lamp', title: 'Lamp', about: 'A lamp on your desk.' });
    const r = makeRegister();
    r.put({ owner: lamp!.owner, list: () => lamp!.offers, run: (name, fields) => programs.run(project, lamp!.owner, name, fields) }, { from: 'program', trusted: true });
    expect(r.all().map((o) => [o.full, careOf(o)])).toEqual([['lamp.smash', 'ask'], ['lamp.switch', 'free']]);
    // the tool gets what a program needs to run, and no key or folder of the person or of Cairvio
    expect(await r.run('lamp.switch', { to: 'ON' }, { things: [], places: [], roles: [], picked: [], last: [] })).toEqual({ say: 'Lamp says: “The lamp is on. Home: none. Key: none”' });
    await ask(project, ['plugin', 'off', 'lamp']);
    expect(await programs.list(project)).toEqual([]);
    await expect(programs.run(project, 'lamp', 'switch', { to: 'off' })).rejects.toThrow('That isn’t there any more.');
  } finally { delete process.env.CAIRVIO_TEST_SECRET; await programs.close(); }
}, 60_000);
