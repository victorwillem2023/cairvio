import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { appTool } from '../shared/using';
import type { ModelInfo, Options, PermissionResult, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Program } from './codex';
import type { OneShot } from './reader';
import { Heard } from './heard';
import type { AgentQuery } from './session';
import type { Line } from './timeline';

/**
 * Pi, spoken to through its own rpc mode. It says what Pi does in the same messages Claude Code sends.
 *
 * Pi has no approvals and no sandbox of its own: every step just runs. So the window gives it an extension that asks here
 * before each step, and nothing is said to a Pi that didn't load it.
 */
type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** `cairvio`: how to start Cairvio itself. `extension`: where PI_EXTENSION was written. */
export interface Own { extension: string; cairvio: Program }

const LOADED = 'cairvio-window';
const STEP = 'cairvio:step';

/** Runs inside Pi. First the project's stop points, then the window: only a "yes" from it lets a step run. */
export const PI_EXTENSION = `// Written by the Cairvio window. It holds each step of Pi until Cairvio's stop points and the window agree.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const [command, ...args] = JSON.parse(process.env.CAIRVIO_STOP_POINTS);
function stopPoint(ctx, flag, more) {
  const r = spawnSync(command, [...args, 'stop-points', '--everywhere', flag], {
    cwd: ctx.cwd, encoding: 'utf8', windowsHide: true,
    // without Node.js on the computer the window's own program runs it, and this makes it do that
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    input: JSON.stringify({ session_id: ctx.sessionManager.getSessionId(), cwd: ctx.cwd, ...more }),
  });
  if (r.error || r.status !== 0) throw new Error((r.stderr || r.error?.message || 'Cairvio refused this step.').trim());
}
/** The file Pi will really write. */
function fileOf(path) {
  const at = String(path ?? '');
  const drive = process.platform === 'win32' && /^\\/(?:mnt\\/|cygdrive\\/)?([a-z])(?:\\/(.*))?$/i.exec(at);
  if (drive) return drive[1] + ':/' + (drive[2] ?? '');
  if (at === '~' || /^~[\\\\/]/.test(at)) return join(homedir(), at.slice(2));
  return at.startsWith('file://') ? fileURLToPath(at) : at;
}
// they only read, or run other tools that come by here themselves
const FREE = ['read', 'grep', 'find', 'ls', 'codemode', 'tool_search'];
export default function (pi) {
  let missed = '';
  // the tools of the person's plugins; one that Pi doesn't take may not keep this extension from holding its steps
  for (const [name, server] of Object.entries(JSON.parse(process.env.CAIRVIO_TOOLS || '{}'))) { try { pi.registerMcpServer(name, server); } catch {} }
  pi.registerCommand('${LOADED}', { description: 'Cairvio looks along', handler: async () => {} });
  pi.on('input', (event, ctx) => {
    if (event.source === 'extension') return;
    try { stopPoint(ctx, '--prompt', { prompt: event.text }); missed = ''; } catch (e) { missed = e.message; }
  });
  pi.on('tool_call', async (event, ctx) => {
    try {
      if (FREE.includes(event.toolName)) return;
      const input = { ...event.input };
      if (event.toolName === 'bash' || event.toolName === 'powershell') {
        if (missed) return { block: true, reason: 'Cairvio could not note what the person said last: ' + missed };
        stopPoint(ctx, '--tool', { tool_input: { command: input.command } });
      } else if (event.toolName === 'edit' || event.toolName === 'write') {
        input.path = fileOf(input.path);
        stopPoint(ctx, '--edit', { tool_input: { file_path: input.path } });
      }
      const said = await ctx.ui.input('${STEP}', JSON.stringify({ id: event.toolCallId, tool: event.toolName, input }), { signal: ctx.signal });
      if (said !== 'yes') return { block: true, reason: said || 'The person did not say yes to this step.' };
    } catch (e) { return { block: true, reason: e.message }; }
  });
}
`;

/** One running Pi: commands out, and what it says on its own. */
class Rpc {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<string, { done: (v: never) => void; fail: (e: Error) => void }>();
  private n = 0;
  private stderr = '';
  onSay: (event: Json & { type: string }) => void = () => undefined;
  onGone: (why: string) => void = () => undefined;

