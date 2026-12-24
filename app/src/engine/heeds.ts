import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Point, Question, ReachAsk } from '../shared/types';
import { accepted, choices, CHOSE, differs, open } from './intent';
import { withChoices } from './pointed';
import { withIntent, youSaid } from './timeline';
import { nameOf } from './changes';
import { answeredKeys, reachQuestion, reachWords } from './reach';
import { Part, type Desk } from './desk';
import type { Work } from './work';

interface Met { key: string; id: string; title: string; topic: string; files: string[] }

export const styleKey = (v: { kind: string; value: string }) => `style ${v.kind} ${v.value}`;

/** What the person has to decide about the work before its own question: a difference, another session, a busy spot, their style, and what it reaches. */
export class Heeds extends Part {
  constructor(s: Desk, private work: Work) { super(s); }

  /** The other session that changes the same place. */
  met: Met | null = null;

  /** The first difference without an answer. It comes before the hand-over's own question: a "done" would accept it unseen. */
  difference(): Question | null {
    const { intent } = this.info;
    return intent && !this.t.stages.includes('commit') && intent.key === this.work.readKey() ? differs(intent.points, `d${intent.key}`) : null;
  }

  /** Whether another session changes the same place. Each pair is asked about once. */
  async meet() {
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

  clash(): Question | null {
    const { met } = this;
    if (!met || this.t.stages.includes('commit') || this.info.heeded?.includes(met.key)) return null;
    // answered in the other session meanwhile
    if (this.tools.beside?.others(this.info).find((o) => o.id === met.id)?.heeded?.includes(`clash ${this.info.id}`)) return null;
    return {
      kind: 'clash', id: met.key, title: 'Another session changes the same place', other: { id: met.id, title: met.title }, files: met.files,
      choices: [{ key: 'wait', label: 'The other one first' }, { key: 'first', label: 'This one first' }, { key: 'join', label: 'Let both go on', main: true }],
    };
  }

  heeded(what: string) { this.info.heeded = [...(this.info.heeded ?? []), what]; }

  /** The card lands in a spot that Cairvio warns about, and there is a plan to say yes to: the moment to make room first. */
  place(): Question | null {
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
  async placed() {
    const { heed } = this.t;
    if (!heed || heed.around || !this.tools.around || !this.place()) return;
    const around = await this.tools.around(this.info.project, heed.part).catch(() => null);
    if (!around || this.t.heed !== heed) return;
    this.t = { ...this.t, heed: { ...heed, around } };
    this.touch();
  }

  /** The checks found values that the style doesn't have, and the work is handed over. Each value is asked about once. */
  style(): Question | null {
    const drifted = this.t.drifted.filter((v) => !this.info.heeded?.includes(styleKey(v)));
    if (!this.tools.quiet || !drifted.length || !this.t.topics.length || this.t.stages.includes('commit')) return null;
    return {
      kind: 'style', id: `y${drifted.map(styleKey).join(', ')}`, values: drifted, title: drifted.length === 1 ? 'One thing here isn’t in your style' : `${drifted.length} things here aren’t in your style`,
      choices: [{ key: 'mine', label: 'Use my style' }, { key: 'new', label: 'Make it part of my style' }],
    };
  }

  /** The looser rules wait for a yes in the terminal, or that yes wasn't there when Cairvio looked. */
  private typing: '' | 'typing' | 'unseen' = '';
  /** Nothing read from older code counts. */
  nowReach() { return this.info.reach?.key === this.work.lookedKey() ? this.info.reach : undefined; }
  reached() { return this.tools.reach && this.t.topics.length && !this.t.stages.includes('commit') ? reachQuestion(this.nowReach(), this.info.heeded ?? [], this.typing) : null; }
  async reaches() {
    const { reach } = this.tools;
    const key = this.work.lookedKey();
    if (!reach || !key) return;
    if (this.info.reach?.key === key && !this.info.reach.unread) {
      // a release build can come after the code was read, without a change to the code
      if (!reach.left) return;
      const all = await Promise.all((this.info.changes ?? []).map((c) => reach.left!(this.info.project, c))).catch(() => null);
      if (!all || key !== this.work.lookedKey() || this.info.reach?.key !== key) return;
      const { left: _left, ...rest } = this.info.reach, left = all.find((l) => l === 'in') ?? all.find(Boolean);
      this.info.reach = { ...rest, ...(left ? { left } : {}) };
      return;
    }
    const all = await Promise.all((this.info.changes ?? []).map((c) => reach.of(this.info.project, c))).catch(() => null);
    if (key !== this.work.lookedKey()) return;
    // no answer is said, and asked again the next time the same code is looked at
    this.info.reach = all ? { key, hosts: all.flatMap((r) => r.hosts), data: all.flatMap((r) => r.data), rules: all.flatMap((r) => r.rules), ...(all.some((r) => r.unread) ? { unread: 'rules' as const } : {}), ...((left) => (left ? { left } : {}))(all.some((r) => r.left === 'in') ? 'in' as const : all.find((r) => r.left)?.left) } : { key, hosts: [], data: [], rules: [], unread: 'all' };
    this.typing = '';
  }
  async allow(ask: ReachAsk, key: string) {
    const { reach } = this.tools;
    if (!reach) return;
    if (ask.what === 'rules' && key !== 'out') {
      const here = this.reached()?.id;
      const topics = (this.info.changes ?? []).map((c) => c.topic);
      if (key === 'type') { this.typing = 'typing'; await Promise.all(topics.map((t) => reach.type(this.info.project, t))); this.touch(); return; }
      if (key !== 'done') return;
      const left = await Promise.all(topics.map((t) => reach.loose(this.info.project, t).catch(() => null)));
      // looking takes a while, and the person can have answered it another way
      if (this.reached()?.id !== here) return;
      if (left.some((l) => l === null || l.length)) { this.typing = 'unseen'; this.touch(); return; }
    }
    this.typing = '';
    answeredKeys(ask, key === 'out' || key === 'look' ? key : 'yes').forEach((k) => this.heeded(k));
    if (ask.what === 'host' && key === 'yes') reach.yes(this.info.project, ask.host);
    const words = reachWords(ask, key);
    if (words) this.s.say(words, [], true); else this.touch();
  }

  /** Keeps the person's answer to one difference; after the last one, the agent gets them all. */
  choose(point: Point, key: string | undefined) {
    const { intent } = this.info;
    if (!intent || (key !== 'asked' && key !== 'code')) return;
    const points = intent.points.map((p) => (p === point ? { ...p, right: key } as Point : p));
    this.info.intent = { ...intent, points, kept: [...intent.kept, ...accepted([{ ...point, right: key }])] };
    this.t = withIntent(this.t, 'read', points);
    if (open(points).length || !this.tools.notes) { this.touch(); return; }
    const folder = join(this.tools.notes, this.info.id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `choices-${this.now()}.json`);
    writeFileSync(file, choices(points, 'the plan'));
    this.t = youSaid(this.t, CHOSE);
    this.s.send(withChoices(CHOSE, file), true);
  }
}
