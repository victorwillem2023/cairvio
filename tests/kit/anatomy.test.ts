// The shape of the code, flow by flow (lib/anatomy.mjs, lib/likeness.mjs): the kinds the code asks about and where, the flags a
// flow brings into code it does not own, rules written twice, functions that are close but not the same, and when /next says so.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { anatomyLine, codeKinds, comparisons, fixesPerFlow, flagsOf, namedFlows, pageSkeleton, pageStates, planCards, scoreFlows, shortLines } from '../../payload/workflow/tools/lib/anatomy.mjs';
import { addedRanges, lookAlikes, repeatedRules, reuseFindings, reuseFails, withoutOwnHome } from '../../payload/workflow/tools/lib/likeness.mjs';
import { matchesAny } from '../../payload/workflow/tools/lib/glob.mjs';

const files = new Map([
  ['src/plan/select.ts', "export function pick(intent, run) {\n  if (intent.shape === 'summit') return top(run);\n  if (intent.shape === 'loop') return loop(run);\n  if (run.wayUp) return up(run);\n}\n"],
  ['src/plan/score.ts', "export function score(intent) {\n  return intent.shape === 'summit' ? 2 : intent.shape === 'trail' ? 1 : 0;\n}\n"],
  ['src/plan/notes.ts', "export function notes(intent) {\n  switch (intent.shape) {\n    case 'summit': return 'top';\n    case 'loop': return 'round';\n  }\n}\n"],
  ['src/climb/summit.ts', "export const STEP_BACK = [0, 0.04, 0.1, 0.2];\nexport const NEAR_TOP_M = 80;\nexport function up(run) { if (run.wayUp) return run; }\n"],
  ['src/climb/trip.ts', "const TOWARDS_FOOT = [0, 0.04, 0.1, 0.2];\nconst NEAR_TOP_M = 120;\nexport const t = 1;\n"],
  ['src/web/keys.ts', "if (e.key === 'Enter' || e.key === 'Escape') go();\nif (typeof x === 'string') say();\n"],
  ['tests/select.test.ts', "if (intent.shape === 'summit') x();\n"],
]);

describe('the shape of the code', () => {
  it('finds a kind asked about in several shared steps, and leaves out keys, types and tests', () => {
    const all = comparisons(files);
    assert.ok(!all.some((c) => c.file.startsWith('tests/') || c.field === 'key' || c.value === 'string'));
    const kinds = codeKinds(all);
    const summit = kinds.find((k) => k.name === 'shape: summit');
    assert.deepEqual([...(summit?.files ?? [])].sort(), ['src/plan/notes.ts', 'src/plan/score.ts', 'src/plan/select.ts']);
    assert.ok(summit?.checks?.every((c) => c.shared), 'each file asks about another shape too: a shared step');
    assert.ok(!kinds.some((k) => k.name === 'shape: trail'), 'asked in one shared step only: a detail, not a flow');
  });
  it('counts the flags a flow names wherever code it does not own branches on them', () => {
    const [climb] = namedFlows([...files.keys()], { named: { climb: { files: ['src/climb/**'], flags: ['wayUp'] } }, match: matchesAny });
    assert.deepEqual(flagsOf(climb, files).map((c) => `${c.file}:${c.line}`), ['src/plan/select.ts:4'], 'its own summit.ts is not counted');
    const dotted = { ...climb, flags: ['run.wayUp'] };
    const more = new Map([...files, ['src/plan/other.ts', 'if (trip.wayUp) a();\nif (run?.wayUp) b();\n']]);
    assert.deepEqual(flagsOf(dotted, more).map((c) => `${c.file}:${c.line}`), ['src/plan/select.ts:4', 'src/plan/other.ts:2'], 'run.wayUp, not trip.wayUp');
  });
  it('lists the flows the project names beside the app map\'s, a named one taking the place of the map\'s of that name', () => {
    const flows = namedFlows([...files.keys()], { named: { 'to-a-top': { files: ['src/climb/**'] } }, match: matchesAny,
      kinds: { 'to-a-top': ['plan'], 'hill-repeats': ['plan'] }, partFiles: { plan: ['src/plan/select.ts'] } });
    assert.deepEqual(flows.map((f) => `${f.name} (${f.from})`), ['to-a-top (config)', 'hill-repeats (map)']);
  });
  it('reads a flow page\'s clean-up plan from its "Cards:" line, in order', () => {
    assert.deepEqual(planCards('# A hike to a top\n\n| Job | Home |\n\nCards: #607 -> #609 -> #610 -> #577\n'), [607, 609, 610, 577]);
    assert.deepEqual(planCards('**Cards**: none'), []);
  });
  it('finds a rule written twice: one name in two files, one list of numbers under two names', () => {
    const rules = repeatedRules(files);
    assert.ok(rules.some((r) => r.what === 'NEAR_TOP_M has different values'));
    assert.ok(rules.some((r) => r.what === 'the same list of numbers in two files' && r.places.length === 2));
  });
  it('finds two functions that are close but not the same, never one inside the other', () => {
    const body = (n: string, extra: string) => `export function ${n}(route, top) {\n  const near = distance(route.end, top.point);\n  const below = top.height - route.highest;\n  if (near > 300) return null;\n  if (below > 50) return null;\n  const reached = near < 80 && below < 20;\n  return { near, below, reached${extra} };\n}\n`;
    const pair = new Map([['src/a.ts', body('reachDay', '')], ['src/b.ts', body('reachTrip', ', day: 1')]]);
    const found = lookAlikes(pair, { minLines: 6 });
    assert.equal(found.length, 1);
    assert.deepEqual([found[0].a.name, found[0].b.name].sort(), ['reachDay', 'reachTrip']);
    assert.deepEqual(lookAlikes(new Map([['src/a.ts', body('reachDay', '')], ['src/b.ts', body('reachDay', '')]]), { minLines: 6 }), [], 'an exact copy is the gate\'s copy check');
  });
  it('puts the flow with the most spread first, with its fixes, and says when no flow was looked at', () => {
    const kinds = codeKinds(comparisons(files));
    const fixes = fixesPerFlow(kinds, [{ id: 'abc', at: new Date().toISOString(), files: ['src/plan/score.ts'] }]);
    const rows = scoreFlows(kinds, kinds, { rules: [], alikes: [], fixes }, pageStates([{ name: 'shape-summit', text: '# Up a top\n\n- Looked at: 2026-11-01.\n' }]));
    assert.equal(rows[0].name, 'shape: summit');
    assert.deepEqual(rows[0].fixes, ['abc']);
    assert.equal(rows[0].page?.lookedAt, '2026-11-01');
    assert.match(anatomyLine([], 40) ?? '', /^anatomy: no flow of the code has been looked at yet/);
    assert.equal(anatomyLine([], 5), null, 'too little code to have a shape yet');
    assert.equal(anatomyLine([{ slug: 'shape-summit', lookedAt: '2026-11-01' }], 40, { now: new Date('2026-11-20') }), null);
    assert.match(anatomyLine([{ slug: 'shape-summit', lookedAt: '2026-06-01' }], 40, { now: new Date('2026-11-20') }) ?? '', /shape-summit was last looked at 2026-06-01/);
  });
});

