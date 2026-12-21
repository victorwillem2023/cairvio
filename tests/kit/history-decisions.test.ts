// Decision ledger: durable decision IDs, lifecycle states, authority separation, and v1->v2 schema migration (Milestone 2A).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  openHistoryStore,
  HISTORY_SCHEMA_VERSION,
  HistoryConflictError,
  HistorySchemaError,
} from '../../payload/workflow/tools/lib/history-store.mjs';
import { HistorySecretError } from '../../payload/workflow/tools/lib/history-plan.mjs';
import {
  parseBuilderProposalResponse,
  proposeDecision,
  resolveDecision,
} from '../../payload/workflow/tools/lib/history-decisions.mjs';
import { captureBoardPlanSave, recordLocalAmendment } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart, readSessionView } from '../../payload/workflow/tools/lib/history-session.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepo(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-m2-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'README.md'), '# m2\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  const head = git(repo, 'rev-parse', 'HEAD');
  return { temp, home, repo, head };
}

describe('history-store (Milestone 2): decision ledger, authority rules, and v1->v2 migration', () => {
  it('records proposed agent suggestions distinctly from workflow-approved, rejected, and superseded decisions', (t) => {
    const { home, repo, head } = makeRepo(t);
    assert.ok(HISTORY_SCHEMA_VERSION >= 2);

    const store = openHistoryStore(repo, { home, readonly: false });
    try {
      const rev = store.recordPlanRevision({
        origin: 'board:--plan-save',
        boardRepo: 'someone/app',
        cardNumber: 42,
        text: 'Plan v1',
        paths: ['src/store.ts'],
      });
      store.bindSession({
        origin: 'session:make',
        sessionId: 'sess-42',
        topic: 'device',
        startCommit: head,
        cards: [{ boardRepo: 'someone/app', cardNumber: 42, pinnedRevisionId: rev.revisionId }],
      });

      // Agent suggestion starts as proposed; cannot self-approve with agent_suggestion authority.
      assert.throws(() => store.recordDecision({
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 42,
        sessionId: 'sess-42',
        planRevisionId: rev.revisionId,
        statement: 'Replace stored data when ID is reused',
        status: 'approved',
        authority: 'agent_suggestion',
        reason: 'Simpler code',
      }), HistoryConflictError);

      const d1 = store.recordDecision({
        eventId: 'ev-d1',
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 42,
        sessionId: 'sess-42',
        planRevisionId: rev.revisionId,
        statement: 'Replace stored data when ID is reused',
        status: 'proposed',
        authority: 'agent_suggestion',
        reason: 'Avoid duplicate ID rows',
        evidence: { files: ['src/store.ts'] },
      });
      // Idempotent retry with identical eventId returns the same decision.
      const d1Retry = store.recordDecision({
        eventId: 'ev-d1',
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 42,
        sessionId: 'sess-42',
        planRevisionId: rev.revisionId,
        statement: 'Replace stored data when ID is reused',
        status: 'proposed',
        authority: 'agent_suggestion',
        reason: 'Avoid duplicate ID rows',
        evidence: { files: ['src/store.ts'] },
      });
      assert.equal(d1Retry.decisionId, d1.decisionId);
      assert.equal(d1.status, 'proposed');
      assert.equal(d1.authority, 'agent_suggestion');

      // Workflow-recorded approval transitions d1 to approved; agent_suggestion cannot approve it.
      assert.throws(() => store.transitionDecision({
        origin: 'agent:plan',
        decisionId: d1.decisionId,
        status: 'approved',
        authority: 'agent_suggestion',
        reason: 'Auto-approved',
      }), HistoryConflictError);

      const d1Approved = store.transitionDecision({
        eventId: 'ev-d1-approve',
        origin: 'board:--plan-save',
        decisionId: d1.decisionId,
        status: 'approved',
        authority: 'workflow_recorded',
        reason: 'Owner approved in /work',
      });
      assert.equal(d1Approved.status, 'approved');
      assert.equal(d1Approved.authority, 'workflow_recorded');

      // A newer decision supersedes d1 and marks d1 as superseded automatically.
      const d2 = store.recordDecision({
        origin: 'board:--plan-save',
        boardRepo: 'someone/app',
        cardNumber: 42,
        sessionId: 'sess-42',
        planRevisionId: rev.revisionId,
        statement: 'Reject duplicate IDs with a conflict error instead of replacing',
        status: 'approved',
        authority: 'workflow_recorded',
        reason: 'Prevent silent data loss',
        supersedesDecisionId: d1.decisionId,
        evidence: { files: ['src/store.ts'] },
      });
      assert.equal(d2.supersedesDecisionId, d1.decisionId);

      // A rejected suggestion stays recorded with its reason.
      const d3 = store.recordDecision({
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 42,
        sessionId: 'sess-42',
        statement: 'Drop old rows after 7 days',
        status: 'proposed',
        authority: 'agent_suggestion',
        reason: 'Keep table small',
      });
      const d3Rejected = store.transitionDecision({
        origin: 'board:--decision',
        decisionId: d3.decisionId,
        status: 'rejected',
        authority: 'workflow_recorded',
        reason: 'Users need long-term history',
      });
      assert.equal(d3Rejected.status, 'rejected');

      const decisions = store.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 });
      assert.equal(decisions.length, 3);
      assert.equal(decisions.find((d) => d.decisionId === d1.decisionId)?.status, 'superseded');
      assert.equal(decisions.find((d) => d.decisionId === d2.decisionId)?.status, 'approved');
      assert.equal(decisions.find((d) => d.decisionId === d3.decisionId)?.status, 'rejected');

      // Secrets in decision statement or reason are rejected without echoing.
      const secret = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
      assert.throws(() => store.recordDecision({
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 42,
        statement: `Use token ${secret}`,
        status: 'proposed',
        authority: 'agent_suggestion',
      }), (err: unknown) => {
        assert.ok(err instanceof HistorySecretError);
        assert.equal(err.message.includes(secret), false);
        return true;
      });
    } finally {
      store.close();
    }
  });

  it('reads existing v1 databases read-only without error and upgrades v1->v2 cleanly on writable open', (t) => {
    const { home, repo } = makeRepo(t);
    // Create a v2 DB, then downgrade it to simulate a real Milestone 1 v1 DB (no decisions table, user_version=1).
    const init = openHistoryStore(repo, { home, readonly: false });
    const dbPath = init.dbPath!;
    const rev = init.recordPlanRevision({
      origin: 'board:--plan-save',
      boardRepo: 'someone/app',
      cardNumber: 7,
      text: 'Legacy v1 plan',
      paths: ['src/a.ts'],
    });
    init.close();

    const raw = new DatabaseSync(dbPath);
    raw.exec('DROP TABLE IF EXISTS decision_links; DROP TABLE decisions; PRAGMA user_version = 1;');
    raw.close();

    // Read-only open on v1 DB must succeed and return empty decisions without mutating the file.
    const ro = openHistoryStore(repo, { home, readonly: true });
    try {
      assert.equal(ro.getCardHistory('someone/app', 7).revisions[0].revisionId, rev.revisionId);
      assert.deepEqual(ro.listDecisions({ boardRepo: 'someone/app', cardNumber: 7 }), []);
    } finally {
      ro.close();
    }
    const checkV1 = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(Number((checkV1.prepare('PRAGMA user_version').get() as any).user_version), 1, 'readonly open must not upgrade v1');
    checkV1.close();

    // Writable open migrates v1 -> v2 while preserving existing v1 revisions.
    const rw = openHistoryStore(repo, { home, readonly: false });
    try {
      assert.equal(rw.getCardHistory('someone/app', 7).revisions[0].revisionId, rev.revisionId);
      const dec = rw.recordDecision({
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 7,
        statement: 'Keep legacy compatibility',
        status: 'proposed',
        authority: 'agent_suggestion',
      });
      assert.equal(dec.status, 'proposed');
    } finally {
      rw.close();
    }
    const checkV2 = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(Number((checkV2.prepare('PRAGMA user_version').get() as any).user_version), HISTORY_SCHEMA_VERSION, 'writable open must advance user_version to latest schema');
    checkV2.close();

    // Future schema v99 is still refused.
    const future = new DatabaseSync(dbPath);
    future.exec('PRAGMA user_version = 99;');
    future.close();
    assert.throws(() => openHistoryStore(repo, { home, readonly: true }), HistorySchemaError);
  });

  it('deduplicates repeated builder departure proposals on retry while keeping old decision in force', (t) => {
    const { home, repo } = makeRepo(t);
    writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.1.0', repo: 'someone/app', board: { repo: 'someone/app' } }));
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'add cairvio.json');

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
    const sess = captureSessionStart(repo, {
      home,
      mainDir: repo,
      worktreeDir: repo,
      topic: 'route-store',
      cards: [42],
    })!;

    const store0 = openHistoryStore(repo, { home, readonly: true });
    const oldDec = store0.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
    store0.close();
    assert.equal(oldDec.status, 'approved');

    // First report during build
    const first = proposeDecision(repo, {
      home,
      mainDir: repo,
      worktreeDir: repo,
      boardRepo: 'someone/app',
      cardNumber: 42,
      sessionId: sess.sessionId,
      statement: 'Replace an existing route on a duplicate ID',
      reason: 'Allow edits',
      supersedesDecisionId: oldDec.decisionId,
      location: 'src/store.ts:38',
      kind: 'departure',
      reportedBy: 'builder',
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.decision.status, 'proposed');
    assert.equal(first.decision.authority, 'agent_suggestion');

    // Same rule reported again during a retry -> single pending proposal, old decision still approved
    const retry = proposeDecision(repo, {
      home,
      mainDir: repo,
      worktreeDir: repo,
      boardRepo: 'someone/app',
      cardNumber: 42,
      sessionId: sess.sessionId,
      statement: 'Replace an existing route on a duplicate ID',
      reason: 'Allow edits',
      supersedesDecisionId: oldDec.decisionId,
      location: 'src/store.ts:38',
      kind: 'departure',
      reportedBy: 'builder',
    });
    assert.equal(retry.deduplicated, true);
    assert.equal(retry.decision.decisionId, first.decision.decisionId);

    // Separate local amendment stays untouched when the decision is approved
    const amend = recordLocalAmendment(repo, {
      home,
      sessionId: sess.sessionId,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Revised storage plan with extra cleanup.\n\n## Decisions\n- Proposed: Replace an existing route on a duplicate ID',
      paths: ['src/store.ts', 'src/cleanup.ts'],
    });
    assert.ok(amend.revisionId);

    const viewBefore = readSessionView(repo, { home, sessionId: sess.sessionId })!;
    assert.equal(viewBefore.cardViews.length, 1);
    const cv = viewBefore.cardViews[0];
    assert.equal(cv.effectiveDecisions.length, 1);
    assert.equal(cv.effectiveDecisions[0].decisionId, oldDec.decisionId);
    assert.equal(cv.pendingProposals.length, 1);
    assert.equal(cv.pendingProposals[0].decisionId, first.decision.decisionId);
    assert.equal(cv.pendingProposals[0].kind, 'departure');
    assert.equal(cv.pendingAmendments.length, 1);

    // Approving the decision supersedes the old rule and leaves the separate amendment pending
    resolveDecision(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      decisionId: first.decision.decisionId,
      status: 'approved',
      reason: 'Owner agreed to allow edits',
    });
    const viewAfter = readSessionView(repo, { home, sessionId: sess.sessionId })!;
    assert.equal(viewAfter.cardViews[0].pendingProposals.length, 0);
    assert.equal(viewAfter.cardViews[0].effectiveDecisions.length, 1);
    assert.equal(viewAfter.cardViews[0].effectiveDecisions[0].decisionId, first.decision.decisionId);
    assert.equal(viewAfter.cardViews[0].pendingAmendments.length, 1, 'approving a decision must not approve a separate amendment');

    // Structured builder response distinguishes none / present / absent / malformed
    assert.equal(parseBuilderProposalResponse(undefined).status, 'absent');
    assert.equal(parseBuilderProposalResponse({ status: 'none' }).status, 'none');
    assert.equal(parseBuilderProposalResponse({ proposals: [] }).status, 'none');
    assert.equal(parseBuilderProposalResponse({ proposals: [{ statement: 'Change default', kind: 'departure' }] }).status, 'present');
    assert.equal(parseBuilderProposalResponse({ proposals: [{ reason: 'missing statement' }] }).status, 'malformed');
  });

  it('Finding 1: isolates session-local replacements, rejects superseding sibling/pending/already-superseded targets, and handles concurrent approval race', (t) => {
    const { home, repo } = makeRepo(t);
    writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.0', repo: 'someone/app', board: { repo: 'someone/app' } }));
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'init');

    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Route store.\n\n## Decisions\n- Keep saved route on duplicate ID',
      touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
    });

    // Session A and Session B on card 42
    git(repo, 'checkout', '-q', '-b', 'sess-a');
    const sessA = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'sess-a', cards: [42] })!;
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'checkout', '-q', '-b', 'sess-b');
    const sessB = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'sess-b', cards: [42] })!;

    const ro = openHistoryStore(repo, { home, readonly: true });
    const sharedDec = ro.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
    ro.close();

    // A proposes a replacement
    const propA = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Replace route in A', supersedesDecisionId: sharedDec.decisionId, kind: 'departure',
    });

    // B tries to supersede A's pending proposal -> MUST be rejected, leaving A still blocked
    assert.throws(() => proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessB.sessionId, statement: 'Hijack A proposal', supersedesDecisionId: propA.decision.decisionId, kind: 'departure',
    }), HistoryConflictError);
    assert.equal(readSessionView(repo, { home, sessionId: sessA.sessionId })!.cardViews[0].pendingProposals.length, 1);

    // Race two proposals in A against the same effective target -> only first approval may succeed
    const propA2 = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Merge route in A', supersedesDecisionId: sharedDec.decisionId, kind: 'departure',
    });
    resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: propA.decision.decisionId,
      sessionId: sessA.sessionId, status: 'approved', reason: 'Owner approved first',
    });
    assert.throws(() => resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: propA2.decision.decisionId,
      sessionId: sessA.sessionId, status: 'approved', reason: 'Second racing approval',
    }), HistoryConflictError);

    // Session A sees its local replacement effective; Session B STILL sees the original shared approved baseline unchanged!
    const viewA = readSessionView(repo, { home, sessionId: sessA.sessionId })!;
    const viewB = readSessionView(repo, { home, sessionId: sessB.sessionId })!;
    assert.deepEqual(viewA.cardViews[0].effectiveDecisions.map((d) => d.statement), ['Replace route in A']);
    assert.deepEqual(viewB.cardViews[0].effectiveDecisions.map((d) => d.statement), ['Keep saved route on duplicate ID']);
  });

  it('Finding 1 (6.2.1): rejects approving stale v1 proposal after adopting v2, allows rejecting it, and stamps post-adoption proposals with v2', async (t) => {
    const { adoptBoardPlanRevision } = await import('../../payload/workflow/tools/lib/history-session.mjs');
    const { home, repo } = makeRepo(t);
    writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.1', repo: 'someone/app', board: { repo: 'someone/app' } }));
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'init');

    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v1.\n\n## Decisions\n- Keep saved route on duplicate ID',
      touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-v1',
    });
    git(repo, 'checkout', '-q', '-b', 'sess-v1');
    const sessA = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'sess-v1', cards: [42] })!;
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'checkout', '-q', '-b', 'sess-v1-b');
    const sessB = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'sess-v1-b', cards: [42] })!;

    const ro0 = openHistoryStore(repo, { home, readonly: true });
    const d1v1 = ro0.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
    ro0.close();

    // Propose a replacement against v1's D1
    const staleProp = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Old v1 replacement', supersedesDecisionId: d1v1.decisionId, kind: 'departure',
    });

    // Save and explicitly adopt v2 in session A
    const v2 = captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v2.\n\n## Decisions\n- Reject duplicate IDs with error',
      touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-v2',
    });
    adoptBoardPlanRevision(repo, {
      home, sessionId: sessA.sessionId, boardRepo: 'someone/app', cardNumber: 42,
      expectedRevisionId: v2.revision.revisionId,
    });

    // Attempting to approve the stale v1 proposal MUST fail!
    assert.throws(() => resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: staleProp.decision.decisionId,
      sessionId: sessA.sessionId, status: 'approved', reason: 'Stale approval',
    }), HistoryConflictError);
    assert.deepEqual(
      readSessionView(repo, { home, sessionId: sessA.sessionId })!.cardViews[0].effectiveDecisions.map((d) => d.statement),
      ['Reject duplicate IDs with error'],
    );

    // Rejecting the stale v1 proposal succeeds cleanly
    resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: staleProp.decision.decisionId,
      sessionId: sessA.sessionId, status: 'rejected', reason: 'Superseded by v2',
    });

    // Adversarial: post-adoption proposal against v2 stamps v2 revisionId and leaves session B on v1 untouched
    const v2Rule = readSessionView(repo, { home, sessionId: sessA.sessionId })!.cardViews[0].effectiveDecisions[0];
    const v2Prop = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Merge duplicate IDs in v2', supersedesDecisionId: v2Rule.decisionId, kind: 'departure',
    });
    assert.equal(v2Prop.decision.planRevisionId, v2.revision.revisionId, 'post-adoption proposal must stamp active v2 revisionId');
    resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: v2Prop.decision.decisionId,
      sessionId: sessA.sessionId, status: 'approved', reason: 'Owner approved on v2',
    });
    assert.deepEqual(
      readSessionView(repo, { home, sessionId: sessA.sessionId })!.cardViews[0].effectiveDecisions.map((d) => d.statement),
      ['Merge duplicate IDs in v2'],
    );
    assert.deepEqual(
      readSessionView(repo, { home, sessionId: sessB.sessionId })!.cardViews[0].effectiveDecisions.map((d) => d.statement),
      ['Keep saved route on duplicate ID'],
    );
  });

  it('Finding 1 (6.2.2): excludes approved v1 local replacement from v2 effectiveDecisions and blocks superseding obsolete v1 local replacement', async (t) => {
    const { adoptBoardPlanRevision } = await import('../../payload/workflow/tools/lib/history-session.mjs');
    const { home, repo } = makeRepo(t);
    writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: '6.2.2', repo: 'someone/app', board: { repo: 'someone/app' } }));
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'init');

    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v1.\n\n## Decisions\n- Keep saved route on duplicate ID',
      touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-v1',
    });
    git(repo, 'checkout', '-q', '-b', 'sess-iso-a');
    const sessA = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'sess-iso-a', cards: [42] })!;
    git(repo, 'checkout', '-q', 'main');
    git(repo, 'checkout', '-q', '-b', 'sess-iso-b');
    const sessB = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'sess-iso-b', cards: [42] })!;

    const ro0 = openHistoryStore(repo, { home, readonly: true });
    const d1v1 = ro0.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
    ro0.close();

    // Propose and approve local replacement L1 for v1's D1
    const propL1 = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Local v1 replacement L1', supersedesDecisionId: d1v1.decisionId, kind: 'departure',
    });
    resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: propL1.decision.decisionId,
      sessionId: sessA.sessionId, status: 'approved', reason: 'Approved under v1',
    });

    // Capture and explicitly adopt v2 (with D2) in session A
    const v2 = captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: 'Plan v2.\n\n## Decisions\n- Reject duplicate IDs with error',
      touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-v2',
    });
    adoptBoardPlanRevision(repo, {
      home, sessionId: sessA.sessionId, boardRepo: 'someone/app', cardNumber: 42,
      expectedRevisionId: v2.revision.revisionId,
    });

    // 1. effectiveDecisions under v2 must contain ONLY v2's D2 (never v1's local replacement L1)
    const viewA = readSessionView(repo, { home, sessionId: sessA.sessionId })!;
    assert.deepEqual(
      viewA.cardViews[0].effectiveDecisions.map((d) => d.statement),
      ['Reject duplicate IDs with error'],
      'approved v1 local replacement must not leak into v2 effectiveDecisions',
    );

    // 2. Proposing under v2 targeting obsolete v1 local replacement L1 MUST fail with HistoryConflictError
    assert.throws(() => proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Supersede obsolete L1 under v2', supersedesDecisionId: propL1.decision.decisionId, kind: 'departure',
    }), HistoryConflictError);

    // 3. New replacement under v2 targeting D2 succeeds and leaves session B on v1 untouched
    const d2v2 = viewA.cardViews[0].effectiveDecisions[0];
    const propV2 = proposeDecision(repo, {
      home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
      sessionId: sessA.sessionId, statement: 'Merge duplicate IDs under v2', supersedesDecisionId: d2v2.decisionId, kind: 'departure',
    });
    resolveDecision(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42, decisionId: propV2.decision.decisionId,
      sessionId: sessA.sessionId, status: 'approved', reason: 'Approved under v2',
    });
    assert.deepEqual(
      readSessionView(repo, { home, sessionId: sessA.sessionId })!.cardViews[0].effectiveDecisions.map((d) => d.statement),
      ['Merge duplicate IDs under v2'],
    );
    assert.deepEqual(
      readSessionView(repo, { home, sessionId: sessB.sessionId })!.cardViews[0].effectiveDecisions.map((d) => d.statement),
      ['Keep saved route on duplicate ID'],
    );
  });
});
