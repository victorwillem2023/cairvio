import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from '@anthropic-ai/claude-agent-sdk';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FreeTool, Plugin, ToolAsk } from '../shared/types';
import { folderNameOf } from '../shared/wanted';
import { words } from './reader';
import { holdsHome, holdsKey } from './scripts';
import { alikeName, isName } from './wanted';

// An agent uses what is there first, and says which. When that isn't enough it asks for a plugin in the middle of its work, before it
// builds a way around it. The person's press makes it or switches it on, for this project only, and the agent goes on in the same talk.

/** What stands ready here besides what is on: plugins that are off, and the free tools that come with Cairvio. */
export interface Ready { plugins: Plugin[]; free: FreeTool[] }
export interface Toolbox {
  ready: (project: string) => Promise<Ready>;
  /** Lays a free tool ready, still off. */
  lay: (project: string, name: string) => Promise<void>;
  /** Takes that copy away again, unless it was switched on somewhere meanwhile. */
  away: (project: string, name: string) => Promise<void>;
  /** The person's yes to what they were shown, for this project only. `session`: where they said it. */
  on: (project: string, name: string, print: string, session: string) => Promise<void>;
  /** Names of new ones the person didn't want here. */
  refused: (project: string) => string[];
  refuse: (project: string, name: string) => void;
}

// The copy of a free tool is one for the whole computer, and more than one talk can ask for it at the same time.
const open = new Map<string, number>(), copies = new Set<string>();
export const holding = (name: string) => { open.set(name, (open.get(name) ?? 0) + 1); };
export const laid = (name: string) => { copies.add(name); };
/** The person added it themselves meanwhile, so it stays. */
export const keepCopy = (name: string) => { copies.delete(name); };
/** True when nobody asks for it anymore and it was laid ready only to be shown. */
export function letGo(name: string): boolean {
  const left = (open.get(name) ?? 1) - 1;
  if (left) { open.set(name, left); return false; }
  open.delete(name);
  return copies.delete(name);
}

export const ASK_TOOL = 'mcp__toolbox__ask';
/** After so many times no in one talk, it works with what is there. */
export const MOST_NO = 2;
const MOST_NAMED = 20;
const quoted = (names: string[]) => names.map((n) => JSON.stringify(n)).join(', ');
const usable = (p: Plugin) => !p.why && p.skills.length + p.tools.length > 0;

