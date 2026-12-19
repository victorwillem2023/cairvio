// A card joined to the state of the code (lib/cardcode.mjs): the file it is likely to change, when the code's state already
// points at that file, said under the card so the clean-up is offered right before the card that would pay for the mess again.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { codeAdvice, filesNamed, shapeEvidence } from '../../payload/workflow/tools/lib/cardcode.mjs';
import { churn, hotspots } from '../../payload/workflow/tools/lib/hotspots.mjs';
import { feelLine } from '../../payload/workflow/tools/lib/cardcode.mjs';

const card = (number: number, title: string, labels: string[] = [], body = '') => ({ number, title, state: 'open', labels, body });
const spots = hotspots({
  changes: churn(['src/web/page.ts', 'src/web/page.ts', 'src/web/page.ts', 'src/core/plan.ts', 'src/core/plan.ts', 'src/core/plan.ts'].join('\n')),
  baseline: { sizes: { 'src/web/page.ts': 600 }, untested: ['src/core/plan.ts'] },
});
const shipped = (files: string[]) => ({ at: '2026-11-01T10:00:00.000Z', topic: 't', cards: [], subject: '', started: null, days: null, files, lines: 10, effort: 'small', areas: ['area: UI'], type: null, tokens: null, rounds: null, review: null, hard: [] });

describe('a finished split card', () => {
  it('in Done is not named as the work to do first', () => {
    const split = { ...card(77, 'Split the route page', ['area: Code health'], 'src/web/page.ts in parts'), column: 'Done' };
    const a = codeAdvice(card(42, 'A filter on the route page', [], 'It goes in src/web/page.ts.'), { spots, open: [split], health: 'area: Code health' });
    assert.equal(a?.card, null);
  });
});

describe('the file paths a card names', () => {
  it('finds a path with a folder and an extension, never a web address or a bare word', () => {
    assert.deepEqual(filesNamed('Split `src/web/page.ts` (see tests/web/page.test.ts, src/web/page.ts). Not https://example.com/a/b.html, v1.2/3 or page.ts'), ['src/web/page.ts', 'tests/web/page.test.ts']);
  });
});

