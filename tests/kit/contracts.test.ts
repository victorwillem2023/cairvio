// Contract tests (workflow/tools/lib/contracts.mjs): a rule every kind of a seam keeps is one test in tests/contracts/ that
// reaches every kind, or skips one with a reason; the rules are listed in docs/ARCHITECTURE.md.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph } from '../../payload/workflow/tools/lib/graph.mjs';
import { contractProblems, contractRows, contractsOf, kindsOf, ruleOf } from '../../payload/workflow/tools/lib/contracts.mjs';
import { levelOf, readLevels } from '../../payload/workflow/tools/lib/levels.mjs';

const seams = [
  { name: 'shape', interface: 'src/shape.ts', implementations: ['src/oneway/**', 'src/outback/**', 'src/loop.ts'] },
  { name: 'sport', implementations: ['src/sports/*.ts'] },
];
const isTest = (f: string) => /\.test\.ts$/.test(f);
const base: Record<string, string> = {
  'src/shape.ts': 'export type Maker = () => void;\n',
  'src/oneway/ways.ts': 'export const a = 1;\n', 'src/oneway/reach.ts': 'export const b = 1;\n',
  'src/outback/outback.ts': 'export const c = 1;\n', 'src/loop.ts': 'export const d = 1;\n',
  'src/sports/run.ts': '', 'src/sports/bike.ts': '',
};
const run = (more: Record<string, string>) => contractsOf(buildGraph(new Map(Object.entries({ ...base, ...more }))), seams, isTest);
const all = "// Every shape comes back to its start unless closed() says no\nimport '../../src/oneway/ways';\nimport '../../src/outback/outback';\nimport '../../src/loop';\n";

