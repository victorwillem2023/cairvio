import type { Agent, Remark, Reviewer } from '../shared/types';
import { withRemarks } from './pointed';
import { knownOf } from './known';
import { raceSecondLook, SECOND_TIMEOUT_MS, type SecondNotice } from './review-wait';
import { FIX, repairFirst } from './second';
import { withSecond, youSaid } from './timeline';
import { Part, type Desk } from './desk';
import type { Vows } from './vows';
import { UNKEPT, type Work } from './work';

/** How often mistakes go back by themselves before the person decides. */
const MOST_REPAIRS = 2;
const MOST_LATER = 40;

/** What is new behind what was there already, each once. */
const joined = (old: Remark[] = [], more: Remark[]): Remark[] => [...old, ...more.filter((r) => !old.some((o) => o.what === r.what))].slice(-MOST_LATER);

/** The look of the other agent at finished work: when it starts, what it finds, and what goes back to be repaired. */
export class Looks extends Part {
  constructor(s: Desk, private work: Work, private vows: Vows) { super(s); }

  /** A look is busy. */
  checking = false;
  /** That look started by itself, and the yes waits for it. */
  combing = false;
  /** The last second look that failed, stopped or timed out for the current code. */
  ended: SecondNotice | null = null;

  /** Either an automatic or manual second review is running right now. */
  get active(): boolean { return this.checking || this.combing; }

  /** A second reviewer is configured and ready (or still loading from settings) to inspect this handover once the diff finishes loading. */
  get couldComb(): boolean {
    if (!this.tools.second || !this.still || this.work.failing.length) return false;
    if (this.tools.second.mayLook) return this.tools.second.mayLook(this.info.project, this.info.agent ?? 'claude');
    const by = this.tools.second.by(this.info.project, this.info.agent ?? 'claude');
    return Boolean(by && !by.full);
  }

  /** The other agent looks at the newest code by itself: still busy, or done. */
  get reviewedAgain(): 'busy' | 'done' | null { return this.work.seenNow ? 'done' : this.combs() ? 'busy' : null; }

  /** Who can check the change now: work that stands still, isn't committed, and wasn't checked as it is. */
  get other(): Reviewer | null {
    const key = this.work.lookedKey();
    if (!key || this.checking || this.info.state === 'working' || this.t.stages.includes('commit') || (this.info.second?.key === key && !this.work.partial)) return null;
    return this.tools.second?.by(this.info.project, this.info.agent ?? 'claude') ?? null;
  }

  /** The other agent looks for mistakes in the work as it is now, because the person asked. */
  async secondLook() {
    const eyes = this.other;
    if (eyes) await this.lookedAt(eyes);
  }

  /** The look that runs now, and the change it is about. */
  private glass: { code: string; by: Agent; stop: AbortController } | null = null;
  /** The change whose mistakes go back by themselves once the work stands still. */
  private due = '';
  /** The change nobody could look at. */
  private uncombed = '';

  /** Nobody waits for that look anymore: the work goes on, or the session closes. */
  dropLook() {
    this.due = '';
    this.combRun = null;
    this.combing = false;
    this.ended = null;
    if (!this.glass) return;
    this.glass.stop.abort();
    this.glass = null;
    this.checking = false;
    this.t = withSecond(this.t, null, { by: 'claude', remarks: [] });
  }

  /** The person pressed Stop while a second review was running or about to run: cancel it and note that it stopped. */
  stopLook() {
    const by = this.glass?.by ?? this.other?.agent ?? this.tools.second?.by(this.info.project, this.info.agent ?? 'claude')?.agent ?? 'codex';
    const key = this.work.lookedKey(), about = this.combKey();
    this.due = '';
    this.combRun = null;
    this.combing = false;
    if (about) this.uncombed = about;
    if (this.glass) { this.glass.stop.abort(); this.glass = null; }
    this.checking = false;
    if (key) {
      this.ended = { key, by, kind: 'stopped' };
      this.t = withSecond(this.t, 'failed', { by, remarks: [], stopped: true });
    }
    if (!this.work.weighing && !this.work.reading && !this.work.guarding) delete this.info.reading;
    this.s.syncReview();
  }