  constructor(program: Program, args: string[], env: NodeJS.ProcessEnv, cwd?: string) {
    this.child = spawn(program.command, [...program.args, '--mode', 'rpc', ...args], { windowsHide: true, env, ...(cwd ? { cwd } : {}) });
    this.child.stderr.on('data', (d: Buffer) => { this.stderr = (this.stderr + d.toString()).slice(-2000); });
    this.child.stdin.on('error', () => undefined);
    const gone = (why: string) => {
      for (const w of this.waiting.values()) w.fail(Error(why || 'Pi closed by itself.'));
      this.waiting.clear();
      this.onGone(why);
    };
    this.child.on('error', (e) => gone(e.message));
    this.child.on('close', () => gone(this.stderr.trim()));
    // only a line feed ends a record: readline would also cut at the line separators a text can hold
    const decoder = new StringDecoder('utf8');
    let rest = '';
    this.child.stdout.on('data', (d: Buffer) => {
      const lines = (rest + decoder.write(d)).split('\n');
      rest = lines.pop()!;
      for (const line of lines) this.line(line);
    });
  }

  private line(line: string) {
    let m: Json & { type: string };
    try { m = JSON.parse(line) as typeof m; } catch { return; }
    if (m.type !== 'response') { this.onSay(m); return; }
    const w = this.waiting.get(str(m.id));
    this.waiting.delete(str(m.id));
    if (m.success) w?.done(m.data as never); else w?.fail(Error(str(m.error) || 'Pi refused'));
  }

  write(m: Json) { this.child.stdin.write(`${JSON.stringify(m)}\n`); }
  ask<T>(type: string, more: Json = {}): Promise<T> {
    const id = `w${++this.n}`;
    return new Promise<T>((done, fail) => { this.waiting.set(id, { done, fail }); this.write({ id, type, ...more }); });
  }
  close() { this.child.stdin.end(); this.child.kill(); }
}

interface PiModel { id: string; name?: string; provider: string; baseUrl?: string; cost?: Record<string, number> }
interface State { model?: PiModel; sessionId: string }
interface Block { type: string; text?: string; id?: string; name?: string; arguments?: Json; data?: string; mimeType?: string }
interface Message { role: string; content: string | Block[]; stopReason?: string; errorMessage?: string; toolCallId?: string; isError?: boolean }

const nameOf = (m: PiModel) => `${m.provider}/${m.id}`;
const words = (content: string | Block[] | undefined) => (typeof content === 'string' ? content : (content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n'));
const resultOf = (content: Block[] | undefined) => (content?.some((c) => c.type === 'image')
  ? content.map((c) => (c.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: c.mimeType, data: c.data } } : { type: 'text', text: c.text ?? '' }))
  : words(content));

/** A tool of Pi by the name Claude Code gives the same thing. */
export function toolOf(tool: string, input: Json): { name: string; input: Json } {
  switch (tool) {
    case 'bash': return { name: 'Bash', input: { command: str(input.command) } };
    case 'powershell': return { name: 'PowerShell', input: { command: str(input.command) } };
    case 'read': return { name: 'Read', input: { file_path: str(input.path) } };
    case 'grep':
    case 'find': return { name: 'Grep', input: { pattern: str(input.pattern) } };
    case 'write': return { name: 'Write', input: { file_path: str(input.path), content: str(input.content) } };
    case 'edit': return { name: 'Edit', input: { file_path: str(input.path), edits: (Array.isArray(input.edits) ? input.edits as Json[] : []).map((e) => ({ old_string: str(e.oldText), new_string: str(e.newText) })) } };
    default: return { name: tool, input };
  }
}

/** Pi starts a skill as /skill:work, where the person sees and types /work. */
const fromPi = (text: string) => text.replace(/^<skill name="([\w-]+)"[^>]*>[\s\S]*?<\/skill>\s*/, '/$1 ').replace(/^\/skill:/, '/').trim();

