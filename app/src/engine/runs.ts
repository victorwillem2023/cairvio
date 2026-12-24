import type { Example, Examples, TryRun, TryTest, Guarded } from '../shared/types';
import { withRan as withRanFile, withWrong, withWeak } from './pointed';
import { NO_FILM } from './film';
import { ofChange, STRONGER, watchedIn, type Watched } from './guards';
import { FIX_TRY, triedAgain } from './trying';
import { again, FIX_RAN, judged, MEANT_RAN, runnable, settled, UNDO_RAN } from './behave';
import { Part, type Desk } from './desk';
import type { Vows } from './vows';
import type { Work } from './work';

/** What Cairvio runs on finished work: tests in the app, tests on a broken copy, and examples through the old and the new code. */
export class Runs extends Part {
  constructor(s: Desk, private work: Work, private vows: Vows) { super(s); }

  /** The code that tests are being written for, and the code none could be written for. */
  private proposing = '';
  private unproposed = '';
  /** The code that examples are being run on. */
  private replaying = '';
  /** The step a test that runs is at. */
  tryNow: { test: number; step: number } | null = null;

  /** Handed-over work with an app to open gets a few tests to watch. They are done out of sight, so their films are there when the person looks. */
  async propose() {
    const { tries } = this.tools;
    const key = this.work.changeKey();
    if (!tries || !key || this.info.halted || !this.t.app.url || !this.work.planned || !this.s.delivered || !this.s.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.proposing === key || this.unproposed === key) return;
    // what was left, because it was stopped or the program closed
    if (this.info.tries?.key === key) { if (this.info.tries.tests.some((t) => !t.run && !t.waits)) this.s.watch(); return; }
    const again = triedAgain(this.info.tries?.tests ?? []);
    if (again) { this.info.tries = { key, tests: again }; this.touch(); this.s.watch(); return; }
    this.proposing = key;
    const found = await Promise.all((this.info.changes ?? []).map((c) => tries(this.info.project, c, this.work.request, this.vows.unsettled))).then((all) => all.flat().slice(0, 4), () => null);
    if (this.proposing !== key) return; // the work changed meanwhile, and newer tests are on their way
    this.proposing = '';
    if (key !== this.work.changeKey()) return;
    // it costs some of the plan, so what gave nothing isn't asked again about the same code
    if (!found) { this.unproposed = key; return; }
    this.info.tries = { key, tests: found };
    this.touch();
    if (found.length) this.s.watch();
  }

  /** Once per hand-over whose tests pass. The person can say yes before it is known: it only warns. */
  async guard() {
    const { guard } = this.tools;
    const key = this.work.guardKey(), { intent, changes = [] } = this.info;
    if (!guard || !key || this.info.halted || !this.work.planned || !this.s.delivered || !this.s.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.work.guarding === key || this.info.guards?.key === key) return;
    const all = watchedIn(intent!.points);
    if (!all.length) return;
    const work = changes.map((c) => ({ c, list: ofChange(all, c) })).filter((w) => w.list.length);
    this.work.guarding = key;
    // closing the program before this is done means doing it again after opening it
    this.info.reading = true;
    this.touch();
    const failed = (list: Watched[], why: string): Guarded => Object.fromEntries(list.map((w) => [w.promise, { state: 'unknown' as const, why }]));
    const found = await Promise.all(work.map(({ c, list }) => guard(this.info.project, c, list).catch(() => failed(list, 'The copy couldn’t be made'))));
    if (this.work.guarding !== key) return; // the work changed meanwhile, and that is being looked at
    this.work.guarding = '';
    if (!this.work.reading && !this.work.weighing) delete this.info.reading;
    if (key === this.work.guardKey()) this.info.guards = { key, list: { ...failed(all, 'Nobody could say what to break in this change'), ...(Object.assign({}, ...found) as Guarded) } };
    this.touch();
  }

  /** Sends a test that guards nothing to the agent, with what was broken. */
  stronger(id: string) {
    const now = this.work.guarded, point = this.info.intent?.points.find((p) => p.promise === id), promise = this.vows.promises.find((p) => p.id === id);
    const was = now && now !== 'busy' ? now[id] : undefined;
    if (was?.state !== 'missed' || was.sent || !point?.test?.off || !this.tools.notes || this.info.state === 'working' || this.t.stages.includes('commit')) return;
    const { name, at, off } = point.test;
    this.info.guards = { ...this.info.guards!, list: { ...this.info.guards!.list, [id]: { ...was, sent: true } } };
    this.tell(STRONGER, `guard-${this.now()}.json`, { promise: promise?.say ?? point.asked, test: name, testFile: at, stillPassesWhen: { file: off.file, thisCode: off.find, becomes: { never: 'false', always: 'true', nothing: 'undefined', out: 'left out', number: String(off.number) }[off.how] } }, withWeak);
  }