  /** What it finds stands in the session after this, unless the work went on meanwhile. After its first look it only gets what came after that. */
  private lookedAt(eyes: Reviewer): Promise<void> {
    const by = eyes.agent, key = this.work.lookedKey(), code = this.work.changeKey(), about = this.combKey(), asked = this.work.request, stop = new AbortController();
    const { looked, changes = [] } = this.info, topics = looked?.topics ?? {};
    const promises = this.vows.unsettled, still = this.info.promises?.still ?? [], known = knownOf(this.info, this.t, this.work);
    const timeoutMs = this.tools.second?.timeoutMs ?? SECOND_TIMEOUT_MS;
    this.ended = null;
    this.checking = true;
    this.t = withSecond(this.t, 'reading', { by, remarks: [] });
    const mine = { code: about, by, stop };
    this.glass = mine;
    const look = async () => {
      try {
        const work = changes.filter((c) => topics[c.topic]?.tree !== c.tree);
        const { results: all, timedOut } = await raceSecondLook(work.map(async (c) => this.tools.second!.look(this.info.project, c, asked, eyes, { promises, still, known, signal: stop.signal, ...(topics[c.topic] ? { since: topics[c.topic]! } : {}) })), stop, timeoutMs);
        if (this.glass !== mine) return;
        this.glass = null;
        this.checking = false;
        // the work went on meanwhile, so what it read is not what is there now
        if (key !== this.work.lookedKey()) { this.t = withSecond(this.t, null, { by, remarks: [] }); this.s.syncReview(); this.touch(); return; }
        const now = all.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])), was = this.info.second;
        // the rest of a look that failed halfway comes beside what that one found
        const found = this.work.partial && !was!.sent ? joined(was!.remarks, now) : now;
        // with nothing found, one that couldn't finish may not count as "no mistakes"
        const missed = all.some((r) => r.status === 'rejected'), failed = missed && !now.length;
        if (!failed) {
          this.info.second = { by, key, remarks: found, ...(missed ? { partial: true as const } : {}) };
          const seen = work.flatMap((c, i) => { const r = all[i]!; return r.status === 'fulfilled' ? [[c.topic, { tree: c.tree, base: c.base, remarks: joined(topics[c.topic]?.remarks, r.value) }] as const] : []; });
          // one that couldn't finish leaves its piece of work unseen
          this.info.looked = { code: missed ? '' : code, topics: { ...topics, ...Object.fromEntries(seen) }, repairs: this.info.looked?.repairs ?? 0 };
          const small = joined(this.info.later, found.filter((r) => r.weight === 'advice'));
          if (small.length) this.info.later = small;
        } else {
          this.ended = { key, by, kind: timedOut ? 'timed-out' : 'failed' };
          if (about) this.uncombed = about;
        }
        this.t = withSecond(this.t, failed ? 'failed' : 'read', { by, remarks: found, ...(missed ? { partial: true as const } : {}), ...(timedOut ? { timedOut: true as const } : {}) });
        this.s.syncReview();
        this.touch();
      } finally {
        if (this.glass === mine) { this.glass = null; this.checking = false; this.s.syncReview(); this.touch(); }
      }
    };
    this.s.syncReview();
    this.touch();
    return look();
  }

  /** What a look is about. After mistakes went back also the tests and the docs count: a repair can be in those alone, and a test made weaker is one of them. */
  private combKey() {
    const code = this.work.changeKey();
    return code && this.work.unlooked ? `${code} ${this.work.lookedKey()}` : code;
  }
  /** Its last words are the hand-over itself, or ask nothing: a question of the agent goes before any look. */
  get asksNothing() {
    // beside "say done" the hand-over can hold questions of its own, and a repair would take them away unanswered
    if (this.s.asksOwn) return false;
    if (this.s.handsOver) return true;
    // the commit that Cairvio offers by itself is no question of the agent
    if (this.s.closing ? !(this.s.closing.kind === 'reply' && this.s.closing.title === UNKEPT) : !this.work.changedSince) return false;
    return !/\?(?=[\s"'”’)*_]|$)/.test(this.s.lastSaid.trim().split(/\n\s*\n/).at(-1)!);
  }
  /** Handed-over work that stands still, with nothing the person has to answer first. After Stop nothing starts by itself. */
  private get still() { return this.work.planned && this.s.delivered && !this.info.halted && !this.work.halfway && !this.work.waits && this.asksNothing && !this.s.spiking && !this.s.playing && this.info.state !== 'working' && !this.t.stages.includes('commit') && !this.s.pending.length && !this.s.trouble && !this.info.wakeAt; }
  combs() {
    const key = this.combKey();
    if (this.tools.second?.mayLook && !this.tools.second.mayLook(this.info.project, this.info.agent ?? 'claude')) return false;
    return Boolean(this.tools.second && key) && this.still && !this.work.failing.length && !this.other?.full && (this.combing || this.due === key || (this.glass?.code !== key && !this.work.seenNow && this.uncombed !== key));
  }

  /** Handed-over work is looked at by the other agent before the person has to, and mistakes go back to be repaired. True when they did, or when the work isn't there anymore to go on with. */
  async comb(): Promise<boolean> {
    if (!this.combs()) return false;
    const code = this.combKey(), { closes } = this.s;
    // a look at older code says nothing about this
    if (this.combRun ? this.combRun.code !== code : this.glass && this.glass.code !== code) this.dropLook();
    if (this.due !== code) await (this.combRun ??= this.startLook(code)).end;
    return this.s.closes !== closes || this.s.left || this.sendBack();
  }
  /** The look that started by itself, from finding out who looks to what came of it. */
  private combRun: { code: string; end: Promise<void> } | null = null;

  private startLook(code: string) {
    const run = { code, end: Promise.resolve() }, change = this.work.changeKey();
    const mine = () => this.combRun === run;
    this.combing = true;
    // closing the program before this is done means doing it again after opening it
    this.info.reading = true;
    this.s.syncReview();
    this.touch();
    const go = async () => {
      try {
        // the caller has to know this run before it can end
        await null;
        // who looks is read from the project's settings, and that takes a moment the first time
        for (let i = 0; i < 20 && mine() && !this.other && this.still && (!this.tools.second?.mayLook || this.tools.second.mayLook(this.info.project, this.info.agent ?? 'claude')); i++) await new Promise((r) => { setTimeout(r, 150).unref?.(); });
        if (!mine()) return;
        const eyes = this.other;
        if (eyes && !eyes.full && this.still && code === this.combKey()) await this.lookedAt(eyes);
        if (!mine()) return;
        const now = this.combKey();
        if (this.info.second && !this.info.second.sent && this.info.second.key === this.work.lookedKey()) this.due = now;
        // it costs some of the plan, so what gave nothing isn't asked again about the same code
        if (!this.work.seenNow && this.still && change === this.work.changeKey()) this.uncombed = now;
      } finally {
        if (mine()) {
          this.combRun = null;
          this.combing = false;
          if (!this.work.weighing && !this.work.reading && !this.work.guarding) delete this.info.reading;
          this.s.syncReview();
          this.touch();
        }
      }
    };
    run.end = go();
    return run;
  }

  /** Sends the mistakes of the look at this code back, at most twice in a row. */
  private sendBack(): boolean {
    const { second, looked } = this.info, { notes } = this.tools;
    if (!this.due || this.due !== this.combKey() || !second || second.sent || !looked || !notes || !this.still) return false;
    const wrong = second.remarks.flatMap((r, i) => (r.weight === 'fix' ? [i] : []));
    this.due = '';
    if (!wrong.length || looked.repairs >= MOST_REPAIRS || this.tools.asks?.()) return false;
    const file = this.note(`remarks-${this.now()}.json`, wrong.map((i) => second.remarks[i]));
    // without the file the person still has the button that sends them
    if (!file) return false;
    this.info.looked = { ...looked, repairs: looked.repairs + 1 };
    this.info.second = { ...second, sent: wrong };
    this.t = withSecond(this.t, 'read', this.info.second);
    const text = repairFirst(wrong.length, file);
    // said again after opening the program, when it closed before the agent read it
    this.info.unheard = { text, why: { kind: 'stopped' } };
    this.s.send(text, false);
    this.info.second = { ...this.info.second, repair: 'busy' };
    return true;
  }
  /** A repair that was broken off and changed nothing didn't handle those mistakes, so the person can still send them. */
  unsend() {
    const { second } = this.info;
    if (second?.repair !== 'cut') return;
    const { repair: _repair, sent, ...rest } = second;
    this.info.second = this.work.unlooked && sent ? { ...rest, sent } : rest;
    const at = this.t.items.findLast((it) => it.kind === 'second');
    if (!this.info.second.sent) this.t = { ...this.t, items: this.t.items.map((it) => { if (it !== at || it.kind !== 'second') return it; const { sent: _sent, ...card } = it; return card; }) };
  }

  /** The small things the person wants repaired after all. */
  fixLater(picked: number[]) {
    const chosen = this.laterAt(picked);
    if (!chosen.length || !this.tools.notes || this.over) return;
    // with a full disk this throws, and then they stay on the list
    this.tell(FIX, `remarks-${this.now()}.json`, chosen, withRemarks);
    // these come in the place of a repair that was broken off
    if (this.info.second?.repair) this.info.second = { ...this.info.second, repair: 'cut' };
    this.dropLater(picked);
  }
  laterAt(picked: number[]): Remark[] { return (this.info.later ?? []).filter((_, i) => picked.includes(i)); }
  /** It is committed: nothing goes to its agent anymore. */
  get over(): boolean { return this.t.stages.includes('commit'); }
  dropLater(picked: number[]) {
    const left = (this.info.later ?? []).filter((_, i) => !picked.includes(i));
    if (left.length) this.info.later = left; else delete this.info.later;
    this.touch();
  }

  /** Sends the remarks the person picked to the agent that does the work. */
  fix(picked: number[]) {
    const { second } = this.info;
    const { notes } = this.tools;
    const sent = second?.remarks.flatMap((_, i) => (picked.includes(i) ? [i] : [])) ?? [];
    if (!second || second.sent || !sent.length || !notes || this.t.stages.includes('commit')) return;
    const file = this.note(`remarks-${this.now()}.json`, sent.map((i) => second.remarks[i]));
    if (!file) throw Error('The mistakes could not be written down for the agent');
    this.info.second = { ...second, sent };
    this.t = withSecond(this.t, 'read', this.info.second);
    const went = new Set(sent.map((i) => second.remarks[i]!.what));
    this.dropLater((this.info.later ?? []).flatMap((r, i) => (went.has(r.what) ? [i] : [])));
    this.t = youSaid(this.t, FIX);
    this.s.send(withRemarks(FIX, file), true);
    this.info.second = { ...this.info.second, repair: 'busy' };
  }
}
