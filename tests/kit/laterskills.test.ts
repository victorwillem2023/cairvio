// The skills that wait for a later phase (workflow/tools/lib/laterskills.mjs): typed-only before it, in every chat from it on.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dueIn, waits, withoutStop, withStop } from '../../payload/workflow/tools/lib/laterskills.mjs';

const skill = '---\nname: estimate\ndescription: What a change would take.\nmodel: sonnet\n---\n\n# /estimate\n';

describe('a skill that waits for a later phase', () => {
  it('waits in a prototype only, and an unknown skill or phase never waits', () => {
    assert.deepEqual([waits('estimate', 'prototype'), waits('estimate', 'pilot'), waits('estimate', 'production')], [true, false, false]);
    assert.equal(waits('work', 'prototype'), false);
    assert.equal(waits('estimate', 'beta'), false);
  });
  it('gets the stop line under its description once, and loses it again', () => {
    const stopped = withStop(skill);
    assert.match(stopped, /^description: .*\ndisable-model-invocation: true\nmodel: sonnet$/m);
    assert.equal(withStop(stopped), stopped);
    assert.equal(withoutStop(stopped), skill);
    assert.equal(withStop('# no front matter\ndescription: x\n'), '# no front matter\ndescription: x\n');
  });
  it('is due once the project reaches its phase, until the update takes the line out', () => {
    const root = mkdtempSync(join(tmpdir(), 'later-'));
    mkdirSync(join(root, '.claude/skills/estimate'), { recursive: true });
    const file = join(root, '.claude/skills/estimate/SKILL.md');
    writeFileSync(file, withStop(skill));
    assert.deepEqual(dueIn(root, 'prototype'), []);
    assert.deepEqual(dueIn(root, 'pilot'), ['estimate']);
    writeFileSync(file, skill);
    assert.deepEqual(dueIn(root, 'pilot'), [], 'brought in');
    rmSync(root, { recursive: true, force: true });
  });
});
