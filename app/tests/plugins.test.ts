import { describe, expect, it } from 'vitest';
import { addFree, forCodex, listFree, listPlugins, pluginsFor, removePlugin, switchPlugin, type Ask } from '../src/engine/plugins';

const plugin = (more: object = {}) => ({ name: 'mine', state: 'on', skills: [{ name: 'recipes', description: 'Checks a recipe.' }], tools: [{ name: 'one' }], ...more });
const says = (all: object[], tools: object[] = []) => {
  const asked: string[][] = [];
  const ask: Ask = async (_project, args) => { asked.push(args); return JSON.stringify(args[1] === 'tools' ? tools : all); };
  return { ask, asked };
};
const TOOLS = [
  { plugin: 'my.own', tool: 'one', type: 'stdio', command: 'node', args: ['x.mjs', 'plugin', 'serve'] }, { plugin: 'mine', tool: 'web', type: 'streamable-http', url: 'https://a.example/mcp', headers: { A: 'b' } },
  { plugin: 'mine', tool: 'old', type: 'sse', url: 'https://a.example/sse' }, { plugin: 'my', tool: 'own-one', type: 'stdio', command: 'other', args: [] },
];

describe('the plugins of the person', () => {
  it('gives an agent the tools and names of the skills that are on, and nothing of the others', async () => {
    const { ask } = says([plugin(), plugin({ name: 'other', state: 'changed', skills: [{ name: 'secret', description: 'No.' }] })], TOOLS);
    const { servers, hint } = await pluginsFor(ask, '/a');
    expect(Object.keys(servers)).toEqual(['my-own-one', 'mine-web', 'mine-old', 'my-own-one-2']);
    expect(hint).toContain('- mine:recipes: Checks a recipe.');
    expect(hint).not.toContain('secret');
    const off = says([plugin({ state: 'off' })], TOOLS);
    expect(await pluginsFor(off.ask, '/a')).toEqual({ servers: {}, hint: '' });
    expect(off.asked).toHaveLength(1);
  });

  it('says the same to Codex in its own words', async () => {
    const { servers } = await pluginsFor(says([plugin()], TOOLS).ask, '/a');
    expect(forCodex(servers)).toMatchObject({ 'mcp_servers.my-own-one': { command: 'node', args: ['x.mjs', 'plugin', 'serve'] }, 'mcp_servers.mine-web': { url: 'https://a.example/mcp', http_headers: { A: 'b' } } });
    expect(Object.keys(forCodex(servers))).not.toContain('mcp_servers.mine-old');
    expect(forCodex(undefined)).toEqual({});
  });

  it('passes a yes on with what was shown, and no word that could be an option', async () => {
    const { ask, asked } = says([]);
    const print = 'a'.repeat(64);
    await switchPlugin(ask, '/a', 'mine', print, 'all');
    await switchPlugin(ask, '/a', 'mine', '--everywhere', 'here');
    await switchPlugin(ask, '/a', 'mine', print, 'only');
    expect(asked).toEqual([['plugin', 'on', 'mine', '--as', print, '--everywhere'], ['plugin', 'on', 'mine', '--as', '-'], ['plugin', 'on', 'mine', '--as', print, '--only-here']]);
    await expect(removePlugin(ask, '/a', '--json')).rejects.toThrow(/no plugin with that name/);
    expect(await listPlugins(ask, '/a')).toEqual([]);
    expect(await listFree(ask, '/a')).toEqual([]);
    await addFree(ask, '/a', 'blender');
    expect(asked.at(-1)).toEqual(['plugin', 'free', 'blender', '--json']);
    await expect(addFree(ask, '/a', '../x')).rejects.toThrow(/no plugin with that name/);
  });
});
