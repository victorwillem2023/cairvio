import { resolve } from 'node:path';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { isEffort } from '../shared/agents'; import type { Effort } from '../shared/types';
import { appTool } from '../shared/using';
import type { ModelInfo, Options, PermissionResult, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Program } from './codex';
import { Heard } from './heard';
import type { OneShot } from './reader';
import type { AgentQuery } from './session';
import type { Line } from './timeline';

/**
 * An agent that speaks the Agent Client Protocol (agentclientprotocol.com), the language editors use for it. It says what the
 * agent does in the same messages Claude Code sends, so a session doesn't know which one is at work.
 */
type Json = Record<string, unknown>;

/** `ask`: the person says yes to each step. `auto`: the agent's own rules. `read`: nobody sits beside it, and it may only read. */
export type Mode = 'ask' | 'auto' | 'read';
/** What makes an agent keep to a mode. The person's own settings stay as they are. */
export interface Permits {
  env: Record<string, string>;
  set: (mode: Mode) => void;
  /** Whether the agent really took it up. When it didn't, no work starts. */
  ready: () => Promise<boolean>;
  close: () => void;
}
export interface AcpAgent {
  find: () => Program;
  args: string[];
  name: string;
  blocked?: (cwd: string) => Promise<'hooks' | 'authentication_failed' | null>;
  env?: (own: NodeJS.ProcessEnv) => NodeJS.ProcessEnv;
  /** `hint`: what the agent should know in this session, for one that takes it beside the person's words. */
  permits?: (mode: Mode, own: NodeJS.ProcessEnv, hint?: string) => Permits;
  /** The names of the agent's own modes, for one that has them. */
  modes?: Partial<Record<Mode, string>>;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const list = (v: unknown) => (Array.isArray(v) ? (v as Json[]) : []);
const obj = (v: unknown) => ((typeof v === 'object' && v !== null && !Array.isArray(v) ? v : {}) as Json);

class Refused extends Error { constructor(message: string, readonly code?: number) { super(message); } }

/** One running agent: requests out, and what it says or asks on its own. */
class Wire {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<number, { done: (v: never) => void; fail: (e: Error) => void }>();
  private n = 0;
  private stderr = '';
  onSay: (method: string, params: Json, id?: number | string) => void = () => undefined;
  onGone: (why: string) => void = () => undefined;

  constructor(program: Program, args: string[], env: NodeJS.ProcessEnv, cwd: string | undefined) {
    this.child = spawn(program.command, [...program.args, ...args], { windowsHide: true, env, ...(cwd ? { cwd } : {}) });
    this.child.stderr.on('data', (d: Buffer) => { this.stderr = (this.stderr + d.toString()).slice(-2000); });
    this.child.stdin.on('error', () => undefined);
    const gone = (why: string) => {
      for (const w of this.waiting.values()) w.fail(Error(why));
      this.waiting.clear();
      this.onGone(why);
    };
    this.child.on('error', (e) => gone(e.message));
    this.child.on('close', () => gone(this.stderr.trim()));
    // only a newline ends a message: readline would also stop at the other line ends that may stand inside one
    const text = new StringDecoder('utf8');
    let rest = '';
    this.child.stdout.on('data', (d: Buffer) => {
      const lines = (rest + text.write(d)).split('\n');
      rest = lines.pop()!;
      for (const line of lines) this.line(line);
    });
  }

  private line(line: string) {
    let m: { id?: number | string; method?: string; params?: Json; result?: unknown; error?: { code?: number; message?: string; data?: unknown } };
    try { m = JSON.parse(line) as typeof m; } catch { return; }
    if (typeof m !== 'object' || m === null) return;
    if (m.method) { this.onSay(m.method, m.params ?? {}, m.id); return; }
    const w = this.waiting.get(m.id as number);
    this.waiting.delete(m.id as number);
    const more = str(obj(m.error?.data).details) || str(obj(m.error?.data).message);
    if (m.error) w?.fail(new Refused([m.error.message ?? 'The agent refused', more].filter(Boolean).join(': '), m.error.code)); else w?.done((m.result ?? {}) as never);
  }

