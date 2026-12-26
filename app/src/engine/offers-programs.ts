import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { checked, makeRegister, type Offers } from '../shared/offers';
import { toolOffers, type Answer, type ProgramSaid, type Tool } from '../shared/offers-tools';

// The plugins and programs a person switched on, asked what they can do. Cairvio talks MCP with them, as an agent would, so their
// tools can be used out loud too. Only what is on in the project is started, by the same command an agent gets.

/** One tool server of a plugin, as `cairvio plugin tools` gives it. */
export type Server = { plugin: string; tool: string; /** Its tools are an agent's hands, such as a mouse: never one order said out loud. */ for?: 'agent' } & ({ type: 'stdio'; command: string; args: string[]; env?: Record<string, string> } | { type: 'streamable-http' | 'sse'; url: string; headers?: Record<string, string> });
/** An open line to one of them. */
export interface Link { tools: Tool[]; call: (name: string, fields: Record<string, unknown>) => Promise<Answer>; close: () => Promise<void> }

/** A program that is started gets only what a program needs to start, and what its plugin asks for: not the keys that Cairvio itself was started with. */
export function transportOf(s: Server): Transport {
  if (s.type === 'stdio') return new StdioClientTransport({ command: s.command, args: s.args, env: { ...getDefaultEnvironment(), ...s.env, ...(process.env.CAIRVIO_HOME ? { CAIRVIO_HOME: process.env.CAIRVIO_HOME } : {}) }, stderr: 'ignore' });
  const more = { requestInit: { headers: s.headers ?? {} } };
  return s.type === 'sse' ? new SSEClientTransport(new URL(s.url), more) : new StreamableHTTPClientTransport(new URL(s.url), more);
}
/** So long a program gets to answer what it can do, and so many pages of it are read. */
const WAIT = 10_000, PAGES = 10;
export async function linkOver(transport: Transport, wait = WAIT): Promise<Link> {
  const client = new Client({ name: 'cairvio', version: '1' });
  try {
    await client.connect(transport, { timeout: wait });
    const tools: Tool[] = [];
    for (let cursor: string | undefined, n = 0; n < PAGES; n++) { const page = await client.listTools(cursor ? { cursor } : undefined, { timeout: wait }); tools.push(...page.tools); cursor = page.nextCursor; if (!cursor) break; }
    return { tools, call: (name, fields) => client.callTool({ name, arguments: fields }) as Promise<Answer>, close: () => client.close() };
  } catch (e) { await client.close().catch(() => undefined); throw e; }
}

const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^(?=\d)/, 'p').slice(0, 40);
/** The name a program is called by: the plugin's, and its tool's behind it only when the plugin brings more than one. */
export const ownerOf = (s: Server, all: Server[]): string => plain(all.filter((x) => x.plugin === s.plugin).length > 1 && s.tool !== s.plugin ? `${s.plugin}-${s.tool}` : s.plugin);
const NO_SCREEN = { things: [], places: [], roles: [], picked: [], last: [] };

interface Open { key: string; said: ProgramSaid; offers?: Offers; link?: Link }
/** The programs of the projects that are open. `find`: the tool servers that are on in a project. `about`: what a plugin says it is. */
export class Programs {
  private readonly open = new Map<string, Promise<Open[]>>();
  constructor(private readonly find: (project: string) => Promise<{ servers: Server[]; about: (plugin: string) => string }>, private readonly connect: (s: Server) => Promise<Link> = (s) => linkOver(transportOf(s))) {}

  /** What each of them offers now. One that was switched off since is closed; one that stayed is not asked again. */
  list(project: string): Promise<ProgramSaid[]> {
    const before = this.open.get(project) ?? Promise.resolve([]), now = before.catch(() => [] as Open[]).then((had) => this.again(project, had));
    this.open.set(project, now);
    return now.then((all) => all.map((o) => o.said));
  }
  private async again(project: string, had: Open[]): Promise<Open[]> {
    // a click at a spot means nothing as an order: such tools go to an agent that looks first, and are never started here
    const found = await this.find(project), { about } = found, servers = found.servers.filter((s) => s.for !== 'agent'), keyOf = (s: Server) => JSON.stringify(s);
    await Promise.all(had.filter((o) => !servers.some((s) => keyOf(s) === o.key)).map((o) => o.link?.close().catch(() => undefined)));
    return Promise.all(servers.map(async (s): Promise<Open> => {
      const key = keyOf(s), kept = had.find((o) => o.key === key && o.link), owner = ownerOf(s, servers), title = s.plugin.replace(/^./, (c) => c.toUpperCase()), said = { owner, title, about: about(s.plugin) };
      if (kept) return kept;
      try {
        const link = await this.connect(s), offers = toolOffers(owner, title, said.about, link.tools, link.call);
        return { key, link, offers, said: { ...said, offers: offers.list() } };
      } catch { return { key, said: { ...said, offers: [], why: `${title} didn’t answer when Cairvio asked what it can do` } }; }
    }));
  }
  /** Lets a program do one of its tools. The fields are checked here once more, against what the program itself says they are. */
  async run(project: string, owner: string, name: string, fields: Record<string, unknown>): Promise<{ say: string }> {
    const o = (await (this.open.get(project) ?? Promise.resolve([]))).find((x) => x.said.owner === owner);
    if (!o?.offers) throw Error('That isn’t there any more.');
    const reg = makeRegister();
    reg.put(o.offers, { from: 'program', trusted: false });
    const listed = reg.all().find((x) => x.name === name);
    if (!listed) throw Error('That isn’t there any more.');
    // ids from the screen were checked in the window, which is the one that sees it
    const ok = checked({ ...listed, inputSchema: { ...listed.inputSchema, properties: Object.fromEntries(Object.entries(listed.inputSchema.properties).map(([k, { 'x-is': _is, ...f }]) => [k, f])) } }, fields, NO_SCREEN, 0);
    if ('why' in ok) throw Error(`${ok.why}.`);
    const done = await o.offers.run(name, { ...ok.fields, ...Object.fromEntries(Object.entries(fields).filter(([k]) => listed.inputSchema.properties[k]?.['x-is'] && typeof fields[k] === 'string')) });
    return { say: done.say };
  }
  /** Closes the lines of one project, or of all. */
  async close(project?: string): Promise<void> {
    const all = project === undefined ? [...this.open.keys()] : [project];
    await Promise.all(all.map(async (p) => { const had = await (this.open.get(p) ?? Promise.resolve([])).catch(() => [] as Open[]); this.open.delete(p); await Promise.all(had.map((o) => o.link?.close().catch(() => undefined))); }));
  }
}
