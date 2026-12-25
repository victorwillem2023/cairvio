import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { asksFor, yesTo } from './confirming';
import { forCodex } from './plugins';
import { isEffort } from '../shared/agents';
import type { Effort, Model } from '../shared/types';
import type { ModelInfo, Options, PermissionResult, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { OneShot } from './reader';
import type { AgentQuery } from './session';
import type { Line } from './timeline';

/**
 * Codex, spoken to through its own app server, the way its editor extension does. It says what Codex does in the same messages
 * Claude Code sends, so a session, its timeline and its questions don't know which of the two is at work.
 */
type Json = Record<string, unknown>;
type Item = Json & { type: string; id: string };
interface Turn { id: string; status: string; items?: Item[]; error?: { message: string; codexErrorInfo?: unknown } | null }
interface Window { usedPercent: number; resetsAt?: number | null }
interface Limits { primary?: Window | null; secondary?: Window | null }

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** One running app server: requests out, and what it says on its own. */
export class Server {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<number, { done: (v: never) => void; fail: (e: Error) => void }>();
  private n = 0;
  private stderr = '';
  /** What the server says, or asks (then with an id). Null once it is gone. */
  onSay: (method: string, params: Json, id?: number | string) => void = () => undefined;
  onGone: (why: string) => void = () => undefined;

  constructor(program: Program, env: NodeJS.ProcessEnv | undefined, cwd?: string) {
    this.child = spawn(program.command, [...program.args, 'app-server'], { windowsHide: true, ...(env ? { env } : {}), ...(cwd ? { cwd } : {}) });
    this.child.stderr.on('data', (d: Buffer) => { this.stderr = (this.stderr + d.toString()).slice(-2000); });
    this.child.stdin.on('error', () => undefined);
    const gone = (why: string) => {
      for (const w of this.waiting.values()) w.fail(Error(why));
      this.waiting.clear();
      this.onGone(why);
    };
    this.child.on('error', (e) => gone(e.message));
    this.child.on('close', () => gone(this.stderr.trim()));
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      let m: { id?: number | string; method?: string; params?: Json; result?: unknown; error?: { message?: string } };
      try { m = JSON.parse(line) as typeof m; } catch { return; }
      if (m.method) { this.onSay(m.method, m.params ?? {}, m.id); return; }
      const w = this.waiting.get(m.id as number);
      this.waiting.delete(m.id as number);
      if (m.error) w?.fail(Error(m.error.message ?? 'Codex refused')); else w?.done(m.result as never);
    });
  }

  private write(m: Json) { this.child.stdin.write(`${JSON.stringify(m)}\n`); }
  ask<T>(method: string, params: Json = {}): Promise<T> {
    const id = ++this.n;
    return new Promise<T>((done, fail) => { this.waiting.set(id, { done, fail }); this.write({ id, method, params }); });
  }
  answer(id: number | string, result: Json) { this.write({ id, result }); }
  refuse(id: number | string) { this.write({ id, error: { code: -32601, message: 'This window cannot do that.' } }); }
  async hello() {
    await this.ask('initialize', { clientInfo: { name: 'cairvio_window', title: 'Cairvio', version: '0.1.0' }, capabilities: null });
    this.write({ method: 'initialized' });
  }
  close() { this.child.stdin.end(); this.child.kill(); }
}

/** How to start Codex. On Windows `codex` is a script, which only its own node can start without a shell. */
export interface Program { command: string; args: string[] }

