import type { CanUseTool, Options, PermissionResult, Query, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Changes, Choice, Question, SessionInfo, SessionView, Trouble } from '../shared/types';
import { askFrom } from './ask';
import { add, applyLine, cut, empty, withChanges, withoutChanges, youSaid, type Line, type Running } from './timeline';
import { stepFor } from './steps';

export type AgentQuery = (p: { prompt: AsyncIterable<SDKUserMessage>; options?: Options }) => Pick<Query, 'interrupt'> & AsyncIterable<SDKMessage>;

export interface Tools {
  query: AgentQuery;
  history: (agentId: string, project: string) => Promise<Line[]>;
  /** Opens the agent's own sign-in page; true when the person is signed in afterwards. */
  signIn: () => Promise<boolean>;
  changed: (s: Session) => void;
  /** What a session's folder changed since it left main; null when there is nothing to see. */
  look?: (project: string, topic: string, touches: string[]) => Promise<Changes | null>;
  env?: Record<string, string | undefined>;
  now?: () => number;
}

/** Said when a session picks up again. It holds no approval, so it can never count as the owner's yes. */
export const GO_ON = 'Continue where you stopped. Check first what is already finished, and repeat none of it.';

class Inbox implements AsyncIterable<SDKUserMessage> {
  private waiting: SDKUserMessage[] = [];
  private wake: (() => void) | null = null;
  private closed = false;
  push(m: SDKUserMessage) { this.waiting.push(m); this.wake?.(); }
  close() { this.closed = true; this.wake?.(); }
  async *[Symbol.asyncIterator]() {
    for (;;) {
      const next = this.waiting.shift();
      if (next) yield next;
      else if (this.closed) return;
      else await new Promise<void>((r) => { this.wake = r; });
    }
  }
}

interface Run { inbox: Inbox; abort: AbortController; query: ReturnType<AgentQuery> | null }
interface Pending {
  tool: string;
  input: Record<string, unknown>;
  suggestions?: Parameters<CanUseTool>[2]['suggestions'];
  settle: (r: PermissionResult) => void;
  question: Question;
  answers: Record<string, string>;
}
interface Ask { question: string; multiSelect?: boolean; options: { label: string; description?: string }[] }

const OFFLINE = /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|fetch failed|Connection error|Unable to connect/i;
/** "02:00", with the day in front when it is not within the next day. */
export function clock(at: number, now: number): string {
  const time = { hour: '2-digit', minute: '2-digit' } as const;
  return new Date(at).toLocaleString([], at - now > 20 * 3600_000 ? { weekday: 'long', ...time } : time);
}

const wait = (ms: number) => Math.min(ms, 2 ** 31 - 1);

