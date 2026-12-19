// Seams (workflow/tools/lib/seams.mjs): the kinds an app has several of, declared once and read by the ratchet, layer and anatomy
// checks. The pure parts, with in-memory files.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { asksOf, doorRules, proposeSeams, seamFlows, seamRatchets, seamTrend, sharedNames, workPerCard } from '../../payload/workflow/tools/lib/seams.mjs';
import { countPatterns } from '../../payload/workflow/tools/lib/ratchet.mjs';
import { findViolations } from '../../payload/workflow/tools/lib/boundaries.mjs';
import { buildGraph } from '../../payload/workflow/tools/lib/graph.mjs';
import { readLevels } from '../../payload/workflow/tools/lib/levels.mjs';

const sport = { name: 'sport', interface: 'src/sports/sport.ts', implementations: ['src/sports/kinds/*.ts'], asks: ['isBike\\('], values: ['mtb', 'road'], door: 'src/sports' };
const files = new Map(Object.entries({
  'src/plan/a.ts': "if (s.sport === 'mtb') go();\nif (isBike(x)) stop();\nswitch (s.sport) {\n  case 'road': break;\n}\n",
  'src/plan/b.ts': "const label = 'mtb';\n",
  'src/sports/kinds/mtb.ts': "if (s.sport === 'mtb') own();\n",
  'src/sport-list.ts': "if (s.sport === 'road') own();\n",
  'src/sports/sport.ts': "export const isBike = (s) => s.sport === 'road' || s.sport === 'mtb';\n",
  'tests/a.test.ts': "assert(s.sport === 'mtb');\n",
}));

describe('seams', () => {
  it('counts the asks and the comparisons with a kind\'s name outside the kinds\' own files, the interface, the door and the tests', () => {
    const own = { ...sport, implementations: [...sport.implementations, 'src/sport-list.ts'] };
    assert.deepEqual(countPatterns(files, seamRatchets([own], { within: ['src/**', 'tests/**'], tests: 'tests/**' })), { sport: 3 });
    assert.deepEqual(countPatterns(files, seamRatchets([sport], { within: ['src/**'] })), { sport: 4 }, 'a file that is not the seam\'s own counts');
    assert.deepEqual(seamRatchets([{ ...sport, door: 'src/sports/' }])[0].exclude, seamRatchets([sport])[0].exclude, 'a door with a slash at the end is the same door');
  });
  it('a seam with nothing to count is no ratchet; one with no implementations yet counts everywhere', () => {
    assert.deepEqual(seamRatchets([{ name: 'trip' }]), []);
    assert.deepEqual(countPatterns(files, seamRatchets([{ name: 'sport', values: ['mtb'] }], { within: ['src/**'] })), { sport: 3 });
    assert.deepEqual(doorRules([{ ...sport, door: 'src/sports/' }]), doorRules([sport]));
    assert.ok(asksOf({ name: 'x', values: ['a.b'] }).every((p) => !new RegExp(p).test("'axb' === y")));
  });
  it('a door lets the outside import only the folder\'s index and the interface; its own files (in it or not) and the tests import freely', () => {
    const g = buildGraph(new Map(Object.entries({
      'src/plan/a.ts': "import { x } from '../sports/kinds/mtb';\nimport { s } from '../sports/sport';\nimport { i } from '../sports/index';",
      'src/sports/kinds/mtb.ts': "import { s } from '../sport';", 'src/sports/sport.ts': '', 'src/sports/index.ts': '',
      'tests/mtb.test.ts': "import { x } from '../src/sports/kinds/mtb';",
      'src/sport-list.ts': "import { x } from './sports/kinds/mtb';",
    })), []);
    const own = { ...sport, implementations: [...sport.implementations, 'src/sport-list.ts'] };
    assert.deepEqual(findViolations(g, doorRules([own], { tests: 'tests/**' })).map((v) => v.key), ['door: sport|src/plan/a.ts|src/sports/kinds/mtb.ts']);
  });
  it('a seam\'s files are anatomy\'s, and still counted (they may hold shared steps)', () => {
    const old = { name: 'sport', values: ['mtb'], files: ['src/plan/**'] };
    assert.deepEqual(countPatterns(files, seamRatchets([old], { within: ['src/**'] })), { sport: 3 });
    assert.deepEqual((seamFlows([old]).sport as { files: string[] }).files, ['src/plan/**']);
  });
  it('anatomy reads each seam as a flow, beside the old anatomy.flows; a seam wins on the same name', () => {
    assert.deepEqual(seamFlows([sport], { sport: ['old/**'], trail: ['src/trail/**'] }), {
      sport: { files: ['src/sports/sport.ts', 'src/sports/kinds/*.ts', 'src/sports/**'], values: ['mtb', 'road'], flags: [] }, trail: ['src/trail/**'],
    });
  });
  it('the seams check fails in every phase, unless the owner turns it down', () => {
    assert.equal(readLevels(JSON.stringify({ phase: 'prototype' })).checks.seams ?? 'fail', 'fail');
    assert.equal(readLevels(JSON.stringify({ phase: 'prototype' })).checks.ratchets, 'advise');
    assert.equal(readLevels(JSON.stringify({ phase: 'prototype', checks: { seams: 'advise' } })).checks.seams, 'advise');
  });
  it('proposes one seam per field the code asks about in shared steps, leaving the kinds a seam names already', () => {
    const kinds = [
      { field: 'shape', values: ['loop'], checks: [{ file: 'a', shared: true }, { file: 'b', shared: true }, { file: 'c', shared: false }] },
      { field: 'shape', values: ['summit'], checks: [{ file: 'a', shared: true }, { file: 'd', shared: true }] },
      { field: 'sport', values: ['mtb'], checks: [{ file: 'a', shared: true }] },
    ];
    assert.deepEqual(proposeSeams(kinds, [sport]).map((p) => [p.name, p.values, p.steps]), [['shape', ['loop', 'summit'], 3]]);
    assert.deepEqual(proposeSeams([kinds[1]]).map((p) => p.values), [['summit']], 'one kind spread over shared steps is enough');
    const more = proposeSeams([{ field: 'sport', values: ['gravel'], checks: [{ file: 'a', shared: true }] }], [sport]);
    assert.deepEqual(more.map((p) => [p.adds, p.entry.values]), [[true, ['mtb', 'road', 'gravel']]], 'a new value of a seam goes in that seam');
    assert.deepEqual(sharedNames([sport, { name: 'trip' }, { name: 'sport' }]), ['sport']);
    const short = [{ field: 'm', values: ['GET'], checks: [{ file: 'a', shared: true }] }, { field: 'm', values: ['POST'], checks: [{ file: 'b', shared: true }] }];
    assert.deepEqual(proposeSeams(short), [], 'a one-letter field is a local name, not a kind');
    assert.deepEqual(proposeSeams(kinds.slice(0, 2), [], { most: 1 }), [], 'a field with more values than most is a list of words');
  });
  it('says which way each seam moved, and how much a card touched', () => {
    assert.deepEqual(seamTrend({ a: 3, b: 5, c: 1 }, { a: 4, b: 5 }).map((t) => t.way), ['down', 'same', 'new']);
    const recs = [{ files: ['src/a.ts', 'docs/x.md'] }, { files: ['src/a.ts', 'src/b.ts', 'src/c.ts'], added: ['src/c.ts'] }, { files: ['src/b.ts', 'src/d.ts'], added: [] }];
    assert.deepEqual(workPerCard(recs, (f) => f.startsWith('src/')), { cards: 3, median: 2, added: 0.5, addedOf: 2 });
    assert.equal(workPerCard([], () => true), null);
  });
});