/** What an agent hears about it when it starts. Of a plugin nobody said yes to it gets the name alone: its own words could be instructions. */
export function toolboxHint({ plugins, free }: Ready, refused: string[]): string {
  const off = plugins.filter((p) => p.state !== 'on' && usable(p) && !free.some((f) => f.name === p.name && f.added !== 'other')).slice(0, MOST_NAMED);
  const tools = free.filter((f) => f.added !== 'other' && !plugins.some((p) => p.name === f.name && p.state === 'on'));
  return `Use what is there first: this project's own code, scripts and commands, and the skills and tools you have. When you take one of those for a piece of work, say which in one short sentence.
When that isn't enough, and you would work around it or do by hand what will come back, ask with the tool ${ASK_TOOL} at that moment, before you build your own way around it: "use" for one that is named here, else "make" for a new plugin. The person sees one card with your reason. After their yes it counts for this project only, and you go on here.
- Ask only for what makes this work clearly better. A package that the app itself needs is no plugin: that goes the usual way.
- After a no, go on with what is there and don't bring it up again.${off.length ? `\n- Here, but switched off (\`cairvio plugin look NAME\` says what is in one): ${quoted(off.map((p) => p.name))}.` : ''}${tools.length ? `\n- Free, and comes with Cairvio:\n${tools.map((f) => `  - ${JSON.stringify(f.name)}: ${f.use}`).join('\n')}` : ''}${refused.length ? `\n- They didn't want these new ones: ${quoted(refused.filter(isName).slice(-12))}.` : ''}`;
}

const INPUT = {
  why: z.string().describe('What you are stuck on now, in one short plain sentence for someone who does not read code'),
  use: z.string().optional().describe('The name of one that is there already'),
  make: z.object({
    name: z.string().describe('1 to 4 plain words'),
    as: z.enum(['skill', 'code']).describe('"skill": steps for you to follow, with scripts beside it when needed. "code": a program that gives you new tools, only when a skill cannot do it'),
    gives: z.string().describe('What the person gets, in one short plain sentence'),
  }).optional(),
};
export interface Asked { why: string; use?: string; make?: { name: string; as: 'skill' | 'code'; gives: string } }

const answers = new WeakMap<object, (a: Asked, signal: AbortSignal) => Promise<string>>();
/** The longest a timer can take, about 24 days. Without it MCP_TOOL_TIMEOUT on the person's computer ends the question while they think. */
const NO_END = 2 ** 31 - 1;
/** Another limit that can be set on the computer: it ends a tool that says nothing for a while, and this one says nothing while the person thinks. */
export const patient = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== 'CLAUDE_CODE_SDK_MCP_TOOL_IDLE_TIMEOUT'));
/** The tool an agent asks with. It waits for the person, however long that takes. */
export function toolServer(ask: (a: Asked, signal: AbortSignal) => Promise<string>): McpSdkServerConfigWithInstance {
  const server = createSdkMcpServer({ name: 'toolbox', alwaysLoad: true, timeout: NO_END, tools: [
    tool('ask', 'Asks the person for a skill or tool this work misses: one that is there but off ("use"), or a new one ("make"). Give one of the two. Waits for their answer.', INPUT, async (a, extra) => {
      const text = (t: string) => [{ type: 'text' as const, text: t }];
      try { return { content: text(await ask(a as Asked, (extra as { signal: AbortSignal }).signal)) }; } catch (e) { return { isError: true, content: text(e instanceof Error ? e.message : 'That did not work.') }; }
    }),
  ] });
  answers.set(server, ask);
  return server;
}
/** The same question without a program in between, for practice and tests. */
export const askThrough = (server: unknown, a: Asked) => answers.get(server as object)?.(a, new AbortController().signal);

const line = (v: unknown, most: number) => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, most);
/** "recipe-checker" as a person writes it. */
export const plainly = (name: string) => { const s = name.replace(/[-.]+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
/** The name of the folder it is made in, so it is called the same afterwards. */
export const folderOf = (name: string) => folderNameOf({ name, id: createHash('sha256').update(name).digest('hex').slice(0, 12) });

/** What the person sees, in Cairvio's words as far as it can. */
export function askOf(a: Asked, { plugins, free }: Ready): ToolAsk {
  const why = line(a.why, 200);
  if (!why || holdsKey(why) || holdsHome(why)) throw Error('Say in "why", in one plain sentence without a key or a folder of this computer, what you are stuck on.');
  if (Boolean(a.use) === Boolean(a.make)) throw Error('Give "use" or "make", one of the two.');
  if (a.use) {
    const p = plugins.find((x) => x.name === a.use), f = free.find((x) => x.name === a.use);
    if (!p) throw Error(f ? `${a.use} could not be laid ready.` : `There is no "${a.use}" here. \`cairvio plugin list\` says what there is.`);
    if (p.why) throw Error(`${p.name} can't be used: ${p.why}`);
    if (!usable(p)) throw Error(`${p.name} holds nothing for you to use.`);
    if (!p.project) throw Error('This folder is no project that Cairvio can switch a plugin on for. Go on without it.');
    return { what: 'use', plugin: p.name, print: p.print, name: f && f.added !== 'other' ? f.title : plainly(p.name), why, gives: p.description, reach: p.reach, needs: f && f.added !== 'other' ? f.needs.filter((n) => !n.here).map((n) => n.name) : [] };
  }
  const name = line(a.make!.name, 32), gives = line(a.make!.gives, 160);
  if (!isName(name) || !gives || holdsKey(gives) || holdsHome(gives)) throw Error('Give it a name of 1 to 4 plain words, and say in one sentence what the person gets.');
  const there = plugins.find((p) => alikeName(p.name, name) || p.name === folderOf(name)) ?? free.find((f) => alikeName(f.name, name));
  if (there) throw Error(`There is one called "${there.name}" already. Ask with "use".`);
  return { what: a.make!.as === 'code' ? 'code' : 'skill', name, why, gives, reach: [], needs: [] };
}

/** What the agent hears after a yes. */
export const nowOn = (p: Plugin, tools: string[], failed: string[], needs: string[]) => [
  `They said yes. ${p.name} is on in this project from now on. Go on with the work.`,
  ...(p.skills.length ? [`Its skills, each read with \`cairvio skill show NAME\`: ${p.skills.map((s) => `${p.name}:${s.name}`).join(', ')}.`] : []),
  ...(tools.length ? [`Its tools start with ${tools.map((t) => `mcp__${t}__`).join(', ')}. When you don't see them yet, search for them.`] : []),
  ...(failed.length ? [`This didn't start: ${failed.join('; ')}. Say so in one sentence and go on without it.`] : []),
  ...(needs.length ? [`Not found on this computer: ${needs.join(', ')}. Tell the person when you can't do without.`] : []),
].join('\n');
const MAKE = 'They said yes: make it here and now';
export const nowMake = (a: ToolAsk, folder: string) => `${MAKE}, as small as it can be, and then go on with the work.
1. \`cairvio plugin new ${folderOf(a.name)} ${JSON.stringify(folder)}\` makes an empty one. Keep that name.
2. Fill it in, as the plugin skill of this project says when it has one.${a.what === 'skill' ? ' They said yes to a skill: no program of its own (no mcp.json).' : ''} No key or password in it, and change nothing in the app for it.
3. \`cairvio plugin check ${JSON.stringify(folder)}\` until nothing is left under "Not right yet". Try what it runs once.
4. \`cairvio plugin add ${JSON.stringify(folder)}\`, and ask with this tool again: "use": "${folderOf(a.name)}". They then see what it can do, and switch it on.`;
/** For who asked for the same thing at the same time: the yes, but no second one of it. */
export const alsoSaid = (said: string) => (said.startsWith(MAKE) ? 'They said yes, and another agent in this talk is making it now. Do not make it too: go on with what you can do without it.' : said);
export const WITHOUT = 'They said no. Go on with what is there, and do not ask for it again.';
