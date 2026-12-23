import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CanUseTool, Options, PermissionResult, Query, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Agent, Around, Changes, Choice, Effect, Item, Model, Point, Pointed, Question, Remark, SessionInfo, SessionView, Spot, Trouble, Story } from '../shared/types';
import { NAMES } from '../shared/agents';
import { askFrom } from './ask';
import { accepted, askedFor, choices, CHOSE, differs, open } from './intent';
import { withChoices, withoutPointed, withHanded, withDrawing, withPointed, withRemarks, withSwap } from './pointed';
import { cameIn } from './legs';
import { CHANGED, pointsOf } from './ways';
import { FIX } from './second';
import { find, madeOf, together } from './made';
import { add, applyLine, cut, empty, withChanges, withEffect, withIntent, withoutChanges, withoutReading, withSecond, stuckOn, youSaid, type Line, type Running, type Timeline } from './timeline';
import { stepFor, WORDS } from './steps';
import { nameOf } from './changes';

export type AgentQuery = (p: { prompt: AsyncIterable<SDKUserMessage>; options?: Options }) => Pick<Query, 'interrupt'> & Partial<Pick<Query, 'setPermissionMode' | 'setModel' | 'supportedModels'>> & AsyncIterable<SDKMessage>;

export interface Tools {
  query: AgentQuery;
  history: (agentId: string, project: string) => Promise<Line[]>;
  /** Opens the agent in a terminal of the person's own, in the project. */
  terminal?: (info: SessionInfo) => void;
  /** Opens the agent's own sign-in page; true when the person is signed in afterwards. */
  signIn: () => Promise<boolean>;
  changed: (s: Session) => void;
  /** Keeps a copy of a picture or plan this session made. */
  shelve?: (session: string, id: string, src: string) => void;
  /** What a session's folder changed since it left main; null when there is nothing to see. */
  look?: (project: string, topic: string, touches: string[]) => Promise<Changes | null>;
  /** Reads the change back and lays it beside what was asked. */
  compare?: (project: string, changes: Changes, asked: string) => Promise<Point[]>;
  /** The other agent with what it needs to take the work over; null when it isn't on this computer. */
  other?: () => { agent: Agent; tools: Tools; /** The model the person picked for it. */ wants?: string | undefined } | null;
  /** The sessions beside this one, whether two of them change the same place, and a way to reach one. */
  beside?: { others: (info: SessionInfo) => SessionInfo[]; clash: (project: string, a: Changes, b: Changes) => Promise<string[]>; tell: (id: string, words: string) => void };
  /** The agent that didn't build it, when it is on this computer, and its look at the change. */
  second?: { by: () => Agent | null; look: (project: string, changes: Changes, asked: string) => Promise<Remark[]> };
  /** Measures what the change did to the shape of the code; null when it touched none of the app. */
  weigh?: (project: string, changes: Changes) => Promise<Effect | null>;
  /** What the person set aside about the project's code, over all its sessions. Without it no warning is brought up. */
  quiet?: { has: (project: string, spot: Spot) => boolean; keep: (project: string, spot: Spot) => void };
  around?: (project: string, path: string) => Promise<Around | null>;
  /** The folder with what the person pointed at in their app. The agent may read the part of its own session. */
  notes?: string;
  env?: Record<string, string | undefined>;
  /** Whether the agent asks before each step. Otherwise it goes on by itself, and a check of the agent's own holds what looks dangerous. */
  asks?: () => boolean;
  /** The models this agent offered last. */
  models?: { list: () => Model[]; keep: (all: Model[]) => void };
  now?: () => number;
}

/** Said by the buttons under a warning. */
const ROOM = 'Make room first: reshape this part before you build the card. Show me the new plan.';
const MY_STYLE = 'Use my style here: take what my style already has, and add nothing new to it.';
const NEW_STYLE = 'These new values belong in my style. Add them to my style file and its page, and use them from there.';

/** The other session is called by the name of its folder: its title can hold anyone's words. */
const WAIT = (topic: string) => `The session "${topic}" changes the same place as this one, and goes first. Leave the files you share alone until its work is on main. Then bring main in and build on top of it. Go on with the rest meanwhile.`;
const CAUSE = '/debug Find out first why this keeps failing. Change nothing until you know the cause, and tell me what it is.';
/** Said when the person lets the other agent go on. Where the work stands is in a file, because the first agent's words are in it. */
const TAKE = (from: string) => `Go on with this work where ${from} stopped. Check first what is already finished, and repeat none of it.`;

/** Said by the button under a drawing. */
const LIKE_THIS = 'Yes, build it like the drawing I picked. It is the design to follow, so no other versions of it first.';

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
interface Met { key: string; id: string; title: string; topic: string; files: string[] }
interface Ask { question: string; multiSelect?: boolean; options: { label: string; description?: string }[] }

const OFFLINE = /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|fetch failed|Connection error|Unable to connect/i;
/** "02:00", with the day in front when it is not within the next day. */
export function clock(at: number, now: number): string {
  const time = { hour: '2-digit', minute: '2-digit' } as const;
  return new Date(at).toLocaleString([], at - now > 20 * 3600_000 ? { weekday: 'long', ...time } : time);
}

const wait = (ms: number) => Math.min(ms, 2 ** 31 - 1);

