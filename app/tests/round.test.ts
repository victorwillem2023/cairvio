import { describe, expect, it, vi } from 'vitest';
import { flowOf } from '../src/shared/flow';
import { commits, roundNow } from '../src/engine/round';
import { Session, type Tools } from '../src/engine/session';
import { applyLine, empty, youSaid, type Running, type Timeline } from '../src/engine/timeline';
import { Work } from '../src/engine/work';
import type { Changes, PromiseRow, SessionInfo, SessionView } from '../src/shared/types';

const GATE = 'ok   tests (1.0s)\ngate passed', RED = 'FAIL tests (1.0s)\nno';
const REVIEW = (r: string) => `Review ${r}. Repairs used: 0/2.\n{"findings":[]}`;
/** An agent that runs one thing after the other, and how the steps stand each time. */
function agent(stages: Timeline['stages'] = ['plan', 'build'], home?: string) {
  const running: Running = new Map(), info = {} as SessionInfo;
  let t: Timeline = { ...empty(1), stages, ...(home ? { home } : {}) }, n = 0;
  const work = new Work({ info, get t() { return t; } });
  const begin = (name: string, input: object) => { const id = `c${++n}`; t = applyLine(t, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } } as never, running); return (out: string, failed = false) => { t = applyLine(t, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: out, is_error: failed }] } } as never, running); }; };
  const run = (command: string) => begin('Bash', { command }), edit = (path = 'src/a.ts') => begin('Edit', { file_path: path });
  const rows = [{ id: 'a', say: 'A', stage: 'proven', proof: [] }] as PromiseRow[];
  const flow = (more: Partial<SessionView> = {}) => flowOf({ id: 's', title: 'x', card: 1, state: 'working', live: '', question: null, items: t.items, stages: t.stages, round: roundNow(t, work), promised: { rows, open: false }, ...(t.loose ? { loose: true } : {}), ...(t.since ? { since: true } : {}), ...more } as SessionView)!;
  const steps = (more?: Partial<SessionView>) => flow(more).steps.map((s) => s.state).join(' ');
  return { run, edit, flow, steps, running, say: (text: string) => { t = youSaid(t, text); }, get t() { return t; } };
}

