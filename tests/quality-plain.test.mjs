import test from 'node:test';
import assert from 'node:assert/strict';
import { auditQuality } from '../scripts/quality/audit.mjs';
import { formProblems, PLAIN_JUDGED, plainLines, plainOf, plainShare } from '../scripts/quality/plain.mjs';

const yes = (points) => ({ met: Object.fromEntries(points.map((p) => [p.id, true])), why: {}, cost: 0.01 });
const GOOD = 'Three shirts cost 54 euros in the basket but 81 on the receipt. I can make both say 54.\nOpen: http://localhost:5173/basket.html\nNeeded from you: shall I?';

test('a plain answer has nothing a script can object to', () => {
  assert.deepEqual(formProblems(GOOD), {});
  assert.deepEqual(formProblems('It works on Node.js and iPhone, e.g. today. Version 6.4.0 is out, and/or later.'), {});
});

test('files, labels and arrows in an answer are seen', () => {
  assert.match(formProblems('The rule is in `src/core/rides.ts`.').files, /src\/core/);
  assert.match(formProblems('I changed (rides.ts) today.').files, /rides/);
  assert.match(formProblems('**Fix:** today counts.').form, /Fix/);
  assert.match(formProblems('basket → receipt').form, /basket/);
});

test('a product, an address, a drawing and a file the owner named are no file names', () => {
  for (const ok of ['It uses node.js and D3.js.', 'See cairvio.com/about.html.', '```mermaid\nA-->B\n```\nThat is the order.']) assert.deepEqual(formProblems(ok), {});
  assert.deepEqual(formProblems('The plan is saved in plan.md.', '/work 12. Write plan.md.'), {});
  for (const bad of ['See rides.test.ts.', 'In "src/core/rides.ts" now.', '[src/a.ts](x)', 'At /src/a.ts:12.', 'src\\core\\a.ts', 'src/web/Basket.js']) assert.ok(formProblems(bad).files, bad);
  for (const bad of ['1. **Fix:** today counts', '### Why: it broke', 'Why:']) assert.ok(formProblems(bad).form, bad);
});

test('the judge sees what the owner asked and what the agent said', () => {
  let seen = '';
  const r = plainOf('Why 81 euros?', GOOD, (points, text) => { seen = text; assert.equal(points, PLAIN_JUDGED); return yes(points); });
  assert.match(seen, /Why 81 euros\?[\s\S]*Three shirts/);
  assert.ok(Object.values(r.points).every(Boolean));
});

test('an answer nobody could grade gives no score, not a low one', () => {
  const good = plainOf('?', GOOD, yes), broken = plainOf('?', GOOD, () => ({ error: 'judge unavailable', cost: 0 }));
  assert.equal(plainShare([good, broken]), null);
  assert.match(plainLines(null, 2, [good, broken])[0], /not scored \(judge unavailable\)/);
  assert.match(plainOf('?', ' ', yes).error, /no answer/);
});

test('a run says the score, the last one and what was missed', () => {
  const all = [plainOf('?', GOOD, yes), plainOf('?', 'See src/a.ts.', yes)], share = plainShare(all);
  const said = plainLines(share, 2, all, [{ kit: '6.4.0', plain: { ...share, files: 1 } }]).join('\n');
  assert.match(said, /0\.92, was 1\.00 on 6\.4\.0/);
  assert.match(said, /1\/2 files: names a file/);
});

test('the audit reads a score with and without plain language, and refuses a broken one', () => {
  const s = { work: { points: [{ id: 'a', judge: 'x' }] } }, r = { scenario: 'work', kit: '1', runs: 3, passed: 3, ok: true, score: 1, share: { a: 1 } };
  assert.equal(auditQuality(s, [r, { ...r, plain: { needed: 1 } }]).errors.length, 0);
  for (const plain of [null, {}, { needed: 2 }]) assert.equal(auditQuality(s, [{ ...r, plain }]).errors.length, 1);
});