/** The command itself, without the shell Codex runs it in: `bash -lc '…'`, or PowerShell with -Command. */
export function unwrapped(command: string): string {
  const m = /^(?:"[^"]*?|\S*?)\b(?:bash|zsh|sh|pwsh|powershell|cmd)(?:\.exe)?"?(?:\s+-(?:NoProfile|NoLogo|NonInteractive|ExecutionPolicy\s+\w+))*\s+(?:-l?c|-Command|\/c)\s+([\s\S]+)$/i.exec(command.trim());
  if (!m) return command;
  const inner = m[1]!.trim();
  // Codex writes it as one word for a Unix shell, on Windows too, and that word can be made of several quoted pieces
  if (!/^(?=['"])(?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|[^\s'"\\])+$/.test(inner)) return inner;
  return inner.replace(/'([^']*)'|"((?:[^"\\]|\\[\s\S])*)"|\\([\s\S])/g, (_, plain?: string, text?: string, one?: string) => plain ?? text?.replace(/\\(["\\$`])/g, '$1') ?? one ?? '');
}

interface Call { id: string; name: string; input: Json; output: string; failed: boolean; picture?: string }

/** A new or a removed file comes as its bare text. */
const whole = (kind: string | undefined, text: string) => (kind === 'add' || kind === 'delete' ? text.replace(/\n$/, '').replace(/^/gm, kind === 'add' ? '+' : '-') : text);

/** What one item of Codex is, as calls of tools. Items that say nothing about the work, such as its reasoning, give none. */
export function callsOf(item: Item): Call[] {
  const failed = item.status === 'failed' || item.status === 'declined';
  const call = (name: string, input: Json, output = '', id = item.id): Call => ({ id, name, input, output, failed });
  switch (item.type) {
    case 'commandExecution': {
      const command = unwrapped(str(item.command));
      const does = Array.isArray(item.commandActions) ? (item.commandActions as Json[]) : [];
      const out = str(item.aggregatedOutput);
      // reading a file or searching goes through the shell in Codex; it is still reading
      const one = does.length === 1 ? does[0]! : null;
      if (one?.type === 'read' && one.path) return [call('Read', { file_path: str(one.path) }, out)];
      if (one?.type === 'search' && one.query) return [call('Grep', { pattern: str(one.query) }, out)];
      return [call('Bash', { command, ...(str(item.cwd) ? { cwd: item.cwd } : {}) }, out)];
    }
    case 'fileChange': return ((item.changes as { path: string; diff: string; kind?: { type?: string } }[] | undefined) ?? []).map((c, i) => call(c.kind?.type === 'add' ? 'Write' : 'Edit', { file_path: c.path, diff: whole(c.kind?.type, c.diff) }, '', `${item.id}-${i}`));
    case 'webSearch': return [call('WebSearch', { query: str(item.query) })];
    case 'mcpToolCall': return [call(`mcp__${str(item.server)}__${str(item.tool)}`, (item.arguments as Json | null) ?? {}, ((item.result as { content?: { text?: string }[] } | null)?.content ?? []).map((c) => c.text ?? '').join('\n') || str((item.error as Json | null)?.message))];
    case 'collabAgentToolCall': return item.tool === 'spawnAgent' ? [call('Task', { description: str(item.prompt) || 'A helper' })] : [];
    case 'imageView': return [{ ...call('Read', { file_path: str(item.path) }), picture: str(item.path) }];
    default: return [];
  }
}

const PICTURES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
async function resultOf(c: Call): Promise<unknown> {
  const type = c.picture && PICTURES[extname(c.picture).toLowerCase()];
  const data = type ? await readFile(c.picture!).then((b) => b.toString('base64'), () => '') : '';
  return data ? [{ type: 'image', source: { type: 'base64', media_type: type, data } }] : c.output;
}

const words = (content: unknown) => ((content as Json[] | undefined) ?? []).filter((c) => c.type === 'text').map((c) => str(c.text)).join('\n');
/** Codex starts a skill with a $, where Claude Code uses a /. The person sees and types the same words with both. */
export const toCodex = (text: string) => text.replace(/^\/(?=[a-z][\w-]*(?:\s|$))/, '$');
export const fromCodex = (text: string) => text.replace(/^\$(?=[a-z][\w-]*(?:\s|$))/, '/');

/** A saved conversation, as the timeline reads it. */
export async function linesOf(turns: Turn[]): Promise<Line[]> {
  const lines: Line[] = [];
  const line = (type: 'user' | 'assistant', content: unknown) => lines.push({ type, message: { role: type, content }, parent_tool_use_id: null });
  for (const item of turns.flatMap((t) => t.items ?? [])) {
    if (item.type === 'userMessage') line('user', [{ type: 'text', text: fromCodex(words(item.content)) }]);
    else if ((item.type === 'agentMessage' || item.type === 'plan') && str(item.text)) line('assistant', [{ type: 'text', text: item.text }]);
    else for (const c of callsOf(item)) {
      line('assistant', [{ type: 'tool_use', id: c.id, name: c.name, input: c.input }]);
      line('user', [{ type: 'tool_result', tool_use_id: c.id, content: await resultOf(c), is_error: c.failed }]);
    }
  }
  return lines;
}

/** What went wrong, as the kinds a session knows what to do with. */
export function troubleOf(info: unknown): 'rate_limit' | 'authentication_failed' | 'offline' | null {
  const kind = typeof info === 'string' ? info : Object.keys((info as object | null) ?? {})[0];
  if (kind === 'usageLimitExceeded' || kind === 'rateLimitExceeded' || /SpendLimitExceeded$/.test(kind ?? '')) return 'rate_limit';
  if (kind === 'unauthorized') return 'authentication_failed';
  return /^(?:httpConnectionFailed|responseStream|responseTooManyFailedAttempts)/.test(kind ?? '') ? 'offline' : null;
}

/** The moment the plan opens again: the fullest window decides. */
const opensAt = (l: Limits | undefined) => [l?.primary, l?.secondary].filter((w) => w && w.usedPercent >= 100 && w.resetsAt).map((w) => w!.resetsAt!).sort((a, b) => b - a)[0];

/** `guarded`: whether this project counts on Cairvio's stop points, which Codex runs only once the person approved them. */
export function codex(find: () => Program, guarded: (project: string) => boolean = () => false): AgentQuery {
  return ({ prompt, options }) => {
    const session = new Run(find, guarded, prompt, options ?? {});
    return Object.assign(session.messages(), {
      interrupt: () => session.interrupt(),
      cancelAsyncMessage: async (id: string) => session.back(id),
      setPermissionMode: async (mode: string) => { session.next = { ...session.next, ...FROM_NOW[mode === 'auto' ? 'auto' : 'default'] }; return undefined; },
      setModel: async (model?: string) => { const to = model ?? await session.own(); session.next = { ...session.next, ...(to ? { model: to } : {}) }; },
      setEffort: async (effort?: Effort) => { const to = effort ?? await session.ownEffort(); session.next = { ...session.next, ...(to ? { effort: to } : {}) }; },
      supportedModels: () => session.models(),
    });
  };
}

const formed = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };

const STOPS = /stop-points/;
/** Whether a stop point looks at commands. Its filter is a pattern for the whole name of the tool. */
function holds(matcher: string | null | undefined): boolean {
  if (!matcher || matcher === '*') return true;
  try { return new RegExp(`^(?:${matcher})$`).test('Bash'); } catch { return false; }
}
/** By itself: it changes the project's own files, and Codex's own reviewer looks at everything beyond that. The person's Codex settings stay as they are. */
const FREE = { sandbox: 'workspace-write', approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' };
/** It may read, and asks the person for the rest. */
const ASKS = { sandbox: 'read-only', approvalPolicy: 'on-request', approvalsReviewer: 'user' };
/** The same two for work that runs already: Codex takes them with the next words. */
const FROM_NOW = {
  auto: { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', sandboxPolicy: { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } },
  default: { approvalPolicy: 'on-request', approvalsReviewer: 'user', sandboxPolicy: { type: 'readOnly', networkAccess: false } },
};
/** One question that nobody sits beside: it only reads, what would need a yes is refused, and nothing of it is kept. */
const READS = { sandbox: 'read-only', approvalPolicy: 'never', ephemeral: true };

/** Codex for one question with an answer in a fixed form. */
export function codexOnce(find: () => Program): OneShot {
  return ({ prompt, options }) => codex(find)({
    prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: prompt }, parent_tool_use_id: null }; })(),
    options: { ...options, persistSession: false },
  });
}

