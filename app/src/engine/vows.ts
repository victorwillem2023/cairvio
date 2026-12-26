import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlanNote, Point, Promised, PromiseView, SessionInfo } from '../shared/types';
import { isPromise } from '../shared/flow';
import { MISSED, REVIEWED } from './intent';
import { withMissed, withNoted, withSwap } from './pointed';
import { withNotes, type Noted } from './noted';
import { asWritten, withAlso, inForce, inSpec, promised, sourceOf, whenSaved } from './promises';
import { pointsOf } from '../shared/planpoints';
import { CHANGED } from './ways';
import { withRuns } from './behave';
import { Part, type Desk } from './desk';
import type { Work } from './work';

/** What this work promises the person: taken from its plan or its spec, and laid beside what is known of the code. */
export class Vows extends Part {
  constructor(s: Desk, private work: Work) { super(s); }

  /** The promises are being taken from the plan. */
  finding: Promise<void> | null = null;
  private derives = false;
  /** The promises that get their "also when" lines now. */
  private adding: SessionInfo['promises'] | null = null;
  /** What this work promises, with what the person changed since. */
  get promises(): Promised[] { return inForce(this.info.promises ?? { list: [] }, this.info.swaps); }

  /** The promises the person let the code decide about. They stay settled, also when the code changes and is read again. */
  get settled(): Point[] {
    const { points = [], settled = [] } = this.info.intent ?? {};
    return [...settled, ...points.filter((p) => p.right === 'code')].filter((p) => this.promises.some((x) => x.id === p.promise));
  }
  get unsettled(): Promised[] { const { settled } = this; return this.promises.filter((p) => !settled.some((x) => x.promise === p.id)); }

  /** Takes the promises from the plan as soon as it is there, so the person sees before their yes what it misses. Null when there is nothing to do. */
  promise(): Promise<void> | null {
    const { promises } = this.tools;
    if (this.finding) return this.finding;
    const waits = this.work.waits;
    if (!promises || this.info.halted || this.s.spiking || this.s.playing || this.t.stages.includes('commit') || !(waits || (this.s.handed && this.work.planned && this.work.changeKey()))) return null;
    const { plans: plan } = this.work;
    const find = async () => {
      const spec = this.s.topic ? await promises.spec(this.info.project, this.s.topic).catch(() => '') : '';
      const from = sourceOf(spec, plan);
      // without a plan or a spec, what was promised before still stands
      if (this.info.promises?.from === from || (this.info.promises && !plan && !inSpec(spec).length)) return;
      this.derives = true;
      this.touch();
      const list = inSpec(spec).length ? inSpec(spec) : await promises.read(this.info.project, plan, this.work.request, this.info.card).catch(() => asWritten(plan));
      // a newer plan came meanwhile, and that one gets its own; the mark in each id keeps proof of an older promise from counting here
      if (plan !== this.work.plans) return;
      const before = this.info.promises;
      const still = inSpec(spec).length ? [...(before?.still ?? []), ...(before?.list ?? []).flatMap((p) => p.also ?? [])] : [];
      const mine = this.info.promises = { from, list: list.map((p) => ({ ...p, id: `${from.slice(0, 6)}-${p.id}` })), ...(inSpec(spec).length ? { spec: true as const } : {}), ...(still.length ? { still } : {}) };
      if (!promises.also || mine.spec || !this.work.waits) return;
      // the promises stand there already while this is read
      this.touch();
      // apart from the rest, so a newer plan doesn't have to wait for it
      this.adding = mine;
      void promises.also(this.info.project, plan, this.work.request, mine.list).catch(() => []).then((also) => {
        // after a yes nothing is added anymore: the person didn't read it
        if (plan === this.work.plans && this.info.promises === mine && this.work.waits) this.info.promises = { ...mine, list: withAlso(mine.list, also) };
        if (this.adding === mine) this.adding = null;
        this.touch();
      });
    };
    this.finding = find().finally(() => {
      this.finding = null;
      this.derives = false;
      this.touch();
      if (plan !== this.work.plans) void this.promise();
    });
    return this.finding;
  }

  /** Changed in the project's own folder, as a small thing often is. There it can't be told apart from other work, so nothing is read back. */
  private get inPlace() { return !this.t.topics.length && !this.info.changes?.length && this.t.edits > 0; }
  /** What the person looked at themselves is about this. */
  private get atKey() { return this.work.changeKey() || (this.inPlace ? `in place ${this.t.edits}` : ''); }

