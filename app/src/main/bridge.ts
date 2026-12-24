import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { McpSdkServerConfigWithInstance, Options } from '@anthropic-ai/claude-agent-sdk';
import { ownNode } from '../engine/computer';

type Instance = McpSdkServerConfigWithInstance['instance'];
type Transport = Parameters<Instance['connect']>[0];

/** Started by the agent as a tool server of its own. It only carries lines between the agent and this window. */
const DOOR = `const { connect } = require('node:net');
const s = connect(process.env.CAIRVIO_WAY, () => { s.write(process.env.CAIRVIO_WORD + '\\n'); process.stdin.pipe(s); });
s.pipe(process.stdout);
s.on('error', (e) => { console.error('Cairvio is closed: ' + e.message); process.exit(1); });
s.on('close', () => process.exit(0));
`;
/** More than this in one line is no question of an agent. */
const MOST = 8 << 20;

/** One talk between an agent and a tool server, a line for each message. */
function lines(s: Socket, rest: string): Transport {
  let said = '';
  const t: Transport = {
    start: async () => {
      const take = (d: string) => {
        said += d;
        if (said.length > MOST) { s.destroy(); return; }
        for (let at = said.indexOf('\n'); at >= 0; at = said.indexOf('\n')) {
          const line = said.slice(0, at).trim();
          said = said.slice(at + 1);
          if (line) try { t.onmessage?.(JSON.parse(line)); } catch (e) { t.onerror?.(e as Error); }
        }
      };
      s.on('data', take);
      s.on('close', () => t.onclose?.());
      take(rest);
    },
    send: async (m) => { if (!s.destroyed) s.write(`${JSON.stringify(m)}\n`); },
    close: async () => { s.destroy(); },
  };
  return t;
}

/**
 * Claude takes a tool of this window as it is; any other agent wants a program it can start. That program is a few lines that lead back to
 * here over a line on this computer: no port, and only who has the word of that talk gets in, to these tools and nothing else.
 */
export class Bridge {
  private at: { way: string; door: string } | null = null;
  private listening: Server | null = null;
  private readonly words = new Map<string, string>();
  constructor(private readonly folder: string, private readonly serve: (session: string) => Instance) {}

  private open() {
    if (this.at) return this.at;
    const way = process.platform === 'win32' ? `\\\\.\\pipe\\cairvio-${randomUUID()}` : join(mkdtempSync(join(tmpdir(), 'cairvio-way-')), 's');
    mkdirSync(this.folder, { recursive: true });
    const door = join(this.folder, 'door.cjs');
    writeFileSync(door, DOOR);
    const server = this.listening = createServer((s) => {
      s.setEncoding('utf8');
      s.on('error', () => undefined);
      let first = '';
      const late = setTimeout(() => s.destroy(), 5000);
      const hear = (d: string) => {
        first += d;
        const at = first.indexOf('\n');
        if (at < 0) { if (first.length > 200) s.destroy(); return; }
        clearTimeout(late);
        s.off('data', hear);
        const session = this.words.get(first.slice(0, at).trim());
        if (!session) { s.destroy(); return; }
        void this.serve(session).connect(lines(s, first.slice(at + 1))).catch(() => s.destroy());
      };
      s.on('data', hear);
      s.on('close', () => clearTimeout(late));
    });
    server.on('error', () => { this.at = null; });
    server.listen(way);
    server.unref();
    return this.at = { way, door };
  }

  /** How an agent starts these tools for this talk. */
  config(session: string): NonNullable<Options['mcpServers']>[string] {
    const { way, door } = this.open();
    const word = [...this.words].find(([, s]) => s === session)?.[0] ?? randomUUID();
    this.words.set(word, session);
    const node = ownNode();
    return { type: 'stdio', command: node ?? process.execPath, args: [door], env: { CAIRVIO_WAY: way, CAIRVIO_WORD: word, ...(node ? {} : { ELECTRON_RUN_AS_NODE: '1' }) } };
  }
  close() { this.listening?.close(); }
}
