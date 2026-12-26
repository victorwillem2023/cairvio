import { ownWay } from './decided';
import type { Changes, Item, Question, Verdict } from '../shared/types';
import type { Fact } from './reader';
import { askedFor } from './intent';
import { perPromise, unseen } from './promises';
import { withRan } from './behave';
import { applyReviewState, withSecondNotice } from './review-wait';
import { withChanges, withEffect, withIntent, withoutReading, sentBack, type Timeline } from './timeline';
import { reachLine } from './reach';
import { intentOf, tidyFirst, verdict, worseIn } from './verdict';
import { WENT_ON } from './since';
import { Part, type Desk } from './desk';
import type { Heeds } from './heeds';
import type { Looks } from './looks';
import type { Offers } from './offers';
import type { Runs } from './runs';
import type { Vows } from './vows';
import { UNKEPT, type Work } from './work';

/** What Cairvio does by itself with finished work, in which order: measure it, read it back, and say how it stands. */
export class Handover extends Part {
  constructor(s: Desk, private work: Work, private vows: Vows, private looks: Looks, private runs: Runs, private heeds: Heeds, private offers: Offers) { super(s); }

  /** Which look at the work is the newest. */
  private judging = 0;
  /** True while judge() is on its way to, or running, an automatic second review. */
  awaitingSecond = false;
  private facts: { key: string; all: Promise<Map<string, Fact[]>> } | null = null;

  /** Cancels any pending wait for an automatic second review (for example on Stop or close). */
  stopWaiting(clearReading = true) {
    this.judging++;
    this.awaitingSecond = false;
    if (clearReading && !this.work.weighing && !this.work.reading && !this.work.guarding) delete this.info.reading;
  }

  /** Keeps Needs you hidden while a second reviewer is active or starting, and restores it once done. */
  syncReview() {
    const waiting = this.looks.active || this.awaitingSecond || (this.s.looking && this.looks.couldComb);
    const urgent = this.s.pending.length > 0 || Boolean(this.s.trouble);
    const needsYou = Boolean(this.s.closing || this.offers.asksOnCard || (this.info.spike?.note && !this.info.spike.end));
    const state = applyReviewState(this.info, { waiting, urgent, needsYou });
    if (state) this.s.becomes(state);
  }

  /** Stops an active or pending second review when the person presses Stop, returning true if one was stopped. */
  stopReview(): boolean {
    if ((!this.looks.active && !this.awaitingSecond) || this.info.state === 'working' || this.s.pending.length) return false;
    this.info.halted = true;
    this.stopWaiting();
    this.looks.stopLook();
    this.syncReview();
    return true;
  }

  /** Cleans up in-flight second reviews when a session closes without leaving Needs you hidden. */
  onClose() {
    this.stopWaiting(false);
    this.looks.dropLook();
    if (this.info.reviewing) { delete this.info.reviewing; if (this.info.state === 'quiet' && (this.s.closing || this.offers.asksOnCard)) this.info.state = 'needs-you'; }
  }

  /** Starts a second review after rest when no diff look is running, then synchronises Needs you. */
  afterRest() {
    if (this.info.wakeAt || this.info.state === 'working') return;
    if (!this.s.looking && this.looks.combs()) void this.judge();
    this.syncReview();
  }

  /** Adds any unreviewed or failed/stopped/timed-out second-review notice to a Save question for the current code. */
  notice(q: Question): Question {
    const stale = q.kind === 'reply' && q.title === UNKEPT && this.work.outdated && !this.looks.reviewedAgain && (this.work.partial || this.info.second?.key !== this.work.lookedKey())
      ? { ...q, title: `${UNKEPT}. The newest code isn’t reviewed` } : q;
    return withSecondNotice(stale, this.looks.ended, this.work.lookedKey()) ?? stale;
  }
  /** The code whose pages are being timed. */
  private timing = '';
  /** The code whose final check was started. */
  private checkedAhead = '';
  /** The code that couldn't be timed. */
  private untimed = '';

  /** Whether something showed the committed work, when nobody wrote down what it promises. */
  get wasShown() {
    const { tries, intent } = this.info;
    if (!this.t.stages.includes('commit')) return false;
    const ran = tries?.key === this.work.changeKey() ? tries.tests.filter((t) => t.run) : [];
    return !ran.some((t) => t.run!.state === 'bad') && (ran.some((t) => t.run!.state === 'good') || Boolean(this.work.compared && intent?.points.length && intent.points.every((p) => p.state === 'same')));
  }

