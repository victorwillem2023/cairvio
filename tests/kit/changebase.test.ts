// Where a change starts (workflow/tools/lib/branch.mjs changeBase): on a branch the newer of the local main and GitHub's copy,
// on main itself GitHub's copy.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { changeBase } from '../../payload/workflow/tools/lib/branch.mjs';

// a fake git: the branch HEAD is on, where it left each ref (null: not there), and which commits come before which
const fakeGit = (head: string, at: Record<string, string | null>, before: string[][] = []) => (...a: string[]): string | null => {
  if (a[0] === 'rev-parse') return head;
  if (a[1] === '--is-ancestor') return before.some(([x, y]) => x === a[2] && y === a[3]) ? '' : null;
  return a[0] === 'merge-base' ? at[a[2]] ?? null : null;
};

describe('where a change starts', () => {
  it('on a branch, the local main when it is ahead: finished work waiting there for a push is not this change', () => {
    assert.equal(changeBase(fakeGit('fix-guide', { main: 'LOCAL', 'origin/main': 'PUSHED' }, [['PUSHED', 'LOCAL']]), { main: 'main' }), 'LOCAL');
  });
  it("on a branch made from GitHub's copy while the local main is behind: GitHub's copy, so others' pushes are not this change", () => {
    assert.equal(changeBase(fakeGit('fix', { main: 'OLD', 'origin/main': 'PUSHED' }, [['OLD', 'PUSHED']]), { main: 'main' }), 'PUSHED');
  });
  it("on main itself: GitHub's copy, so the change is what is not pushed yet", () => {
    assert.equal(changeBase(fakeGit('main', { main: 'HEAD', 'origin/main': 'PUSHED' }), { main: 'main' }), 'PUSHED');
  });
  it('the other one when the first is not there (GitHub Actions has no local main; a repo with no remote)', () => {
    assert.equal(changeBase(fakeGit('fix', { main: null, 'origin/main': 'ORIGIN' }), { main: 'main' }), 'ORIGIN');
    assert.equal(changeBase(fakeGit('main', { main: 'HEAD', 'origin/main': null }), { main: 'main' }), 'HEAD');
    assert.equal(changeBase(fakeGit('fix', {}), { main: 'main' }), null);
  });
});
