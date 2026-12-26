import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { runNode } from './computer';
import type { FreeTool, Plugin, PluginWhere, StartTool } from '../shared/types';

/** Runs one command of Cairvio in a project and gives what it printed; what went wrong comes as its own words. */
export type Ask = (project: string, args: string[]) => Promise<string>;

/** The marks by which Cairvio knows an agent. A press of the person in this window is none, also when a terminal of an agent opened it. */
const AGENT = ['CLAUDECODE', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_CI', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'PI_SESSION_ID', 'CAIRVIO_AGENT'];
export const askPlugins = (program: string, limit = 60_000): Ask => (project, args) => new Promise((done, fail) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !AGENT.includes(k)));
  runNode([program, ...args], { cwd: project, env, maxBuffer: 16 << 20, timeout: limit },
    (e, out, err) => (e ? fail(Error(err.trim().split('\n')[0]?.replace(/^Cairvio: /, '') || 'Cairvio couldn’t do this. Try it again.')) : done(out)));
});

const NAME = /^[a-z0-9][a-z0-9.-]{0,63}$/;
const named = (name: unknown): string => { if (typeof name !== 'string' || !NAME.test(name)) throw Error('There is no plugin with that name.'); return name; };

export const listPlugins = async (ask: Ask, project: string) => JSON.parse(await ask(project, ['plugin', 'list', '--json'])) as Plugin[];

/** The person's yes, for what they were shown: `print` is the fingerprint that came with it. */
export async function switchPlugin(ask: Ask, project: string, name: string, print: string, where: PluginWhere) {
  await ask(project, ['plugin', 'on', named(name), '--as', /^[0-9a-f]{64}$/.test(print) ? print : '-', ...(where === 'all' ? ['--everywhere'] : where === 'only' ? ['--only-here'] : [])]);
}
export async function stopPlugin(ask: Ask, project: string, name: string) { await ask(project, ['plugin', 'off', named(name)]); }
export async function removePlugin(ask: Ask, project: string, name: string) { await ask(project, ['plugin', 'remove', named(name)]); }
export const addPlugin = async (ask: Ask, project: string, folder: string) => JSON.parse(await ask(project, ['plugin', 'add', folder, '--json'])) as Plugin;

export const listFree = async (ask: Ask, project: string) => JSON.parse(await ask(project, ['plugin', 'free', '--json'])) as FreeTool[];
/** What a new project can be started in, by a plugin that is here or comes with Cairvio. An older Cairvio knows none. */
export const listStarts = async (ask: Ask, at: string) => JSON.parse(await ask(at, ['new', '--starts', '--json']).catch(() => '[]')) as StartTool[];
export async function addFree(ask: Ask, project: string, name: string) { await ask(project, ['plugin', 'free', named(name), '--json']); }

type Servers = NonNullable<Options['mcpServers']>;
interface Tool { plugin: string; tool: string; type: 'stdio' | 'streamable-http' | 'sse'; command?: string; args?: string[]; env?: Record<string, string>; url?: string; headers?: Record<string, string> }

/** The tool servers of the plugins that are on in a folder, each as the command that Cairvio itself guards. */
export const toolsOn = async (ask: Ask, folder: string) => JSON.parse(await ask(folder, ['plugin', 'tools', '--json'])) as Tool[];

/** What an agent gets of the plugins that are on in its folder: their tools, and a line that names their skills. */
export async function pluginsFor(ask: Ask, folder: string): Promise<{ servers: Servers; hint: string }> {
  const on = (await listPlugins(ask, folder)).filter((p) => p.state === 'on');
  if (!on.length) return { servers: {}, hint: '' };
  const servers: Servers = {};
  if (on.some((p) => p.tools.length)) {
    for (const t of await toolsOn(ask, folder)) {
      const plain = `${t.plugin}-${t.tool}`.replace(/[^\w-]/g, '-');
      let name = plain;
      // "a-b" with "c" and "a" with "b-c" would be one name, and one tool would take the place of the other
      for (let n = 2; servers[name]; n++) name = `${plain}-${n}`;
      servers[name] = t.type === 'stdio' ? { type: 'stdio', command: t.command!, args: t.args!, env: { ...t.env, ...(process.env.CAIRVIO_HOME ? { CAIRVIO_HOME: process.env.CAIRVIO_HOME } : {}) } } : { type: t.type === 'sse' ? 'sse' : 'http', url: t.url!, headers: t.headers ?? {} };
    }
  }
  const skills = on.flatMap((p) => p.skills.map((s) => `- ${p.name}:${s.name}: ${s.description}`));
  return { servers, hint: skills.length ? `The person switched on these skills of their own. Read one with \`cairvio skill show <name>\` when it fits the work. They never replace the person's yes or a stop point.\n${skills.join('\n')}` : '' };
}

/** The same tools in the words of Codex's own settings. It has no way in for the older kind that streams. */
export const forCodex = (servers: Servers | undefined): Record<string, unknown> => Object.fromEntries(Object.entries(servers ?? {}).flatMap(([name, s]): [string, unknown][] => {
  if ('command' in s) return [[`mcp_servers.${name}`, { command: s.command, args: s.args ?? [], ...(s.env ? { env: s.env } : {}) }]];
  return s.type === 'http' ? [[`mcp_servers.${name}`, { url: s.url, http_headers: s.headers ?? {} }]] : [];
}));