/** A saved conversation, as the timeline reads it. */
export function linesOf(messages: Message[]): Line[] {
  const lines: Line[] = [];
  const line = (type: 'user' | 'assistant', content: unknown) => lines.push({ type, message: { role: type, content }, parent_tool_use_id: null });
  for (const m of messages) {
    if (m.role === 'user') line('user', [{ type: 'text', text: fromPi(words(m.content)) }]);
    else if (m.role === 'toolResult') line('user', [{ type: 'tool_result', tool_use_id: m.toolCallId, content: resultOf(m.content as Block[]), is_error: m.isError === true }]);
    else if (m.role === 'assistant') for (const b of m.content as Block[]) {
      if (b.type === 'text' && b.text) line('assistant', [{ type: 'text', text: b.text }]);
      if (b.type === 'toolCall') line('assistant', [{ type: 'tool_use', id: b.id, ...toolOf(b.name ?? '', b.arguments ?? {}) }]);
    }
  }
  return lines;
}

/** What went wrong, as the kinds a session knows what to do with. */
export function troubleOf(why: string): 'rate_limit' | 'authentication_failed' | null {
  if (/\b429\b|rate.?limit|usage limit|quota/i.test(why)) return 'rate_limit';
  return /\b401\b|unauthorized|authentication|invalid.{0,12}api.?key|no api key/i.test(why) ? 'authentication_failed' : null;
}
const UNREACHED = /ECONNREFUSED|ENOTFOUND|ECONNRESET|EAI_AGAIN|ETIMEDOUT|fetch failed|Connection error/i;
const isLocal = (url: string | undefined) => /^https?:\/\/(?:localhost|127\.|\[::1\])/i.test(url ?? '');

/** The real place of a path, also when the file itself is still to be made. */
function placeOf(path: string): string {
  let at = resolve(path);
  const rest: string[] = [];
  while (!existsSync(at) && dirname(at) !== at) { rest.unshift(basename(at)); at = dirname(at); }
  try { return join(realpathSync.native(at), ...rest); } catch { return join(at, ...rest); }
}
const under = (path: string, folder: string) => { const r = relative(folder, path); return !r.startsWith('..') && !isAbsolute(r); };
/** Git's own folder and Pi's settings can make other things run later, so a change there is always asked. */
const TOUCHY = /(?:^|[\\/])\.(?:git|pi)(?:[\\/]|$)/i;

const LOOKS = /^(?:ls|cat|head|tail|wc|pwd|echo|grep|diff|true|test)(?:\s|$)/;
const GIT = /^git (?:status|diff|log|show|add|commit|rev-parse|branch --show-current|worktree list)(?:\s|$)/;
const CHECKS = /^(?:npm|pnpm|yarn) (?:run )?(?:test|build|lint|typecheck|check|gate|format)(?::[\w-]+)*(?:\s|$)/;
/** What Cairvio shows or checks. Setting it up, taking it away or loosening a rule is for the person. */
const CAIRVIO = /^cairvio (?:status|doctor|board|gate|work|ship --check|session|skill (?:list|show|guides|guide|template)|verify|review|stage|health|anatomy|map|arch|measure|levels|models)(?=\s|$)/;
/** An option that starts something else, writes elsewhere or loosens a rule. Quotes around it, or in it, change nothing for the shell. */
const REACHES = /(?:^|\s)--?(?:out|ext-|textconv|pre\b|pref|script-shell|exec|cwd|dir\b|C\b|ok-loosened|allow-growth|update-baseline|accept|approve|reject|restore|force)/;
/**
 * Whether a command may run without asking when the person lets Pi work by itself. Pi has nothing that keeps a command inside
 * the project, so only what is known passes: looking, git without the network, the project's own checks, and Cairvio.
 */
export function harmless(command: string, cwd: string, folders: string[]): boolean {
  // quoted words can't start anything, unless the shell still reads inside them; both kinds in one go, so one can't open inside the other
  const bare = command.replace(/'[^']*'|"(?:[^"\\$`]|\\[^\n])*"/g, 'q').replace(/\s(?:2>&1|[12]?>\s?\/dev\/null)(?=\s|$|[;|&])/g, ' ');
  if (/["'`$<>(){}\\]|(?:^|[^&])&(?!&)/.test(bare) || REACHES.test(command.replace(/['"]/g, ''))) return false;
  let at = cwd;
  // the folder of a cd stands in the command itself, so quotes were lost for it: such a cd is asked
  return bare.split(/&&|\|\||[;|\n]/).map((s) => s.trim()).filter(Boolean).every((part) => {
    const cd = /^cd (\S+)$/.exec(part);
    if (cd) { if (cd[1] === 'q' || cd[1]!.startsWith('~') || cd[1] === '-') return false; at = placeOf(resolve(at, cd[1]!)); return folders.some((f) => under(at, f)); }
    return LOOKS.test(part) || GIT.test(part) || CHECKS.test(part) || CAIRVIO.test(part);
  });
}