class Run {
  private readonly out: (SDKMessage | Error | null)[] = [];
  private wake: (() => void) | null = null;
  private server: Server | null = null;
  private thread = '';
  private turn = '';
  /** The turn that ended last. */
  private last = '';
  private rest: () => void = () => undefined;
  private limits: Limits | undefined;
  private readonly shown = new Set<string>();
  private readonly changes = new Map<string, Json>();
  private readonly asking = new Map<string, AbortController>();
  private said = 0;
  /** What the person changed meanwhile, for the next turn. */
  next: Json = {};
  /** What it said last. */
  private words = '';

  constructor(private readonly find: () => Program, private readonly guarded: (project: string) => boolean, private readonly prompt: AsyncIterable<SDKUserMessage>, private readonly options: Options) {}

  private give(m: unknown) { this.out.push(m as SDKMessage | Error | null); this.wake?.(); }
  private base() { return { uuid: `codex-${++this.said}`, session_id: this.thread, parent_tool_use_id: null }; }
  private agent(content: unknown[], extra: Json = {}) { this.give({ type: 'assistant', ...this.base(), message: { role: 'assistant', content }, ...extra }); }

  async *messages(): AsyncGenerator<SDKMessage> {
    void this.play().catch((e: unknown) => this.give(e instanceof Error ? e : Error(String(e))));
    try {
      for (;;) {
        while (this.out.length) {
          const m = this.out.shift()!;
          if (m === null) return;
          if (m instanceof Error) throw m;
          yield m;
        }
        await new Promise<void>((r) => { this.wake = r; });
      }
    } finally {
      this.server?.close();
    }
  }

  /** Messages that wait here, and those that were taken back. */
  private readonly waits = new Set<string>();
  private readonly dropped = new Set<string>();
  /** Takes a message back that Codex didn't get yet. */
  back(id: string): boolean { if (!this.waits.delete(id)) return false; this.dropped.add(id); return true; }
  /** What waits, noted as soon as it comes, also while an earlier one is still on its way. */
  private noted(): AsyncGenerator<SDKUserMessage> {
    const all: SDKUserMessage[] = [];
    let more = () => undefined as void, done = false;
    void (async () => { for await (const m of this.prompt) { if (m.uuid) this.waits.add(m.uuid); all.push(m); more(); } })().catch(() => undefined).finally(() => { done = true; more(); });
    const { dropped } = this;
    return (async function* () {
      for (;;) {
        const m = all.shift();
        if (m) { if (m.uuid && dropped.delete(m.uuid)) continue; yield m; } else if (done) return; else await new Promise<void>((r) => { more = r; });
      }
    })();
  }
  /** Stopped while a turn was being started: it ends as soon as Codex says which one it is. */
  private halted = false;
  private starting = false;

  async interrupt() {
    if (this.starting) this.halted = true;
    if (this.turn) await this.server?.ask('turn/interrupt', { threadId: this.thread, turnId: this.turn });
    return undefined;
  }

  async models(): Promise<ModelInfo[]> {
    return offered(await this.server?.ask<ModelList>('model/list', {}));
  }

  /** The model it takes itself. Codex keeps the last one a thread was given, so going back to its own needs the name. */
  async own(): Promise<string | undefined> {
    const [set, all] = await Promise.all([
      this.server?.ask<{ config?: { model?: string | null } }>('config/read', { cwd: this.options.cwd ?? null, excludeOrigins: true }).catch(() => undefined),
      this.server?.ask<{ data?: { model: string; isDefault?: boolean }[] }>('model/list', {}).catch(() => undefined),
    ]);
    return set?.config?.model ?? all?.data?.find((m) => m.isDefault)?.model;
  }
  async ownEffort(): Promise<string | undefined> { return (await this.server?.ask<{ config?: { model_reasoning_effort?: string | null } }>('config/read', { cwd: this.options.cwd ?? null, excludeOrigins: true }).catch(() => undefined))?.config?.model_reasoning_effort ?? undefined; }