describe('a flow page started by the script, and the short round', () => {
  const row = { name: 'one-way', from: 'config', files: 2, fileList: ['src/end.ts', 'src/way.ts'], spread: 0, kindChecks: [], ratchets: [], rules: [], alikes: [], fixes: [], score: 0, page: null };
  it('writes the skeleton with the files and findings, left "not yet" looked at until the jobs are filled', () => {
    const text = pageSkeleton(row, '2026-11-28');
    assert.match(text, /^# one-way\n/);
    assert.match(text, /its files \(2\): src\/end\.ts, src\/way\.ts/);
    assert.deepEqual(pageStates([{ name: 'one-way', text }]), [{ slug: 'one-way', lookedAt: null }]);
  });
  it('prints the page, what keeps coming back there and its last five ships, and nothing more', () => {
    const ships = [1, 2, 3, 4, 5, 6].map((d) => ({ at: `2026-11-0${d}T10:00:00Z`, topic: `t${d}`, cards: [d], type: 'bug', subject: `fix ${d}`, lines: 10 * d, files: ['src/end.ts'] }));
    const lines = shortLines({ part: 'one-way', flows: [{ name: 'one-way', files: new Set(['src/end.ts']), page: 'docs/anatomy/one-way.md', text: '# One way\n- End state: one pipeline.' }], files: ['src/end.ts'],
      back: [{ file: 'src/end.ts', ships: 6, back: 3, of: 6 }], records: ships });
    assert.match(lines[0], /^The short round for one-way \(\/anatomy step 0: answer in at most ten lines/);
    assert.deepEqual(lines.slice(1, 3), ['flow: one-way, its page docs/anatomy/one-way.md:', '# One way\n- End state: one pipeline.']);
    assert.match(lines[3], /keeps coming back here: src\/end\.ts \(3 repairs after features, in 6 of the last 6 ships\)/);
    assert.match(lines[4], /^the last 5 ships here: #6 bug, "fix 6" \(60 lines, 2026-11-06\); .*#2 bug/);
  });
});

describe('reuse before new, on what a change adds', () => {
  const body = (name: string, extra = '') => [`function ${name}(trip) {`, '  const days = trip.days.filter((d) => d.ok);', '  const total = days.reduce((s, d) => s + d.km, 0);', '  const longest = days.reduce((m, d) => Math.max(m, d.km), 0);', '  if (total > 200) return { total, longest, warn: true };', '  const avg = total / Math.max(1, days.length);', `  return { total, longest, avg${extra} };`, '}'].join('\n');
  it('reads the lines a diff adds', () => {
    assert.deepEqual([...(addedRanges('+++ b/src/a.ts\n@@ -3,0 +4,2 @@\n+x\n+y\n@@ -9 +11 @@\n-a\n+b\n').get('src/a.ts') ?? [])], [4, 5, 11]);
  });
  it('names a new function that looks like one already there, and a named number written again; an old pair says nothing', () => {
    const files = new Map([['src/old.ts', body('chooseDays') + '\nexport const MAX_DAY_KM = 40;\n'], ['src/new.ts', body('pickDays', ', fresh: true') + '\nconst MAX_DAY_KM = 40;\n']]);
    const added = new Map([['src/new.ts', new Set(Array.from({ length: 10 }, (_, i) => i + 1))]]);
    const found = reuseFindings(files, added);
    assert.deepEqual(found.map((x) => [x.fresh.file, x.home.file]), [['src/new.ts', 'src/old.ts'], ['src/new.ts', 'src/old.ts']]);
    assert.match(reuseFails(found)[1], /^src\/new\.ts:9 MAX_DAY_KM is written again, whose home is src\/old\.ts:9$/);
    assert.match(reuseFails(found)[0], /^src\/new\.ts:1 pickDays looks like chooseDays \(\d+% alike\), whose home is src\/old\.ts:1 \(chooseDays\)$/);
    const said = (t: string) => (f: string) => (f === 'src/new.ts' ? t : null);
    assert.equal(withoutOwnHome(found, said(files.get('src/new.ts') ?? '')).length, 2, 'no reason given: both stay');
    assert.deepEqual(withoutOwnHome(found, said('// own home: days on a trip are counted apart from a day\n' + (files.get('src/new.ts') ?? ''))).map((x) => x.fresh.line), [9], 'a reason by the function keeps it apart; the number, far below it, still fails');
    assert.deepEqual(reuseFindings(files, new Map()), [], 'nothing added: nothing said');
    const edited = new Map([['src/new.ts', new Set([2, 3, 4, 5, 6])]]);
    assert.deepEqual(reuseFindings(new Map([['src/old.ts', body('chooseDays')], ['src/new.ts', body('pickDays', ', fresh: true')]]), edited), [], 'an old function a fix rewrote is not new');
    const steps = new Map([['src/old.ts', 'export const STEPS = [0, 0.04, 0.1];\n'], ['src/new.ts', 'const STEPS = [0, 0.04, 0.1];\n']]);
    assert.equal(reuseFindings(steps, new Map([['src/new.ts', new Set([1])]])).length, 1, 'a named list copied is one finding, not two');
    const other = new Map([['src/old.ts', 'export const MAX_DAY_KM = 40;\n'], ['src/new.ts', 'const MAX_DAY_KM = 60;\n']]);
    assert.deepEqual(reuseFindings(other, new Map([['src/new.ts', new Set([1])]])), [], 'one name with two values is two rules, not a copy');
    const third = new Map([...other, ['src/b.ts', 'const MAX_DAY_KM = 60;\n']]);
    assert.deepEqual(reuseFindings(third, new Map([['src/new.ts', new Set([1])]])).map((x) => x.home.file), ['src/b.ts'], 'the copy of 60 is named against the file that holds 60');
  });
  it('a look-alike behind five that say why they keep their own home is still named', () => {
    const text = [1, 2, 3, 4, 5, 6].map((i) => `${i <= 5 ? '// own home: apart\n' : ''}${body(`pick${i}`, `, n${i}: ${i}`)}`).join('\n');
    const files = new Map([['src/old.ts', body('chooseDays')], ['src/new.ts', text]]);
    const added = new Map([['src/new.ts', new Set(text.split('\n').map((_, i) => i + 1))]]);
    assert.equal(reuseFindings(files, added).length, 5, 'six look-alikes, cut to five');
    const keep = (x: { fresh: { file: string; line: number; name?: string } }) => withoutOwnHome([x], (f) => files.get(f) ?? null).length;
    assert.deepEqual(reuseFindings(files, added, { keep }).map((x) => x.fresh.name), ['pick6']);
    const doc = '// own home: trips count days apart\n/**\n * The days of a trip.\n * Counted apart.\n */\n' + body('pickDays');
    assert.equal(withoutOwnHome([{ fresh: { file: 'src/new.ts', line: 6 } }], () => doc).length, 0, 'the reason above a doc block counts');
  });
});