const git = (cwd: string, ...args: string[]) => new Promise<string>((done) => { execFile('git', args, { cwd, windowsHide: true }, (e, out) => done(e ? '' : out)); });
/** The project, and the folders its sessions work in. */
const foldersOf = async (cwd: string) => [cwd, ...(await git(cwd, 'worktree', 'list', '--porcelain')).split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9).trim())].map(placeOf);

/** The answer in the fixed form that was asked, also when the model wrapped it in words or a fence. */
export function formed(text: string): unknown {
  for (const t of [text, /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1], text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)]) {
    try { if (t) return JSON.parse(t); } catch { /* the next one */ }
  }
  return null;
}

export function pi(find: () => Program, own: Own): AgentQuery {
  return ({ prompt, options }) => {
    const run = new Run(find, own, prompt, options ?? {});
    return Object.assign(run.messages(), {
      interrupt: () => run.interrupt(),
      setPermissionMode: async (mode: string) => { run.free = mode === 'auto'; return undefined; },
      setModel: (model?: string) => run.useModel(model),
      supportedModels: () => run.models(),
    });
  };
}

/** Pi for one question with an answer in a fixed form. It gets tools that only read, and nothing of it is kept. */
export const piOnce = (find: () => Program, own: Own): OneShot => ({ prompt, options }) => pi(find, own)({
  prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: prompt }, parent_tool_use_id: null }; })(),
  options: { ...options, persistSession: false },
});

/** Pi fills in $NAME and runs what follows a !, so a value is handed over in the way that keeps it as it is. */
const literal = (all: Record<string, string> | undefined) => Object.fromEntries(Object.entries(all ?? {}).map(([k, v]) => [k, v.replaceAll('$', '$$$$').replace(/^!/, '$$!')]));
/** Pi has no way in for the older kind of tool that streams. */
export const toolsFor = (servers: Options['mcpServers']) => Object.fromEntries(Object.entries(servers ?? {}).filter(([, s]) => 'command' in s || s.type === 'http').map(([name, s]) => [name, 'command' in s ? { command: s.command, args: s.args ?? [], env: literal(s.env) } : { url: (s as { url: string }).url, headers: literal((s as { headers?: Record<string, string> }).headers) }]));
const envFor = (own: Own, env: NodeJS.ProcessEnv | undefined, servers?: Options['mcpServers']): NodeJS.ProcessEnv => ({ ...(env ?? process.env), CAIRVIO_TOOLS: JSON.stringify(toolsFor(servers)), CAIRVIO_STOP_POINTS: JSON.stringify([own.cairvio.command, ...own.cairvio.args]) });

class Run {
  private readonly out: (SDKMessage | Error | null)[] = [];
  private wake: (() => void) | null = null;
  private rpc: Rpc | null = null;
  private session = '';
  private model: PiModel | undefined;
  /** The model it started with, for going back to its own. */
  private first: PiModel | undefined;
  private early: { model: string | undefined } | undefined;
  private skills = new Set<string>();
  private folders: string[] = [];
  private busy = false;
  private rest: () => void = () => undefined;
  private readonly asking = new Map<string, AbortController>();
  /** What the person let through for the rest of this run. */
  private readonly always = new Set<string>();
  private failure = '';
  private words = '';
  private said = 0;
  free: boolean;
  private readonly person: Heard;

  constructor(private readonly find: () => Program, private readonly own: Own, prompt: AsyncIterable<SDKUserMessage>, private readonly options: Options) {
    this.person = new Heard(prompt);
    this.free = options.permissionMode === 'auto';
  }