  /** Handed-over work is measured first: that costs nothing of the plan. Only code that stayed good is worth reading back. */
  async judge() {
    if (this.s.left) return;
    const turn = ++this.judging;
    this.looks.unsend();
    this.work.weighing = true;
    const willComb = this.looks.combs();
    if (this.awaitingSecond !== willComb) { this.awaitingSecond = willComb; this.s.syncReview(); }
    // closing the program before that is done means doing it again after opening it
    if (this.tools.compare && !this.info.halted && this.s.delivered && this.work.planned && this.s.closing && !this.work.compared && !this.t.stages.includes('commit')) this.info.reading = true;
    // what it reaches can take a while, and only the yes has to wait for that
    const weighed = this.weigh();
    void Promise.allSettled([weighed, this.heeds.reaches()]).then(() => {
      if (turn !== this.judging) return;
      this.work.weighing = false;
      // the comparison can be done before it, and then nothing is left to do again after a restart
      const ended = this.work.compared || this.t.items.some((it) => it.kind === 'intent' && it.state === 'failed');
      if (ended && !this.vows.finding && !this.work.reading && !this.work.guarding && !this.looks.active && !this.awaitingSecond) delete this.info.reading;
      this.touch();
    });
    let sentBack = false;
    try {
      await weighed;
      // a newer look at the work does all of this itself
      if (turn !== this.judging || this.tidy()) return;
      // read early when nothing is going to change the code first
      if (!this.looks.combs()) this.readFacts();
      const first = this.vows.promise();
      if (first) await first;
      if (turn !== this.judging) return;
      if (this.looks.combs() && !this.awaitingSecond) { this.awaitingSecond = true; this.s.syncReview(); }
      // what goes back is another change a moment later, so nothing else is read before that
      sentBack = await this.looks.comb();
    } finally {
      if (turn === this.judging && this.awaitingSecond) { this.awaitingSecond = false; this.s.syncReview(); }
    }
    if (turn !== this.judging || sentBack) return;
    this.readFacts();
    void this.compare();
    // what tests or times the app comes first: a check beside it would make a page look slow
    const tested = [this.runs.guard(), this.runs.replay(), this.time()];
    void this.runs.propose();
    void this.offers.reuse();
    void this.heeds.meet();
    void Promise.allSettled(tested).then(() => { if (turn === this.judging) void this.ahead(); });
    this.touch();
  }

  /** The final check, while the person tries it: once per version of the code, and only for work that stands still. */
  private async ahead() {
    const { ahead } = this.tools, key = this.work.changeKey();
    if (!ahead || !key || this.checkedAhead === key || this.s.left || this.info.halted || this.s.spiking || !this.s.delivered || !this.work.planned || !this.s.closing || this.info.state === 'working' || this.s.pending.length || this.s.trouble || this.t.stages.includes('commit')) return;
    this.checkedAhead = key;
    for (const c of this.info.changes ?? []) await ahead(this.info.project, c).catch(() => undefined);
  }

  /** How fast the pages are, beside the rest: the person can say yes before it is known. */
  private async time() {
    const { pace } = this.tools;
    const key = this.work.changeKey();
    const still = () => this.work.changeKey() === key && this.info.state !== 'working' && !this.t.stages.includes('commit');
    const last = this.t.items.findLast((it) => it.kind === 'checks');
    const off = new Set(last?.kind === 'checks' ? last.checks.filter((c) => c.state === 'off').map((c) => c.name) : []);
    const due = this.work.nowEffects().flatMap((e) => { const timed = e.proof?.timed.filter((t) => !off.has(t)) ?? []; return timed.length && !e.pace ? [{ ...e, timed }] : []; });
    if (!pace || !due.length || !this.s.handed || this.timing === key || this.untimed === key || !still()) return;
    this.timing = key;
    this.touch();
    for (const e of due) {
      const c = this.info.changes?.find((x) => x.topic === e.topic);
      const found = c && still() ? await pace(this.info.project, c, e.timed, still).catch(() => null) : null;
      if (!found && still()) this.untimed = key;
      // it is about this code, also when the work went on meanwhile
      if (found) this.info.effects = this.info.effects?.map((x) => (x.topic === e.topic && x.code === e.code ? { ...x, pace: found } : x));
    }
    if (this.timing !== key) return;
    this.timing = '';
    // a person who is already deciding about it isn't interrupted: then it is one more thing to look at
    if (!still() || this.info.intent?.points.some((p) => p.right) || !this.tidy()) this.touch();
  }