describe('the steps while it goes round again', () => {
  it('shows building, checking and reviewing where they are, and what comes after that as still to come', () => {
    const a = agent();
    a.edit()('ok');
    expect(a.steps()).toBe('done busy later later later later');
    const gate = a.run('npm run gate');
    expect(a.steps()).toBe('done done busy done later later');
    gate(RED);
    expect(a.steps()).toBe('done busy later later later later');
    a.run('npm run gate')(GATE);
    const review = a.run('cairvio review --run');
    expect(a.steps()).toBe('done done done done busy later');
    review(REVIEW('repair'));
    expect(a.steps()).toBe('done busy later later later later');
    a.edit()('ok'); a.run('npm run gate')(GATE); a.run('cairvio review --run')(REVIEW('ready'));
    expect(a.steps()).toBe('done done done done done later');
    a.say('done');
    a.run('cairvio session --finish x --subject "y"');
    expect(a.steps()).toBe('done done done done done busy');
  });

  it('does so after the yes too, instead of leaving all of it green', () => {
    const a = agent();
    a.edit()('ok'); a.run('npm run gate')(GATE); a.run('cairvio review --run')(REVIEW('ready')); a.run('git commit -m x')('[x 1a2b3c4] x');
    expect(a.steps({ state: 'quiet' })).toBe('done done done done done done');
    // only checking changes nothing about the rest
    const gate = a.run('npm run gate');
    expect(a.steps()).toBe('done done busy done done done');
    gate(GATE);
    const edit = a.edit();
    expect(a.steps()).toBe('done busy later later later later');
    edit('ok');
    a.run('npm run gate');
    expect(a.steps()).toBe('done done busy later later later');
    // and a helper that is still busy counts as well
    expect(a.steps({ state: 'quiet', doing: { what: '', since: 0, moved: 0 } })).toBe('done done busy later later later');
  });

  it('says after such a round what isn’t committed, and what nothing showed', () => {
    const a = agent();
    a.run('npm run gate')(GATE); a.run('git commit -m x')('[x 1a2b3c4] x'); a.edit()('ok'); a.run('npm run gate')(GATE);
    const question = { kind: 'reply', id: 'q', title: '', choices: [{ key: 'done', label: 'Save it' }] } as unknown as SessionView['question'];
    expect(a.steps({ state: 'quiet' })).toBe('done done done open open stuck');
    expect(a.flow({ state: 'quiet', question }).stop).toMatchObject({ tone: 'look', say: 'It changed again after your yes', button: { act: { do: 'answer', key: 'done' } } });
    a.run('git commit -m y')('[x 2a2b3c4] y');
    expect(a.steps({ state: 'quiet' })).toBe('done done done open open done');
    expect(a.flow({ state: 'quiet' }).stop).toMatchObject({ tone: 'good', more: expect.stringContaining('nothing shows the newest code'), button: { act: { do: 'show', step: 'proof' } } });
  });

  it('names how many promises nothing showed, and leaves the proof open for them', () => {
    const a = agent();
    a.run('npm run gate')(GATE); a.run('git commit -m x')('[x 1a2b3c4] x');
    const rows = [{ id: 'a', say: 'A', stage: 'proven', proof: [] }, { id: 'b', say: 'B', stage: 'settled', saved: true, proof: [] }] as PromiseRow[];
    const f = a.flow({ state: 'quiet', promised: { rows, open: false } });
    expect(f.steps[3]).toMatchObject({ state: 'open', part: { done: 1, of: 2 } });
    expect(f.stop!.more).toBe('It is kept on this computer. Cairvio has no proof for 1 of the 2 promises.');
  });

  it('counts checks that passed on exactly these files already, of the plain run and the last one', () => {
    for (const gate of ['gate', 'gate:ship']) {
      const a = agent();
      a.run('npm run gate')(RED); a.edit()('ok');
      a.run(gate === 'gate' ? 'cairvio gate' : 'cairvio gate --ship')(`adv  docs (0.1s) - would fail\n${gate} passed on exactly these files already: not run again (a change, or --fresh, runs it)`);
      expect(a.steps()).toBe('done done done done later later');
      expect(a.t.items.findLast((it) => it.kind === 'checks')).toMatchObject({ checks: [{ name: 'docs', state: 'advice' }] });
    }
    const b = agent(); b.run('npm run gate')('gate passed on exactly these files already: not run again');
    expect(b.t).toMatchObject({ fresh: true, stages: ['plan', 'build', 'check'] });
  });

  it('never makes a failed check good because the same files passed once', () => {
    const LINE = 'gate passed on exactly these files already: not run again', last = (a: ReturnType<typeof agent>) => a.t.items.findLast((it) => it.kind === 'checks') as { checks: { name: string; state: string }[] };
    const a = agent();
    a.run('npm run gate')(GATE); a.run('cairvio gate --fresh')(RED, true); a.run('npx vitest run > /tmp/out.log 2>&1')('ok'); a.run('npm run gate 2>&1 > gate.log; cat gate.log')(LINE);
    expect(last(a).checks).toMatchObject([{ name: 'tests', state: 'failed' }]);
    expect(a.t).toMatchObject({ fresh: false, stages: ['plan', 'build'] });
    expect(a.steps()).toBe('done busy later later later later');
    // after a repair the pass counts, and nothing says that the tests are the ones that passed
    for (const mend of [() => a.edit()('ok'), () => a.run("sed -i 's/a/b/' src/a.ts")('')]) {
      a.run('npm run gate')(`${RED}\nok   size (0.1s)`, true); mend(); a.run('npm run gate')(LINE);
      expect(last(a).checks).toMatchObject([{ name: 'size', state: 'ok' }]);
      expect(a.t.fresh).toBe(true);
    }
  });

  it('reads that a commit didn’t run the checks again because they passed on these files', () => {
    const a = agent();
    a.edit()('ok'); a.run('cairvio session --finish x')('The checks passed on exactly these files: not run again.\nOn local main, not pushed.');
    expect(a.t.fresh).toBe(true);
  });

  it('leaves the checks and the review alone for a note outside the project', () => {
    for (const path of ['/home/me/notes/today.md', 'C:\\Users\\me\\Desktop\\list.txt', '~/.claude/plans/x.md', '~/x.md', '~/notes/x.md', '/tmp/x.ts']) {
      const a = agent(['plan', 'build'], '/work/p');
      a.edit()('ok'); a.run('npm run gate')(GATE); a.run('cairvio review --run')(REVIEW('ready')); a.run('git commit -m x')('[x 1a2b3c4] x');
      a.edit(path)('ok');
      expect([path, a.steps({ state: 'quiet' })]).toEqual([path, 'done done done done done done']);
      expect(a.t).toMatchObject({ fresh: true, reviewed: true, loose: false });
    }
    // a page of the work itself, in its own folder too, and code elsewhere do count
    for (const path of ['docs/a.md', '/work/p/docs/a.md', '/work/p-loops/docs/a.md', '~/work/p/docs/a.md', '~/p-loops/docs/a.md', '/work/engine/src/a.ts']) {
      const a = agent(['plan', 'build', 'commit'], '/work/p'); a.run('cairvio session loops')('ok'); a.run('npm run gate')(GATE); a.edit(path)('ok');
      expect([path, a.t.fresh, a.t.loose]).toEqual([path, false, true]);
    }
  });

  it('keeps the proof when only a page of text changed, or something beside the project', () => {
    const a = agent();
    a.run('git commit -m x')('[x 1a2b3c4] x'); a.edit('docs/a.md')('ok'); a.edit('/tmp/x.ts')('ok');
    expect(a.t.since).toBeUndefined();
    a.edit('src/b.ts')('ok');
    expect(a.t.since).toBe(true);
  });

  it('puts a question in between at the step it is about', () => {
    const a = agent(), question = { kind: 'allow', id: 'q', title: 'May it?', choices: [] } as unknown as SessionView['question'];
    a.run('npm run gate');
    expect(a.steps({ state: 'waiting', question })).toBe('done done stuck done later later');
    const b = agent(['plan', 'build', 'commit']); b.run('npm run gate');
    expect(b.flow({ state: 'waiting', question }).stop).toMatchObject({ more: 'May it?' });
  });
});

