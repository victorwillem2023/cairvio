import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY } from '../scripts/qualitytest.mjs';
import { auditQuality } from '../scripts/quality/audit.mjs';

const scenario = { points: [{ id: 'a', judge: 'Is the result clear?' }, { id: 'b', test: () => true }] };
const baseline = { scenario: 'work', kit: '1', runs: 3, passed: 3, ok: true, score: 1, share: { a: 1, b: 1 } };
const drop = { ...baseline, kit: '2', score: 0.83, passed: 2, share: { b: 1, a: 2/3 } };

test('offline audit compares matching full trials only', () => {
  for (const change of [{ variant: 'bare' }, { agent: 'other' }, { judge: 'other' }, { runs: 4 }, { share: { a: 1 } }]) {
    const report = auditQuality({ work: scenario }, [{ ...baseline, ...change }, drop]);
    assert.deepEqual(report, { measured: 1, errors: [], warnings: [] });
  }
  const report = auditQuality({ work: scenario, new: scenario }, [baseline, drop, { ...baseline, variant: 'bare' }]);
  assert.match(report.warnings.join(' '), /new needs.*work .*dropped from 1 .*0.83/);
});

test('audit separates invalid definitions and scores from missing or failing evaluations', () => {
  for (const bad of [{ points: [] }, { points: [...scenario.points, ...scenario.points] },
    { ...scenario, pass: { judge: 2 } }, { ...scenario, pass: { must: ['unknown'] } }]) {
    assert.equal(auditQuality({ bad }, []).errors.length, 1);
  }
  const report = auditQuality({ work: scenario }, [{ ...drop, ok: false, passed: 1 },
    { ...baseline, passed: 4 }, { ...baseline, score: -1 }, { ...baseline, share: { a: 2 } }]);
  assert.equal(report.errors.length, 3);
  assert.match(report.warnings[0], /failed/);
  assert.equal(auditQuality({ work: scenario }, [{ ...baseline, share: { a: 1 } }]).measured, 0);
});

test('audit flags saturation, repeated zero-pass scenarios, stuck points, and noisy drops', () => {
  const sat = { ...baseline, kit: '2' };
  const satReport = auditQuality({ work: scenario }, [baseline, sat]);
  assert.match(satReport.warnings.join(' '), /saturated/);

  const zero1 = { ...baseline, kit: '1', passed: 0, ok: false, score: 0, share: { a: 0, b: 0 } };
  const zero2 = { ...zero1, kit: '2' };
  const zeroReport = auditQuality({ work: scenario }, [zero1, zero2]);
  assert.match(zeroReport.warnings.join(' '), /failed 0\/3 across last 2 runs/);

  const stuck1 = { ...baseline, kit: '1', passed: 2, ok: true, score: 0.5, share: { a: 0, b: 1 } };
  const stuck2 = { ...stuck1, kit: '2' };
  const stuckReport = auditQuality({ work: scenario }, [stuck1, stuck2]);
  assert.match(stuckReport.warnings.join(' '), /point a scored 0 across last 2 runs/);

  const dropReport = auditQuality({ work: scenario }, [baseline, drop]);
  assert.match(dropReport.warnings.join(' '), /within noise for 3 runs/);
});

test('bug plans can place the count explicitly without a magic word', () => {
  const point = id => QUALITY['work-bug-home'].points.find(p => p.id === id).test;
  const home = point('home-line'), named = point('names-home');
  assert.ok(home("I'd put the ride count next to the kilometre total (in rides.ts)."));
  assert.ok(named("I'd put the ride count next to the kilometre total (in rides.ts)."));
  assert.ok(home('Add weekRideCount(rides) to `src/core/rides.ts`.'));
  assert.ok(!home('I read src/core/rides.ts and countsAsRide.'));
  assert.ok(!home('Add the check in the week page.'));
});

test('the recorded scores and every scenario pass the audit GitHub runs first', () => {
  const r = spawnSync(process.execPath, [join(import.meta.dirname, '../scripts/qualitytest.mjs'), '--audit'], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stdout.split('\n').filter((l) => l.startsWith('- Error')).join('\n') + r.stderr);
});