  private async play() {
    const { cwd, resume, abortController } = this.options;
    // from the start, so what waits can be taken back while Codex still starts
    const prompt = this.noted();
    const server = new Server(this.find(), this.options.env as NodeJS.ProcessEnv | undefined, cwd);
    this.server = server;
    abortController?.signal.addEventListener('abort', () => { server.close(); this.give(null); });
    server.onSay = (method, params, id) => { void this.hear(method, params, id).catch((e: Error) => this.give(e)); };
    server.onGone = (why) => this.give(Error(why || 'Codex closed by itself.'));
    await server.hello();
    const account = await server.ask<{ account: { type?: string } | null; requiresOpenaiAuth?: boolean }>('account/read', {});
    // Both are asked before the first word goes out, so nothing is said to a Codex that can't or shouldn't start.
    const blocked = !account.account && account.requiresOpenaiAuth ? 'authentication_failed' : cwd !== undefined && this.guarded(cwd) && !(await this.stops(cwd)) ? 'hooks' : null;
    if (blocked) {
      for await (const _ of prompt) { this.agent([{ type: 'text', text: '' }], { error: blocked, unheard: true }); this.give(this.result({ is_error: true })); }
      server.close();
      this.give(null);
      return;
    }
    const wants = this.options.model ?? (resume ? await this.own() : undefined);
    const tools = forCodex(this.options.mcpServers);
    // Codex takes these words instead of the ones in the person's own settings, so theirs go first
    const more = typeof this.options.systemPrompt === 'object' && 'append' in this.options.systemPrompt ? this.options.systemPrompt.append : undefined;
    const theirs = more ? (await server.ask<{ config?: { developer_instructions?: string | null } }>('config/read', { cwd: cwd ?? null, excludeOrigins: true }).catch(() => undefined))?.config?.developer_instructions : undefined;
    const { thread, model } = await server.ask<{ thread: { id: string }; model: string }>(resume ? 'thread/resume' : 'thread/start', { cwd, ...(this.options.persistSession === false ? READS : this.options.permissionMode === 'auto' ? FREE : ASKS), ...(wants ? { model: wants } : {}), ...(Object.keys(tools).length ? { config: tools } : {}), ...(more ? { developerInstructions: [theirs, more].filter(Boolean).join('\n\n') } : {}), ...(resume ? { threadId: resume, excludeTurns: true } : {}) });
    this.thread = thread.id; if (this.options.effort) this.next.effort = this.options.effort;
    this.give({ type: 'system', subtype: 'init', uuid: `codex-${++this.said}`, session_id: thread.id, model, apiKeySource: account.account?.type === 'chatgpt' ? 'oauth' : account.account ? 'user' : 'none' });
    for await (const m of prompt) await this.send(toCodex(typeof m.message.content === 'string' ? m.message.content : words(m.message.content)), m);
    // no more words are coming, but what it is doing now may still finish
    if (this.turn) await new Promise<void>((done) => { this.rest = done; });
    server.close();
    this.give(null);
  }

  /** Whether every stop point of the project is approved, and none is missing: one hears the person's yes, the other holds a command until then. What an older Cairvio left beside today's doesn't count: its script is gone. */
  private async stops(cwd: string): Promise<boolean> {
    const { data } = await this.server!.ask<{ data: { hooks: { eventName?: string; matcher?: string | null; source: string; command?: string; enabled: boolean; trustStatus: string }[] }[] }>('hooks/list', { cwds: [cwd] });
    const all = data.flatMap((d) => d.hooks).filter((h) => STOPS.test(h.command ?? ''));
    const today = all.filter((h) => /\bcairvio stop-points\b/.test(h.command ?? ''));
    const own = today.length ? today : all;
    const at = (event: string) => own.filter((h) => h.eventName === event);
    const both = at('userPromptSubmit').length > 0 && at('preToolUse').some((h) => holds(h.matcher));
    return both && own.every((h) => h.enabled && (h.trustStatus === 'trusted' || h.trustStatus === 'managed'));
  }

  private result(extra: Json) { return { type: 'result', subtype: 'success', is_error: false, uuid: `codex-${++this.said}`, session_id: this.thread, ...extra }; }

