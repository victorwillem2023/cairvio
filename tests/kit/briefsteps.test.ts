// The brief's sections (lib/briefsteps.mjs): what the builder writes past the cards, and how the code keeps it honest. A
// step's sentence is marked new, changed or as before from the code steps it names, never as the writer says, and a changed
// step no sentence names is shown in the code's words.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { briefSections, fileNamed, sectionsAt, stepWords } from '../../payload/workflow/tools/lib/briefsteps.mjs';
import { briefOf } from '../../payload/workflow/tools/lib/changetext.mjs';

const BRIEF = `Headline: Bike rides are planned by our router.
Card: Bike rides
Before: BRouter planned them.
Now: Our router does.

Rule: Who plans which route
Says: One kind of request moved.
Side: Our own router | a bike ride (new here), a route on foot
Side: Still BRouter | a bike ride (moved), a trip

Path: You ask for a route > Our router picks bike or foot = own.ts > Forbidden turns are left out = turns.rs

Step: own.ts
Title: Our router picks bike or foot
About: Where a request reaches our router.
1: Pick the profile | Before, always the foot profile.
2-3: Look whether this route was planned earlier
Outside: ownProfile | Which profile goes with which activity
Closer: Which profile it plans with
Pick: A bike ride = Bike profile (version 4) | Anything else = Foot profile (version 10)
Before: Always the foot one.

Step: turns.rs
new: A turn the map forbids is never taken
`;
const order = { key: 'route', st: 'changed', gone: [], steps: [{ d: 0, t: 'Works out profile', st: 'new' }, { d: 0, t: 'Works out key', st: 'changed' }, { d: 0, t: 'Gives back kept', st: 'same' }, { d: 0, t: 'Waits for the cache', st: 'changed' }] };

describe("the brief's sections", () => {
  it('reads a rule, the path and the steps after the cards, and leaves the cards as they were', () => {
    const s = briefSections(BRIEF);
    assert.deepEqual(s.rules[0].sides.map((x) => x.cases.map((c) => c.mark ?? '')), [['new', ''], ['moved', '']]);
    assert.deepEqual(s.path, [{ t: 'You ask for a route', file: null }, { t: 'Our router picks bike or foot', file: 'own.ts' }, { t: 'Forbidden turns are left out', file: 'turns.rs' }]);
    assert.deepEqual(s.steps.map((x) => x.rows.length), [2, 1]);
    assert.deepEqual(s.steps[0].closer[0].pick.map((p) => [p.when, p.then, p.sub]), [['A bike ride', 'Bike profile', 'version 4'], ['Anything else', 'Foot profile', 'version 10']]);
    assert.equal(s.steps[0].closer[0].before, 'Always the foot one.', "a closer card's Before is its own");
    const b = briefOf(BRIEF, '');
    assert.deepEqual(b.cards, [{ title: 'Bike rides', before: 'BRouter planned them.', now: 'Our router does.', files: [] }], "a section's Before never lands on a card");
    assert.ok(sectionsAt('Headline: x\n') < 0);
    assert.equal(briefSections('Path: a > b\nCard: Late\n').late, 1, 'a card after the sections is counted, to be said');
  });
  it('marks each sentence from the code steps it names, and shows a changed step no sentence names in the code words', () => {
    const w = stepWords(briefSections(BRIEF).steps[0], { order, fns: [{ key: 'ownProfile', title: 'own profile', st: 'new' }, { key: 'keyOf', title: 'the cache key', st: 'changed' }] });
    assert.deepEqual(w.rows.map((r) => [r.st, r.by]), [['new', 'code'], ['changed', 'code']]);
    assert.deepEqual(w.unsaid, [{ n: 4, t: 'Waits for the cache', st: 'changed' }]);
    assert.deepEqual(w.outside.map((o) => [o.t, o.by]), [['Which profile goes with which activity', 'agent'], ['the cache key', 'code']]);
    assert.match(w.problems.join('\n'), /steps 4 changed and no sentence names them/);
  });
  it('says a sentence names steps the code does not have, and keeps the writer\'s mark only for code it cannot read', () => {
    const [own, turns] = briefSections(BRIEF).steps;
    assert.match(stepWords({ ...own, rows: [{ refs: [9], t: 'x', before: '' }] }, { order }).problems.join(''), /does not have \(4 steps\)/);
    assert.deepEqual(stepWords(turns, null).rows.map((r) => [r.st, r.by]), [['new', 'agent']]);
    const hand = stepWords({ ...own, rows: [{ mark: 'same', t: 'Look up the cache', before: '' }] }, { order });
    assert.deepEqual([hand.rows[0].st, hand.unsaid.length], [null, 3], 'readable code: a hand mark is refused, and its changed steps are shown');
    assert.match(stepWords(briefSections('Step: own.ts\n3-1: Backwards\n').steps[0], { order }).problems.join(''), /names no steps it can read/);
    assert.deepEqual(briefSections('Step: a.ts\n1: One\nCloser: A card\nNote: n\n2: Two\n').steps[0].rows.map((r) => r.t), ['One', 'Two'], 'a row after a closer card is still a row');
    assert.equal(fileNamed('own.ts', ['src/a/own.ts', 'src/b/other.ts']), 'src/a/own.ts');
    assert.equal(fileNamed('own.ts', ['src/a/own.ts', 'src/b/own.ts']), null, 'a name two files have names neither');
  });
});
