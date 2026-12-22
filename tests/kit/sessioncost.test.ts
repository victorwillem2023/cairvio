// What the AI sessions used (lib/sessioncost.mjs), from Claude Code's record lines: tokens by model, command and day, and money
// only from prices the project wrote down.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { answerUse, cacheShare, costLines, loopEventUse, money, onePerAnswer, sumUse, unusedLines, usedIn } from '../../payload/workflow/tools/lib/sessioncost.mjs';

const line = (o: Record<string, unknown>) => ({ type: 'assistant', timestamp: '2026-11-16T10:00:00Z', sessionId: 's1', message: { model: 'opus', usage: { input_tokens: 10, output_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10000 } }, ...o });

describe('what the AI sessions used', () => {
  it('reads an answer\'s tokens, model and command, and skips what is not an answer', () => {
    assert.deepEqual(answerUse(line({ attributionSkill: 'spec' })), { id: null, at: '2026-11-16T10:00:00Z', model: 'opus', skill: 'spec', session: 's1', side: false, input: 10, output: 100, cacheWrite: 1000, cacheRead: 10000 });
    assert.equal(answerUse({ type: 'user', message: { content: 'hi' } }), null);
  });
  it('sums by model, command and day, leaving out what came before the window', () => {
    const answers = [answerUse(line({ attributionSkill: 'build' })), answerUse(line({ message: { model: 'haiku', usage: { input_tokens: 1, output_tokens: 1 } } })), answerUse(line({ timestamp: '2026-10-01T00:00:00Z' }))].filter((a) => a !== null);
    const sum = sumUse(answers, new Date('2026-11-01'));
    assert.equal(sum.total.answers, 2);
    assert.deepEqual([...sum.byModel.keys()].sort(), ['haiku', 'opus']);
    assert.deepEqual([...sum.bySkill.keys()].sort(), ['(no command)', '/build']);
  });
  it('counts an answer once though Claude Code writes it as several lines, each with its whole usage', () => {
    // one answer: its thinking, a tool call and its text, three lines with the same id and usage; a second answer on one line
    const one = (id: string) => answerUse(line({ attributionSkill: 'work', message: { id, model: 'opus', usage: { input_tokens: 10, output_tokens: 100, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10000 } } }));
    const answers = [one('m1'), one('m1'), one('m1'), one('m2')].filter((a) => a !== null);
    assert.equal(onePerAnswer(answers).length, 2);
    const sum = sumUse(answers);
    assert.equal(sum.total.answers, 2);
    assert.equal(sum.total.cacheRead, 20000);
    assert.equal(sumUse([answerUse(line({})), answerUse(line({}))].filter((a) => a !== null)).total.answers, 2, 'lines without an id are not merged');
  });
  it('turns tokens into money only with prices, per million tokens', () => {
    const use = { input: 1e6, output: 1e6, cacheWrite: 0, cacheRead: 2e6, answers: 1 };
    assert.equal(money(use, { input: 3, output: 15, cacheRead: 0.3 }), 18.6);
    assert.equal(money(use, null), null);
    const lines = costLines(sumUse([answerUse(line({}))].filter((a) => a !== null)), { prices: { opus: { input: 1, output: 1, cacheRead: 1 } }, checked: '2026-11' });
    assert.match(lines[0], /about 0\.01 \(prices checked 2026-11\)/);
    assert.match(costLines(sumUse([]))[0], /No AI answers recorded/);
    assert.equal(cacheShare({ input: 0, cacheWrite: 1000, cacheRead: 9000 }), '90% of the input read from the cache');
    assert.match(costLines(sumUse([answerUse(line({}))].filter((a) => a !== null)))[0], /1 answers, 91% of the input read from the cache/);
  });
  it('compares what one use of a command took across kit versions, once each has enough uses', async () => {
    const { useByKit, kitLines } = await import('../../payload/workflow/tools/lib/sessioncost.mjs');
    const periods = [{ from: '2026-10-01T00:00:00Z', version: '4.6.0' }, { from: '2026-10-10T00:00:00Z', version: '4.6.1' }, { from: '2026-11-01T00:00:00Z', version: '4.7.0' }];
    const use = (skill: string, session: string, at: string, n: number) => ({ at, model: 'opus', skill, session, side: false, input: n, output: 0, cacheWrite: 0, cacheRead: 0 });
    const answers = [
      // three chats of /work on kit 4.6 (two fix releases are one line), each two answers; three on 4.7, each costing more
      ...['a', 'b', 'c'].flatMap((s, i) => [use('work', s, '2026-10-05T10:00:00Z', 500_000), use('work', s, `2026-10-1${i}T10:00:00Z`, 500_000)]),
      ...['d', 'e', 'f'].map((s) => use('work', s, '2026-11-05T10:00:00Z', 1_500_000)),
      // /next has too few uses on 4.7 to say anything; an answer from before the first kit is left out
      ...['g', 'h', 'i'].map((s) => use('next', s, '2026-10-05T10:00:00Z', 10_000)), use('next', 'j', '2026-11-05T10:00:00Z', 10_000), use('work', 'old', '2026-09-01T10:00:00Z', 9e9),
    ];
    const by = useByKit(answers, periods);
    assert.deepEqual(by, [{ skill: '/work', rows: [{ kit: '4.6', uses: 3, median: 1_000_000 }, { kit: '4.7', uses: 3, median: 1_500_000 }] }]);
    assert.match(kitLines(by).join('\n'), /\/work: kit 4\.6: 1\.0 M \(3 uses\); kit 4\.7: 1\.5 M \(3 uses\): 50% more since 4\.6/);
    assert.match(kitLines(by)[0], /up to the owner's first reply/);
    assert.match(kitLines([])[0], /nothing to compare/);
    // the same answer on several lines counts once in a use
    const twice = [...['p', 'q', 'r'].flatMap((s) => [{ ...use('ship', s, '2026-10-05T10:00:00Z', 100), id: s }, { ...use('ship', s, '2026-10-05T10:00:01Z', 100), id: s }]), ...['t', 'u', 'v'].map((s) => use('ship', s, '2026-11-05T10:00:00Z', 100))];
    assert.deepEqual(useByKit(twice, periods)[0].rows.map((r) => r.median), [100, 100]);
  });
  it('names the skills and npm scripts nothing used: typed, loaded or run by an agent', () => {
    const lines = [
      { type: 'user', message: { content: '<command-name>/work</command-name><command-args>12</command-args>' } },
      { type: 'assistant', attributionSkill: 'spec', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm run board -- --show 12; npm run -s gate && npm test' } }, { type: 'tool_use', name: 'Skill', input: { skill: 'review' } }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', content: 'npm run retro' }] } },
    ];
    const used = { skills: new Set<string>(), scripts: new Set<string>() };
    for (const l of lines) { const u = usedIn(l); u.skills.forEach((x: string) => used.skills.add(x)); u.scripts.forEach((x: string) => used.scripts.add(x)); }
    assert.deepEqual([...used.skills].sort(), ['review', 'spec', 'work']);
    assert.deepEqual([...used.scripts].sort(), ['board', 'gate', 'test'], 'a command in a tool\'s output was not run');
    const out = unusedLines({ skills: ['work', 'spec', 'review', 'market', 'launch'], scripts: ['board', 'gate', 'retro'], used, days: 14 });
    assert.equal(out[1], '  skills: /launch, /market');
    assert.equal(out[2], '  npm scripts: retro');
    assert.equal(unusedLines({ skills: ['work'], scripts: [], used, days: 14 }).length, 3, 'no advice when everything was used');
  });
  it('reads build-loop dispatch and escalation events into /build:loop totals', () => {
    const ev = { type: 'dispatch-end', at: Date.parse('2026-12-21T10:00:00Z'), attempt: 1, modelRef: 'local/coder', usage: { input: 1200, output: 300, reasoning: 100, cacheRead: 400, cacheWrite: 50 } };
    const esc = { type: 'escalation-end', at: Date.parse('2026-12-21T10:05:00Z'), modelRef: 'vendor/flash', usage: { total: 500 } };
    const parsed = loopEventUse(ev, 'topic-12');
    const parsedEsc = loopEventUse(esc, 'topic-12');
    assert.deepEqual(parsed, {
      id: `loop:topic-12:dispatch-end:1:${ev.at}`,
      at: '2026-12-21T10:00:00.000Z',
      model: 'local/coder',
      skill: 'build:loop',
      session: 'topic-12',
      side: true,
      input: 1200,
      output: 400,
      cacheWrite: 50,
      cacheRead: 400,
    });
    assert.deepEqual(parsedEsc, {
      id: `loop:topic-12:escalation-end:escalation-end:${esc.at}`,
      at: '2026-12-21T10:05:00.000Z',
      model: 'vendor/flash',
      skill: 'build:loop',
      session: 'topic-12',
      side: true,
      input: 0,
      output: 0,
      cacheWrite: 0,
      cacheRead: 0,
      unclassified: 500,
    });
    const sum = sumUse([parsed!, parsedEsc!]);
    assert.equal(sum.total.answers, 2);
    assert.equal(sum.total.input, 1200);
    assert.equal(sum.total.output, 400);
    assert.equal(sum.total.unclassified, 500);
    assert.equal(money(parsedEsc!, { input: 1, output: 5 }), null, 'unclassified totals must not be billed at input rate');
    assert.equal(sum.bySkill.get('/build:loop')?.answers, 2);
    assert.equal(loopEventUse({ type: 'dispatch-start', at: ev.at }), null);
    assert.equal(loopEventUse({ type: 'dispatch-end', at: ev.at, usage: { input: 0, output: 0 } }), null);
  });
});
