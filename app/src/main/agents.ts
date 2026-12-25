import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { acp, acpHistory, type AcpAgent } from '../engine/acp';
import { antigravity, findAntigravity } from '../engine/antigravity';
import type { Program } from '../engine/codex';
import { onPath, ownNode } from '../engine/computer';
import { contextIn, contextNote, findBasalt, localModels, serverState, startBasalt, type BasaltStart, type LocalModel } from '../engine/local';
import { findOpenCode, openCodeAgent, openCodeFits, openCodeVersion } from '../engine/opencode';
import { findPi, pi, PI_EXTENSION, piHistory } from '../engine/pi';
import type { Tools } from '../engine/session';
import { heldIn, projectAt } from '../engine/store';
import { AGENTS, NAMES } from '../shared/agents';
import type { Agent, Agents, Effort, Local, Model } from '../shared/types';

type Newer = Exclude<Agent, 'claude' | 'codex'>;
export const isNewer = (a: Agent): a is Newer => a !== 'claude' && a !== 'codex';

/** Who can take over from `self`: every other agent on this computer. */
export const handovers = (self: Agent, here: () => Agent[], toolsOf: (a: Agent) => Tools, wants: (a: Agent) => string | undefined, effort: (a: Agent) => Effort | undefined = () => undefined): Pick<Tools, 'others' | 'other'> => ({
  others: () => here().filter((a) => a !== self),
  other: (want) => { const list = here().filter((a) => a !== self), to = want ? list.find((a) => a === want) : list[0]; return to ? { agent: to, tools: toolsOf(to), wants: wants(to), effort: effort(to) } : null; },
});

interface With {
  /** The window's own folder. */
  data: string;
  /** This Cairvio's own program. */
  program: string;
  env: () => NodeJS.ProcessEnv;
  terminal: (cwd: string, command: string[]) => void;
}

/** A program that is on this computer, looked up again each time: it can be put there or taken away while the window is open. */
const FIND: Record<Newer, () => Program | null> = { opencode: () => findOpenCode(), antigravity: () => findAntigravity(), pi: () => findPi() };
const there = (agent: Newer) => () => { const p = FIND[agent](); if (!p) throw Error(`${NAMES[agent].full} isn’t on this computer anymore.`); return p; };

/** Every agent beside Claude and Codex: the one on this computer, with the sign-in and the settings it has. */
export function newerAgents({ data, program, env, terminal }: With) {
  // a project that uses Cairvio in any way counts, also when the stop points of its own agents are gone
  const guarded = (project: string) => existsSync(join(project, 'cairvio.json')) || projectAt(project).cairvio;
  const open: AcpAgent = openCodeAgent(there('opencode'), async (cwd) => (guarded(cwd) && !heldIn('opencode', cwd) ? 'hooks' : null));
  const agy: AcpAgent = antigravity(there('antigravity'), guarded);
  const extension = join(data, 'pi', 'cairvio-window.js');
  const own = { extension, get cairvio() { return { command: ownNode() ?? process.execPath, args: [program] }; } };
  const piQuery = pi(there('pi'), own);
  const asPi: Tools['query'] = (p) => {
    // written again each time, so an update of the window never leaves an old one behind
    mkdirSync(join(data, 'pi'), { recursive: true });
    writeFileSync(extension, PI_EXTENSION);
    return piQuery(p);
  };
  const run: Record<Newer, Pick<Tools, 'query' | 'history'>> = {
    opencode: { query: acp(open), history: acpHistory(open, env()) },
    antigravity: { query: acp(agy), history: acpHistory(agy, env()) },
    pi: { query: asPi, history: piHistory(there('pi'), env()) },
  };
  const SIGN_IN: Record<Newer, string[]> = { opencode: ['opencode', 'auth', 'login'], antigravity: ['agy', 'login'], pi: ['pi', 'auth', 'login'] };
  const RESUME: Record<Newer, string[]> = { opencode: ['opencode', '--session'], antigravity: ['agy', '--conversation'], pi: ['pi', '--session-id'] };
  // by its name where the terminal finds it itself: cmd takes the quotes off some whole paths, and then stops at a space in them
  const command = (agent: Newer, [name, ...rest]: string[]) => { const p = there(agent)(); return onPath(name!) || onPath(`${name}.cmd`) ? [name!, ...rest] : [p.command, ...p.args, ...rest]; };
  return {
    of: (agent: Newer) => ({
      ...run[agent],
      terminal: ({ project }: { project: string }) => terminal(project, command(agent, [agent])),
      // the person signs in in a terminal, and says here when that is done
      signIn: async () => { terminal(homedir(), command(agent, SIGN_IN[agent])); return false; },
    }),
    resume: (agent: Newer, id: string) => command(agent, [...RESUME[agent], id]),
  };
}

