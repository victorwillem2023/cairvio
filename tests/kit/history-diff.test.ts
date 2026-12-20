// Offline history delta, advisory scope comparison, stale evidence detection, and compact rendering (Milestone 1C).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureBoardPlanSave, recordLocalAmendment } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart, captureCheckEvidence } from '../../payload/workflow/tools/lib/history-session.mjs';
import { openHistoryStore } from '../../payload/workflow/tools/lib/history-store.mjs';
import { compareScope, buildCardReport, buildSessionReport } from '../../payload/workflow/tools/lib/history-diff.mjs';
import { renderHistoryReport } from '../../payload/workflow/tools/lib/history-render.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepo(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-diff-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'workflow', 'config'), { recursive: true });
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'workflow', 'config', 'board.json'), JSON.stringify({
    board: { owner: 'someone', repo: 'someone/app', project: 1, columns: ['Backlog', 'In progress', 'Done'] },
  }));
  writeFileSync(join(repo, 'src', 'server.ts'), 'export const s = 1;\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, home, repo };
}

describe('history-diff: advisory scope comparison', () => {
  it('treats missing declared paths as unknown rather than an empty allowlist', () => {
    const res = compareScope({ originalPaths: [], amendmentPaths: [], changedFiles: ['src/store.ts'] });
    assert.equal(res.status, 'unknown');
    assert.deepEqual(res.unexplained, []);
  });

  it('distinguishes files newly covered by an amendment from unexplained files and untouched planned paths', () => {
    const res = compareScope({
      originalPaths: ['src/server.ts'],
      amendmentPaths: ['src/server.ts', 'src/store.ts'],
      changedFiles: ['src/store.ts', 'src/extra.ts'],
    });
    assert.equal(res.status, 'compared');
    assert.deepEqual(res.outsideOriginal, ['src/extra.ts', 'src/store.ts']);
    assert.deepEqual(res.coveredByAmendment, ['src/store.ts']);
    assert.deepEqual(res.unexplained, ['src/extra.ts']);
    assert.deepEqual(res.untouchedPlanned, ['src/server.ts']);
  });
});

describe('history-diff & history-render: end-to-end offline card & session reports', () => {
  it('shows original approved plan, pending amendment, scope delta, concurrent plan notice, stale checks, and survives cleanup', (t) => {
    const { temp, home, repo } = makeRepo(t);

    // 1. Approve original plan v1 for card 42.
    const v1 = captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Original plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-1',
    });

    // 2. Launch session s1 and add an unapproved local amendment + a file outside original plan.
    const wt = join(temp, 'app-device-planning');
    git(repo, 'worktree', 'add', '-q', '-b', 'device-planning', wt, 'main');
    const sess = captureSessionStart(repo, {
      home,
      mainDir: repo,
      worktreeDir: wt,
      topic: 'device-planning',
      cards: [42],
      origin: 'session:make',
    });
    assert.ok(sess);

    recordLocalAmendment(repo, {
      home,
      sessionId: sess.sessionId,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Original plan v1\nproposes replacing stored data when an ID is reused',
      paths: ['src/server.ts', 'src/store.ts'],
      parentRevisionId: v1.revision.revisionId,
    });

    // A newer board plan lands concurrently on card 42 -> must be shown separately, never replacing s1's baseline.
    captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Concurrent newer board plan',
      touches: ['src/server.ts'],
      approvedOn: null,
      commentId: 'issuecomment-2',
    });

    writeFileSync(join(wt, 'src', 'store.ts'), 'export const store = {};\n');
    git(wt, 'add', '-A');
    git(wt, 'commit', '-qm', 'add store');
    const head1 = git(wt, 'rev-parse', 'HEAD');

    // Record a gate pass on an older tree so editing afterwards marks it stale.
    captureCheckEvidence(repo, {
      home,
      mainDir: repo,
      worktreeDir: wt,
      topic: 'device-planning',
      kind: 'gate',
      candidateTree: 'old-tree-hash',
      candidateCommit: head1,
      status: 'passed',
      origin: 'gate',
    });

    // Record delivery and remove the worktree to prove offline report survives cleanup.
    const w = openHistoryStore(repo, { home, readonly: false });
    try {
      w.recordDelivery({
        origin: 'session:finish',
        sessionId: sess.sessionId,
        status: 'landed',
        candidateCommit: head1,
        landedCommit: head1,
      });
    } finally {
      w.close();
    }
    git(repo, 'worktree', 'remove', '--force', wt);

    const report1 = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    const report2 = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.deepEqual(report1, report2, 'repeated JSON reads must be deterministic');
    assert.equal(report1.found, true);
    assert.equal(report1.originalPlan?.revisionId, v1.revision.revisionId);
    assert.equal(report1.pendingAmendments.length, 1);
    assert.equal(report1.concurrentPlans.length, 1);
    assert.deepEqual(report1.scope.outsideOriginal, ['src/store.ts']);
    assert.deepEqual(report1.scope.coveredByAmendment, ['src/store.ts']);
    assert.deepEqual(report1.scope.untouchedPlanned, ['src/server.ts']);
    assert.equal(report1.checks.status, 'stale');
    assert.equal(report1.delivery.status, 'landed');

    const text = renderHistoryReport(report1);
    assert.match(text, /Card 42/);
    assert.match(text, /approval recorded by the workflow/);
    assert.match(text, /proposes replacing stored data when an ID is reused/);
    assert.match(text, /no recorded approval/);
    assert.match(text, /src\/store\.ts/);
    assert.match(text, /src\/server\.ts/);
    assert.match(text, /stale/i);
    assert.match(text, /landed/i);
    for (const line of text.split('\n')) {
      assert.ok(line.length <= 100, `line exceeds 100 chars: ${line}`);
    }

    const cardReport = buildCardReport(repo, { home, boardRepo: 'someone/app', cardNumber: 42 });
    assert.equal(cardReport.found, true);
    assert.equal(cardReport.sessions.length, 1);
  });

  it('reports "no plan recorded" cleanly when no history exists without allocating storage', (t) => {
    const { home, repo } = makeRepo(t);
    const report = buildCardReport(repo, { home, boardRepo: 'someone/app', cardNumber: 404 });
    assert.equal(report.found, false);
    const text = renderHistoryReport(report);
    assert.match(text, /no plan recorded/i);
  });
});
