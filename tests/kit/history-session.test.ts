// Session binding, durable session IDs, working spec snapshots, and check/review evidence capture (Milestone 1B part 2).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureBoardPlanSave } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { openHistoryStore } from '../../payload/workflow/tools/lib/history-store.mjs';
import {
  adoptBoardPlanRevision,
  ensureSessionId,
  captureSessionStart,
  captureWorkingSpec,
  captureCheckEvidence,
  readSessionView,
  sessionIdOf,
} from '../../payload/workflow/tools/lib/history-session.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepoWithBoard(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-sess-hist-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'workflow', 'config'), { recursive: true });
  writeFileSync(join(repo, 'workflow', 'config', 'board.json'), JSON.stringify({
    board: { owner: 'someone', repo: 'someone/app', project: 1, columns: ['Backlog', 'In progress', 'Done'] },
  }));
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'README.md'), '# fixture\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, home, repo };
}

describe('history-session: durable IDs, combined/stacked/parallel sessions, specs, and evidence', () => {
  it('preserves session ID across reuse/rebase and creates a fresh ID when a topic is deleted and recreated', (t) => {
    const { temp, repo } = makeRepoWithBoard(t);
    const wt = join(temp, 'app-auth');
    git(repo, 'worktree', 'add', '-q', '-b', 'auth', wt, 'main');

    const id1 = ensureSessionId(repo, 'auth');
    // Rebase branch onto a new commit on main -> session ID must survive rebase.
    writeFileSync(join(wt, 'feat.txt'), 'feature work\n');
    git(wt, 'add', '-A');
    git(wt, 'commit', '-qm', 'feature commit');
    writeFileSync(join(repo, 'main.txt'), 'main move\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'main move');
    git(wt, 'rebase', 'main');
    const id1AfterRebase = ensureSessionId(repo, 'auth');
    assert.equal(id1AfterRebase, id1);

    // Delete branch and recreate with the exact same topic name -> fresh session ID.
    git(repo, 'worktree', 'remove', '--force', wt);
    git(repo, 'branch', '-D', 'auth');
    git(repo, 'worktree', 'add', '-q', '-b', 'auth', wt, 'main');

    const id2 = ensureSessionId(repo, 'auth');
    assert.notEqual(id2, id1);
  });

  it('asks again when git cannot read its settings for a moment, and never puts a new ID over one it could not read', (t) => {
    const { repo } = makeRepoWithBoard(t);
    git(repo, 'branch', 'auth');
    const id = ensureSessionId(repo, 'auth');
    // git ends with 128 on settings it can't read through, and with 1 and a warning, or without a word, on ones it can't open
    for (const [status, stderr, most] of [[128, 'fatal: bad config line 6', 99], [1, "warning: unable to access '.git/config': Permission denied", 99], [1, '', 1]] as const) {
      const held = (times: number) => (cwd: string, ...args: string[]) => { if (times-- > 0) throw Object.assign(new Error('held'), { status, stderr }); return git(cwd, ...args); };
      assert.equal(sessionIdOf(repo, 'auth', held(1)), id);
      assert.equal(ensureSessionId(repo, 'auth', held(Math.min(2, most))), id);
      if (most > 1) assert.throws(() => ensureSessionId(repo, 'auth', held(most)), /held/);
      assert.equal(sessionIdOf(repo, 'auth'), id);
    }
    assert.equal(sessionIdOf(repo, 'none'), null);
  });

  it('pins pre-saved plans for combined cards, links stacked parents, and isolates parallel attempts', (t) => {
    const { temp, home, repo } = makeRepoWithBoard(t);
    const saved42 = captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Plan for #42',
      touches: ['src/a.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-42',
    });

    const wt1 = join(temp, 'app-combo');
    git(repo, 'worktree', 'add', '-q', '-b', 'combo', wt1, 'main');
    const s1 = captureSessionStart(repo, {
      home,
      mainDir: repo,
      worktreeDir: wt1,
      topic: 'combo',
      cards: [42, 43],
      origin: 'session:make',
    });
    assert.ok(s1);
    assert.equal(s1.cards.length, 2);
    assert.equal(s1.cards.find((c) => c.cardNumber === 42)?.pinnedRevisionId, saved42.revision.revisionId);
    assert.equal(s1.cards.find((c) => c.cardNumber === 43)?.pinnedRevisionId, null);

    // Stacked parallel session on #42 gets its own sessionId and links stackedOnSessionId.
    const wt2 = join(temp, 'app-stacked');
    git(repo, 'worktree', 'add', '-q', '-b', 'stacked', wt2, 'combo');
    const s2 = captureSessionStart(repo, {
      home,
      mainDir: repo,
      worktreeDir: wt2,
      topic: 'stacked',
      cards: [42],
      stackedOnTopic: 'combo',
      origin: 'session:make',
    });
    assert.ok(s2);
    assert.notEqual(s2.sessionId, s1.sessionId);
    assert.equal(s2.stackedOnSessionId, s1.sessionId);
    assert.equal(s2.stackedOnTopic, 'combo');
  });

  it('captures working spec changes without duplicating identical specs and binds gate/review evidence to candidate tree', (t) => {
    const { temp, home, repo } = makeRepoWithBoard(t);
    const wt = join(temp, 'app-spec-flow');
    git(repo, 'worktree', 'add', '-q', '-b', 'spec-flow', wt, 'main');
    mkdirSync(join(wt, 'workflow', 'specs'), { recursive: true });
    writeFileSync(join(wt, 'workflow', 'specs', 'spec-flow.md'), '## Files that change\n- `src/server.ts`\n');

    const bound = captureSessionStart(repo, {
      home,
      mainDir: repo,
      worktreeDir: wt,
      topic: 'spec-flow',
      cards: [],
      origin: 'session:adopt',
    });
    assert.ok(bound);
    assert.equal(bound.revisions.length, 1);
    assert.equal(bound.revisions[0].kind, 'working_spec');
    assert.deepEqual(bound.revisions[0].paths, ['src/server.ts']);

    // Unchanged spec does not duplicate.
    const noop = captureWorkingSpec(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'spec-flow', sessionId: bound.sessionId, origin: 'session:resume' });
    assert.equal(noop, null);

    // Updated spec creates a new revision linked to the previous one.
    writeFileSync(join(wt, 'workflow', 'specs', 'spec-flow.md'), '## Files that change\n- `src/server.ts`\n- `src/store.ts`\n');
    const updated = captureWorkingSpec(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'spec-flow', sessionId: bound.sessionId, origin: 'session:resume' });
    assert.ok(updated);
    assert.equal(updated.parentRevisionId, bound.revisions[0].revisionId);
    assert.deepEqual(updated.paths, ['src/server.ts', 'src/store.ts']);

    // Record gate & review evidence against candidate tree.
    const gateEv = captureCheckEvidence(repo, {
      home,
      mainDir: repo,
      topic: 'spec-flow',
      kind: 'gate',
      candidateTree: 'tree-v1',
      candidateCommit: git(wt, 'rev-parse', 'HEAD'),
      status: 'passed',
      summary: { ship: false },
      origin: 'gate',
    });
    const revEv = captureCheckEvidence(repo, {
      home,
      mainDir: repo,
      topic: 'spec-flow',
      kind: 'review',
      candidateTree: 'tree-v1',
      candidateCommit: git(wt, 'rev-parse', 'HEAD'),
      reviewKey: 'rk-123',
      status: 'ready',
      summary: { findings: 0, blocks: 0 },
      origin: 'review',
    });
    assert.equal(gateEv?.planRevisionId, updated.revisionId);
    assert.equal(revEv?.reviewKey, 'rk-123');

    const store = openHistoryStore(repo, { home, readonly: true });
    try {
      const s = store.getSession(bound.sessionId);
      assert.equal(s?.checks.length, 2);
      assert.equal(s?.checks[0].candidateTree, 'tree-v1');
      assert.equal(s?.checks[1].candidateTree, 'tree-v1');
      assert.equal(s?.checks[1].reviewKey, 'rk-123');
    } finally {
      store.close();
    }
  });

  it('Finding 4: requires explicit plan adoption per session when a newer approved board plan arrives and rejects stale confirmations', (t) => {
    const { home, repo } = makeRepoWithBoard(t);
    const v1 = captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v1.\n\n## Decisions\n- Keep saved route on duplicate ID',
      touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-v1',
    });

    git(repo, 'checkout', '-q', '-b', 'topic-a');
    const sessA = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'topic-a', cards: [42] })!;
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'checkout', '-q', '-b', 'topic-b');
    const sessB = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'topic-b', cards: [42] })!;

    const v2 = captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v2.\n\n## Decisions\n- Replace route on duplicate ID',
      touches: ['src/a.ts', 'src/b.ts'], approvedOn: '2026-12-21', commentId: 'c-v2',
    });

    const viewA0 = readSessionView(repo, { home, sessionId: sessA.sessionId })!;
    const viewB0 = readSessionView(repo, { home, sessionId: sessB.sessionId })!;
    assert.equal(viewA0.cardViews[0].activeRevision?.revisionId, v1.revision.revisionId);
    assert.equal(viewA0.cardViews[0].latestBoardPlan?.needsReconciliation, true);
    assert.equal(viewB0.cardViews[0].activeRevision?.revisionId, v1.revision.revisionId);
    assert.equal(viewB0.cardViews[0].latestBoardPlan?.needsReconciliation, true);

    adoptBoardPlanRevision(repo, {
      home, sessionId: sessA.sessionId, boardRepo: 'someone/app', cardNumber: 42,
      expectedRevisionId: v2.revision.revisionId,
    });
    const viewA1 = readSessionView(repo, { home, sessionId: sessA.sessionId })!;
    const viewB1 = readSessionView(repo, { home, sessionId: sessB.sessionId })!;
    assert.equal(viewA1.cardViews[0].pinnedRevision?.revisionId, v1.revision.revisionId, 'original pin preserved');
    assert.equal(viewA1.cardViews[0].activeRevision?.revisionId, v2.revision.revisionId);
    assert.equal(viewA1.cardViews[0].latestBoardPlan?.needsReconciliation, false);
    assert.equal(viewB1.cardViews[0].activeRevision?.revisionId, v1.revision.revisionId);
    assert.equal(viewB1.cardViews[0].latestBoardPlan?.needsReconciliation, true);

    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v3.\n\n## Decisions\n- Reject duplicate IDs',
      touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-v3',
    });
    assert.throws(() => adoptBoardPlanRevision(repo, {
      home, sessionId: sessB.sessionId, boardRepo: 'someone/app', cardNumber: 42,
      expectedRevisionId: v2.revision.revisionId,
    }), /newer|latest|stale/i);
  });
});