/** Which of them can be picked. OpenCode's version is asked once for each program that is found. */
export function seeker() {
  const fits = new Map<string, boolean>();
  const oldOne = () => { const p = findOpenCode(); return p ? fits.get(p.command) === false : false; };
  return {
    look: async () => {
      const p = findOpenCode();
      if (!p || fits.get(p.command)) return;
      const version = await openCodeVersion(p);
      // no answer is no version: it stays pickable, and says itself what is wrong
      if (version) fits.set(p.command, openCodeFits(version)); else fits.delete(p.command);
    },
    missing: (codex: boolean): Agents['missing'] => AGENTS.flatMap((agent) => (agent === 'claude' || (agent === 'codex' ? codex : FIND[agent]() && !(agent === 'opencode' && oldOne())) ? []
      : [{ agent, why: agent === 'opencode' && oldOne() ? 'old' as const : 'gone' as const }])),
  };
}

const nameOf = (s: BasaltStart) => {
  const last = (p: string) => p.split(/[\\/]/).slice(-2).join('/');
  const context = contextIn(s);
  return `${last(s.config ?? s.program)}${context ? ` (${Math.round(context / 1024)}K)` : ''}`;
};
const idOf = (s: BasaltStart) => [s.program, s.config ?? '', s.keyFile ?? ''].join('\n');

/** The models that run on this computer itself, through Basalt or another server the agents already know. */
export class Locals {
  private models: LocalModel[] = [];
  private readonly mine = new Map<string, () => void>();
  private readonly busy = new Set<string>();
  private readonly why = new Map<string, string>();
  private readonly picked = new Map<string, string>();
  constructor(private readonly folder: string, private readonly env: () => NodeJS.ProcessEnv) {}

  /** What an agent can pick from them, also before its first session told which models it has. */
  of(agent: Agent): Model[] {
    return agent === 'pi' || agent === 'opencode' ? this.models.flatMap((m) => (m.refs[agent] ? [{ value: m.refs[agent], name: m.name, about: 'On this computer' }] : [])) : [];
  }
  async look() { this.models = await localModels(homedir()); }

  async list(): Promise<Local[]> {
    await this.look();
    return Promise.all(this.models.map(async (m) => {
      const [now, starts] = await Promise.all([serverState(m.baseURL), findBasalt(homedir(), m.baseURL)]);
      const note = contextNote(m, now.context), why = this.why.get(m.baseURL), start = this.picked.get(m.baseURL);
      if (now.state === 'off' && !this.busy.has(m.baseURL)) this.mine.delete(m.baseURL);
      return {
        id: m.id, name: m.name, url: m.baseURL, refs: m.refs, state: now.state, ...(now.percent === undefined ? {} : { percent: now.percent }), ...(note ? { note } : {}),
        starts: starts.map((s) => ({ id: idOf(s), name: nameOf(s) })), ...(start ? { start } : {}),
        ...(this.mine.has(m.baseURL) ? { mine: true as const } : {}), ...(this.busy.has(m.baseURL) ? { busy: true as const } : {}), ...(why ? { why } : {}),
      };
    }));
  }

  /** Only a way to start that was found here, never a path the window sends. It goes on by itself; the list says how far it is. */
  async start(url: string, id: string): Promise<Local[]> {
    if (!this.models.some((m) => m.baseURL === url)) await this.look();
    const known = this.models.some((m) => m.baseURL === url);
    const start = known ? (await findBasalt(homedir(), url)).find((s) => idOf(s) === id) : undefined;
    if (!start) throw Error('This way to start it isn’t there anymore.');
    if (!this.busy.has(url)) {
      this.busy.add(url);
      this.why.delete(url);
      this.picked.set(url, id);
      mkdirSync(this.folder, { recursive: true });
      void startBasalt(start, url, { log: join(this.folder, 'basalt.log'), env: this.env() })
        .then(({ stop }) => { if (stop) this.mine.set(url, stop); }, (e: Error) => { this.why.set(url, e.message); })
        .finally(() => this.busy.delete(url));
    }
    return this.list();
  }
  async stop(url: string): Promise<Local[]> {
    this.mine.get(url)?.();
    this.mine.delete(url);
    // it needs a moment to end
    for (let i = 0; i < 20 && (await serverState(url)).state !== 'off'; i++) await new Promise((r) => setTimeout(r, 250));
    return this.list();
  }
}