export class Session {
  private t = empty();
  private run: Run | null = null;
  private running: Running = new Map();
  private pending: Pending[] = [];
  private closing: Question | null = null;
  private trouble: Trouble | null = null;
  private limitAt: number | undefined;
  private lastSaid = '';
  private failure: Trouble | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private loaded = false;
  private model: string | undefined;
  private account: 'plan' | 'key' | undefined;
  private asked = 0;
  private looking = false;
  private lookAgain: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly info: SessionInfo, private readonly tools: Tools) {
    // The program closed while the agent was busy: that is a stop halfway, not a session that is still working.
    if (info.state === 'working') { this.trouble = { kind: 'stopped' }; info.state = 'needs-you'; }
    if (info.wakeAt) this.sleepUntil(info.wakeAt);
  }

  get question(): Question | null {
    return this.pending[0]?.question ?? (this.trouble ? this.troubleQuestion(this.trouble) : this.closing);
  }

  view(): SessionView {
    return {
      ...this.info, stages: this.t.stages, items: this.t.items, live: this.t.live, question: this.question,
      ...(this.model ? { model: this.model } : {}), ...(this.account ? { account: this.account } : {}),
    };
  }

  async load() {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.info.agentId || this.t.items.length) return;
    const lines = await this.tools.history(this.info.agentId, this.info.project).catch(() => []);
    if (this.run || this.t.items.length) return;
    let t = empty();
    const running: Running = new Map();
    for (const l of lines) t = applyLine(t, l, running);
    this.t = cut(t);
    const last = this.t.items.at(-1);
    // The cards with changes come from git, not from the saved session: they go where they were, above the agent's last words.
    if (this.info.changes?.length) {
      const items = last?.kind === 'say' ? this.t.items.slice(0, -1) : this.t.items;
      this.t = this.info.changes.reduce(withChanges, { ...this.t, items });
      if (last?.kind === 'say') this.t = { ...this.t, items: [...this.t.items, last] };
    }
    if (last?.kind === 'say' || last?.kind === 'plan') { this.lastSaid = lastWords(lines); this.closing = askFrom(this.lastSaid, this.nextId()); }
    // Closed while a question was open inside a turn: that turn never finished.
    else if (last && this.info.state === 'needs-you') this.trouble ??= { kind: 'stopped' };
    this.touch();
    void this.look();
  }

  /** What the person typed, or the words on the button they pressed. */
  say(text: string) {
    const words = text.trim();
    if (!words) return;
    this.t = youSaid(this.t, words);
    this.send(words, true);
  }

  async answer(id: string, keys: string[]) {
    const q = this.question;
    if (!q || q.id !== id) return; // answered already, or another question took its place
    if (q.kind === 'trouble') return this.recover(keys[0] ?? '');
    if (q.kind === 'reply') { if (keys[0]) this.say(keys[0]); return; }
    const p = this.pending[0];
    if (p) this.settle(p, keys);
  }

  async stop() {
    this.dropPending('The person stopped the session.');
    this.trouble = null;
    await this.run?.query?.interrupt().catch(() => undefined);
  }

  /** Lets go of the agent, so the session can go on somewhere else. Nothing is lost: Claude Code keeps it. */
  close() {
    if (this.timer) clearTimeout(this.timer);
    if (this.lookAgain) clearTimeout(this.lookAgain);
    this.dropPending('The window closed.');
    const run = this.run;
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
  }

  picture(id: string): string { return this.t.album.get(id) ?? ''; }

  /** The change a card shows, so its files can be opened. */
  changesAt(tree: string): Changes | undefined {
    return this.t.items.flatMap((it) => (it.kind === 'changes' && it.changes.tree === tree ? [it.changes] : []))[0];
  }

  /** Looks at what changed, at most once every few seconds, until the work is committed. */
  private async look(again = 3000) {
    const { look } = this.tools;
    if (!look || this.looking || this.lookAgain || !this.t.topics.length || this.t.stages.includes('commit')) return;
    this.looking = true;
    try {
      for (const topic of this.t.topics) {
        const c = await look(this.info.project, topic, this.t.touches).catch(() => null);
        if (!c || this.t.stages.includes('commit')) continue;
        const others = (this.info.changes ?? []).filter((x) => x.topic !== topic);
        if (!c.areas.length) {
          // Undone, or on main already: main moved along in that case, and the card stays.
          if (this.info.changes?.find((x) => x.topic === topic)?.base !== c.base) continue;
          this.t = withoutChanges(this.t, topic);
          this.info.changes = others;
          continue;
        }
        this.t = withChanges(this.t, c);
        this.info.changes = [...others, c];
      }
    } finally {
      this.looking = false;
    }
    this.touch();
    if (this.info.state !== 'working') return;
    this.lookAgain = setTimeout(() => { this.lookAgain = null; void this.look(); }, again);
    this.lookAgain.unref?.();
  }

  private nextId() { return `q${++this.asked}`; }
  private now() { return (this.tools.now ?? Date.now)(); }

  private send(text: string, person: boolean) {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    delete this.info.wakeAt;
    this.trouble = null;
    this.closing = null;
    this.failure = null;
    // Typing instead of choosing: the open question is withdrawn, and the words go to the agent.
    this.dropPending('The person answered in their own words. Read their message.');
    this.info.state = 'working';
    this.run ??= this.start();
    this.run.inbox.push({
      type: 'user',
      message: { role: 'user', content: text },
      parent_tool_use_id: null,
      // Cairvio lets only a person approve a commit or a push. This mark is set for typed words and pressed buttons, never for
      // a message the program sends on its own.
      ...(person ? { origin: { kind: 'human' as const } } : {}),
    });
    this.touch();
  }

  private start(): Run {
    const run: Run = { inbox: new Inbox(), abort: new AbortController(), query: null };
    void this.follow(run);
    return run;
  }

  private async follow(run: Run) {
    let error = '';
    let stderr = '';
    try {
      run.query = this.tools.query({
        prompt: run.inbox,
        options: {
          cwd: this.info.project,
          abortController: run.abort,
          systemPrompt: { type: 'preset', preset: 'claude_code' },
          settingSources: ['user', 'project', 'local'],
          includePartialMessages: true,
          canUseTool: (tool, input, o) => this.mayUse(tool, input, o),
          stderr: (d) => { stderr = (stderr + d).slice(-2000); },
          ...(this.info.agentId ? { resume: this.info.agentId } : {}),
          ...(this.tools.env ? { env: this.tools.env } : {}),
        },
      });
      for await (const m of run.query) {
        if (this.run !== run) return;
        this.take(m);
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    if (this.run !== run) return;
    this.run = null;
    run.inbox.close();
    if (this.info.state === 'working' || this.pending.length) {
      const why = error || stderr.trim();
      this.halt(this.failure ?? (OFFLINE.test(why) ? { kind: 'offline' } : { kind: 'stopped', ...(why ? { detail: why } : {}) }));
    }
    this.touch();
  }

  private take(m: SDKMessage) {
    if ('session_id' in m && m.session_id) this.info.agentId = m.session_id;
    switch (m.type) {
      case 'system':
        if (m.subtype !== 'init') return;
        this.model = m.model;
        this.account = m.apiKeySource === 'none' || m.apiKeySource === 'oauth' ? 'plan' : 'key';
        break;
      case 'stream_event': {
        if (m.parent_tool_use_id) return;
        const e = m.event;
        if (e.type !== 'content_block_delta' || e.delta.type !== 'text_delta') return;
        this.t = { ...this.t, live: this.t.live + e.delta.text };
        break;
      }
      case 'rate_limit_event': {
        const r = m.rate_limit_info;
        if (r.status !== 'rejected' || r.isUsingOverage) return;
        this.limitAt = r.resetsAt === undefined ? undefined : r.resetsAt < 1e12 ? r.resetsAt * 1000 : r.resetsAt;
        this.failure = this.limit();
        return;
      }
      case 'assistant':
        if (m.error) {
          this.failure = m.error === 'rate_limit' ? this.limit()
            : m.error === 'authentication_failed' ? { kind: 'signin' }
              : { kind: 'stopped', detail: saidBy(m) };
          return; // shown as the question above the chat, not as something the agent said
        }
        this.t = applyLine(this.t, m, this.running);
        if (!m.parent_tool_use_id) this.lastSaid = saidBy(m) || this.lastSaid;
        break;
      case 'user':
        // The words the person sent are in the timeline already; only results of tools come from here.
        if (Array.isArray(m.message.content)) {
          const results = m.message.content.filter((b) => b.type === 'tool_result');
          this.t = applyLine(this.t, { ...m, message: { content: results } }, this.running);
          void this.look();
        }
        break;
      case 'result':
        this.ended(m);
        break;
      default:
        return;
    }
    this.touch();
  }

  private ended(m: Extract<SDKMessage, { type: 'result' }>) {
    this.dropPending('The turn ended.');
    if (m.is_error && this.failure === null && m.subtype !== 'success') {
      const why = m.errors.join('\n');
      this.failure = OFFLINE.test(why) ? { kind: 'offline' } : { kind: 'stopped', ...(why ? { detail: why } : {}) };
    }
    if (m.is_error && this.failure) { this.halt(this.failure); return; }
    this.failure = null;
    this.t = cut(this.t);
    this.closing = askFrom(this.lastSaid, this.nextId());
    this.info.state = this.closing ? 'needs-you' : 'quiet';
    // One last look, so the card shows what is there now that the agent stopped.
    if (this.lookAgain) { clearTimeout(this.lookAgain); this.lookAgain = null; }
    void this.look();
  }

  private limit(): Trouble { return { kind: 'limit', ...(this.limitAt ? { resetsAt: this.limitAt } : {}) }; }

  private halt(trouble: Trouble) {
    this.dropPending('The session stopped.');
    this.t = add(cut(this.t), { id: `t${this.nextId()}`, kind: 'trouble', trouble });
    this.trouble = trouble;
    this.info.state = 'needs-you';
  }

  private async recover(key: string) {
    if (key === 'go-on') this.send(GO_ON, false);
    if (key === 'later' && this.trouble?.kind === 'limit' && this.trouble.resetsAt) {
      this.info.wakeAt = this.trouble.resetsAt;
      this.info.state = 'waiting';
      this.trouble = null;
      this.sleepUntil(this.info.wakeAt);
      this.touch();
    }
    if (key === 'sign-in' && await this.tools.signIn()) {
      // The old process still holds the old sign-in.
      const run = this.run;
      this.run = null;
      run?.inbox.close();
      run?.abort.abort();
      this.send(GO_ON, false);
    }
  }

  private sleepUntil(at: number) {
    if (this.timer) clearTimeout(this.timer);
    const left = at - this.now();
    this.timer = setTimeout(() => { if (at > this.now()) this.sleepUntil(at); else void this.wakeUp(); }, wait(Math.max(left, 0) + 1000));
    this.timer.unref?.();
  }

  /** Reads the earlier conversation back before it goes on: once new steps are in, it can't be put above them anymore. */
  private async wakeUp() {
    await this.load();
    if (this.info.state === 'waiting') this.send(GO_ON, false);
  }

  private mayUse(tool: string, input: Record<string, unknown>, o: Parameters<CanUseTool>[2]): Promise<PermissionResult> {
    return new Promise((settle) => {
      const p: Pending = { tool, input, settle, answers: {}, question: this.questionFor(tool, input, Boolean(o.suggestions?.length)), ...(o.suggestions ? { suggestions: o.suggestions } : {}) };
      this.pending.push(p);
      o.signal.addEventListener('abort', () => {
        if (!this.pending.includes(p)) return;
        this.pending = this.pending.filter((x) => x !== p);
        settle({ behavior: 'deny', message: 'Cancelled.' });
        this.afterPending();
      });
      this.info.state = 'needs-you';
      this.touch();
    });
  }

  private questionFor(tool: string, input: Record<string, unknown>, canAlways: boolean, nth = 0): Question {
    const id = this.nextId();
    const asks = input.questions as Ask[] | undefined;
    const ask = tool === 'AskUserQuestion' ? asks?.[nth] : undefined;
    if (ask) {
      return {
        kind: 'pick', id, title: ask.question, many: Boolean(ask.multiSelect), nth: nth + 1, of: asks!.length,
        choices: ask.options.map((c) => ({ key: c.label, label: c.label, ...(c.description ? { hint: c.description } : {}) })),
      };
    }
    if (tool === 'ExitPlanMode') {
      return {
        kind: 'plan', id, title: 'Is this the plan?', plan: typeof input.plan === 'string' ? input.plan : '',
        choices: [{ key: 'no', label: 'Not yet' }, { key: 'yes', label: 'Yes, build it', main: true }],
      };
    }
    const s = stepFor('', tool, input);
    const title = { change: 'May it change this file?', run: 'May it run this?', web: 'May it look this up?', read: 'May it read this file?', search: 'May it search here?', helper: 'May it send a helper?', other: `May it use ${s.label}?` }[s.kind];
    const choices: Choice[] = [{ key: 'no', label: 'No' }];
    if (canAlways) choices.push({ key: 'always', label: 'Yes, and don’t ask again' });
    choices.push({ key: 'yes', label: 'Yes', main: true });
    return { kind: 'allow', id, title, detail: s.detail ?? (typeof input.file_path === 'string' ? input.file_path : s.kind === 'other' ? JSON.stringify(input).slice(0, 400) : s.label), choices };
  }

  private settle(p: Pending, keys: string[]) {
    const q = p.question;
    if (q.kind === 'pick') {
      if (!keys.length) return;
      p.answers[q.title] = keys.join(', ');
      if (q.nth < q.of) { p.question = this.questionFor(p.tool, p.input, false, q.nth); this.touch(); return; }
      this.t = youSaid(this.t, Object.values(p.answers).join('\n'));
      this.finish(p, { behavior: 'allow', updatedInput: { ...p.input, answers: p.answers } });
      return;
    }
    const key = keys[0];
    if (key === 'no') this.finish(p, { behavior: 'deny', message: q.kind === 'plan' ? 'Not yet. Ask what should change in the plan.' : 'The person said no. Ask what they want instead, and do not try another way to do the same.' });
    else if (key === 'always') this.finish(p, { behavior: 'allow', updatedInput: p.input, ...(p.suggestions ? { updatedPermissions: p.suggestions } : {}) });
    else if (key === 'yes') this.finish(p, { behavior: 'allow', updatedInput: p.input });
  }

  private finish(p: Pending, r: PermissionResult) {
    this.pending = this.pending.filter((x) => x !== p);
    p.settle(r);
    this.afterPending();
  }

  private afterPending() {
    if (!this.pending.length && this.info.state === 'needs-you') this.info.state = 'working';
    this.touch();
  }

  private dropPending(message: string) {
    const all = this.pending;
    this.pending = [];
    for (const p of all) p.settle({ behavior: 'deny', message });
  }

  private troubleQuestion(t: Trouble): Question {
    const id = `trouble-${t.kind}-${this.asked}`;
    const go: Choice = { key: 'go-on', label: 'Go on', main: true };
    switch (t.kind) {
      case 'limit': return {
        kind: 'trouble', id, title: 'Your Claude plan is used up for now', detail: 'Everything so far is saved.',
        choices: t.resetsAt ? [{ key: 'go-on', label: 'Try now' }, { key: 'later', label: `Go on by itself at ${clock(t.resetsAt, this.now())}`, main: true }] : [{ ...go, label: 'Try again' }],
      };
      case 'signin': return { kind: 'trouble', id, title: 'Claude needs you to sign in', detail: 'You sign in on Claude’s own page. This program never sees your password.', choices: [{ key: 'sign-in', label: 'Sign in', main: true }] };
      case 'offline': return { kind: 'trouble', id, title: 'No connection to Claude', detail: 'Everything so far is saved.', choices: [{ ...go, label: 'Try again' }] };
      case 'stopped': return { kind: 'trouble', id, title: 'It stopped halfway', detail: 'What was finished is still there. It checks that first.', choices: [go] };
    }
  }

  private touch() {
    // Before the timeline is read back it knows no stages; after a run of the checks an empty list means they are not green anymore.
    if (this.t.stages.length || this.t.items.some((it) => it.kind === 'checks')) this.info.stages = this.t.stages;
    this.info.updated = this.now();
    this.tools.changed(this);
  }
}

const saidBy = (m: Extract<SDKMessage, { type: 'assistant' }>) =>
  m.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

const lastWords = (lines: Line[]) => {
  const last = lines.findLast((l) => l.type === 'assistant' && !l.parent_tool_use_id && saidBy(l as never));
  return last ? saidBy(last as never) : '';
};