describe('a commit that was stopped', () => {
  const after = (command: string, out: string, failed = false) => { const a = agent(); a.run(command)(out, failed); return a; };
  const FINISH = 'cairvio session --finish x --subject "Stairs; and a skylight"', RED_END = 'Committed as: Stairs\nFAIL smoke (3.0s)\nThe app didn’t start';
  it('is no commit, also when a pipe or the background hides that it failed', () => {
    for (const [c, out] of [[`${FINISH} 2>&1 | tail -20`, RED_END], [`cd x && ${FINISH}; echo ok`, RED_END], [FINISH, 'Command running in background with ID: b1']] as const) {
      const a = after(c, out);
      expect([c, a.t.stages, a.t.landed]).toEqual([c, ['plan', 'build'], undefined]);
      expect(a.steps()).toBe('done busy later later later later');
    }
    expect(after(FINISH, RED_END, true).t.stages).not.toContain('commit');
  });
  it('is one when it says so, or ended well by itself', () => {
    expect(after(`${FINISH} 2>&1 | tail -3`, 'On local main, not pushed (1 feature waiting).').t).toMatchObject({ stages: ['plan', 'build', 'commit'], landed: 'main' });
    expect(after(`${FINISH} | tail -9`, 'Pull request: https://github.com/a/b/pull/1').t.stages).toContain('commit');
    expect(after(`${FINISH} | tail -9`, 'Pull request: http://git.local/a/b/pull/1').t.stages).toContain('commit');
    expect(after(`${FINISH} | tail -9`, 'Merge request: http://gitlab.local/a/b/-/merge_requests/1').t.stages).toContain('commit');
    expect(after(`${FINISH} | tail -1`, 'GitLab runs the checks on it; the session folder stays for fixes (finish again to update it).').t.stages.at(-1)).toBe('commit');
    // the last lines of a pull request, with its address cut off
    for (const end of ['GitHub runs the checks on it; the session folder stays for fixes (finish again to update it).', 'After checks and required reviews pass, on the owner’s word: cairvio session --merge x', 'Proof page: on the pull request, under Artifacts (x).', 'The proof page stays on this computer: only github.com can show it on a pull request.', 'No proof page for this change: the Cairvio window makes one.']) expect([end, after(`${FINISH} | tail -1`, end).t.stages.at(-1)]).toEqual([end, 'commit']);
    expect(after(`cd x && ${FINISH} 2>&1`, 'ok').t.stages).toContain('commit');
    expect(after('git commit -qm x | cat', '').t.stages).toContain('commit');
  });
});

it('keeps what was proven when main comes in with the commit', async () => {
  const change = (tree: string): Changes => ({ topic: 'x', base: 'b', tree, code: tree, areas: [{ path: 'src', name: 'Src', files: [] }], map: [] }) as unknown as Changes;
  let tree = 'mine';
  const look = vi.fn<NonNullable<Tools['look']>>(async () => change(tree));
  const s = new Session({ id: 's', project: '/p', title: 'x', card: 1, state: 'working', stages: [], updated: 1, changes: [change('mine')], promises: { from: 'f', list: [{ id: 'p', say: 'P' }] }, intent: { key: 'mine f', points: [{ asked: 'a', does: 'b', state: 'same', where: 'a.ts:1', promise: 'p', test: { name: 'n', at: 'n.test.ts' } }], kept: [] }, proven: { checks: 'mine' } } as unknown as SessionInfo,
    { history: async () => [], changed: () => {}, query: (async function* () {}) as never, signIn: (() => {}) as never, look });
  const inside = s as unknown as { t: Timeline; running: Running; take(m: unknown): void; look(): Promise<void>; lookAgain: unknown };
  inside.t = { ...inside.t, stages: ['plan', 'build', 'check'], topics: ['x'], fresh: true, items: [{ id: 'c', kind: 'checks', tries: 1, checks: [{ name: 'tests', label: 'Tests', state: 'ok' }] }] };
  const proven = () => s.view().promised!.rows.map((r) => r.stage);
  expect(proven()).toEqual(['proven']);
  inside.take({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'f', name: 'Bash', input: { command: 'cairvio session --finish x' } }] } });
  tree = 'mine and main';
  inside.lookAgain = null;
  await inside.look();
  expect(commits(inside.running)).toBe(true);
  inside.take({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'f', content: 'On local main, not pushed.' }] } });
  await new Promise((r) => setTimeout(r, 20));
  expect(s.view().stages).toContain('commit');
  expect(proven()).toEqual(['proven']);
  expect(flowOf({ ...s.view(), state: 'quiet' })!.steps.find((x) => x.id === 'proof')!.state).toBe('done');
  // the checks run once more, while main went on
  tree = 'other';
  inside.take({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'g', name: 'Bash', input: { command: 'npm run gate' } }] } });
  inside.take({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'g', content: GATE }] } });
  await new Promise((r) => setTimeout(r, 20));
  expect(proven()).toEqual(['proven']);
  s.close();
});