  /** The change left the code worse, so the agent solves that before the person has to look. Once: a second time it is theirs to judge. */
  private tidy(): boolean {
    const effects = this.work.nowEffects();
    const facts = worseIn(effects);
    if (!facts.length || this.info.halted || this.info.tidied || !this.s.delivered || !this.work.planned || !this.s.closing || this.s.asksOwn || this.tools.asks?.() || this.t.stages.includes('commit') || this.info.state === 'working' || this.s.pending.length || this.s.trouble || this.info.wakeAt) return false;
    this.info.tidied = true;
    this.t = sentBack(this.t, facts);
    this.s.send(tidyFirst(effects), false);
    return true;
  }

  /** How the work stands, in one place. */
  get verdict(): Verdict | null {
    if ((!this.info.changes?.length && !this.s.blind.size) || !this.work.planned || !(this.s.finished || this.s.stillOn) || this.info.state === 'working' || this.t.stages.includes('commit') || this.s.pending.length || this.s.trouble) return null;
    const last = <K extends Item['kind']>(kind: K) => this.t.items.findLast((it) => it.kind === kind) as Extract<Item, { kind: K }> | undefined;
    const [checks, review, read, seen] = [last('checks'), last('review'), last('intent'), last('second')];
    // when the rest of a look fails again, what the first half said still stands
    const second = seen?.state === 'failed' && this.work.partial ? { ...seen, ...this.info.second!, state: 'read' as const } : seen;
    const compared = this.work.compared ? this.info.intent : undefined;
    return withRan(verdict({
      ...intentOf(this.work.reading || (this.tools.compare && !compared && this.unread) ? 'reading' : read?.state === 'failed' ? 'failed' : compared || !this.tools.compare || this.s.spiking ? undefined : 'none', compared),
      ...(this.s.blind.size ? { intent: 'blind' as const } : {}),
      ...(checks ? { checks: checks.checks } : {}), ...(this.s.checking ? { running: true as const } : {}), passed: this.t.stages.includes('check'), fresh: this.work.checkedNow,
      guards: this.work.guarded, tries: this.runs.tests, reach: reachLine(this.heeds.nowReach(), this.info.heeded ?? []), effects: this.work.nowEffects(), unseen: unseen(this.vows.promised), measuring: this.work.weighing, timing: this.timing !== '' && this.timing === this.work.changeKey(), tidied: this.info.tidied === true,
      ...(review ? { rounds: review.rounds, outdated: this.work.outdated, ...(this.looks.reviewedAgain ? { again: this.looks.reviewedAgain } : {}) } : {}),
      ...(second && (second.state === 'reading' || (second.state === 'read' && this.info.second?.key === this.work.lookedKey()))
        ? { second: { ...second, remarks: second.remarks.filter((r) => r.weight === 'fix' || !this.info.looked || this.info.later?.some((l) => l.what === r.what)) } }
        : this.work.unlooked && this.looks.reviewedAgain !== 'busy'
          ? { unlooked: { by: this.info.second!.by, count: this.info.second!.sent!.length } }
          : second?.state === 'failed' && this.looks.ended?.key === this.work.lookedKey()
            ? { second }
            : {}),
    }), this.runs.replayed);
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

  /** Checks or a review just ended: remembers which code they were about, because a command can change code without the timeline seeing an edit. */
  async prove(before: Timeline) {
    const last = (t: Timeline, kind: 'checks' | 'review') => t.items.findLast((it) => it.kind === kind);
    const ended = (['checks', 'review'] as const).flatMap((kind) => { const card = last(this.t, kind); return card && card !== last(before, kind) ? [{ kind, card }] : []; });
    const { look, since } = this.tools;
    if (!ended.length || !look) return;
    const { edits, asOf } = this.t, at = asOf && ended.some((e) => e.kind === 'checks') ? asOf : Date.now();
    this.info.proven = Object.fromEntries(Object.entries(this.info.proven ?? {}).filter(([k]) => !ended.some((e) => e.kind === k)));
    // the committed change stays as it was, so a run after it is about that one, also when its folder is gone or main moved
    const seen = this.t.stages.includes('commit') ? this.info.changes ?? [] : await Promise.all(this.t.topics.map((topic) => look(this.info.project, topic, this.t.touches))).catch(() => []);
    if (!seen.length || seen.some((c) => !c)) return;
    const now = seen.filter((c) => c !== null && c.areas.length > 0) as Changes[];
    // the timeline sees no edit from outside, such as in the person's own editor
    const late = since ? await Promise.all(now.map((c) => since(this.info.project, c, at).catch(() => ({ code: true, any: true })))) : [];
    // an edit that came in while the folder was looked at isn't what they were about
    if (this.t.edits !== edits) return;
    const about = { checks: late.some((l) => l.any) ? WENT_ON : this.work.lookedKey(now), review: late.some((l) => l.code) ? WENT_ON : this.work.changeKey(now) };
    for (const { kind, card } of ended) if (last(this.t, kind) === card) this.info.proven = { ...this.info.proven, [kind]: about[kind] };
    // one command can change the code and check it: until the next look the older change would say that these checks are old
    if (!this.t.stages.includes('commit')) for (const c of now) { this.t = withChanges(this.t, c); this.info.changes = [...(this.info.changes ?? []).filter((x) => x.topic !== c.topic), c]; }
    this.touch();
    void this.runs.guard();
  }

  /** The reading of handed-over work is still busy, or about to start: no button says "done" yet. Typing it still works. */
  get unread() {
    if (this.looks.active || this.awaitingSecond) return true;
    return Boolean(this.tools.compare || this.tools.second) && this.s.delivered && this.work.planned && !this.t.stages.includes('commit') && (this.s.looking || this.work.weighing || this.vows.finding !== null || this.work.reading !== '');
  }

  /** Starts reading what the code does, while the promises are still being looked up. One reading per change, and only for a comparison that will come. */
  private readFacts() {
    const { compare, facts } = this.tools, key = this.work.changeKey();
    if (!compare || !facts || !key || this.info.halted || this.work.compared || !this.work.planned || !this.s.delivered || !this.s.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.work.reading || this.facts?.key === key) return;
    // by topic, because the changes can change places
    const all = Promise.all((this.info.changes ?? []).map(async (c) => [c.topic, await facts(this.info.project, c)] as const)).then((list) => new Map(list));
    const mine = this.facts = { key, all };
    // a comparison that waits for it says that it failed, and a later one reads again
    all.catch(() => { if (this.facts === mine) this.facts = null; });
  }

  /** Once per change, after a hand-over of planned work: a fresh agent reads the code back, and what it finds stands beside the request. */
  private async compare() {
    const { compare } = this.tools;
    const key = this.work.readKey();
    if (!compare || !key || this.info.halted || !this.work.planned || !this.s.delivered || !this.s.closing || this.t.stages.includes('commit') || this.work.reading === key || this.info.intent?.key === key) return;
    this.work.reading = key;
    this.info.reading = true;
    const { settled } = this.vows;
    const asked = askedFor(this.info.title, this.t.items, this.info.intent?.kept ?? [], [...(this.info.swaps ?? []), ...ownWay(this.info.decided)], this.info.brief);
    this.t = withIntent(this.t, 'reading');
    this.touch();
    // used once: with other promises it is read again
    const known = this.facts?.key === this.work.changeKey() ? this.facts.all : undefined;
    this.facts = null;
    const found = await Promise.all((this.info.changes ?? []).map(async (c) => compare(this.info.project, c, asked, this.vows.unsettled, (await known)?.get(c.topic)))).catch(() => null);
    if (this.work.reading !== key) return; // the work changed meanwhile, and a newer reading is busy
    this.work.reading = '';
    if (!this.work.weighing) delete this.info.reading;
    if (key !== this.work.readKey()) { this.t = withoutReading(this.t); this.touch(); return; }
    const points = found && perPromise(found.flat());
    if (points) this.info.intent = { key, points, kept: this.info.intent?.kept ?? [], ...(settled.length ? { settled } : {}) };
    this.t = withIntent(this.t, points ? 'read' : 'failed', points ?? []);
    this.touch();
    void this.runs.guard();
  }
}