describe('a card that will change a file the code points at', () => {
  it('reviews related changes once and respects a kept shape without hiding missing tests', () => {
    const file = 'src/web/page.ts';
    const quiet = new Set([file, 'src/core/plan.ts']);
    assert.equal(codeAdvice(card(42, file), { spots, quiet }), null);
    assert.equal(codeAdvice(card(43, 'src/core/plan.ts'), { spots, quiet })?.kind, 'untested-churn');
    const evidence = shapeEvidence([file, 'UI'], [shipped([file, 'src/web/helper.ts'])]);
    assert.equal(evidence.length, 3);
    assert.match(evidence[1], /helper\.ts/);
    assert.match(evidence[2], /Frequency alone/);
  });
  it('keeps direct evidence ahead of area noise and omits unrelated obstacles', () => {
    const file = 'src/web/page.ts';
    const repair = { ...shipped([file]), cards: [42], rounds: 2, hard: [
      { file: 'src/web/other.ts', why: 'unrelated' }, { file, why: 'two callers each\ncompute the price' },
    ] };
    const recent = Array.from({ length: 7 }, (_, i) => ({ ...shipped(['src/web/other.ts']), cards: [i] }));
    const rows = shapeEvidence(['area: UI', file], [repair, ...recent]);
    assert.equal(rows.length, 7);
    assert.match(rows[1], /#42.*2 feedback rounds.*two callers each compute the price/);
    assert.match(rows[2], /#6/);
    assert.doesNotMatch(rows.join(' '), /unrelated/);
  });
  it('says so when the card names the file, with what is wrong and what to do first', () => {
    const a = codeAdvice(card(42, 'A filter on the route page', [], 'It goes in src/web/page.ts, next to the list.'), { spots });
    assert.equal(a?.line, 'code: #42 is likely to change src/web/page.ts (the card names it), and it changed in 3 commits in 90 days, 600 lines: inspect the affected rule and callers before proposing a split (refactor where you work)');
  });
  it('says so when the shipped cards of its area usually changed the file', () => {
    const records = [shipped(['src/web/page.ts']), shipped(['src/web/page.ts', 'src/web/b.ts']), shipped(['src/web/c.ts'])];
    const a = codeAdvice(card(43, 'A filter on the route page', ['area: UI']), { spots, records, areas: ['area: UI', 'area: Plans'] });
    assert.match(a?.line ?? '', /^code: #43 is likely to change src\/web\/page\.ts \(2 of the last 3 UI cards changed it\), and it changed in 3 commits/);
    assert.equal(codeAdvice(card(44, 'A new plan', ['area: Plans']), { spots, records, areas: ['area: UI', 'area: Plans'] }), null, 'another area has no such history');
  });
  it('asks for a test first when the file is changed often and untested', () => {
    const a = codeAdvice(card(45, 'Rest weeks in src/core/plan.ts'), { spots });
    assert.match(a?.line ?? '', /it is changed often and no test reaches it: pin what it does with a test first \(a test before the change\)$/);
  });
  it('names the open code health card that is that work, instead of asking for a new one', () => {
    const open = [card(77, 'Split src/web/page.ts by what changes together', ['area: Code health']), card(78, 'Mentions src/web/page.ts but is a feature', ['feature'])];
    const a = codeAdvice(card(42, 'A filter in src/web/page.ts'), { spots, open });
    assert.equal(a?.card, 77);
    assert.match(a?.line ?? '', /: #77 is that work: do it first \(npm run board -- --depends 42 77\)$/);
  });
  it('says nothing for a card that touches no such file, or that is the clean-up itself', () => {
    assert.equal(codeAdvice(card(46, 'A new export in src/web/export.ts'), { spots }), null);
    assert.equal(codeAdvice(card(77, 'Split src/web/page.ts', ['area: Code health']), { spots }), null);
  });
  it('a file that got in the way of earlier cards is said in the builders\' words', () => {
    const hard = hotspots({ hard: [{ file: 'src/core/week.ts', cards: ['#12', '#15'], whys: ['every caller builds its own week'] }] });
    assert.match(codeAdvice(card(47, 'Rest weeks, in src/core/week.ts'), { spots: hard })?.line ?? '', /and it got in the way of 2 shipped cards \(#12, #15\): clean that up first/);
  });
});

describe('a card on a part that keeps coming back', () => {
  const back = [{ file: 'src/pipeline/foot.ts', ships: 7, back: 3, repairs: ['#10', '#11', '#12'], of: 50 }];
  it('gets a code: line naming why and what the plan does about it; a card on a quiet file gets none', () => {
    const a = codeAdvice(card(42, 'Hikes: the start at the foot', [], 'Touches: src/pipeline/foot.ts'), { back });
    assert.match(a?.line ?? '', /^code: #42 is likely to change src\/pipeline\/foot\.ts \(the card names it\), and it came back in 3 repairs .*: the plan says what it does about its shape: reshape it first, or why not \(reshape once instead of patching again\)$/);
    assert.equal(codeAdvice(card(43, 'A quiet change', [], 'Touches: src/pipeline/quiet.ts'), { back }), null);
  });
});

describe('the feel: line (prove a gesture on the phone first)', () => {
  it('names the word for a ui card about a gesture or motion when the app is used on a phone', () => {
    assert.match(feelLine({ title: 'Deck: swiping back snaps', labels: ['ui'] }, { phone: true }) ?? '', /^feel: "swipe" on a phone: prove it on the phone first \(\/spike\)/);
    assert.match(feelLine({ title: 'Loader', body: 'an animated trail while it waits', labels: ['ui'] }, { phone: true }) ?? '', /"animate"|"animation"/);
  });
  it("says nothing for a quiet ui card, another type, no phone, or a word outside the project's list", () => {
    assert.equal(feelLine({ title: 'Rename the button', labels: ['ui'] }, { phone: true }), null);
    assert.equal(feelLine({ title: 'Swipe crashes', labels: ['bug'] }, { phone: true }), null);
    assert.equal(feelLine({ title: 'Swipe between cards', labels: ['ui'] }, { phone: false }), null);
    assert.equal(feelLine({ title: 'Swipe between cards', labels: ['ui'] }, { phone: true, words: ['pinch'] }), null);
    assert.equal(feelLine({ title: 'Show transit stops beside the dragon trail', labels: ['ui'] }, { phone: true }), null, 'transit is no transition, a dragon no drag');
    assert.match(feelLine({ title: 'Dragging the map pin', labels: ['ui'] }, { phone: true }) ?? '', /"drag"/);
    assert.match(feelLine({ title: 'Swipe between days', labels: ['ui'] }, { phone: true, spike: false }) ?? '', /a short try in a folder of its own/, 'no /spike in a lean install');
  });
});