export class Session {
  private t: Timeline;
  private run: Run | null = null;
  private running: Running = new Map();
  private pending: Pending[] = [];
  private closing: Question | null = null;
  private trouble: Trouble | null = null;
  /** Said, but not heard by the agent yet, because it had to ask the person something first. */
  private unheard: { text: string; person: boolean } | null = null;
  private limitAt: number | undefined;
  private lastSaid = '';
  private failure: Trouble | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private loaded = false;
  private model: string | undefined;
  private account: 'plan' | 'key' | undefined;
  private asked = 0;
  private looking = false;
  /** The items that were last searched for things it made. */
  private kept: Item[] | null = null;
  private lookOnce = false;
  /** The agent handed work over in this run of the program, so it may be read back. */
  private handed = false;
  private reading = '';
  private checking = false;
  private met: Met | null = null;
  private lookAgain: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly info: SessionInfo, private tools: Tools) {
    this.t = empty(info.card);
    // The program closed while the agent was busy: that is a stop halfway, not a session that is still working.
    if (info.state === 'working') { this.trouble = { kind: 'stopped' }; info.state = 'needs-you'; }
    // It goes on as words the program sends: a yes in it has to be given again.
    if (info.unheard) { this.trouble = info.unheard.why; this.unheard = { text: info.unheard.text, person: false }; }
    if (info.wakeAt) this.sleepUntil(info.wakeAt);
  }

  get question(): Question | null {
    return this.pending[0]?.question ?? (this.trouble ? this.troubleQuestion(this.trouble) : this.closing && (this.difference() ?? this.clash() ?? this.place() ?? (this.unread ? { ...this.closing, choices: this.closing.choices.filter((c) => c.key !== 'done' && c.key !== 'push') } as Question : this.style() ?? this.closing)));
  }

  /** Something about it changed from outside. */
  show() { this.touch(); }

  view(): SessionView {
    return {
      ...this.info, stages: this.t.stages, items: this.t.items, live: this.t.live, question: this.question,
      ...(this.t.app.url || this.t.topics.length ? { app: this.t.app } : {}),
      ...(this.model ? { model: this.model } : {}), ...(this.account ? { account: this.account } : {}),
      ...(this.tools.asks?.() ? { asks: true } : {}), ...(this.tools.models ? { models: this.tools.models.list() } : {}),
      ...(this.other ? { other: this.other } : {}),
    };
  }

  async load() {
    if (this.loaded) return;
    this.loaded = true;
    const { agentId, earlier = [], agent = 'claude' } = this.info;
    if (this.t.items.length) return;
    if (!agentId && !earlier.length) { this.unsaid(); return; }
    // each agent keeps its own part of the conversation
    const parts = [...earlier, ...(agentId ? [{ agent, agentId }] : [])];
    const other = this.tools.other?.();
    const read = await Promise.all(parts.map((p) => (p.agent === agent ? this.tools : other?.tools)?.history(p.agentId, this.info.project).catch(() => []) ?? []));
    if (this.run || this.t.items.length) return;
    // the program closed while the work was being read back, so it is read again
    if (this.info.reading) this.handed = true;
    let t = empty(this.info.card);
    const running: Running = new Map();
    read.forEach((part, i) => {
      if (i) t = add(cut(t), { id: this.nextId(), kind: 'hands', from: parts[i - 1]!.agent, to: parts[i]!.agent });
      for (const l of part) t = applyLine(t, l, running);
    });
    const lines = read.at(-1) ?? [];
    this.t = cut(t);
    const last = this.t.items.at(-1);
    // The cards with changes come from git, not from the saved session: they go where they were, above the agent's last words.
    if (this.info.changes?.length) {
      const items = last?.kind === 'say' ? this.t.items.slice(0, -1) : this.t.items;
      this.t = this.info.changes.reduce(withChanges, { ...this.t, items });
      if (last?.kind === 'say') this.t = { ...this.t, items: [...this.t.items, last] };
    }
    for (const e of this.info.effects ?? []) this.t = withEffect(this.t, e, e.topic);
    if (this.info.intent) this.t = withIntent(this.t, 'read', this.info.intent.points);
    // "nothing wrong" was about the code as it was then
    if (this.info.second && (this.info.second.remarks.length || this.info.second.key === this.lookedKey())) this.t = withSecond(this.t, 'read', this.info.second);
    if (last?.kind === 'say' || last?.kind === 'plan') { this.lastSaid = lastWords(lines); this.closing = askFrom(this.lastSaid, this.nextId()); void this.placed(); }
    // Closed while a question was open inside a turn: that turn never finished.
    else if (last && this.info.state === 'needs-you') this.trouble ??= { kind: 'stopped' };
    this.unsaid();
    this.touch();
    void this.look();
  }

  /** Puts back what the agent never heard before the program closed. */
  private unsaid() {
    const { unheard } = this.info;
    if (!unheard) return;
    const words = withoutPointed(unheard.text);
    const last = this.t.items.findLast((it) => it.kind === 'you');
    if (last?.kind !== 'you' || last.text !== words) this.t = youSaid(this.t, words);
    this.t = add(this.t, { id: `t${this.nextId()}`, kind: 'trouble', trouble: unheard.why });
    this.closing = null;
    this.touch();
  }

  /** What the person typed, or the words on the button they pressed. */
  say(text: string, pointed: (Pointed & { files: string[] })[] = []) {
    const words = text.trim();
    if (!words) return;
    this.t = youSaid(this.t, withoutPointed(words), pointed.map(({ files: _files, ...p }) => p));
    this.send(withPointed(words, pointed.flatMap((p) => p.files)), true);
  }

  async answer(id: string, keys: string[]) {
    const q = this.question;
    if (!q || q.id !== id) return; // answered already, or another question took its place
    if (q.kind === 'trouble') return this.recover(keys[0] ?? '');
    if (q.kind === 'differs') return this.choose(q.point, keys[0]);
    if (q.kind === 'clash') {
      const { met } = this;
      if (!met || !this.topic) return;
      this.heeded(met.key);
      this.met = null;
      if (keys[0] === 'wait') { this.say(WAIT(met.topic)); return; }
      if (keys[0] === 'first') this.tools.beside?.tell(met.id, WAIT(this.topic));
      this.touch();
      return;
    }
    if (q.kind === 'place') {
      this.heeded(q.heed.part);
      if (keys[0] === 'room') { this.say(ROOM); return; }
      this.tools.quiet?.keep(this.info.project, q.heed);
      this.touch();
      return;
    }
    if (q.kind === 'style') { q.values.forEach((v) => this.heeded(styleKey(v))); this.say(keys[0] === 'new' ? NEW_STYLE : MY_STYLE); return; }
    if (q.kind === 'reply') { if (q.choices.some((c) => c.key === keys[0])) this.say(keys[0]!); return; }
    const p = this.pending[0];
    if (p) this.settle(p, keys);
  }

  async stop() {
    this.dropPending('The person stopped the session.');
    this.trouble = null;
    await this.run?.query?.interrupt().catch(() => undefined);
  }

  /** Lets go of the agent, so the session can go on somewhere else. Nothing is lost: the agent keeps it. */
  close() {
    if (this.timer) clearTimeout(this.timer);
    if (this.lookAgain) clearTimeout(this.lookAgain);
    this.dropPending('The window closed.');
    const run = this.run;
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
  }

  /** The session's own name in Cairvio, once it has a folder. */
  get topic(): string | undefined { return this.t.topics.at(-1); }
  get appUrl(): string | undefined { return this.t.app.url; }

  /** One thing it made, as long as this session is open here. */
  thing(id: string): string { return find(this.t.items, this.t.album, id); }
  picture(id: string): string { return this.t.album.get(id) ?? ''; }

  /** The change a card shows, so its files can be opened. */
  changesAt(tree: string): Changes | undefined {
    return this.t.items.flatMap((it) => (it.kind === 'changes' && it.changes.tree === tree ? [it.changes] : []))[0];
  }

  /** Looks at what changed, at most once every few seconds, until the work is committed. */
  private async look(again = 3000) {
    const { look } = this.tools;
    if (this.looking) { this.lookOnce = true; return; }
    if (!look || this.lookAgain || !this.t.topics.length || this.t.stages.includes('commit')) return;
    this.looking = true;
    try {
      for (const topic of this.t.topics) {
        const c = await look(this.info.project, topic, this.t.touches).catch(() => null);
        if (!c || this.t.stages.includes('commit')) continue;
        const others = (this.info.changes ?? []).filter((x) => x.topic !== topic);
        if (!c.areas.length) {
          // Undone, or on main already: main moved along in that case, and the card stays.
          if (this.info.changes?.find((x) => x.topic === topic)?.base !== c.base) continue;
          this.t = withEffect(withoutChanges(this.t, topic), null, topic);
          this.info.changes = others;
          this.info.effects = (this.info.effects ?? []).filter((e) => e.topic !== topic);
          continue;
        }
        this.t = withChanges(this.t, c);
        this.info.changes = [...others, c];
      }
    } finally {
      this.looking = false;
    }
    this.touch();
    if (this.info.state !== 'working') {
      // The agent stopped while this look was busy, so it may have missed the last edit.
      if (this.lookOnce) { this.lookOnce = false; void this.look(); } else { void this.compare(); void this.weigh(); void this.meet(); }
      return;
    }
    this.lookOnce = false;
    this.lookAgain = setTimeout(() => { this.lookAgain = null; void this.look(); }, again);
    this.lookAgain.unref?.();
  }

  /** The first difference without an answer. It comes before the hand-over's own question: a "done" would accept it unseen. */
  private difference(): Question | null {
    const { intent } = this.info;
    return intent && !this.t.stages.includes('commit') && intent.key === this.readKey() ? differs(intent.points, `d${intent.key}`) : null;
  }

  /** Whether another session changes the same place. Each pair is asked about once. */
  private async meet() {
    const { beside } = this.tools;
    const c = this.info.changes?.at(-1);
    if (!beside || !c || this.t.stages.includes('commit')) return;
    let met: Met | null = null;
    for (const o of beside.others(this.info)) {
      const theirs = o.stages.includes('commit') ? undefined : o.changes?.at(-1);
      const key = `clash ${o.id}`;
      if (!theirs || theirs.topic === c.topic || this.info.heeded?.includes(key) || o.heeded?.includes(`clash ${this.info.id}`)) continue;
      const files = await beside.clash(this.info.project, c, theirs).catch(() => []);
      if (files.length) { met = { key, id: o.id, title: o.title, topic: theirs.topic, files }; break; }
    }
    if (c !== this.info.changes?.at(-1) || met?.key === this.met?.key) return;
    this.met = met;
    this.touch();
  }

  private clash(): Question | null {
    const { met } = this;
    if (!met || this.t.stages.includes('commit') || this.info.heeded?.includes(met.key)) return null;
    // answered in the other session meanwhile
    if (this.tools.beside?.others(this.info).find((o) => o.id === met.id)?.heeded?.includes(`clash ${this.info.id}`)) return null;
    return {
      kind: 'clash', id: met.key, title: 'Another session changes the same place', other: { id: met.id, title: met.title }, files: met.files,
      choices: [{ key: 'wait', label: 'The other one first' }, { key: 'first', label: 'This one first' }, { key: 'join', label: 'Let both go on', main: true }],
    };
  }

  private heeded(what: string) { this.info.heeded = [...(this.info.heeded ?? []), what]; }

  /** The card lands in a spot that Cairvio warns about, and there is a plan to say yes to: the moment to make room first. */
  private place(): Question | null {
    const { heed } = this.t;
    const { quiet } = this.tools;
    if (!heed || !quiet || this.t.stages.length || !this.t.items.some((it) => it.kind === 'plan' && it.state === 'open')) return null;
    if (this.info.card && heed.card && heed.card !== this.info.card) return null;
    if (this.info.heeded?.includes(heed.part) || quiet.has(this.info.project, heed)) return null;
    const name = heed.around?.name ?? (heed.part.includes('/') ? nameOf(heed.part, {}) : heed.part);
    return {
      kind: 'place', id: `h${heed.part}`, heed, title: heed.first ? `${name} keeps causing extra work` : `This lands in a busy spot: ${name}`,
      choices: [{ key: 'room', label: 'Make room first', main: heed.first }, { key: 'go', label: 'Build it as planned', main: !heed.first }],
    };
  }

  /** The name of that spot and what hangs on it. */
  private async placed() {
    const { heed } = this.t;
    if (!heed || heed.around || !this.tools.around || !this.place()) return;
    const around = await this.tools.around(this.info.project, heed.part).catch(() => null);
    if (!around || this.t.heed !== heed) return;
    this.t = { ...this.t, heed: { ...heed, around } };
    this.touch();
  }

  /** The checks found values that the style doesn't have, and the work is handed over. Each value is asked about once. */
  private style(): Question | null {
    const drifted = this.t.drifted.filter((v) => !this.info.heeded?.includes(styleKey(v)));
    if (!this.tools.quiet || !drifted.length || !this.t.topics.length || this.t.stages.includes('commit')) return null;
    return {
      kind: 'style', id: `y${drifted.map(styleKey).join(', ')}`, values: drifted, title: drifted.length === 1 ? 'One thing here isn’t in your style' : `${drifted.length} things here aren’t in your style`,
      choices: [{ key: 'mine', label: 'Use my style' }, { key: 'new', label: 'Make it part of my style' }],
    };
  }

  /** What each change did to the shape of the code. It costs nothing of the plan, so it runs at every stop. */
  private async weigh() {
    const { weigh } = this.tools;
    if (!weigh) return;
    for (const c of this.info.changes ?? []) {
      const code = c.code ?? c.tree;
      if (this.info.effects?.some((e) => e.topic === c.topic && e.code === code)) continue;
      const effect = code ? await weigh(this.info.project, c).catch(() => null) : null;
      if (!this.info.changes?.includes(c)) continue; // it changed meanwhile, and the next stop measures that
      this.info.effects = [...(this.info.effects ?? []).filter((e) => e.topic !== c.topic), ...(effect ? [effect] : [])];
      this.t = withEffect(this.t, effect, c.topic);
      this.touch();
    }
  }

  /** What a reading was about: the code, and what the person changed in the plan since. */
  private readKey() { const key = this.changeKey(); return key && this.info.swaps ? `${key} ${this.info.swaps.map((x) => `${x.point}\n${x.to}`).join('\n')}` : key; }

  private changeKey() { return (this.info.changes ?? []).map((c) => c.code ?? c.tree).filter(Boolean).sort().join(' '); }

  /** What another agent looked at: also the tests and the docs, because it reads those too. */
  private lookedKey() { return (this.info.changes ?? []).map((c) => c.tree).sort().join(' '); }

  private get planned() { return this.t.stages.includes('plan') || this.t.stages.includes('build') || this.t.items.some((it) => it.kind === 'plan' && it.state === 'approved'); }

  /** The reading of handed-over work is still busy, or about to start: no button says "done" yet. Typing it still works. */
  private get unread() {
    return Boolean(this.tools.compare) && this.handed && this.planned && !this.t.stages.includes('commit') && (this.looking || this.reading !== '');
  }

  /** Once per change, after a hand-over of planned work: a fresh agent reads the code back, and what it finds stands beside the request. */
  private async compare() {
    const { compare } = this.tools;
    const key = this.readKey();
    if (!compare || !key || !this.planned || !this.handed || !this.closing || this.t.stages.includes('commit') || this.reading === key || this.info.intent?.key === key) return;
    this.reading = key;
    this.info.reading = true;
    const kept = this.info.intent?.kept ?? [];
    const asked = askedFor(this.info.title, this.t.items, kept, this.info.swaps);
    this.t = withIntent(this.t, 'reading');
    this.touch();
    const found = await Promise.all((this.info.changes ?? []).map((c) => compare(this.info.project, c, asked))).catch(() => null);
    if (this.reading !== key) return; // the work changed meanwhile, and a newer reading is busy
    this.reading = '';
    delete this.info.reading;
    if (key !== this.readKey()) { this.t = withoutReading(this.t); this.touch(); return; }
    if (found) this.info.intent = { key, points: found.flat(), kept };
    this.t = withIntent(this.t, found ? 'read' : 'failed', found?.flat() ?? []);
    this.touch();
  }

  /** An engine this work waited for is ready. It goes on by itself, unless something else is open here first. */
  legCame(session: string, version: string) {
    this.info.legs = (this.info.legs ?? []).map((l) => (l.session === session && l.state === 'busy' ? { ...l, state: 'ready' as const, ...(version ? { version } : {}) } : l));
    this.touch();
    this.takeLegs();
  }

  /** The person doesn't want to wait longer for this engine. */
  legGo(session: string) {
    this.info.legs = (this.info.legs ?? []).map((l) => (l.session === session && l.state === 'busy' ? { ...l, state: 'ready' as const, byHand: true as const } : l));
    this.touch();
    this.takeLegs();
  }

  /** Tells the agent about what is ready, once, when all of it is there and nothing waits for the person's answer to a tool or a trouble. */
  private takeLegs() {
    const { legs = [] } = this.info;
    if (!legs.some((l) => l.state === 'ready') || legs.some((l) => l.state === 'busy') || this.pending.length || this.trouble || this.info.wakeAt) return;
    for (const l of legs) if (l.state === 'ready') this.t = add(this.t, { id: this.nextId(), kind: 'came', name: l.name, ...(l.version ? { version: l.version } : {}), ...(l.byHand ? { byHand: true } : {}) });
    this.info.legs = legs.map((l) => ({ ...l, state: 'taken' as const }));
    this.send(legs.filter((l) => l.state === 'ready').map(cameIn).join('\n'), false);
  }

  /** Who can check the change now: work that stands still, isn't committed, and wasn't checked as it is. */
  private get other(): Agent | null {
    const key = this.lookedKey();
    if (!key || this.checking || this.info.state === 'working' || this.t.stages.includes('commit') || this.info.second?.key === key) return null;
    return this.tools.second?.by() ?? null;
  }

  /** The other agent looks for mistakes, only when the person asks for it: it costs some of that agent's plan. */
  async secondLook() {
    const by = this.other;
    if (!by) return;
    const key = this.lookedKey();
    const asked = this.request;
    this.checking = true;
    this.t = withSecond(this.t, 'reading', { by, remarks: [] });
    this.touch();
    const found = await Promise.all((this.info.changes ?? []).map((c) => this.tools.second!.look(this.info.project, c, asked))).then((all) => all.flat(), () => null);
    this.checking = false;
    // the work went on meanwhile, so what it read is not what is there now
    if (key !== this.lookedKey()) this.t = withSecond(this.t, null, { by, remarks: [] });
    else {
      if (found) this.info.second = { by, key, remarks: found };
      this.t = withSecond(this.t, found ? 'read' : 'failed', { by, remarks: found ?? [] });
    }
    this.touch();
  }

  get request(): string { return askedFor(this.info.title, this.t.items, this.info.intent?.kept ?? [], this.info.swaps); }
  told(code: string, story: Story) {
    this.info.stories = Object.fromEntries([...Object.entries(this.info.stories ?? {}).filter(([k]) => k !== code), [code, story]].slice(-3));
    this.touch();
  }

  /** Sends the remarks the person picked to the agent that does the work. */
  fix(picked: number[]) {
    const { second } = this.info;
    const { notes } = this.tools;
    const sent = second?.remarks.flatMap((_, i) => (picked.includes(i) ? [i] : [])) ?? [];
    if (!second || second.sent || !sent.length || !notes || this.t.stages.includes('commit')) return;
    this.info.second = { ...second, sent };
    this.t = withSecond(this.t, 'read', this.info.second);
    this.tell(FIX, `remarks-${this.now()}.json`, sent.map((i) => second.remarks[i]), withRemarks);
  }

  /** The plan the person said yes to, or the one that waits for it. */
  get plan(): string { const p = this.t.items.findLast((it) => it.kind === 'plan' && it.state !== 'older'); return p?.kind === 'plan' ? p.text : ''; }

  /** Changes one point of the plan, also while the agent works. */
  instead(point: string, to: string) {
    const { notes } = this.tools;
    const [was, now] = [point.trim(), to.trim()];
    if (!notes || !was || !now || !pointsOf(this.plan).includes(was) || this.t.stages.includes('commit')) return;
    this.info.swaps = [...(this.info.swaps ?? []).filter((s) => s.point !== was), { point: was, to: now }];
    this.tell(CHANGED, `instead-${this.now()}.json`, { inThePlan: was, instead: now }, withSwap);
  }

  /** The person's words with a file beside them, for what isn't their own words. */
  private tell(words: string, name: string, about: unknown, how: (text: string, file: string) => string) {
    const folder = join(this.tools.notes!, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, name);
    writeFileSync(file, JSON.stringify(about, null, 2));
    this.t = youSaid(this.t, words);
    this.send(how(words, file), true);
  }

  /** Has it built like the drawing the person picked. The button that calls this says yes to an open plan too. */
  drawn(version: string, files: string[]) {
    if (!this.info.concepts || this.t.stages.includes('commit')) return;
    const waits = this.t.items.some((it) => it.kind === 'plan' && it.state === 'open');
    // it would be a yes to a plan the person didn't see drawn
    if (waits && this.info.concepts.plan !== this.plan) throw Error('The plan changed after this was drawn. Have it drawn again first.');
    this.info.concepts = { ...this.info.concepts, picked: version };
    const words = waits ? LIKE_THIS : `${LIKE_THIS.slice(5, 6).toUpperCase()}${LIKE_THIS.slice(6)}`;
    this.t = youSaid(this.t, words);
    this.send(withDrawing(words, files), true);
  }

  /** Keeps the person's answer to one difference; after the last one, the agent gets them all. */
  private choose(point: Point, key: string | undefined) {
    const { intent } = this.info;
    if (!intent || (key !== 'asked' && key !== 'code')) return;
    const points = intent.points.map((p) => (p === point ? { ...p, right: key } as Point : p));
    this.info.intent = { ...intent, points, ...(open(points).length ? {} : { kept: [...intent.kept, ...accepted(points)] }) };
    this.t = withIntent(this.t, 'read', points);
    if (open(points).length || !this.tools.notes) { this.touch(); return; }
    const folder = join(this.tools.notes, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `choices-${this.now()}.json`);
    writeFileSync(file, choices(points, 'the plan'));
    this.t = youSaid(this.t, CHOSE);
    this.send(withChoices(CHOSE, file), true);
  }

  private nextId() { return `q${++this.asked}`; }
  private now() { return (this.tools.now ?? Date.now)(); }

  private send(text: string, person: boolean) {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    delete this.info.wakeAt;
    this.trouble = null;
    this.closing = null;
    this.failure = null;
    this.t = { ...this.t, fails: {} };
    // Typing instead of choosing: the open question is withdrawn, and the words go to the agent.
    this.dropPending('The person answered in their own words. Read their message.');
    this.info.state = 'working';
    this.unheard = { text, person };
    if (person || text === this.info.unheard?.text) this.info.unheard = { text, why: { kind: 'stopped' } };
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

  /** The person chose whether it asks before each step. Claude follows at once, Codex from its next turn. */
  asksChanged() {
    void this.run?.query?.setPermissionMode?.(this.tools.asks?.() ? 'default' : 'auto').catch(() => undefined);
    this.touch();
  }

  /** Goes on with another model from the next step; without one, with what the agent takes itself. */
  async useModel(value?: string) {
    if (value && !this.tools.models?.list().some((m) => m.value === value)) return;
    if (value) this.info.wants = value; else delete this.info.wants;
    await this.run?.query?.setModel?.(value);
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
      const notes = this.tools.notes && join(this.tools.notes, this.info.id);
      if (notes) mkdirSync(notes, { recursive: true });
      run.query = this.tools.query({
        prompt: run.inbox,
        options: {
          cwd: this.info.project,
          abortController: run.abort,
          systemPrompt: { type: 'preset', preset: 'claude_code' },
          settingSources: ['user', 'project', 'local'],
          includePartialMessages: true,
          canUseTool: (tool, input, o) => this.mayUse(tool, input, o),
          permissionMode: this.tools.asks?.() ? 'default' : 'auto',
          askWhenAutoModeCannotCheck: true,
          ...(this.info.wants ? { model: this.info.wants } : {}),
          stderr: (d) => { stderr = (stderr + d).slice(-2000); },
          ...(this.info.agentId ? { resume: this.info.agentId } : {}),
          ...(notes ? { additionalDirectories: [notes] } : {}),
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
        if (m.subtype === 'permission_denied') {
          // its own check said no without asking the person, who would otherwise only see a step that failed
          const why = m.decision_reason?.trim();
          if (m.decision_reason_type === 'rule') {
            // a rule the person set themself: words in the chat can't lift it
            this.t = add(this.t, { id: `held-${m.uuid}`, kind: 'say', text: `**Held back.** A rule in your own settings didn’t let a step go through${why ? `: ${why}` : '.'}\n\nIf you do want it, change that rule first.` });
            break;
          }
          this.t = add(this.t, { id: `held-${m.uuid}`, kind: 'say', text: `**Held back.** ${NAMES[this.info.agent ?? 'claude'].full}’s own check didn’t let a step go through${why ? `: ${why}` : '.'}\n\nIf you do want it, say so in your own words.` });
          break;
        }
        if (m.subtype !== 'init') return;
        this.model = m.model;
        this.account = m.apiKeySource === 'none' || m.apiKeySource === 'oauth' ? 'plan' : 'key';
        void this.run?.query?.supportedModels?.().then((all) => {
          this.tools.models?.keep(all.map((x) => ({ value: x.value, name: x.displayName, about: x.description, ...(x.resolvedModel ? { full: x.resolvedModel } : {}) })));
          this.touch();
        }).catch(() => undefined);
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
        if (!('unheard' in m)) { this.unheard = null; delete this.info.unheard; }
        if (m.error) {
          this.failure = m.error === 'rate_limit' ? this.limit()
            : m.error === 'authentication_failed' ? { kind: 'signin' }
              : (m.error as string) === 'hooks' ? { kind: 'hooks' }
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
          this.enough();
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

  /** The same mistake three times in a row: it stops by itself, because more tries only cost time and plan. */
  private enough() {
    const what = stuckOn(this.t);
    if (!what || this.failure || !this.run) return;
    this.failure = { kind: 'stuck', what };
    void this.run.query?.interrupt().catch(() => undefined);
  }

  private ended(m: Extract<SDKMessage, { type: 'result' }>) {
    this.dropPending('The turn ended.');
    if (m.is_error && this.failure === null && m.subtype !== 'success') {
      const why = m.errors.join('\n');
      this.failure = OFFLINE.test(why) ? { kind: 'offline' } : { kind: 'stopped', ...(why ? { detail: why } : {}) };
    }
    if ((m.is_error || this.failure?.kind === 'stuck') && this.failure) { this.halt(this.failure); return; }
    this.failure = null;
    this.t = cut(this.t);
    this.closing = askFrom(this.lastSaid, this.nextId());
    this.info.state = this.closing ? 'needs-you' : 'quiet';
    this.handed = true;
    void this.placed();
    this.takeLegs();
    // One last look, so the card shows what is there now that the agent stopped.
    if (this.lookAgain) { clearTimeout(this.lookAgain); this.lookAgain = null; }
    void this.look();
  }

  private limit(): Trouble { return { kind: 'limit', ...(this.limitAt ? { resetsAt: this.limitAt } : {}) }; }

  private halt(trouble: Trouble) {
    this.dropPending('The session stopped.');
    this.t = add(cut(this.t), { id: `t${this.nextId()}`, kind: 'trouble', trouble, by: this.info.agent ?? 'claude' });
    this.trouble = trouble;
    if (this.info.unheard) this.info.unheard = { ...this.info.unheard, why: trouble };
    this.info.state = 'needs-you';
  }

  /** The other agent takes the work over, in the same session. The first one keeps its own part of the conversation. */
  private handOver() {
    const next = this.tools.other?.();
    const { notes } = this.tools;
    if (!next || !notes) return;
    const { trouble, unheard, run } = this;
    const from = this.info.agent ?? 'claude';
    this.run = null;
    run?.inbox.close();
    run?.abort.abort();
    this.running = new Map();
    this.tools = next.tools;
    if (this.info.agentId) this.info.earlier = [...(this.info.earlier ?? []), { agent: from, agentId: this.info.agentId }];
    delete this.info.agentId;
    // the model of the first one means nothing to the other
    if (next.wants) this.info.wants = next.wants; else delete this.info.wants;
    if (next.agent === 'claude') delete this.info.agent; else this.info.agent = next.agent;
    delete this.model;
    delete this.account;
    this.t = add(cut(this.t), { id: this.nextId(), kind: 'hands', from, to: next.agent });
    // nothing was done yet, so the other one simply gets the same words
    const missed = unheard && unheard.text !== GO_ON ? unheard : null;
    if (missed && !this.t.items.some((it) => it.kind === 'work')) { this.send(missed.text, missed.person); return; }
    const folder = join(notes, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `handed-${this.now()}.json`);
    const steps = this.t.items.flatMap((it) => (it.kind === 'work' ? it.steps : [])).slice(-40).map((s) => `${WORDS[s.kind][0]}: ${s.label}${s.state === 'failed' ? ' (did not work)' : ''}`);
    writeFileSync(file, JSON.stringify({
      whatWasAsked: this.request, sessionFolder: this.t.topics.at(-1) ?? 'none yet', reached: this.t.stages,
      changedFiles: (this.info.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files.map((f) => f.path))), lastSteps: steps, lastWords: this.lastSaid,
      ...(trouble ? { whyItStopped: trouble } : {}),
      // with the files that came along, like the remarks the person picked
      // after a restart too: here it is only something to read, so it never counts as a yes
      ...(missed ? { notHeardYet: missed.text } : {}),
    }, null, 2));
    const words = `${this.info.card ? `/work ${this.info.card} ` : ''}${TAKE(NAMES[from].short)}${trouble?.kind === 'stuck' ? ' Find out first why it keeps failing.' : ''}${missed?.person ? `\n\nWhat ${NAMES[from].short} didn’t hear anymore: ${withoutPointed(missed.text)}` : ''}`;
    this.t = youSaid(this.t, words);
    this.send(withHanded(words, file), true);
  }

  /** Says once more what the agent never heard, or lets it go on. */
  private again() {
    const { unheard } = this;
    this.send(unheard?.text ?? GO_ON, unheard?.person ?? false);
  }

  private async recover(key: string) {
    if (key === 'hand') { this.handOver(); return; }
    if (key === 'cause') { this.say(CAUSE); return; }
    if (key === 'terminal') { this.tools.terminal?.(this.info); return; }
    if (key === 'go-on' && this.trouble?.kind === 'hooks') {
      // a fresh start of the agent reads what the person approved meanwhile, and gets the same words again
      this.run?.inbox.close();
      this.run = null;
      this.again();
    } else if (key === 'go-on') this.again();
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
      this.again();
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
    // It says this by itself, so it holds no yes, also when the person's words had one. Codex can't see who said something, so
    // there only words without a yes in them go out.
    if (this.info.state === 'waiting') this.send(this.info.agent === 'codex' ? GO_ON : this.unheard?.text ?? GO_ON, false);
  }

  private mayUse(tool: string, input: Record<string, unknown>, o: Parameters<CanUseTool>[2]): Promise<PermissionResult> {
    // a yes to a call that auto mode couldn't check, or that may not be remembered, counts for that call only
    const always = o.autoModeUnchecked || o.suppressAlwaysAllowRule ? undefined : o.suggestions;
    return new Promise((settle) => {
      const p: Pending = { tool, input, settle, answers: {}, question: this.questionFor(tool, input, Boolean(always?.length), 0, this.tools.asks?.() ? undefined : o.decisionReason), ...(always ? { suggestions: always } : {}) };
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

  private questionFor(tool: string, input: Record<string, unknown>, canAlways: boolean, nth = 0, reason?: string): Question {
    const why = typeof input.why === 'string' && input.why ? input.why : reason;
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
    return { kind: 'allow', id, title, detail: s.detail ?? (typeof input.file_path === 'string' ? input.file_path : s.kind === 'other' ? JSON.stringify(input).slice(0, 400) : s.label), ...(why ? { why: why.slice(0, 300) } : {}), choices };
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
    const { short, full } = NAMES[this.info.agent ?? 'claude'];
    const go: Choice = { key: 'go-on', label: 'Go on', main: true };
    const other = this.tools.other?.();
    const hand: Choice[] = other ? [{ key: 'hand', label: t.kind === 'stuck' ? `Let ${NAMES[other.agent].short} look` : `Go on with ${NAMES[other.agent].short}` }] : [];
    switch (t.kind) {
      case 'limit': return {
        kind: 'trouble', id, title: `Your ${short} plan is used up for now`, detail: 'Everything so far is saved.',
        choices: t.resetsAt ? [{ key: 'go-on', label: 'Try now' }, ...hand, { key: 'later', label: `Go on by itself at ${clock(t.resetsAt, this.now())}`, main: true }] : [...hand, { ...go, label: 'Try again' }],
      };
      case 'signin': return { kind: 'trouble', id, title: `${short} needs you to sign in`, detail: `You sign in on ${short}’s own page. This program never sees your password.`, choices: [...hand, { key: 'sign-in', label: 'Sign in', main: true }] };
      case 'hooks': return {
        kind: 'trouble', id, title: `${full} doesn’t follow Cairvio’s stop points here yet`,
        detail: `Until you approve them, a commit would not wait for your yes. Open ${full}, type /hooks and approve them there. Then check again. Nothing to approve there? Then one is missing, and “cairvio doctor” says which.`,
        choices: [{ key: 'go-on', label: 'Check again' }, ...hand, { key: 'terminal', label: `Open ${full}`, main: true }],
      };
      case 'offline': return { kind: 'trouble', id, title: `No connection to ${short}`, detail: 'Everything so far is saved.', choices: [{ ...go, label: 'Try again' }] };
      case 'stopped': return { kind: 'trouble', id, title: 'It stopped halfway', detail: 'What was finished is still there. It checks that first.', choices: [...hand, go] };
      case 'stuck': return { kind: 'trouble', id, title: 'It keeps hitting the same mistake', detail: `“${t.what}” failed three times in a row, so it stopped. More tries only cost you time.`, choices: [{ key: 'go-on', label: 'Let it try again' }, ...hand, { key: 'cause', label: 'Find the cause first', main: true }] };
    }
  }

  private readonly shelved = new Set<string>();

  /** Keeps what it made, each thing once. */
  private collect() {
    const now = madeOf(this.t.items, this.t.album);
    if (!now.length) return;
    for (const m of now) {
      if (this.shelved.has(m.id) || m.kind === 'link') continue;
      this.shelved.add(m.id);
      this.tools.shelve?.(this.info.id, m.id, this.thing(m.id));
    }
    this.info.made = together(this.info.made, now);
  }

  private touch() {
    // Before the timeline is read back it knows no stages; after a run of the checks an empty list means they are not green anymore.
    if (this.t.stages.length || this.t.items.some((it) => it.kind === 'checks')) this.info.stages = this.t.stages;
    if (this.t.landed) this.info.landed = this.t.landed;
    if (this.kept !== this.t.items) { this.kept = this.t.items; this.collect(); }
    this.info.updated = this.now();
    this.tools.changed(this);
  }
}

const styleKey = (v: { kind: string; value: string }) => `style ${v.kind} ${v.value}`;

const saidBy = (m: Extract<SDKMessage, { type: 'assistant' }>) =>
  m.message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

const lastWords = (lines: Line[]) => {
  const last = lines.findLast((l) => l.type === 'assistant' && !l.parent_tool_use_id && saidBy(l as never));
  return last ? saidBy(last as never) : '';
};
