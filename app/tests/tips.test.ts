import { describe, expect, it } from 'vitest';
import { gateOf, solveOf } from '../src/shared/flow';
import { solveTip, tipOf } from '../src/shared/tips';
import { readChecks } from '../src/engine/report';
import type { SessionView } from '../src/shared/types';

const SAID = [
  'adv  functions (0.2s) - would fail, in this change: src/web/sheet.ts; advise in .cairvio/levels.json',
  'adv  docs (0.1s) - would fail, not your change (none of its files); advise in .cairvio/levels.json',
  'adv  untested (0.3s) - would fail, in this change: src/web/dom.ts, src/web/house/build.ts, src/web/house/materials.ts, ...; advise in .cairvio/levels.json',
  'advice: functions (set to advise): src/web/sheet.ts:12 draw has 90 lines | the most is 60', 'gate passed in 3s',
].join('\n');
const checks = readChecks(SAID), [long, old, bare] = checks as [typeof checks[0], typeof checks[0], typeof checks[0]];
const view = (more: Partial<SessionView> = {}) => ({ state: 'waiting', stages: [], question: null, items: [{ id: 'c', kind: 'checks', checks, tries: 1 }], ...more }) as unknown as SessionView;

describe('a check that only warns', () => {
  it('says what it found, why it matters and what to do, without a word of the gate', () => {
    expect(tipOf(bare)).toMatchObject({ say: 'Some new code has no test', old: false, files: ['src/web/dom.ts', 'src/web/house/build.ts', 'src/web/house/materials.ts'] });
    for (const c of checks) { const { say, why, solve } = tipOf(c); expect(`${say} ${why} ${solve}`).not.toMatch(/would fail|advise|levels|src\//); }
  });
  it('sets apart what was there before', () => {
    expect(gateOf(view())).toMatchObject({ warns: [{ name: 'functions' }, { name: 'untested' }], before: [{ name: 'docs' }] });
    expect(tipOf(old).old).toBe(true);
    // a count or a package names no file, so it can be this very change
    for (const name of ['ratchets', 'audit', 'infra', 'seams']) expect(tipOf({ ...old, name }).old).toBe(false);
  });
  it('keeps what the gate found for who wants to see it', () => {
    expect(long.note).toContain('draw has 90 lines\nthe most is 60');
  });
  it('has the agent solve it, when it can be asked', () => {
    expect(solveOf(view(), long)).toEqual({ do: 'say', text: solveTip(long) });
    expect(solveTip(long)).toContain('It is about src/web/sheet.ts.');
    expect(solveOf(view({ state: 'working' }), long)).toBeNull();
    expect(solveOf(view({ stages: ['commit'] }), long)).toBeNull();
  });
  it('has words for a check of the project itself', () => {
    expect(tipOf({ name: 'our own', label: 'our own' })).toMatchObject({ say: 'our own', why: 'This is a rule of your own project.', old: false });
  });
});