  get promised(): PromiseView | null {
    if (this.s.spiking) return null;
    const { intent, changes = [], tries } = this.info;
    const now = this.work.changeKey();
    const read = this.t.items.findLast((it) => it.kind === 'intent');
    const view = withRuns(promised({
      promises: this.promises, reading: this.work.reading !== '', finding: this.derives || (this.adding !== null && this.work.waits), waits: this.work.waits,
      failed: read?.kind === 'intent' && read.state === 'failed',
      built: (changes.length > 0 || this.inPlace) && !this.work.waits && (this.info.state !== 'working' || intent !== undefined), inPlace: this.inPlace,
      ...(intent ? { read: { points: [...intent.points, ...(intent.settled ?? [])], current: intent.key === this.work.readKey() } } : {}),
      still: !this.s.finished && !this.t.stages.includes('commit'), passed: this.work.testsPassed, guards: typeof this.work.guarded === 'object' ? this.work.guarded : undefined,
      tests: tries && tries.key === now ? tries.tests : [], ...(this.info.mine?.key === this.atKey ? { mine: this.info.mine.ids } : {}), asking: this.s.question?.kind === 'differs' ? this.s.question.point : undefined,
    }), this.info.examples?.key === this.work.replayKey() ? this.info.examples.list : []);
    return this.t.stages.includes('commit') ? whenSaved(view) : view;
  }

  /** The person wants something in the plan that they asked for and it doesn't have. */
  missed(id: string) {
    const gap = this.promises.find((p) => p.id === id && p.asked);
    if (gap && this.work.waits && this.tools.notes) this.tell(MISSED, `missed-${this.now()}.json`, { iAskedFor: gap.say }, withMissed);
  }

  /** The person went through a plan that waits, and wants this differently. Said of another plan than the one that waits now, it says nothing. */
  reviewed(plan: string, notes: PlanNote[], more: string) {
    if (!this.work.waits || !this.tools.notes) throw Error('This plan doesn’t wait for you anymore.');
    if (plan !== this.work.plan) throw Error('The plan changed meanwhile. Go through the new one.');
    const points = pointsOf(plan), given = notes.flatMap((n) => (n.want.trim() ? [{ [points.includes(n.point) ? 'inThePlan' : 'inAnEarlierPlan']: n.point, iWant: n.want.trim() }] : [])), also = more.trim();
    if (!given.length && !also) return;
    this.info.said = '';
    const noted = { ...(given.length ? { points: given } : {}), ...(also ? { also } : {}) } as Noted;
    this.tell(REVIEWED, `noted-${this.now()}.json`, noted, withNoted);
    this.t = { ...this.t, items: withNotes(this.t.items, noted) };
    this.touch();
  }

  /** The person looked at it in the app. It counts for this code only, and pressing again takes it back. */
  looked(id: string) {
    const key = this.atKey, was = this.info.mine?.key === key ? this.info.mine.ids : [], row = this.promised?.rows.find((r) => r.id === id);
    if (!key || this.info.state === 'working' || this.t.stages.includes('commit') || !row || !isPromise(row) || !(row.stage === 'built' || row.mine)) return;
    this.info.mine = { key, ids: was.includes(id) ? was.filter((x) => x !== id) : [...was, id] };
    this.touch();
  }

  /** Changes one point of the plan, also while the agent works. */
  instead(point: string, to: string) {
    const { notes } = this.tools;
    const [was, now] = [point.trim(), to.trim()];
    if (!notes || !was || !now || !pointsOf(this.work.plan).includes(was) || this.t.stages.includes('commit')) return;
    this.info.swaps = [...(this.info.swaps ?? []).filter((s) => s.point !== was), { point: was, to: now, at: this.now() }];
    this.info.said = '';
    this.tell(CHANGED, `instead-${this.now()}.json`, { inThePlan: was, instead: now }, withSwap);
  }

  private leftPlan: string | undefined;
  /** The plan the person said yes to, where `cairvio review` finds it (payload/workflow/tools/lib/agreedplan.mjs). Without a card nothing else tells the reviewer what was agreed. */
  leavePlan() {
    const { notes } = this.tools, { agreed } = this.work;
    if (!notes || agreed === this.leftPlan) return;
    const folder = join(notes, this.info.id), file = join(folder, 'agreed-plan.md');
    try {
      if (agreed) { mkdirSync(folder, { recursive: true }); writeFileSync(file, agreed); } else rmSync(file, { force: true });
      this.leftPlan = agreed;
    } catch (e) { console.error('Cairvio could not leave the plan for the reviewer:', e instanceof Error ? e.message : e); }
  }

  /** The promises with what must still work, for the agent that is going to build them. Null when nothing stands under them. */
  musts(): string | null {
    const { promises } = this;
    // an older plan promised something else
    if (!this.tools.notes || this.info.promises?.from !== sourceOf('', this.work.plans) || !promises.some((p) => p.also)) return null;
    return this.note(`musts-${this.now()}.json`, promises.map((p) => ({ promise: p.say, ...(p.also ? { also: p.also } : {}) })));
  }
}