  /** Once per change, after a hand-over with changed logic: the same input through the old and the new code. */
  async replay() {
    const { examples } = this.tools;
    const key = this.work.replayKey(), changes = this.info.changes ?? [], was = this.info.examples;
    const can = runnable(changes);
    if (!examples || !key || !can || this.info.halted || !this.work.planned || !this.s.delivered || !this.s.closing || this.info.state === 'working' || this.t.stages.includes('commit') || this.replaying === key || was?.key === key) return;
    const plan = `${this.info.promises?.from ?? ''} ${(this.info.swaps ?? []).map((s) => s.to).join(' ')}`;
    if (can !== 'yes') { this.info.examples = { key, plan, list: [], cannot: can }; this.touch(); return; }
    this.replaying = key;
    this.touch();
    const known = was?.plan === plan ? again(was) : null;
    const found = await Promise.all(changes.filter((c) => runnable([c]) === 'yes').map(async (c) => {
      const list = known?.filter((e) => e.topic === c.topic) ?? (await examples.pick(this.info.project, c, this.work.request, this.work.plan, this.vows.promises)).map((e) => ({ ...e, topic: c.topic }));
      return settled(list, await examples.run(this.info.project, c, list), was?.list);
    })).then((all) => all.flat().slice(0, 6), () => null);
    if (this.replaying !== key) return; // the work changed meanwhile, and newer examples are on their way
    this.replaying = '';
    // it costs some of the plan, so what failed isn't tried again on the same code
    if (key === this.work.replayKey()) this.info.examples = { key, plan, list: found ?? [], ...(found ? {} : { cannot: 'failed' as const }) };
    this.touch();
  }

  /** The examples for the code as it is now. */
  get replayed(): Examples | 'busy' | undefined {
    const key = this.work.replayKey(), { examples } = this.info;
    if (!key || this.info.state === 'working' || this.t.stages.includes('commit')) return undefined;
    return this.replaying === key ? 'busy' : examples?.key === key ? examples : undefined;
  }

  /** The person keeps what changed, or sends it back with what came out before and now. */
  decide(n: number, choice: NonNullable<Example['choice']>) {
    const now = this.replayed;
    const e = now && now !== 'busy' ? now.list[n] : undefined;
    if (!e || !now || now === 'busy' || (e.choice && e.choice !== 'keep') || (choice === 'fix' ? e.ran?.is !== 'else' && !e.ran?.asked : !judged(e.ran)) || (choice !== 'keep' && !this.tools.notes)) return;
    this.info.examples = { ...now, list: now.list.map((x, i) => (i === n ? { ...x, choice } : x)) };
    if (choice === 'keep') { this.touch(); return; }
    this.tell(choice === 'undo' ? UNDO_RAN : e.ran?.asked ? MEANT_RAN : FIX_RAN, `example-${this.now()}.json`, { example: e.input, file: e.file, function: e.fn, arguments: e.args, ...(e.look ? { partOfTheResult: e.look } : {}), before: e.ran?.before?.say, now: e.ran?.after?.say, ...(e.ran?.why ? { alsoChanged: e.ran.why } : {}), ...(e.expect ? { shouldBe: e.expect.value, agreed: e.expect.agreed } : {}), ...(e.ran?.asked ? { asked: e.ran.asked } : {}) }, withRanFile);
  }

  /** The tests for the change as it is now. */
  get tests(): TryTest[] {
    const { tries } = this.info;
    return tries && tries.key === this.work.changeKey() && this.info.state !== 'working' && !this.t.stages.includes('commit') ? tries.tests : [];
  }

  /** The test to do now, with the change it is for: work that goes on meanwhile makes what came of it worthless. */
  test(n: number): { key: string; test: TryTest } | null { const test = this.tests[n]; return test ? { key: this.info.tries!.key, test } : null; }

  /** The step a running test is at; null when nothing runs. */
  tryingAt(now: { test: number; step: number; hidden?: true } | null) { this.tryNow = now; this.touch(); }

  /** Whether this outcome is worth keeping: a test that was stopped halfway takes back nothing that was known. */
  keeps(key: string, n: number, run: TryRun): boolean {
    const was = this.info.tries?.key === key ? this.info.tries.tests[n] : undefined;
    return was !== undefined && (run.state !== 'stuck' || !was.run || was.run.state === 'stuck');
  }

  tried(key: string, n: number, run: TryRun) {
    this.tryNow = null;
    if (this.keeps(key, n, run)) this.info.tries = { key, tests: this.info.tries!.tests.map((t, i) => (i === n ? { ...t, run } : t)) };
    this.touch();
  }

  /** These wait for the person's press: Cairvio may not do them by itself, or the person stopped it. */
  leaves(key: string, which: number[]) {
    if (this.info.tries?.key !== key) return;
    this.info.tries = { key, tests: this.info.tries.tests.map((t, i) => (which.includes(i) && !t.run ? { ...t, waits: true as const } : t)) };
    this.touch();
  }

  /** Sends a test that went wrong to the agent, with what it did and where it stopped. */
  fixTry(n: number) {
    const found = this.test(n);
    if (found?.test.run?.state !== 'bad' || found.test.sent || !this.tools.notes) return;
    const { name, page, steps, run } = found.test;
    this.info.tries = { key: found.key, tests: this.info.tries!.tests.map((t, i) => (i === n ? { ...t, sent: true as const } : t)) };
    this.tell(FIX_TRY, `tried-${this.now()}.json`, { name, startsAt: page, steps: steps.map((s) => s.say), wentWrongAt: steps[run.steps - 1]?.say, why: run.why }, withWrong);
  }

  /** The film of a test, also once its work is committed. */
  filmed(n: number): { key: string; test: TryTest } | null { const { tries } = this.info; const test = tries?.key === this.work.changeKey() ? tries.tests[n] : undefined; return test ? { key: tries!.key, test } : null; }

  /** Its film turned out to be gone: nobody can see anymore that it went well. */
  unfilmed(n: number) {
    const { tries } = this.info;
    if (!this.filmed(n) || tries!.tests[n]!.run?.state !== 'good') return;
    this.info.tries = { ...tries!, tests: tries!.tests.map((t, i) => (i === n ? { ...t, run: { state: 'stuck' as const, steps: 0, why: NO_FILM } } : t)) };
    this.touch();
  }
}