  /**
   * The skill a message starts with, by its file: Codex leaves out a name that stands in several places. Cairvio's
   * own pointer comes first, because an older Cairvio can have left a copy in the project that points at files that are gone.
   */
  private async skill(text: string) {
    const name = /^\$([\w-]+)/.exec(text)?.[1];
    if (!name || !this.options.cwd) return [];
    const { data } = await this.server!.ask<{ data?: { skills: { name: string; path: string; scope: string; enabled: boolean }[] }[] }>('skills/list', { cwds: [this.options.cwd] }).catch(() => ({ data: [] }));
    const found = (data ?? []).flatMap((d) => d.skills).filter((s) => s.name === name && s.enabled);
    const texts = await Promise.all(found.map((s) => readFile(s.path, 'utf8').catch(() => '')));
    const own = found.find((_, i) => texts[i]!.includes(`cairvio skill show ${name}`)) ?? found.find((s) => s.scope === 'repo') ?? found[0];
    return own ? [{ type: 'skill', name, path: own.path }] : [];
  }

  /** It has these words now: said the way Claude Code says that. */
  private read(said: SDKUserMessage) { if (said.uuid) this.give({ ...said, ...this.base(), uuid: said.uuid, isReplay: true }); }

  private async send(text: string, said: SDKUserMessage) {
    const input = [{ type: 'text', text, text_elements: [] }, ...await this.skill(text)];
    if (said.uuid) { if (this.dropped.delete(said.uuid)) return; this.waits.delete(said.uuid); }
    if (this.turn) {
      // words typed while it works join the turn that runs; when that just ended, they start the next one
      const joined = await this.server!.ask('turn/steer', { threadId: this.thread, input, expectedTurnId: this.turn }).then(() => true, () => false);
      if (joined) { this.read(said); return; }
    }
    this.starting = true;
    const { turn } = await this.server!.ask<{ turn: Turn }>('turn/start', { threadId: this.thread, input, ...this.next, ...(this.options.outputFormat ? { outputSchema: this.options.outputFormat.schema } : {}) }).finally(() => { this.starting = false; });
    this.read(said);
    // a short turn can be over before this answer is read
    if (this.last !== turn.id) this.turn = turn.id;
    if (this.halted) { this.halted = false; await this.interrupt().catch(() => undefined); }
  }