  private give(m: unknown) { this.out.push(m as SDKMessage | Error | null); this.wake?.(); }
  private base() { return { uuid: `pi-${++this.said}`, session_id: this.session, parent_tool_use_id: null }; }
  private agent(content: unknown[], extra: Json = {}) { this.give({ type: 'assistant', ...this.base(), message: { role: 'assistant', content }, ...extra }); }
  private result(extra: Json) { this.give({ type: 'result', subtype: 'success', is_error: false, uuid: `pi-${++this.said}`, session_id: this.session, ...extra }); }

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
      this.rpc?.close();
    }
  }

  async interrupt() {
    this.person.stop();
    if (!this.busy) return undefined;
    for (const a of this.asking.values()) a.abort();
    // words that still wait would start it again
    await this.rpc?.ask('clear_queue').catch(() => undefined);
    await this.rpc?.ask('abort');
    return undefined;
  }

  async models(): Promise<ModelInfo[]> {
    const r = await this.rpc?.ask<{ models: PiModel[] }>('get_available_models');
    return (r?.models ?? []).map((m) => ({ value: nameOf(m), displayName: m.name ?? m.id, description: isLocal(m.baseUrl) ? 'On this computer' : m.provider }));
  }

  async useModel(model?: string): Promise<void> {
    // picked while it still starts, so it is set as soon as that is done
    if (!this.first) { this.early = { model }; return; }
    this.early = undefined;
    const to = model ?? nameOf(this.first);
    if (!this.rpc) return;
    const cut = to.indexOf('/');
    this.model = await this.rpc.ask<PiModel>('set_model', { provider: to.slice(0, cut), modelId: to.slice(cut + 1) });
  }

  private args(): string[] {
    const { resume, model, persistSession, systemPrompt } = this.options;
    const once = persistSession === false;
    const more = systemPrompt && typeof systemPrompt === 'object' && 'append' in systemPrompt ? systemPrompt.append : undefined;
    return [
      '--extension', this.own.extension,
      ...(once ? ['--no-session', '--no-mcp', '--tools', 'read,grep,find,ls'] : resume ? ['--session-id', resume] : []),
      ...(model ? ['--model', model] : []),
      ...(more ? ['--append-system-prompt', more] : []),
    ];
  }

  private async play() {
    const { cwd, abortController } = this.options;
    const sent = this.person.all();
    const env = envFor(this.own, this.options.env as NodeJS.ProcessEnv | undefined, this.options.mcpServers);
    const program = this.find();
    const rpc = new Rpc(program, this.args(), env, cwd);
    this.rpc = rpc;
    abortController?.signal.addEventListener('abort', () => { rpc.close(); this.give(null); });
    rpc.onSay = (e) => { void this.hear(e).catch((x: Error) => this.give(x)); };
    // an extension that can't load ends Pi before it answers anything
    rpc.onGone = (why) => { if (!/Failed to load extension/.test(why)) this.give(Error(why || 'Pi closed by itself.')); };
    let state: State | null = null;
    let blocked: string | null = null;
    try {
      const { commands } = await rpc.ask<{ commands: { name: string; source: string }[] }>('get_commands');
      if (!commands.some((c) => c.source === 'extension' && c.name === LOADED)) blocked = 'hooks';
      this.skills = new Set(commands.filter((c) => c.source === 'skill').map((c) => c.name.replace(/^skill:/, '')));
      state = await rpc.ask<State>('get_state');
    } catch (e) {
      if (!/Failed to load extension/.test(String(e))) throw e;
      blocked = 'hooks';
    }
    if (state) { this.session = state.sessionId; this.model = this.first = state.model; }
    if (this.early?.model && this.first && !blocked) await this.useModel(this.early.model);
    const account = state?.model && !blocked ? await this.account(program, env, this.model ?? state.model) : 'none';
    if (!blocked && (!state?.model || account === 'missing')) blocked = 'authentication_failed';
    if (blocked) {
      for await (const _ of sent) { this.agent([{ type: 'text', text: '' }], { error: blocked, unheard: true }); this.result({ is_error: true }); }
      rpc.close();
      this.give(null);
      return;
    }
    this.folders = await foldersOf(cwd ?? process.cwd());
    this.give({ type: 'system', subtype: 'init', uuid: `pi-${++this.said}`, session_id: this.session, model: nameOf(this.model ?? state!.model!), apiKeySource: account });
    for await (const { message: { message: m }, off } of sent) if (off()) { if (!this.busy) this.result({}); } else await this.send(typeof m.content === 'string' ? m.content : words(m.content as Block[]));
    if (this.busy) await new Promise<void>((done) => { this.rest = done; });
    rpc.close();
    this.give(null);
  }

  /** Whether the model is paid by use. One on this computer, or without a price, is not. */
  private async account(program: Program, env: NodeJS.ProcessEnv, model: PiModel): Promise<'none' | 'user' | 'oauth' | 'missing'> {
    if (isLocal(model.baseUrl) || !Object.values(model.cost ?? {}).some(Boolean)) return 'none';
    const said = await new Promise<string>((done) => { execFile(program.command, [...program.args, 'auth', 'check', '--model', nameOf(model), '--json', '--no-refresh'], { env, windowsHide: true, timeout: 15_000 }, (_, out) => done(out)); });
    const { status, authType } = (formed(said) ?? {}) as { status?: string; authType?: string };
    return status === 'not_ready' ? 'missing' : authType === 'api_key' ? 'user' : 'oauth';
  }

  private async send(text: string) {
    const skill = /^\/([a-z][\w-]*)(?=\s|$)/.exec(text)?.[1];
    const schema = this.options.outputFormat?.schema;
    const message = (skill && this.skills.has(skill) ? text.replace(/^\//, '/skill:') : text)
      + (schema ? `\n\nAnswer with one JSON object that fits this schema, and nothing around it:\n${JSON.stringify(schema)}` : '');
    const was = this.busy;
    this.busy = true;
    try {
      const { disposition } = await this.rpc!.ask<{ disposition: string }>('prompt', { message, streamingBehavior: 'steer' });
      if (disposition === 'handled' && !was) { this.busy = false; this.result({}); }
    } catch (e) {
      if (was) throw e;
      this.failure = e instanceof Error ? e.message : String(e);
      this.over(false);
    }
  }

  private async hear(e: Json & { type: string }) {
    switch (e.type) {
      case 'message_update': {
        const u = e.assistantMessageEvent as { type: string; delta?: string };
        if (u.type === 'text_delta') this.give({ type: 'stream_event', ...this.base(), event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: u.delta } } });
        return;
      }
      case 'message_end': {
        const m = e.message as Message;
        if (m.role !== 'assistant') return;
        this.failure = m.stopReason === 'error' ? m.errorMessage || 'The model gave no answer.' : '';
        const text = words(m.content);
        if (text) { this.words = text; this.agent([{ type: 'text', text }]); }
        return;
      }
      case 'tool_execution_start': this.agent([{ type: 'tool_use', id: e.toolCallId, ...toolOf(str(e.toolName), (e.args as Json | null) ?? {}) }]); return;
      case 'tool_execution_end':
        this.give({ type: 'user', ...this.base(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: e.toolCallId, content: resultOf((e.result as { content?: Block[] } | undefined)?.content), is_error: e.isError === true }] } });
        return;
      case 'agent_settled': this.over(e.aborted === true); return;
      case 'extension_ui_request': await this.asked(e); return;
      default:
    }
  }

  private over(aborted: boolean) {
    this.busy = false;
    const why = aborted ? '' : this.failure;
    this.failure = '';
    if (!why) this.result(this.options.outputFormat ? { structured_output: formed(this.words) } : {});
    else {
      const kind = troubleOf(why);
      if (kind) this.agent([{ type: 'text', text: why }], { error: kind });
      this.result({ is_error: true, subtype: 'error_during_execution', errors: [UNREACHED.test(why) ? `Unable to connect: ${why}` : why] });
    }
    this.rest();
  }

  private async may(id: string, tool: string, input: Json, extra: Json): Promise<PermissionResult> {
    const stop = new AbortController();
    this.asking.set(id, stop);
    try {
      return await this.options.canUseTool?.(tool, input, { signal: stop.signal, requestId: id, ...extra } as never) ?? { behavior: 'deny', message: '' };
    } finally {
      this.asking.delete(id);
    }
  }

  /** An extension asks something. Only the person answers; what this window can't show is refused, never waved through. */
  private async asked(e: Json) {
    const id = str(e.id);
    const answer = (more: Json) => this.rpc?.write({ type: 'extension_ui_response', id, ...more });
    if (e.method === 'input' && e.title === STEP) {
      answer({ value: await this.step(id, formed(str(e.placeholder)) as { id: string; tool: string; input: Json } | null) });
      return;
    }
    if (e.method === 'confirm' || e.method === 'select') {
      const question = [str(e.title), str(e.message)].filter(Boolean).join('\n');
      const options = e.method === 'confirm' ? ['Yes', 'No'] : (e.options as string[]);
      const r = await this.may(id, 'AskUserQuestion', { questions: [{ question, options: options.map((label) => ({ label })) }] }, {});
      const said = r.behavior === 'allow' ? (r.updatedInput?.answers as Record<string, string> | undefined)?.[question] : undefined;
      answer(!said || !options.includes(said) ? { cancelled: true } : e.method === 'confirm' ? { confirmed: said === 'Yes' } : { value: said });
      return;
    }
    if (e.method === 'input' || e.method === 'editor') answer({ cancelled: true });
  }

  /** "yes", or why not. */
  private async step(request: string, asks: { id: string; tool: string; input: Json } | null): Promise<string> {
    if (!asks || this.options.persistSession === false) return 'Only reading is allowed here.';
    const { name, input } = toolOf(asks.tool, asks.input);
    const path = str(input.file_path);
    const cwd = this.options.cwd ?? process.cwd();
    const key = JSON.stringify([name, path ? placeOf(resolve(cwd, path)) : input]);
    // these tools of the window itself only look, or try things in a copy that can't reach anything
    if (this.always.has(key) || (appTool(asks.tool) && this.options.allowedTools?.includes(`mcp__cairvio__${appTool(asks.tool)}`))) return 'yes';
    let why = '';
    if (this.free) {
      if (path) {
        const at = placeOf(resolve(cwd, path));
        let home = this.folders.find((f) => under(at, f));
        // a session's folder can be made while it works
        if (!home) { this.folders = await foldersOf(cwd); home = this.folders.find((f) => under(at, f)); }
        if (home && !TOUCHY.test(relative(home, at))) return 'yes';
        why = home ? 'It changes settings that make other things run.' : 'It lies outside your project.';
      } else if (name === 'Bash') {
        const command = str(input.command);
        if (harmless(command, cwd, this.folders) || harmless(command, cwd, (this.folders = await foldersOf(cwd)))) return 'yes';
        why = 'Pi has nothing that keeps a command inside your project.';
      }
    }
    const r = await this.may(request, name, { ...input, ...(why ? { why } : {}) }, { toolUseID: asks.id, suggestions: [{ type: 'setMode', mode: 'default', destination: 'session' }] });
    if (r.behavior !== 'allow') return `The person said no to this step.${r.message ? ` ${r.message}` : ''}`;
    if (r.updatedPermissions?.length) this.always.add(key);
    return 'yes';
  }
}

