import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filesOf, looksAt, outcome, readAfar } from '../src/engine/afar';
import { applyLine, empty, heardAfar, type Running, type Timeline } from '../src/engine/timeline';
import { verdict, type Known } from '../src/engine/verdict';

/** What somebody met who made a small app with Cairvio. */

const GATE = 'ok   tests (1.0s)\nok   size (0.1s)\ngate passed in 3.0s, 4 changed files', FILE = '.cairvio/cache/gate2.txt';
function agent() {
  const running: Running = new Map();
  let t: Timeline = { ...empty(1), stages: ['plan', 'build'] }, n = 0;
  const call = (name: string, input: object, out: string, failed = false) => {
    const id = `c${++n}`;
    t = applyLine(t, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } } as never, running);
    t = applyLine(t, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: out, is_error: failed }] } } as never, running);
  };
  const checks = () => { const it = t.items.findLast((x) => x.kind === 'checks'); return it?.kind === 'checks' ? it.checks.map((c) => `${c.name} ${c.state}`) : []; };
  return { call, run: (command: string, out = '') => call('Bash', { command }, out), checks, get t() { return t; }, set t(x) { t = x; } };
}

describe('checks whose outcome goes to a file', () => {
  const cutShort = () => { const a = agent(); a.run('cairvio gate --all | head -2', 'ok   tests (1.0s)'); expect(a.checks()).toEqual(['tests ok', 'unfinished failed']); return a; };

  it('takes the place of a run that was cut short, however the agent looks at that file', () => {
    for (const look of [
      (a: ReturnType<typeof agent>) => a.run(`tail -30 ${FILE}`, GATE),
      (a: ReturnType<typeof agent>) => a.run(`sleep 40; grep -E "FAIL|passed" ${FILE}`, 'gate passed in 3.0s, 4 changed files'),
      (a: ReturnType<typeof agent>) => a.call('Read', { file_path: `/work/p/${FILE}` }, GATE.split('\n').map((l, i) => `     ${i + 1}→${l}`).join('\n')),
    ]) {
      const a = cutShort();
      a.run(`cairvio gate --all > ${FILE} 2>&1`);
      expect(a.t.at).toBe('checks');
      look(a);
      expect(a.checks()).not.toContain('unfinished failed');
      expect(a.checks()).toContain('tests ok');
      expect(a.t).toMatchObject({ fresh: true, stages: ['plan', 'build', 'check'] });
      expect(a.t.afar).toBeUndefined();
    }
  });

  it('knows where the background keeps it', () => {
    const a = cutShort();
    a.run('cairvio gate --all', 'Command running in background with ID: b7f3. Output is being written to: /tmp/claude/tasks/b7f3.output');
    a.call('TaskOutput', { task_id: 'b7f3' }, `<status>completed</status>\n<output>\n${GATE}\n</output>`);
    expect(a.checks()).toEqual(['tests ok', 'size ok']);
  });

  it('says a failure too, and nothing while they still run', () => {
    const a = agent();
    a.run(`cairvio gate > ${FILE} 2>&1 &`); a.run(`cat ${FILE}`, 'ok   tests (1.0s)');
    expect(a.checks()).toEqual([]);
    a.run(`cat ${FILE}`, 'ok   tests (1.0s)\nFAIL size (0.1s)\ntoo long');
    expect(a.checks()).toEqual(['tests ok', 'size failed']);
    expect(a.t).toMatchObject({ fresh: false, at: 'build', stages: ['plan', 'build'] });
  });

  it('counts for nothing once the code changed after they began, or when it is about something else', () => {
    const a = cutShort();
    a.run(`cairvio gate > ${FILE} 2>&1 &`); a.call('Edit', { file_path: 'src/a.ts' }, 'ok'); a.run(`cat ${FILE}`, GATE);
    expect(a.t).toMatchObject({ fresh: false, stages: ['plan', 'build'] });
    const b = cutShort();
    b.run(`cairvio gate > ${FILE} 2>&1 &`); b.run('cat docs/old-run.txt', GATE);
    expect(b.checks()).toContain('unfinished failed');
    // a log of something else that ran meanwhile is no change
    const c = cutShort();
    c.run(`cairvio gate > ${FILE} 2>&1 &`); c.run('npm test > .cairvio/cache/tests.txt', ''); c.run(`cat ${FILE}`, GATE);
    expect(c.t.fresh).toBe(true);
  });

  it('is read by Cairvio itself when the agent only looked whether it ended well', () => {
    const folder = mkdtempSync(join(tmpdir(), 'afar-'));
    mkdirSync(join(folder, '.cairvio/cache'), { recursive: true });
    const a = cutShort(); a.run(`cairvio gate > ${FILE} 2>&1; echo $?`, '0');
    expect(readAfar(a.t.afar!, [folder])).toBeNull();
    writeFileSync(join(folder, FILE), GATE);
    a.t = heardAfar(a.t, readAfar(a.t.afar!, ['/nowhere', folder])!);
    expect(a.checks()).toEqual(['tests ok', 'size ok']);
    expect(readAfar({ names: [FILE], at: Date.now() + 60_000 }, [folder])).toBeNull();
  });

  it('forgets an earlier failure when only the last line of a pass is shown', () => {
    const a = cutShort(); a.run('cairvio gate --all | tail -1', 'gate passed in 3.0s, 4 changed files');
    expect(a.checks()).toEqual(['tests ok']);
  });

  it('keeps the tests that passed when the agent shows only one line of the next run', () => {
    const a = agent(), out = 'ok   licences (0.0s)\ngate passed in 9.8s, 14 changed files';
    a.run('cairvio gate', GATE);
    a.run('cairvio gate 2>&1 | grep -E "licences|^gate|FAIL|fail "', out);
    expect(a.checks()).toEqual(['tests ok', 'size ok', 'licences ok']);
    // without such a filter the list is whole, and what isn't on it didn't run
    a.run('cairvio gate 2>&1', out);
    expect(a.checks()).toEqual(['licences ok']);
    a.run('cairvio gate', GATE); a.run('cairvio gate --only a.ts | tail -2', out);
    expect(a.checks()).toEqual(['licences ok']);
    a.run('cairvio gate', GATE); a.run('cairvio gate | tail -3', 'FAIL tests (1.0s)\n3 is not 5');
    expect(a.checks()).toEqual(['tests failed']);
  });

  it('keeps them too when the agent takes that line out of a variable or a file', () => {
    const last = 'gate passed in 14.0s, 2 changed files';
    for (const c of ['out=$(npx cairvio gate --all 2>&1); code=$?; echo "$out" | tail -8; exit $code', '$out = npx cairvio gate --all; $out[-1]', 'cairvio gate --all > /tmp/g.log 2>&1; tail -3 /tmp/g.log']) {
      const a = agent(); a.run('cairvio gate', GATE); a.run(c, last);
      expect(a.checks(), c).toEqual(['tests ok', 'size ok']);
    }
    const a = agent(); a.run('cairvio gate', GATE); a.run(`cairvio gate --all > ${FILE} 2>&1 &`, ''); a.run(`tail -1 ${FILE}`, last);
    expect(a.checks()).toEqual(['tests ok', 'size ok']);
  });

  it('reads the files out of a command', () => {
    expect(filesOf('cairvio gate > a.txt 2>&1')).toEqual(['a.txt']);
    expect(filesOf('cairvio gate 2>&1 | tee "my log.txt"')).toEqual(['my log.txt']);
    expect(filesOf('cairvio gate 2>/dev/null')).toEqual([]);
    expect(looksAt({ names: ['a.txt'], at: 0 }, 'echo x > a.txt', 'echo x > a.txt')).toBe(false);
    expect(outcome('ok   tests (1.0s)')).toBeNull();
  });

  it('asks nothing of the person while they run', () => {
    const k: Known = { passed: false, fresh: false, running: true, effects: [], measuring: false, timing: false, tidied: false, checks: [{ name: 'unfinished', label: 'No sign', state: 'failed' }] };
    expect(verdict(k)!.lines.find((l) => l.id === 'checks')).toMatchObject({ tone: 'busy', say: 'The checks are still running' });
  });
});