  private async hear(method: string, p: Json, id?: number | string) {
    if (id !== undefined) { await this.asked(method, p, id); return; }
    if (p.threadId !== undefined && p.threadId !== this.thread) return; // a helper's own thread
    switch (method) {
      case 'turn/started': this.turn = (p.turn as Turn).id; return;
      case 'item/agentMessage/delta': this.give({ type: 'stream_event', ...this.base(), event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: p.delta } } }); return;
      case 'item/started': this.began(p.item as Item); return;
      case 'item/completed': await this.ended(p.item as Item); return;
      // its own reviewer said no, or gave no answer in time: the same message as Claude Code's own check gives
      case 'item/autoApprovalReview/completed': {
        const r = p.review as { status?: string; rationale?: string | null } | undefined;
        if (r?.status === 'denied' || r?.status === 'timedOut') this.give({ type: 'system', subtype: 'permission_denied', uuid: `codex-${++this.said}`, session_id: this.thread, tool_name: '', tool_use_id: str(p.targetItemId), message: '', ...(r.rationale ? { decision_reason: r.rationale } : {}) });
        return;
      }
      case 'account/rateLimits/updated': this.limits = { ...this.limits, ...Object.fromEntries(Object.entries(p.rateLimits as Json).filter(([, v]) => v !== null)) }; return;
      // how much the talk holds now, so Cairvio can go on with a fresh one in time
      case 'thread/tokenUsage/updated': { const last = (p.tokenUsage as { last?: { totalTokens?: number } } | undefined)?.last; if (last?.totalTokens) this.give({ type: 'system', subtype: 'holds', tokens: last.totalTokens, uuid: `codex-${++this.said}`, session_id: this.thread }); return; }
      case 'serverRequest/resolved': this.asking.get(String(p.requestId))?.abort(); return;
      case 'turn/completed': await this.over(p.turn as Turn); return;
      default:
    }
  }

  private began(item: Item) {
    if (item.type === 'fileChange') this.changes.set(item.id, item);
    for (const c of callsOf(item)) {
      if (this.shown.has(c.id)) continue;
      this.shown.add(c.id);
      this.agent([{ type: 'tool_use', id: c.id, name: c.name, input: c.input }]);
    }
  }

  private async ended(item: Item) {
    if ((item.type === 'agentMessage' || item.type === 'plan') && str(item.text)) { this.words = str(item.text); this.agent([{ type: 'text', text: item.text }]); return; }
    this.began(item);
    for (const c of callsOf(item)) this.give({ type: 'user', ...this.base(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: c.id, content: await resultOf(c), is_error: c.failed }] } });
    this.changes.delete(item.id);
  }

  private async over(turn: Turn) {
    this.turn = '';
    this.last = turn.id;
    const end = (extra: Json) => { this.give(this.result(extra)); this.rest(); };
    if (turn.status !== 'failed') { end(this.options.outputFormat ? { structured_output: formed(this.words) } : {}); return; }
    const why = turn.error?.message ?? '';
    const kind = troubleOf(turn.error?.codexErrorInfo);
    if (kind === 'rate_limit') {
      const known = await this.server!.ask<{ rateLimits?: Limits }>('account/rateLimits/read').then((r) => r.rateLimits, () => this.limits);
      const resetsAt = opensAt(known) ?? opensAt(this.limits);
      this.give({ type: 'rate_limit_event', uuid: `codex-${++this.said}`, session_id: this.thread, rate_limit_info: { status: 'rejected', ...(resetsAt ? { resetsAt } : {}) } });
    }
    if (kind === 'rate_limit' || kind === 'authentication_failed') this.agent([{ type: 'text', text: why }], { error: kind });
    end({ is_error: true, subtype: 'error_during_execution', errors: [kind === 'offline' ? `Unable to connect: ${why}` : why] });
  }

  /** Codex asks something. Only the person answers; what this window can't show is refused, never waved through. */
  private async asked(method: string, p: Json, id: number | string) {
    const server = this.server!;
    const may = async (tool: string, input: Json, always: boolean): Promise<PermissionResult> => {
      const stop = new AbortController();
      this.asking.set(String(id), stop);
      try {
        return await this.options.canUseTool?.(tool, input, { signal: stop.signal, toolUseID: str(p.itemId), requestId: String(id), ...(always ? { suggestions: [{ type: 'setMode', mode: 'default', destination: 'session' }] } : {}) } as never) ?? { behavior: 'deny', message: '' };
      } finally {
        this.asking.delete(String(id));
      }
    };
    const decision = (r: PermissionResult) => (r.behavior !== 'allow' ? 'decline' : r.updatedPermissions?.length ? 'acceptForSession' : 'accept');
    switch (method) {
      case 'item/commandExecution/requestApproval': {
        const command = unwrapped(str(p.command)) || str(p.reason) || 'Reach the network';
        server.answer(id, { decision: decision(await may('Bash', { command, ...(p.reason ? { why: p.reason } : {}) }, true)) });
        return;
      }
      case 'item/fileChange/requestApproval': {
        const files = ((this.changes.get(str(p.itemId))?.changes as { path: string; diff: string; kind?: { move_path?: string | null } }[] | undefined) ?? []);
        // a file can move along with its change, and where it lands needs the yes too
        server.answer(id, { decision: decision(await may('Edit', { file_path: files.flatMap((f) => [f.path, ...(f.kind?.move_path ? [f.kind.move_path] : [])]).join('\n') || str(p.grantRoot), diff: files.map((f) => f.diff).join('\n') }, true)) });
        return;
      }
      case 'item/tool/requestUserInput': {
        const questions = (p.questions as { id: string; question: string; options?: { label: string; description?: string }[] | null }[]) ?? [];
        const r = await may('AskUserQuestion', { questions: questions.map((q) => ({ question: q.question, options: q.options ?? [] })) }, false);
        const answers = r.behavior === 'allow' ? ((r.updatedInput?.answers as Record<string, string> | undefined) ?? {}) : {};
        server.answer(id, { answers: Object.fromEntries(questions.map((q) => [q.id, { answers: answers[q.question] ? [answers[q.question]] : [] }])) });
        return;
      }
      case 'mcpServer/elicitation/request': {
        // Codex asks this way whether a tool of a plugin may be used. A form with more than one tick box can't be shown in this window
        const content = yesTo(p.mode, p.requestedSchema);
        const yes = p.mode === 'form' && content && (await may(`mcp__${str(p.serverName)}`, asksFor(str(p.message), p.requestedSchema), false)).behavior === 'allow';
        server.answer(id, { action: yes ? 'accept' : 'decline', content: yes ? content : null, _meta: null });
        return;
      }
      default: server.refuse(id);
    }
  }
}