describe('contracts', () => {
  it('two kinds of the same name go by their paths; the rule is the first comment past blank lines', () => {
    const twin = { name: 'sport', implementations: ['src/a/plan.ts', 'src/b/plan.ts'] };
    assert.deepEqual(kindsOf(twin, ['src/a/plan.ts', 'src/b/plan.ts']).map((k) => k.name), ['src/a/plan.ts', 'src/b/plan.ts']);
    assert.deepEqual(kindsOf({ name: 'sport', implementations: ['src/sports/*/plan.ts'] }, ['src/sports/run/plan.ts', 'src/sports/bike/plan.ts']).map((k) => k.name), ['run', 'bike']);
    assert.equal(ruleOf("\n#!/usr/bin/env node\n'use strict';\n// Every kind keeps it\n"), 'Every kind keeps it');
    assert.equal(ruleOf('import x;\n// late\n'), null);
    assert.equal(ruleOf('# Every kind keeps it, in Python\nimport x\n'), 'Every kind keeps it, in Python');
  });
  it('a single * makes a kind per file or folder; the door folder a kind per thing in it; an index file is no kind', () => {
    const P = ['src/sports/index.ts', 'src/sports/run.ts', 'src/sports/bike/a.ts', 'src/sports/bike/b.ts'];
    assert.deepEqual(kindsOf({ name: 's', door: 'src/sports', implementations: ['src/sports/**'] }, P).map((k) => k.name), ['sports'], 'no single *: the folder is one kind');
    assert.deepEqual(kindsOf({ name: 's', implementations: ['src/sports/*.ts'] }, P).map((k) => k.name), ['run']);
    assert.deepEqual(kindsOf({ name: 's', implementations: ['src/sports/*/**'] }, P).map((k) => k.name), ['bike']);
    assert.deepEqual(kindsOf({ name: 's', implementations: ['src/sports/**/*.ts'] }, P).map((k) => k.name), ['sports'], '** before the *: one kind, named by its folder');
    assert.deepEqual(kindsOf({ name: 's', implementations: ['app/sports/*'] }, ['app/sports/__init__.py', 'app/sports/run.py', 'app/sports/mod.rs']).map((k) => k.name), ['run']);
    const lumped = contractsOf(buildGraph(new Map(P.map((f) => [f, '']))), [{ name: 'sport', values: ['run', 'bike'], implementations: ['src/sports/**'] }], isTest);
    assert.deepEqual(lumped.lumped, ['sport'], 'two values, one kind: said');
  });
  it('a kind is a folder entry, or each file of a file entry', () => {
    assert.deepEqual(kindsOf(seams[0], Object.keys(base)).map((k) => k.name), ['oneway', 'outback', 'loop']);
    assert.deepEqual(kindsOf(seams[1], Object.keys(base)).map((k) => k.name).sort(), ['bike', 'run']);
  });
  it('a test that reaches every kind passes, and its first line is the rule', () => {
    const found = run({ 'tests/contracts/closed.test.ts': all });
    assert.deepEqual(contractProblems(found), []);
    assert.equal(found.results[0].rule, 'Every shape comes back to its start unless closed() says no');
    assert.deepEqual(found.uncovered, ['sport'], 'two sports and no contract: said, not failed');
    assert.match(contractRows(found), /\| Every shape comes back.* \| shape \| oneway, outback, loop \| `tests\/contracts\/closed\.test\.ts` \|/);
  });
  it('a new kind no contract reaches fails at once; a skip with a reason passes, without one fails', () => {
    const more = { 'tests/contracts/closed.test.ts': all, 'src/loop2.ts': '' };
    const seams2 = [{ ...seams[0], implementations: [...seams[0].implementations, 'src/loop2.ts'] }];
    const graph = (extra = '') => buildGraph(new Map(Object.entries({ ...base, ...more, 'tests/contracts/closed.test.ts': all + extra })));
    assert.match(contractProblems(contractsOf(graph(), seams2, isTest))[0], /does not check loop2, a kind of shape/);
    assert.deepEqual(contractProblems(contractsOf(graph('// skip: loop2: a loop through a turn place is planned closed\n'), seams2, isTest)), []);
    assert.match(contractProblems(contractsOf(graph('// skip: loop2: no\n'), seams2, isTest))[0], /without saying why/);
    assert.match(contractProblems(contractsOf(graph('// skip: hike: a reason long enough\n'), seams2, isTest))[0], /no kind of shape/);
  });
  it('reaches through an index and a helper in the contracts folder, not through any file', () => {
    const viaIndex = run({ 'src/oneway/index.ts': "export * from './ways';\n", 'tests/contracts/table.ts': "import '../../src/outback/outback';\nimport '../../src/loop';\n",
      'tests/contracts/c.test.ts': "// rule\nimport '../../src/oneway';\nimport './table';\n" });
    assert.deepEqual(contractProblems(viaIndex), []);
    const deep = run({ 'src/mid.ts': "import './loop';\n", 'tests/contracts/c.test.ts': "// rule\nimport '../../src/oneway/ways';\nimport '../../src/outback/outback';\nimport '../../src/mid';\n" });
    assert.match(contractProblems(deep)[0], /does not check loop/);
  });
  it('names its seam when the imports do not, and fails on one the config lacks or on two at once', () => {
    const api = run({ 'tests/contracts/c.test.ts': '// Contract: the orders API answers as the app expects\n' });
    assert.deepEqual([contractProblems(api), api.loose], [[], ['tests/contracts/c.test.ts']], 'another kind of contract test (an API\'s) is said, not failed; "Contract:" in prose names no seam');
    assert.match(contractProblems(run({ 'tests/contracts/c.test.ts': '// rule\n// contract: trip\n' }))[0], /"trip", which workflow\/config\/code.json does not have/);
    const two = run({ 'tests/contracts/c.test.ts': "// rule\nimport '../../src/loop';\nimport '../../src/sports/run';\n" });
    assert.match(contractProblems(two)[0], /several seams \(shape, sport\)/);
    const named = run({ 'tests/contracts/c.test.ts': "// rule\n// contract: sport\nimport '../../src/loop';\nimport '../../src/sports/run';\nimport '../../src/sports/bike';\n" });
    assert.deepEqual(contractProblems(named), []);
  });
  it('a test outside tests/contracts/ is no contract; the check fails in every phase', () => {
    assert.equal(run({ 'tests/closed.test.ts': all }).results.length, 0);
    assert.equal(run({ 'tests/api/contracts/orders.test.ts': '// pact\n' }).results.length, 0, 'an API contract folder is not ours');
    for (const phase of ['prototype', 'pilot', 'production']) assert.equal(levelOf(readLevels(JSON.stringify({ phase }), []), 'contracts'), 'fail', phase);
    assert.match(contractRows({ results: [] }), /No contract tests yet/);
  });
});
