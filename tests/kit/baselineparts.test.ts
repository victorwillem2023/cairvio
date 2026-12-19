// The baseline in parts (workflow/tools/lib/baselineparts.mjs): a card records only its own exceptions, and the ones nobody
// recorded are named while they are new.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { takeParts, unrecorded, withParts } from '../../payload/workflow/tools/lib/baselineparts.mjs';

describe('the baseline in parts', () => {
  it('reads the parts after --take, and refuses a name that is no part', () => {
    assert.deepEqual([...(takeParts('modules, seams').parts ?? [])], ['modules', 'seams']);
    assert.match(takeParts('modules,loops').error ?? '', /no part called loops/);
    assert.match(takeParts(undefined).error ?? '', /needs the parts/);
    assert.match(takeParts('--allow-growth').error ?? '', /needs the parts/);
  });
  it('writes only the taken parts and keeps the rest as it was', () => {
    const was = { boundaries: ['a'], functions: { 'src/x.ts:f': 70 }, sizes: { 'src/big.ts': 300 }, reasons: { 'src/big.ts': 'one job' } };
    const now = { boundaries: ['a', 'b'], functions: { 'src/x.ts:f': 86 }, sizes: { 'src/big.ts': 280 }, sizeMeasure: 'work' };
    const out = withParts(was, now, new Set(['boundaries', 'sizes']));
    assert.deepEqual(out.boundaries, ['a', 'b']);
    assert.deepEqual(out.functions, { 'src/x.ts:f': 70 }, 'a part not taken stays');
    assert.deepEqual(out.sizes, { 'src/big.ts': 280 });
    assert.equal(out.sizeMeasure, 'work');
    assert.equal('reasons' in out, false, 'a key of a taken part that today has none is dropped');
  });
  it('names what the baseline does not record yet: new entries and risen numbers, not what shrank', () => {
    const was = { functions: { 'src/app.ts:createApp': 82, 'src/old.ts:gone': 90 }, cycles: ['src/a.ts <-> src/b.ts'], budget: { 'src/web/CLAUDE.md': 3000 }, docs: [] };
    const now = { functions: { 'src/app.ts:createApp': 86, 'src/web/local/x.ts:load': 71 }, cycles: ['src/b.ts <-> src/a.ts', 'src/web/c.ts <-> src/web/d.ts'], budget: { 'src/web/CLAUDE.md': 3400 }, docs: [] };
    const key = (l: string) => l.split(' <-> ').sort().join(' <-> ');
    assert.deepEqual(unrecorded(was, now, key).map((x) => `${x.part}: ${x.line}`), [
      'functions: src/app.ts:createApp 82 -> 86', 'functions: src/web/local/x.ts:load new -> 71',
      'cycles: src/web/c.ts <-> src/web/d.ts', 'budget: src/web/CLAUDE.md 3000 -> 3400']);
  });
  it('says a part the baseline has no count of yet, and nothing when all is recorded', () => {
    assert.deepEqual(unrecorded({}, { seams: { kind: 3 } }), [{ part: 'seams', line: 'no count recorded yet (1 today)' }]);
    assert.deepEqual(unrecorded({ seams: { kind: 3 } }, { seams: { kind: 2 } }), []);
  });
});