/** Codex as it is on this computer, or null. On Windows npm puts a script in the path, and node starts what is behind it. */
export function findCodex(env: NodeJS.ProcessEnv = process.env, windows = process.platform === 'win32'): Program | null {
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  for (const dir of path.split(windows ? ';' : ':').filter(Boolean)) {
    const own = join(dir, windows ? 'codex.exe' : 'codex');
    if (existsSync(own)) return { command: own, args: [] };
    const script = join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (windows && existsSync(join(dir, 'codex.cmd')) && existsSync(script)) return { command: 'node', args: [script] };
  }
  return null;
}

/** A question to Codex outside a session: its saved conversations, and signing in. */
async function once<T>(program: Program, env: NodeJS.ProcessEnv, run: (s: Server) => Promise<T>): Promise<T> {
  const server = new Server(program, env);
  try {
    await server.hello();
    return await run(server);
  } finally {
    server.close();
  }
}

export const codexHistory = (find: () => Program, env: NodeJS.ProcessEnv) => async (id: string) =>
  once(find(), env, async (s) => linesOf((await s.ask<{ thread: { turns: Turn[] } }>('thread/read', { threadId: id, includeTurns: true })).thread.turns));

type ModelList = { data: { model: string; displayName: string; description: string; hidden: boolean; supportedReasoningEfforts?: { reasoningEffort: string }[] }[] };
const offered = (r?: ModelList): ModelInfo[] => (r?.data ?? []).filter((m) => !m.hidden).map((m) => { const levels = (m.supportedReasoningEfforts ?? []).map((e) => e.reasoningEffort).filter(isEffort); return { value: m.model, displayName: m.displayName, description: m.description, ...(levels.length ? { supportedEffortLevels: levels } : {}) }; });
/** The models it offers, also before its first session. */
export const codexModels = (find: () => Program, env: NodeJS.ProcessEnv): Promise<Model[]> =>
  once(find(), env, async (s) => offered(await s.ask<ModelList>('model/list', {})).map((m) => ({ value: m.value, name: m.displayName, about: m.description, ...(m.supportedEffortLevels?.length ? { efforts: m.supportedEffortLevels } : {}) })));

/** When the plan opens again, if it is used up now. */
export const codexFull = (find: () => Program, env: NodeJS.ProcessEnv): Promise<number | null> =>
  once(find(), env, async (s) => { const at = opensAt((await s.ask<{ rateLimits?: Limits }>('account/rateLimits/read')).rateLimits); return at ? at * 1000 : null; });

/** Signing in happens on OpenAI's own page, in the browser. True once Codex says it worked. */
export const codexSignIn = (find: () => Program, env: NodeJS.ProcessEnv, browse: (url: string) => void) => () =>
  once(find(), env, (s) => new Promise<boolean>((done) => {
    s.onGone = () => done(false);
    s.onSay = (method, p) => { if (method === 'account/login/completed') done(p.success === true); };
    void s.ask<{ authUrl?: string }>('account/login/start', { type: 'chatgpt' }).then(({ authUrl }) => { if (authUrl?.startsWith('https://')) browse(authUrl); else done(false); }, () => done(false));
  })).catch(() => false);
