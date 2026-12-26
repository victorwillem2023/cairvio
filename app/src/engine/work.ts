import { ownWay } from './decided';
import type { Effect, SessionInfo, Guarded } from '../shared/types';
import { askedFor } from './intent';
import type { Timeline } from './timeline';

/** A stop point held a commit or a push for the person's own word. Then that is a button here, however the agent asks for it. */
export const heldForYes = (results: { type: string }[]) => results.some((b) => 'is_error' in b && b.is_error && /Stop point: this (?:commit|push) waits for the owner/.test(JSON.stringify(b)));
export const UNKEPT = 'This work isn’t saved yet';

/** What is known about the work as it is now: read from the session, and never changed here. Only what is being found out at this moment is kept here, because every part has to know it. */
export class Work {
  constructor(private s: { readonly info: SessionInfo; readonly t: Timeline }) {}
  private get info() { return this.s.info; }
  private get t() { return this.s.t; }

  /** The change is being measured; the change that is being read back, and the code that is being broken in a copy. */
  weighing = false;
  reading = '';
  guarding = '';

  /** The checks that failed on the code as it is now. */
  get failing() { const last = this.t.items.findLast((it) => it.kind === 'checks'); return last?.kind === 'checks' && this.checkedNow ? last.checks.filter((c) => c.state === 'failed') : []; }
  /** The checks ran on the code as it is now. */
  get checkedWork() { return this.checkedNow && this.t.items.some((it) => it.kind === 'checks'); }
  /** Stopped halfway, and nothing since says it is finished. */
  get halfway() { const { halfway, whole } = this.info; return Boolean(halfway) && !(whole && whole === this.changeKey()) && !this.checkedWork; }

  /** What was measured on the change as it is now. */
  nowEffects(): Effect[] {
    return (this.info.changes ?? []).flatMap((c) => this.info.effects?.filter((e) => e.topic === c.topic && e.code === (c.code ?? c.tree)) ?? []);
  }

  /** The code changed after its last review. */
  get outdated() { const review = this.t.items.findLast((it) => it.kind === 'review'), { proven } = this.info; return review?.kind === 'review' && review.rounds.at(-1)?.result !== 'skipped' && (proven?.review ? proven.review !== this.changeKey() : !this.t.reviewed); }
  /** A piece of this work wasn't looked at, because that look failed. */
  get partial() { const { second } = this.info; return Boolean(second?.partial) && second!.key === this.lookedKey(); }

  /** What a reading was about: the code, what was promised, and what the person changed in the plan since. */
  readKey() {
    const key = this.changeKey();
    const { swaps, promises } = this.info;
    return key && [key, ...(promises ? [promises.from] : []), ...(swaps ? [swaps.map((x) => `${x.point}\n${x.to}`).join('\n')] : [])].join(' ');
  }

  /** The code of the change as it is now. */
  changeKey(changes = this.info.changes ?? []) { return changes.map((c) => c.code ?? c.tree).filter(Boolean).sort().join(' '); }

  /** What another agent looked at: also the tests and the docs, because it reads those too. */
  lookedKey(changes = this.info.changes ?? []) { return changes.map((c) => c.tree).sort().join(' '); }

  /** Whether the last checks were about the code as it is now. A command can change code too, and only its tree tells. */
  get checkedNow() { const { proven } = this.info; return proven?.checks ? proven.checks === this.lookedKey() : this.t.fresh; }

  /** The project's tests ran on the code as it is now, and passed. */
  get testsPassed() { const last = this.t.items.findLast((it) => it.kind === 'checks'); return this.checkedNow && last?.kind === 'checks' && last.checks.some((c) => c.name === 'tests' && c.state === 'ok'); }

  get planned() { return this.t.stages.includes('plan') || this.t.stages.includes('build') || this.t.items.some((it) => it.kind === 'plan' && it.state === 'approved'); }

  /** The code as it is now was laid beside the request. */
  get compared() { return this.info.intent !== undefined && this.info.intent.key === this.readKey(); }

  /** Mistakes went back, something changed since, and nobody looked at that yet. */
  get unlooked() { const { second } = this.info; return Boolean(second?.sent?.length && second.key !== this.lookedKey()); }
  /** The other agent saw all of the work as it is now. */
  get seenNow() { const { looked } = this.info; return Boolean(looked?.code) && looked!.code === this.changeKey() && !this.unlooked; }
  /** It was reviewed before and is other code now. Then the agent can stop without a question, and it still has to be looked at. */
  get changedSince() {
    const { proven, looked } = this.info;
    return Boolean((looked && !this.seenNow) || (proven?.review && proven.review !== this.changeKey()));
  }

  /** The code with its tests, and the reading that says what to break. */
  guardKey() { return this.compared && this.testsPassed ? `${this.lookedKey()} ${this.info.intent!.key}` : ''; }

  get guarded(): Guarded | 'busy' | undefined {
    const key = this.guardKey();
    return !key ? undefined : this.guarding === key ? 'busy' : this.info.guards?.key === key ? this.info.guards.list : undefined;
  }

  /** Both sides of what is run: the code the work started from, and the code as it is now. */
  replayKey() { const now = this.changeKey(); return now && `${(this.info.changes ?? []).map((c) => c.base).sort().join(' ')} ${now}`; }

  get ran() { return this.t.items.flatMap((it) => (it.kind === 'work' ? it.steps : [])); }

  /** A plan waits for the person's yes. */
  get waits() { return this.t.items.some((it) => it.kind === 'plan' && it.state === 'open'); }

  get request(): string { return askedFor(this.info.title, this.t.items, this.info.intent?.kept ?? [], [...(this.info.swaps ?? []), ...ownWay(this.info.decided)], this.info.brief); }

  /** The plan the person said yes to, or the one that waits for it. */
  get plan(): string { const p = this.t.items.findLast((it) => it.kind === 'plan' && it.state !== 'older'); return p?.kind === 'plan' ? p.text : ''; }
  /** What the person said yes to since the last commit, with what they changed in it later. Empty without a plan. */
  get agreed(): string {
    const { items } = this.t, plans = items.slice(items.findLastIndex((it) => it.kind === 'stage' && it.stage === 'commit') + 1).flatMap((it) => (it.kind === 'plan' && it.state === 'approved' ? [it.text] : []));
    const later = (this.info.swaps ?? []).map((s) => `- Instead of "${s.point}": ${s.to}`);
    return plans.length ? [...plans, ...(later.length ? [`Changed later by the person:\n${later.join('\n')}`] : [])].join('\n\n') : '';
  }
  /** All that was agreed for this work: a plan made halfway comes on top of the one before it. */
  get plans(): string { return this.t.items.flatMap((it) => (it.kind === 'plan' && it.state !== 'older' ? [it.text] : [])).join('\n\n'); }
}
