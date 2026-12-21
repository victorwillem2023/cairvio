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
import { renderHandoverSummary, renderHistoryReport } from '../../payload/workflow/tools/lib/history-render.mjs';
import { proposeDecision, resolveDecision } from '../../payload/workflow/tools/lib/history-decisions.mjs';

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

  it('renders compact handover decision summaries (disputed vs clean) within 100 chars and separates ideas from departures', (t) => {
    const { home, repo } = makeRepo(t);
    captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Refactor route storage.\n\n## Decisions\n- Keep the saved route when a duplicate ID arrives',
      touches: ['src/store.ts'],
      approvedOn: '2026-12-21',
      commentId: 'c-42',
    });

    git(repo, 'checkout', '-q', '-b', 'route-store');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'route-store', cards: [42] })!;
    const store0 = openHistoryStore(repo, { home, readonly: true });
    const oldDec = store0.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
    store0.close();

    // Disputed case: reviewer found an undisclosed overwrite
    captureCheckEvidence(repo, {
      home,
      mainDir: repo,
      worktreeDir: repo,
      topic: 'route-store',
      kind: 'review',
      candidateTree: git(repo, 'rev-parse', 'HEAD^{tree}'),
      reviewKey: 'rev-key-1',
      status: 'owner',
      summary: {
        reviewContractVersion: 2,
        findings: 1,
        blocks: 0,
        owners: 1,
        advice: 0,
        uncertainty: 'low',
        decisionAssessment: [{
          card: 42,
          ref: 'D1',
          decisionId: oldDec.decisionId,
          originalStatement: oldDec.statement,
          assessment: 'contradicted',
          effect: 'Replaces the saved route instead of keeping it.',
          location: 'src/store.ts:38',
          unavailableReason: null,
          origin: 'reviewer',
          builderReported: false,
          linkedProposalId: null,
          matchConfidence: 'none',
          unconfirmedFinding: true,
        }],
      },
    });

    const disputedReport = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(disputedReport.decisionSummary?.needsOwnerDecision, true);
    assert.equal(disputedReport.decisionSummary?.items.length, 1);
    const disputedText = renderHandoverSummary(disputedReport);
    assert.match(disputedText, /Card 42/);
    assert.match(disputedText, /Keep the saved route when a duplicate ID arrives/);
    assert.match(disputedText, /Replaces the saved route instead of keeping it/);
    assert.match(disputedText, /builder did not flag/i);
    assert.match(disputedText, /src\/store\.ts:38/);
    for (const line of disputedText.split('\n')) {
      assert.ok(line.length <= 100, `handover line exceeds 100 chars: ${line}`);
    }

    // Optional idea alone must NOT trigger needsOwnerDecision
    proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sess.sessionId, statement: 'Consider caching route lookups later', kind: 'idea',
    });
    // Simulate clean review after fix
    captureCheckEvidence(repo, {
      home,
      mainDir: repo,
      worktreeDir: repo,
      topic: 'route-store',
      kind: 'review',
      candidateTree: git(repo, 'rev-parse', 'HEAD^{tree}'),
      reviewKey: 'rev-key-2',
      status: 'ready',
      summary: {
        reviewContractVersion: 2,
        findings: 0,
        blocks: 0,
        owners: 0,
        advice: 0,
        uncertainty: 'low',
        decisionAssessment: [{
          card: 42,
          ref: 'D1',
          decisionId: oldDec.decisionId,
          originalStatement: oldDec.statement,
          assessment: 'supported',
          effect: 'Duplicate-ID guard preserved.',
          location: 'src/store.ts:12',
          unavailableReason: null,
          origin: 'reviewer',
          builderReported: false,
          linkedProposalId: null,
          matchConfidence: 'none',
          unconfirmedFinding: false,
        }],
      },
    });
    const cleanReport = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(cleanReport.decisionSummary?.needsOwnerDecision, false, 'optional idea must not block handover');
    const cleanText = renderHandoverSummary(cleanReport);
    assert.equal(cleanText.split('\n').length, 1, 'clean handover decision summary should be one short line');
    assert.match(cleanText, /no change/i);

    // Material departure reported by builder DOES block until resolved
    const dep = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sess.sessionId, statement: 'Replace saved route on duplicate ID', reason: 'Allow edits',
      supersedesDecisionId: oldDec.decisionId, location: 'src/store.ts:38', kind: 'departure',
    });
    const depReport = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(depReport.decisionSummary?.needsOwnerDecision, true);

    resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: dep.decision.decisionId,
      status: 'rejected', reason: 'Keep original rule',
    });
    const afterReject = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(afterReject.decisionSummary?.needsOwnerDecision, false);
  });

  it('Finding 8: combined multi-card session compares scope against the union of all active cards approved paths', (t) => {
    const { home, repo } = makeRepo(t);
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Card 42 updates a.ts', touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
    });
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 43,
      text: 'Card 43 updates b.ts', touches: ['src/b.ts'], approvedOn: '2026-12-21', commentId: 'c-43',
    });

    git(repo, 'checkout', '-q', '-b', 'combined');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'combined', cards: [42, 43] })!;
    writeFileSync(join(repo, 'src/a.ts'), 'export const a = 1;\n');
    writeFileSync(join(repo, 'src/b.ts'), 'export const b = 1;\n');

    const rep1 = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(rep1.scope?.status, 'compared');
    assert.deepEqual(rep1.scope?.unexplained, [], 'both a.ts and b.ts are approved across the combined session');

    // Add an unplanned file c.ts -> ONLY c.ts is unexplained
    writeFileSync(join(repo, 'src/c.ts'), 'export const c = 1;\n');
    const rep2 = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.deepEqual(rep2.scope?.unexplained, ['src/c.ts']);
  });

  it('Finding 6: dirty uncommitted edit, committed edit, or untracked file suppresses old clean handover message', (t) => {
    const { home, repo } = makeRepo(t);
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Store.\n\n## Decisions\n- Keep saved route on duplicate ID',
      touches: ['src/server.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
    });
    git(repo, 'checkout', '-q', '-b', 'clean-then-dirty');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'clean-then-dirty', cards: [42] })!;
    const headTree = git(repo, 'rev-parse', 'HEAD^{tree}');
    captureCheckEvidence(repo, {
      home, mainDir: repo, worktreeDir: repo, topic: 'clean-then-dirty',
      kind: 'review', candidateTree: headTree, reviewKey: 'rk-clean', status: 'ready',
      summary: {
        reviewContractVersion: 2, findings: 0, blocks: 0, owners: 0, advice: 0, uncertainty: 'low',
        decisionAssessment: [{ card: 42, ref: 'D1', assessment: 'supported', effect: 'Guard kept', location: 'src/server.ts:1', unavailableReason: null }],
      },
    });
    // Clean committed state -> clean 1-line summary
    const cleanText = renderHandoverSummary(buildSessionReport(repo, { home, sessionId: sess.sessionId }));
    assert.match(cleanText, /no change to the 1 approved choice/i);

    // Uncommitted edit -> MUST NOT repeat clean result!
    writeFileSync(join(repo, 'src/server.ts'), 'export const s = 2; // guard removed\n');
    const dirtyText = renderHandoverSummary(buildSessionReport(repo, { home, sessionId: sess.sessionId }));
    assert.equal(/no change to the 1 approved choice/i.test(dirtyText), false, 'dirty worktree must suppress old clean message');

    // Commit the edit -> tree changed -> stale -> MUST NOT repeat clean result!
    git(repo, 'add', 'src/server.ts');
    git(repo, 'commit', '-q', '-m', 'remove guard');
    const staleText = renderHandoverSummary(buildSessionReport(repo, { home, sessionId: sess.sessionId }));
    assert.equal(/no change to the 1 approved choice/i.test(staleText), false, 'committed edit must suppress old clean message');
    assert.match(staleText, /stale/i);
  });

  it('Finding 6 (6.2.1): unclear or incomplete review assessment never emits a clean headline and blocks when mandatory evidence is missing', (t) => {
    const { home, repo } = makeRepo(t);
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Store.\n\n## Decisions\n- Keep saved route on duplicate ID\n- Log warnings to stderr',
      touches: ['src/server.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
    });
    git(repo, 'checkout', '-q', '-b', 'unclear-check');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'unclear-check', cards: [42] })!;
    const headTree = git(repo, 'rev-parse', 'HEAD^{tree}');

    // 1. One unclear assessment with no evidence location -> MUST NOT emit clean claim AND keeps needsOwnerDecision=true
    captureCheckEvidence(repo, {
      home, mainDir: repo, worktreeDir: repo, topic: 'unclear-check',
      kind: 'review', candidateTree: headTree, reviewKey: 'rk-unclear-1', status: 'ready',
      summary: {
        reviewContractVersion: 2, findings: 0, blocks: 0, owners: 0, advice: 0, uncertainty: 'high',
        decisionAssessment: [
          { card: 42, ref: 'D1', assessment: 'unclear', effect: 'Could not verify duplicate-ID branch', location: null, unavailableReason: 'Diff truncated' },
        ],
      },
    });
    const rep1 = buildSessionReport(repo, { home, sessionId: sess.sessionId, expectedReviewKey: 'rk-unclear-1' });
    const txt1 = renderHandoverSummary(rep1);
    assert.equal(/no change to|no undisclosed product-rule changes/i.test(txt1), false, 'unclear review must never print clean claim');
    assert.equal(rep1.decisionSummary?.needsOwnerDecision, true, 'unclear with missing location must keep stop');

    // 2. Adversarial: one supported (with location) + one unclear (with location) -> STILL must not claim all choices are clean
    captureCheckEvidence(repo, {
      home, mainDir: repo, worktreeDir: repo, topic: 'unclear-check',
      kind: 'review', candidateTree: headTree, reviewKey: 'rk-unclear-2', status: 'ready',
      summary: {
        reviewContractVersion: 2, findings: 0, blocks: 0, owners: 0, advice: 0, uncertainty: 'medium',
        decisionAssessment: [
          { card: 42, ref: 'D1', assessment: 'supported', effect: 'Guard kept', location: 'src/server.ts:1', unavailableReason: null },
          { card: 42, ref: 'D2', assessment: 'unclear', effect: 'Logging path indirect', location: 'src/server.ts:1', unavailableReason: null },
        ],
      },
    });
    const rep2 = buildSessionReport(repo, { home, sessionId: sess.sessionId, expectedReviewKey: 'rk-unclear-2' });
    const txt2 = renderHandoverSummary(rep2);
    assert.equal(/no change to|no undisclosed product-rule changes/i.test(txt2), false, 'mixed supported+unclear must not print clean claim');
    assert.match(txt2, /incomplete|unclear/i);
  });

  it('Finding 8 (6.2.1): unapproved draft card paths and amendment-only paths never count as approved scope baseline', (t) => {
    // 1. compareScope with empty originalPaths and non-empty amendmentPaths MUST return unknown
    const amendOnly = compareScope({ originalPaths: [], amendmentPaths: ['src/b.ts'], changedFiles: ['src/b.ts'] });
    assert.equal(amendOnly.status, 'unknown', 'amendment paths must never substitute for an approved baseline');

    // 2. Approved card 42 (src/a.ts) + unapproved DRAFT card 43 (src/b.ts) -> editing src/b.ts must yield status: 'unknown'
    const { home, repo } = makeRepo(t);
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Approved card 42', touches: ['src/a.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
    });
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 43,
      text: 'Draft card 43 (NOT approved)', touches: ['src/b.ts'], approvedOn: null, commentId: 'c-43-draft',
    });
    git(repo, 'checkout', '-q', '-b', 'mixed-draft');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'mixed-draft', cards: [42, 43] })!;
    writeFileSync(join(repo, 'src/b.ts'), 'export const b = 1;\n');
    const rep = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(rep.scope?.status, 'unknown', 'draft card paths must never count as approved scope');
  });
});
