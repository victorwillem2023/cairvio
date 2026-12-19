// How strict the gate is (workflow/tools/lib/levels.mjs): phases the owner can read, a level per quality check, none for the
// safety stops, and what is loosened said on every run.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, loosenedLine, needs, readLevels } from '../../payload/workflow/tools/lib/levels.mjs';
import { readLevels as readLevelsAt } from '../../payload/workflow/tools/lib/levels.mjs';

describe('the levels', () => {
  it('with no file, or the production preset, every check fails and nothing is loosened', () => {
    const none = readLevels(null);
    assert.deepEqual([none.preset, levelOf(none, 'untested'), none.loosened], ['production', 'fail', []]);
    assert.match(loosenedLine(none), /nothing loosened/);
  });
  it('a page that got heavier or slower only advises in a prototype, and fails from a pilot on', () => {
    const at = (phase: string) => readLevels(`{ "phase": "${phase}" }`, ['page weight', 'speed']);
    assert.deepEqual(['prototype', 'pilot', 'production'].map((ph) => [levelOf(at(ph), 'page weight'), levelOf(at(ph), 'speed')]), [['advise', 'advise'], ['fail', 'fail'], ['fail', 'fail']]);
  });
  it('a change that drifts from the style advises while prototyping and in a pilot, and fails in production', () => {
    const at = (phase: string) => readLevels(`{ "phase": "${phase}" }`, ['style drift']);
    assert.deepEqual(['prototype', 'pilot', 'production'].map((ph) => levelOf(at(ph), 'style drift')), ['advise', 'advise', 'fail']);
  });
  it('the prototype preset loosens the structure checks to advise, and says so', () => {
    const p = readLevels('{ "preset": "prototype" }');
    assert.equal(levelOf(p, 'untested'), 'advise');
    assert.equal(levelOf(p, 'layers'), 'fail', 'the layers keep failing');
    assert.match(loosenedLine(p), /phase prototype\): loosened .*untested advise \(phase prototype\)/);
    assert.equal(p.ship, 'reached', '/ship runs the tests the change reaches');
  });
  it('the three phases: "phase" is the name, "preset" still read; a pilot holds untested code and docs again', () => {
    assert.deepEqual(['prototype', 'pilot', 'production'].map((ph) => readLevels(`{ "phase": "${ph}" }`).ship), ['reached', 'all', 'all']);
    const pilot = readLevels('{ "phase": "pilot" }');
    assert.deepEqual([levelOf(pilot, 'untested'), levelOf(pilot, 'docs'), levelOf(pilot, 'size')], ['fail', 'fail', 'advise']);
    assert.equal(readLevels('{ "preset": "prototype" }').phase, 'prototype');
    assert.equal(readLevels(null).ship, 'all', 'no file: production, the whole suite at /ship');
    assert.match(readLevels('{ "phase": "beta" }').problems[0], /"phase" is "beta"; it is one of prototype, pilot, production/);
  });
  it('"reach" and "cache" are the owner\'s speed settings: off by default, said when on, and a wrong value is named', () => {
    assert.deepEqual([readLevels(null).reach, readLevels(null).cache], ['chain', 'picked']);
    const fast = readLevels('{ "phase": "production", "reach": "direct", "cache": "all" }');
    assert.deepEqual([fast.reach, fast.cache], ['direct', 'all']);
    assert.match(loosenedLine(fast), /tests reach direct .*tests cache all/);
    assert.match(readLevels('{ "cache": "always" }').problems[0], /"cache" is "always"; it is one of picked, all/);
  });
  it('"replies" sets chat detail (plain by default), is not loosened, and flags unknown values', () => {
    assert.equal(readLevels(null).replies, 'plain');
    const tech = readLevels('{ "phase": "production", "replies": "technical" }');
    assert.equal(tech.replies, 'technical');
    assert.deepEqual(tech.loosened, []);
    assert.equal(readLevels('{ "replies": "detailed" }').replies, 'detailed');
    const bad = readLevels('{ "replies": "verbose" }');
    assert.match(bad.problems[0], /"replies" is "verbose"; it is one of plain, technical, detailed/);
    assert.equal(bad.replies, 'plain');
  });
  it("the project's own lines win over the preset, a project check counts, and each is named", () => {
    const l = readLevels('{ "preset": "production", "checks": { "naming": "off", "e2e": "advise" } }', ['e2e']);
    assert.deepEqual([levelOf(l, 'naming'), levelOf(l, 'e2e')], ['off', 'advise']);
    assert.deepEqual(l.loosened, ['e2e advise', 'naming off']);
  });
  it('a safety stop has no level: giving one is a problem, and it still fails', () => {
    const l = readLevels('{ "checks": { "secrets": "off", "tests": "advise" } }');
    assert.equal(l.problems.length, 2);
    assert.match(l.problems[0], /safety stop and has no level/);
    assert.equal(levelOf(l, 'secrets'), 'fail');
  });
  it('an unknown check, level or preset is named', () => {
    const l = readLevels('{ "preset": "relaxed", "checks": { "nothing": "off", "size": "maybe" }, "process": { "spec": "huge" } }');
    assert.equal(l.problems.length, 4);
  });
  it('process weight: from which card size a spec, a pitch and a board are needed', () => {
    const prod = readLevels(null).process, proto = readLevels('{ "preset": "prototype" }').process;
    assert.deepEqual([needs(prod.spec, 'small'), needs(prod.spec, 'medium'), needs(proto.spec, 'medium'), needs(proto.spec, 'large')], [false, true, false, true]);
    assert.deepEqual([needs(prod.pitch, 'large'), needs(proto.pitch, 'large')], [true, false]);
    // two designs drafted apart before /spec chooses: large cards once people use it, none in a prototype
    assert.deepEqual([needs(prod.designs, 'large'), needs(prod.designs, 'medium'), needs(proto.designs, 'large')], [true, false, false]);
    assert.equal(needs(readLevels('{ "process": { "spec": "always" } }').process.spec, 'small'), true);
  });
});

describe('the review threshold (process.reviewAt)', () => {
  it('is 800 lines or 25 files in a prototype, and none in pilot and production', () => {
    assert.deepEqual(readLevelsAt(JSON.stringify({ phase: 'prototype' })).reviewAt, { lines: 800, files: 25 });
    assert.equal(readLevelsAt(JSON.stringify({ phase: 'pilot' })).reviewAt, null);
    assert.equal(readLevelsAt(null).reviewAt, null);
  });
  it("takes the owner's own threshold in words, or never, and says what it cannot read", () => {
    assert.deepEqual(readLevelsAt(JSON.stringify({ phase: 'prototype', process: { reviewAt: '1,000 lines or 30 files' } })).reviewAt, { lines: 1000, files: 30 });
    const never = readLevelsAt(JSON.stringify({ phase: 'prototype', process: { reviewAt: 'never' } }));
    assert.equal(never.reviewAt, null);
    assert.equal(never.reviewAtSet, true);
    assert.equal(readLevelsAt(JSON.stringify({ phase: 'pilot' })).reviewAtSet, false);
    assert.deepEqual(readLevelsAt(JSON.stringify({ phase: 'pilot', process: { reviewAt: '500 lines' } })).reviewAt, { lines: 500, files: undefined });
    const bad = readLevelsAt(JSON.stringify({ phase: 'prototype', process: { reviewAt: 'big' } }));
    assert.match(bad.problems[0], /reviewAt/);
    assert.deepEqual(bad.reviewAt, { lines: 800, files: 25 });
  });
});