/** Pi as it is on this computer, or null. On Windows npm puts a script in the path, and node starts what is behind it. */
export function findPi(env: NodeJS.ProcessEnv = process.env, windows = process.platform === 'win32'): Program | null {
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  const home = env.USERPROFILE ?? env.HOME ?? homedir();
  for (const dir of [...path.split(windows ? ';' : delimiter), join(home, '.bun', 'bin')].filter(Boolean)) {
    const program = join(dir, windows ? 'pi.exe' : 'pi');
    if (existsSync(program)) return { command: program, args: [] };
    if (!windows || !existsSync(join(dir, 'pi.cmd'))) continue;
    const script = [join(dir, 'node_modules'), join(dir, '..')].flatMap((at) => ['@earendil-works', '@mariozechner'].flatMap((by) => ['dist/bundle/cli.js', 'dist/cli.js'].map((f) => join(at, by, 'pi-coding-agent', f)))).find((f) => existsSync(f));
    if (script) return { command: 'node', args: [script] };
  }
  return null;
}

/** A saved conversation. Pi keeps them per folder, so it is asked in the folder the session worked in. */
export const piHistory = (find: () => Program, env: NodeJS.ProcessEnv) => async (id: string, cwd: string): Promise<Line[]> => {
  const rpc = new Rpc(find(), ['--session-id', id, '--no-extensions', '--no-mcp'], env, cwd);
  try {
    const { entries, leafId } = await rpc.ask<{ entries: { id: string; parentId: string | null; type: string; message?: Message }[]; leafId: string | null }>('get_entries');
    // the file is a tree: only the way to where it stands now was really the conversation
    const by = new Map(entries.map((e) => [e.id, e]));
    const way: Message[] = [];
    for (let e = by.get(leafId ?? ''); e; e = by.get(e.parentId ?? '')) if (e.type === 'message' && e.message) way.unshift(e.message);
    return linesOf(way);
  } finally {
    rpc.close();
  }
};