  private write(m: Json) { this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`); }
  ask<T = Json>(method: string, params: Json = {}): Promise<T> {
    const id = ++this.n;
    return new Promise<T>((done, fail) => { this.waiting.set(id, { done, fail }); this.write({ id, method, params }); });
  }
  tell(method: string, params: Json) { this.write({ method, params }); }
  answer(id: number | string, result: Json) { this.write({ id, result }); }
  refuse(id: number | string) { this.write({ id, error: { code: -32601, message: 'This window cannot do that.' } }); }
  hello() {
    return this.ask('initialize', { protocolVersion: 1, clientInfo: { name: 'cairvio_window', title: 'Cairvio', version: '0.1.0' }, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } } });
  }
  /** It gets a moment to close what it started itself. */
  close() { this.child.stdin.end(); setTimeout(() => this.child.kill(), 1500).unref(); }
}

/** The tools of the person's plugins, in the words of this protocol. One over the internet only for an agent that says it can. */
export const serversOf = (servers: Options['mcpServers'], can: Json): Json[] => Object.entries(servers ?? {}).flatMap(([name, s]): Json[] => {
  const pairs = (o: Record<string, string> | undefined) => Object.entries(o ?? {}).map(([key, value]) => ({ name: key, value }));
  if ('command' in s) return [{ name, command: s.command, args: s.args ?? [], env: pairs(s.env) }];
  return (s.type === 'http' || s.type === 'sse') && can[s.type] === true ? [{ type: s.type, name, url: s.url, headers: pairs(s.headers) }] : [];
});

/** What a step is so far. The agent tells it in pieces. */
interface Call { id: string; name: string; kind: string; title: string; status: string; input: Json; content: Json[]; at: string; out: string; parent: string | null; shown: number }

const textOf = (content: Json[]) => content.filter((c) => c.type === 'content').map((c) => str(obj(c.content).text)).filter(Boolean).join('\n');

/** A step as calls of tools, the way a timeline reads them. */
export function toolsOf(c: Pick<Call, 'name' | 'kind' | 'title' | 'input' | 'content' | 'at'>): { name: string; input: Json }[] {
  const { input: i } = c;
  // the agent's own place for it is the whole path; what the model wrote can be a part of it
  const path = c.at || str(i.path) || str(i.filePath) || str(i.file_path);
  switch (c.kind) {
    case 'execute': return [{ name: 'Bash', input: { command: str(i.command) || c.title, ...(str(i.description) ? { description: i.description } : {}) } }];
    case 'read': return [{ name: 'Read', input: { file_path: path } }];
    case 'search': return [{ name: 'Grep', input: { pattern: str(i.pattern) || str(i.query) || c.title } }];
    case 'fetch': return [str(i.query) ? { name: 'WebSearch', input: { query: i.query } } : { name: 'WebFetch', input: { url: str(i.url) || c.title } }];
    case 'edit': case 'delete': case 'move': {
      const diffs = c.content.filter((d) => d.type === 'diff');
      if (diffs.length) return diffs.map((d) => ({ name: d.oldText ? 'Edit' : 'Write', input: { file_path: str(d.path) || path, ...(d.oldText ? { old_string: d.oldText } : {}), new_string: str(d.newText) } }));
      const before = str(i.oldString) || str(i.old_string);
      const after = str(i.newString) || str(i.new_string) || str(i.content);
      return [{ name: before || c.kind !== 'edit' ? 'Edit' : 'Write', input: { file_path: path || c.title, ...(before ? { old_string: before } : {}), ...(after ? { new_string: after } : {}) } }];
    }
    default:
      if (/^(?:task|subagent)$/.test(c.name)) return [{ name: 'Task', input: { description: str(i.description) || 'A helper' } }];
      if (c.name === 'skill') return [{ name: 'Skill', input: { skill: str(i.id) || str(i.name) || c.title } }];
      return [{ name: c.name || c.title || 'tool', input: i }];
  }
}

/** Questions to the person show as the question itself, and not as a step. */
const isQuestion = (c: Call) => c.name === 'question';
/** A step starts bare, and its command or file comes a moment later. */
const isBare = (c: Call) => c.status === 'pending' && !c.content.length && !['command', 'path', 'filePath', 'file_path', 'pattern', 'query', 'url'].some((k) => str(c.input[k]));

/** What went wrong, as the kinds a session knows what to do with. */
export function troubleIn(why: string, code?: number): 'rate_limit' | 'authentication_failed' | 'offline' | null {
  if (code === -32000 || /\b401\b|unauthori[sz]ed|invalid (?:x-)?api.?key|authentication|not signed in|sign in/i.test(why)) return 'authentication_failed';
  if (/\b429\b|rate.?limit|quota|usage limit|too many requests/i.test(why)) return 'rate_limit';
  return /ECONN|ENOTFOUND|ETIMEDOUT|ENETUNREACH|EAI_AGAIN|ERR_PROXY|fetch failed|unable to connect|provider\.transport/i.test(why) ? 'offline' : null;
}

/** So many tries in a row and the model still doesn't answer: the person hears it, instead of watching it try for ever. */
const TRIES = 4;
/** Work after the turn, such as a helper that came back, is over when it has been quiet this long. */
const QUIET_MS = 3000;

const messages = (content: unknown) => (typeof content === 'string' ? content : list(content).filter((c) => c.type === 'text').map((c) => str(c.text)).join('\n'));

/** The JSON in an answer, also when the model put a fence or a sentence around it. */
export function formed(text: string): unknown {
  for (const t of [text, /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? '', text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)]) {
    try { const v: unknown = JSON.parse(t); if (typeof v === 'object' && v !== null) return v; } catch { /* the next way to read it */ }
  }
  return null;
}

export function acp(agent: AcpAgent): AgentQuery {
  return ({ prompt, options }) => {
    const run = new Run(agent, prompt, options ?? {});
    return Object.assign(run.messages(), {
      interrupt: () => run.interrupt(),
      setPermissionMode: async (mode: string) => { await run.mode(mode === 'auto' ? 'auto' : 'ask'); return undefined; },
      setModel: (model?: string) => run.model(model), setEffort: (level?: Effort) => run.effort(level),
      supportedModels: async () => run.models(),
    });
  };
}

/** One question with an answer in a fixed form. */
export function acpOnce(agent: AcpAgent): OneShot {
  return ({ prompt, options }) => acp(agent)({
    prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: prompt }, parent_tool_use_id: null }; })(),
    options: { ...options, persistSession: false },
  });
}

class Run {
  private readonly out: (SDKMessage | Error | null)[] = [];
  private wake: (() => void) | null = null;
  private wire: Wire | null = null;
  private permits: Permits | undefined;
  private id = '';
  private can: Json = {};
  private steers = false;
  private settings: Json[] = [];
  private older: Json | undefined;
  private first = ''; private firstEffort = '';
  private ready = false;
  private early: { name: string | undefined } | undefined; private earlyEffort: { level: Effort | undefined } | undefined;
  private readonly calls = new Map<string, Call>();
  /** Which step sent each helper, and the steps whose helper hasn't said anything yet. */
  private readonly helpers = new Map<string, string>();
  private readonly sent: string[] = [];
  private readonly asking = new Set<AbortController>();
  /** Steps the person said yes to for the rest of this session. */
  private readonly always = new Set<string>();
  private busy = false;
  private text = '';
  private textOf = '';
  private words = '';
  private failed = '';
  private stopped = false;
  private after: ReturnType<typeof setTimeout> | null = null;
  private said = 0;
  private now: Mode;
  private readonly person: Heard;

  constructor(private readonly of: AcpAgent, prompt: AsyncIterable<SDKUserMessage>, private readonly options: Options) {
    this.person = new Heard(prompt);
    this.now = options.persistSession === false ? 'read' : options.permissionMode === 'auto' ? 'auto' : 'ask';
  }

  private give(m: unknown) { this.out.push(m as SDKMessage | Error | null); this.wake?.(); }
  private base(parent: string | null = null) { return { uuid: `acp-${++this.said}`, session_id: this.id, parent_tool_use_id: parent }; }
  private agent(content: unknown[], extra: Json = {}, parent: string | null = null) { this.give({ type: 'assistant', ...this.base(parent), message: { role: 'assistant', content }, ...extra }); }
  private result(extra: Json) { return { type: 'result', subtype: 'success', is_error: false, uuid: `acp-${++this.said}`, session_id: this.id, ...extra }; }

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
      this.end();
    }
  }

  private end() {
    if (this.after) clearTimeout(this.after);
    for (const a of this.asking) a.abort();
    this.wire?.close();
    this.permits?.close();
  }

  async interrupt() {
    this.stopped = true;
    this.person.stop();
    // whatever still waits for a yes gets a no first
    for (const a of this.asking) a.abort();
    if (this.id) this.wire?.tell('session/cancel', { sessionId: this.id });
    return undefined;
  }

  async mode(to: Mode) {
    if (this.now === 'read') return;
    this.now = to;
    this.permits?.set(to);
    const own = this.of.modes?.[to];
    if (own && this.id) await this.wire?.ask('session/set_mode', { sessionId: this.id, modeId: own });
  }

  /** Never put with the person's words: the stop points read those for a yes, and a hint holds names and lines of others. */
  private get hint() { const { systemPrompt: s } = this.options; return s && typeof s === 'object' && 'append' in s ? s.append : undefined; }
  private get choice() { return this.settings.find((o) => o.category === 'model' || o.id === 'model'); }
  private get thought() { return this.settings.find((o) => o.category === 'thought_level' || o.id === 'thought_level'); }
  private get current() { return str(this.choice?.currentValue) || str(this.older?.currentModelId); }

  models(): ModelInfo[] {
    const levels = list(this.thought?.options).map((o) => str(o.value)).filter(isEffort);
    const all = this.choice ? list(this.choice.options).flatMap((o) => (Array.isArray(o.options) ? list(o.options) : [o])) : list(this.older?.availableModels).map((m) => ({ ...m, value: m.modelId }) as Json);
    return all.filter((m) => str(m.value)).map((m) => ({ value: str(m.value), displayName: str(m.name) || str(m.value), description: str(m.description), ...(levels.length ? { supportedEffortLevels: levels } : {}) }));
  }

  private async setOption(opt: Json | undefined, value: string) { if (!opt || !this.id) return; const r = await this.wire!.ask('session/set_config_option', { sessionId: this.id, configId: str(opt.id), value }); if (Array.isArray(r.configOptions)) this.settings = list(r.configOptions); }
  /** Without a name it goes back to the one it started with. */
  async model(name?: string) { if (!this.ready) { this.early = { name }; return; } const to = name ?? this.first; if (!to || !this.id || to === this.current) return; if (this.choice) await this.setOption(this.choice, to); else { await this.wire!.ask('session/set_model', { sessionId: this.id, modelId: to }); this.older = { ...this.older, currentModelId: to }; } }
  async effort(level?: Effort) { if (!this.ready) { this.earlyEffort = { level }; return; } const to = level ?? this.firstEffort; if (to && this.thought && to !== str(this.thought.currentValue)) await this.setOption(this.thought, to); }
  private async applyStart() {
    this.first = this.current; this.firstEffort = str(this.thought?.currentValue); this.ready = true;
    const model = this.early ? this.early.name : this.options.model, level = this.earlyEffort ? this.earlyEffort.level : this.options.effort;
    if (model && (this.now !== 'read' || this.models().some((m) => m.value === model))) await this.model(model);
    if (level && this.now !== 'read') await this.effort(level);
  }

  private async play() {
    const { cwd = process.cwd(), resume, abortController } = this.options;
    // from the start, so a Stop while the agent still starts reaches the words that wait
    const sent = this.person.all();
    const own = { ...((this.options.env ?? process.env) as NodeJS.ProcessEnv) };
    const env = this.of.env?.(own) ?? own;
    this.permits = this.of.permits?.(this.now, env, this.hint);
    const wire = new Wire(this.of.find(), this.of.args, { ...env, ...this.permits?.env }, cwd);
    this.wire = wire;
    const stop = () => { this.end(); this.give(null); };
    if (abortController?.signal.aborted) { stop(); return; }
    abortController?.signal.addEventListener('abort', stop);
    wire.onSay = (method, params, id) => { void this.hear(method, params, id).catch((e: Error) => this.give(e)); };
    wire.onGone = (why) => this.give(Error(why || `${this.of.name} closed by itself.`));

    let blocked = await this.of.blocked?.(cwd) ?? null;
    if (!blocked) {
      const hello = await wire.hello();
      this.can = obj(hello.agentCapabilities);
      this.steers = obj(obj(hello._meta).steering).supported === true;
      try { await this.open(cwd, resume); } catch (e) {
        if (!(e instanceof Refused) || troubleIn(e.message, e.code) !== 'authentication_failed') throw e;
        blocked = 'authentication_failed';
      }
    }
    // before the first word goes out, so nothing is said to an agent that can't or shouldn't start
    if (blocked) {
      for await (const _ of sent) { this.agent([{ type: 'text', text: '' }], { error: blocked, unheard: true }); this.give(this.result({ is_error: true })); }
      stop();
      return;
    }
    if (this.permits && !(await this.permits.ready())) throw Error(`${this.of.name} didn’t take up Cairvio’s rules for asking, so nothing was started.`);
    const ownMode = this.of.modes?.[this.now];
    if (ownMode) await wire.ask('session/set_mode', { sessionId: this.id, modeId: ownMode });
    await this.applyStart();
    this.give({ type: 'system', subtype: 'init', uuid: `acp-${++this.said}`, session_id: this.id, model: this.current, apiKeySource: 'none' });

    const turns: Promise<void>[] = [];
    for await (const { message: m, off } of sent) {
      if (off() && !this.busy) { this.give(this.result({})); continue; }
      const text = messages(m.message.content);
      if (this.busy && this.steers && !off()) {
        // words typed while it works join the turn that runs; when that just ended, they start the next one
        const joined = await wire.ask('_session/steering', { sessionId: this.id, prompt: [{ type: 'text', text }] }).then((r) => r.outcome === 'injected', () => false);
        if (joined) continue;
      }
      const before = turns.at(-1);
      turns.push((async () => { await before; if (off()) this.give(this.result({})); else await this.turn(text); })());
      // the first word of a turn has to be out before the next one can join it
      this.busy = true;
    }
    // no more words are coming, but what it is doing now may still finish
    await Promise.all(turns);
    if (this.now === 'read' && obj(this.can.sessionCapabilities).delete) await wire.ask('session/delete', { sessionId: this.id }).catch(() => undefined);
    stop();
  }

  private async open(cwd: string, resume: string | undefined) {
    const more = obj(this.can.sessionCapabilities);
    const where = { cwd, mcpServers: serversOf(this.options.mcpServers, obj(this.can.mcpCapabilities)), ...(more.additionalDirectories && this.options.additionalDirectories?.length ? { additionalDirectories: this.options.additionalDirectories } : {}) };
    if (resume) this.id = resume;
    // loading says everything again; that is only for an agent that can't pick up quietly, and not shown then
    this.replays = Boolean(resume && !more.resume);
    const r = await this.wire!.ask(!resume ? 'session/new' : more.resume ? 'session/resume' : 'session/load', { ...where, ...(resume ? { sessionId: resume } : {}) });
    this.replays = false;
    if (!resume) this.id = str(r.sessionId);
    if (Array.isArray(r.configOptions)) this.settings = list(r.configOptions);
    if (r.models) this.older = obj(r.models);
  }
  private replays = false;

  private async turn(text: string) {
    this.quiet();
    this.busy = true;
    this.stopped = false;
    this.failed = '';
    this.words = '';
    const { outputFormat } = this.options;
    const ask = outputFormat ? `${text}\n\nAnswer with one JSON object and nothing else around it. It has to fit this JSON schema:\n${JSON.stringify(outputFormat.schema)}` : text;
    let why = '';
    let code: number | undefined;
    let reason = '';
    try { reason = str((await this.wire!.ask('session/prompt', { sessionId: this.id, prompt: [{ type: 'text', text: ask }] })).stopReason); } catch (e) {
      why = (e as Error).message;
      code = e instanceof Refused ? e.code : undefined;
    }
    this.busy = false;
    this.flush();
    // a step that Stop cut off never says that it ended
    if (this.stopped) for (const [id, c] of this.calls) if (!/^(?:completed|failed)$/.test(c.status)) this.calls.delete(id);
    // the last try that failed says more than that the turn was cancelled after it
    why = this.failed || why;
    if (!why && reason === 'refusal') why = 'The model refused to go on.';
    if (!why && /^max_/.test(reason)) why = 'It reached the most it may do in one go.';
    if (!why || this.stopped) { this.give(this.result(outputFormat ? { structured_output: formed(this.words) } : {})); return; }
    const kind = troubleIn(why, code);
    if (kind === 'rate_limit') this.give({ type: 'rate_limit_event', uuid: `acp-${++this.said}`, session_id: this.id, rate_limit_info: { status: 'rejected' } });
    if (kind === 'rate_limit' || kind === 'authentication_failed') this.agent([{ type: 'text', text: why }], { error: kind });
    this.give(this.result({ is_error: true, subtype: 'error_during_execution', errors: [kind === 'offline' ? `Unable to connect: ${why}` : why] }));
  }

  private quiet() { if (this.after) clearTimeout(this.after); this.after = null; }
  /** Something happens while no turn runs: a helper came back, and the agent went on by itself. */
  private beyond() {
    if (this.busy) return;
    this.quiet();
    this.after = setTimeout(() => {
      this.after = null;
      if (this.busy || this.asking.size || [...this.calls.values()].some((c) => !/^(?:completed|failed)$/.test(c.status))) return;
      this.flush();
      this.give(this.result({}));
    }, QUIET_MS);
  }

  /** What it said comes letter by letter; here it is whole. */
  private flush() {
    const { text } = this;
    this.text = '';
    if (!text.trim()) return;
    this.words = text;
    this.agent([{ type: 'text', text }]);
  }

  private async hear(method: string, p: Json, id?: number | string) {
    if (id !== undefined) { await this.asked(method, p, id); return; }
    if (method !== 'session/update' || p.sessionId !== this.id || this.replays) return;
    const u = obj(p.update);
    const helper = str(obj(obj(u._meta)['opencode/child-session']).id);
    switch (u.sessionUpdate) {
      case 'agent_message_chunk': {
        if (helper) return;
        const text = str(obj(u.content).text);
        const from = str(u.messageId);
        if (from && from !== this.textOf) { this.flush(); this.textOf = from; }
        this.text += text;
        if (text) this.give({ type: 'stream_event', ...this.base(), event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });
        this.beyond();
        return;
      }
      case 'tool_call': case 'tool_call_update': this.step(u, helper); this.beyond(); return;
      case 'config_option_update': if (Array.isArray(u.configOptions)) this.settings = list(u.configOptions); return;
      case 'session_info_update': {
        const again = obj(obj(u._meta)['opencode/retry']);
        if (!this.busy || this.failed || Number(again.attempt) < TRIES) return;
        const e = obj(again.error);
        this.failed = [str(e.type), str(e.message)].filter(Boolean).join(': ');
        if (this.failed) this.wire!.tell('session/cancel', { sessionId: this.id });
        return;
      }
      default:
    }
  }

  private step(u: Json, helper = '', show = false): Call | null {
    const id = str(u.toolCallId);
    if (!id) return null;
    const was = this.calls.get(id) ?? { id, name: '', kind: '', title: '', status: 'pending', input: {}, content: [], at: '', out: '', parent: this.parentOf(helper), shown: 0 };
    const raw = obj(u.rawInput);
    const c: Call = {
      ...was,
      name: str(u.name) || was.name, kind: str(u.kind) || was.kind, title: str(u.title) || was.title, status: str(u.status) || was.status,
      input: Object.keys(raw).length ? raw : was.input, content: Array.isArray(u.content) ? list(u.content) : was.content, at: str(list(u.locations)[0]?.path) || was.at,
      out: str(obj(u.rawOutput).error) || (typeof u.rawOutput === 'string' ? u.rawOutput : was.out),
    };
    this.calls.set(id, c);
    const over = c.status === 'completed' || c.status === 'failed';
    if (isQuestion(c)) { if (over) this.calls.delete(id); return c; }
    if (!c.shown && (over || show || !isBare(c))) {
      this.flush();
      const all = toolsOf(c);
      c.shown = all.length;
      if (all[0]?.name === 'Task') this.sent.push(id);
      all.forEach((t, i) => this.agent([{ type: 'tool_use', id: i ? `${id}-${i}` : id, name: t.name, input: t.input }], {}, c.parent));
    }
    if (over && c.shown) {
      const failed = c.status === 'failed';
      const said = textOf(c.content) || c.out;
      for (let i = 0; i < c.shown; i++) this.give({ type: 'user', ...this.base(c.parent), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: i ? `${id}-${i}` : id, content: said, is_error: failed }] } });
      this.calls.delete(id);
    }
    return c;
  }

  private parentOf(helper: string): string | null {
    if (!helper) return null;
    if (!this.helpers.has(helper)) this.helpers.set(helper, this.sent.shift() ?? helper);
    return this.helpers.get(helper)!;
  }

  /** The agent asks something. Only the person answers; what this window can't show is refused, never waved through. */
  private async asked(method: string, p: Json, id: number | string) {
    const wire = this.wire!;
    if (method === 'session/request_permission') {
      const yes = list(p.options).find((o) => o.kind === 'allow_once');
      const no = list(p.options).find((o) => o.kind === 'reject_once') ?? list(p.options).find((o) => o.kind === 'reject_always');
      const reply = (o: Json | undefined) => wire.answer(id, { outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } });
      if (this.now === 'read' || p.sessionId !== this.id || !yes) { reply(no); return; }
      const c = this.step(obj(p.toolCall), '', true);
      const tools = c ? toolsOf(c) : [];
      if (!tools.length) { reply(no); return; }
      const [t] = tools as [{ name: string; input: Json }];
      // these tools of the window itself only look, or try things in a copy that can't reach anything
      // by the name of the tool alone: a title can be anything
      const own = appTool(c!.name);
      if (own && this.options.allowedTools?.includes(`mcp__cairvio__${own}`)) { reply(yes); return; }
      // where a command runs is part of what the person says yes to
      const raw = obj(obj(p.toolCall).rawInput), at = str(raw.workdir) || str(raw.Cwd) || str(raw.cwd), home = this.options.cwd ?? process.cwd();
      if (t.name === 'Bash' && at && resolve(home, at) !== resolve(home)) t.input = { ...t.input, command: `cd "${at}" && ${str(t.input.command)}` };
      if (tools.length > 1) t.input = { ...t.input, file_path: tools.map((x) => str(x.input.file_path)).join('\n') };
      // a yes for good is kept here and not by the agent, so it ends with this session and is never wider than what was shown
      const key = t.name === 'Edit' || t.name === 'Write' ? `${c!.kind} ${t.name} ${str(t.input.file_path)}` : `${t.name} ${JSON.stringify(t.input)}`;
      if (this.always.has(key)) { reply(yes); return; }
      const r = await this.may(t.name, t.input, str(obj(p.toolCall).toolCallId), id, true);
      if (r.behavior === 'allow' && r.updatedPermissions?.length) this.always.add(key);
      reply(r.behavior === 'allow' ? yes : no);
      return;
    }
    if (method === 'elicitation/create') {
      const fields = Object.entries(obj(obj(p.requestedSchema).properties)).map(([name, v]) => ({ name, ...obj(v) }) as Json & { name: string });
      const questions = fields.map((f) => ({ f, choices: list(f.oneOf ?? f.anyOf ?? obj(f.items).oneOf ?? obj(f.items).anyOf) })).filter((q) => q.choices.length);
      if (this.now === 'read' || p.mode === 'url' || !questions.length) { wire.answer(id, { action: 'decline' }); return; }
      const asks = questions.map(({ f, choices }) => ({
        question: str(f.description) || str(f.title) || str(p.message), multiSelect: f.type === 'array',
        options: choices.map((o) => ({ label: str(o.title) || str(o.const), ...(str(o.description) ? { description: o.description } : {}) })),
      }));
      const r = await this.may('AskUserQuestion', { questions: asks }, str(p.toolCallId), id, false);
      if (r.behavior !== 'allow') { wire.answer(id, { action: 'decline' }); return; }
      const answers = obj(r.updatedInput?.answers);
      const content: Json = {};
      questions.forEach(({ f, choices }, i) => {
        const said = str(answers[asks[i]!.question]);
        const names = choices.map((o) => ({ label: str(o.title) || str(o.const), value: o.const }));
        if (f.type === 'array') content[f.name] = names.filter((n) => said === n.label || said.split(', ').includes(n.label)).map((n) => n.value);
        else {
          const own = names.find((n) => n.label === said);
          // words of the person's own go in the field beside it, when there is one
          if (own) content[f.name] = own.value; else if (said) content[fields.some((x) => x.name === `${f.name}_custom`) ? `${f.name}_custom` : f.name] = said;
        }
      });
      wire.answer(id, { action: 'accept', content });
      return;
    }
    wire.refuse(id);
  }

  private async may(tool: string, input: Json, step: string, id: number | string, always: boolean): Promise<PermissionResult> {
    const stop = new AbortController();
    this.asking.add(stop);
    try {
      return await this.options.canUseTool?.(tool, input, { signal: stop.signal, toolUseID: step, requestId: String(id), ...(always ? { suggestions: [{ type: 'setMode', mode: 'default', destination: 'session' }] } : {}) } as never) ?? { behavior: 'deny', message: '' };
    } finally {
      this.asking.delete(stop);
    }
  }
}

/** A saved conversation, as the timeline reads it. The agent says everything again when it is loaded. */
export const acpHistory = (agent: AcpAgent, env: NodeJS.ProcessEnv) => async (id: string, cwd: string): Promise<Line[]> => {
  const permits = agent.permits?.('read', env);
  const wire = new Wire(agent.find(), agent.args, { ...(agent.env?.({ ...env }) ?? env), ...permits?.env }, cwd);
  const lines: Line[] = [];
  const calls = new Map<string, Json>();
  let who: 'user' | 'assistant' = 'user';
  let text = '';
  let from = '';
  const line = (type: 'user' | 'assistant', content: unknown) => lines.push({ type, message: { role: type, content }, parent_tool_use_id: null });
  const flush = () => { if (text.trim()) line(who, [{ type: 'text', text }]); text = ''; };
  wire.onSay = (method, p, ask) => {
    if (ask !== undefined) { wire.refuse(ask); return; }
    const u = obj(p.update);
    if (method !== 'session/update' || p.sessionId !== id || obj(u._meta)['opencode/child-session']) return;
    if (u.sessionUpdate === 'user_message_chunk' || u.sessionUpdate === 'agent_message_chunk') {
      const now = u.sessionUpdate === 'user_message_chunk' ? 'user' : 'assistant';
      if (now !== who || (str(u.messageId) && u.messageId !== from)) flush();
      who = now; from = str(u.messageId); text += str(obj(u.content).text);
    } else if (u.sessionUpdate === 'tool_call' || u.sessionUpdate === 'tool_call_update') {
      const key = str(u.toolCallId);
      const c = { ...calls.get(key), ...Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined && v !== null && !(typeof v === 'object' && !Object.keys(v).length))) } as Json;
      calls.set(key, c);
      if (c.status !== 'completed' && c.status !== 'failed') return;
      calls.delete(key);
      if (c.name === 'question') return;
      flush();
      const content = list(c.content);
      toolsOf({ name: str(c.name), kind: str(c.kind), title: str(c.title), input: obj(c.rawInput), content, at: str(list(c.locations)[0]?.path) }).forEach((t, i) => {
        const at = i ? `${key}-${i}` : key;
        line('assistant', [{ type: 'tool_use', id: at, name: t.name, input: t.input }]);
        line('user', [{ type: 'tool_result', tool_use_id: at, content: textOf(content) || str(obj(c.rawOutput).error), is_error: c.status === 'failed' }]);
      });
    }
  };
  try {
    await wire.hello();
    await wire.ask('session/load', { sessionId: id, cwd, mcpServers: [] });
    flush();
    return lines;
  } finally {
    wire.close();
    permits?.close();
  }
};
