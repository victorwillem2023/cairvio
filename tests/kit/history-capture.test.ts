// Board plan save capture, partial-failure deduplication, local amendments, and imported plan provenance (Milestone 1B part 1).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { savePlan, BoardError } from '../../payload/workflow/tools/lib/board.mjs';
import type { Board, GhResult } from '../../payload/workflow/tools/lib/board.mjs';
import { openHistoryStore } from '../../payload/workflow/tools/lib/history-store.mjs';
import {
  captureBoardPlanSave,
  findPendingPartialSave,
  recordLocalAmendment,
  captureImportedBoardPlan,
} from '../../payload/workflow/tools/lib/history-capture.mjs';
import { HistorySecretError } from '../../payload/workflow/tools/lib/history-plan.mjs';

const BOARD: Board = {
  owner: 'someone',
  repo: 'someone/app',
  project: 1,
  field: 'Status',
  columns: ['Backlog', 'Ready', 'In progress', 'Waiting for your check', 'Done'],
};

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeTempRepo(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-cap-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'repo');
  mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'README.md'), '# fixture\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  const head = git(repo, 'rev-parse', 'HEAD');
  return { temp, home, repo, head };
}

describe('board savePlan partial failure & comment ID capture', () => {
  it('returns commentUrl/commentId and attaches partialSave when touchCard fails, allowing retry without duplicate comment', (t) => {
    const { home, repo } = makeTempRepo(t);
    let commentCalls = 0;
    let failEdit = true;
    const run = (args: string[]): GhResult => {
      const cmd = args.slice(0, 2).join(' ');
      if (cmd === 'issue comment') {
        commentCalls++;
        return { status: 0, stdout: `https://github.com/someone/app/issues/42#issuecomment-${500 + commentCalls}\n`, stderr: '' };
      }
      if (cmd === 'issue view') {
        return { status: 0, stdout: JSON.stringify({ number: 42, title: 'T', body: 'Body', state: 'OPEN', url: 'https://github.com/someone/app/issues/42', labels: [], projectItems: [] }), stderr: '' };
      }
      if (cmd === 'issue edit') {
        if (failEdit) return { status: 1, stdout: '', stderr: 'HTTP 500 internal error' };
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };

    // First attempt: comment posts, touches update fails.
    let partial: any = null;
    assert.throws(() => {
      savePlan(BOARD, run, 42, { text: 'Original plan v1', touches: ['src/server.ts'], approvedOn: '2026-12-20' });
    }, (err: unknown) => {
      assert.ok(err instanceof BoardError);
      partial = (err as any).partialSave;
      return true;
    });
    assert.equal(commentCalls, 1);
    assert.equal(partial?.commentId, 'issuecomment-501');

    // Record partial save locally.
    captureBoardPlanSave(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Original plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-20',
      commentId: partial.commentId,
      commentUrl: partial.commentUrl,
      partialTouchesError: 'HTTP 500 internal error',
    });

    // Retry finds the pending partial save and skips re-posting the GitHub comment.
    const pending = findPendingPartialSave(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Original plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-20',
    });
    assert.equal(pending?.commentId, 'issuecomment-501');

    failEdit = false;
    const retried = savePlan(BOARD, run, 42, {
      text: 'Original plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-20',
      skipComment: true,
      existingCommentId: pending?.commentId ?? null,
      existingCommentUrl: pending?.commentUrl ?? null,
    });
    assert.equal(commentCalls, 1, 'retry must not post a duplicate GitHub comment');
    assert.deepEqual(retried.touches, ['src/server.ts']);

    captureBoardPlanSave(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Original plan v1',
      touches: retried.touches,
      approvedOn: retried.approvedOn,
      commentId: retried.commentId,
      commentUrl: retried.commentUrl,
    });

    // Once resolved, the partial save is no longer pending for subsequent deliberate saves.
    assert.equal(findPendingPartialSave(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Original plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-20',
    }), null);

    const store = openHistoryStore(repo, { home, readonly: true });
    try {
      const h = store.getCardHistory(BOARD.repo, 42);
      assert.equal(h.revisions.length, 1, 'deduplicated on upstream commentId');
      assert.equal(h.approvals.length, 1);
      assert.equal(h.approvals[0].authority, 'workflow_recorded');
    } finally {
      store.close();
    }
  });
});

describe('history-capture: reapproval, local amendments, imported plans, and secrets', () => {
  it('records deliberate reapproval of identical text as a separate event and keeps local amendments private and unapproved', (t) => {
    const { home, repo, head } = makeTempRepo(t);
    const first = captureBoardPlanSave(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-10',
    });
    // Deliberate second approval (new commentId) of identical text -> separate approval event.
    const second = captureBoardPlanSave(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Plan v1',
      touches: ['src/server.ts'],
      approvedOn: '2026-12-21',
      commentId: 'issuecomment-11',
    });
    assert.ok(second.approval && first.approval);
    assert.notEqual(second.approval.approvalId, first.approval.approvalId);

    // Bind a session and record a private local amendment.
    const w = openHistoryStore(repo, { home, readonly: false });
    try {
      w.bindSession({
        origin: 'session:make',
        sessionId: 'sess-42',
        topic: 'device-planning',
        startCommit: head,
        cards: [{ boardRepo: BOARD.repo, cardNumber: 42, pinnedRevisionId: first.revision.revisionId }],
      });
    } finally {
      w.close();
    }

    const amended = recordLocalAmendment(repo, {
      home,
      sessionId: 'sess-42',
      boardRepo: BOARD.repo,
      cardNumber: 42,
      text: 'Plan v1\n+ Replace stored data when ID is reused',
      paths: ['src/server.ts', 'src/store.ts'],
      parentRevisionId: first.revision.revisionId,
    });
    assert.equal(amended.kind, 'local_amendment');
    assert.equal(amended.provenance, 'local_amendment');

    const r = openHistoryStore(repo, { home, readonly: true });
    try {
      const h = r.getCardHistory(BOARD.repo, 42);
      const amendmentApprovals = h.approvals.filter((a) => a.revisionId === amended.revisionId);
      assert.equal(amendmentApprovals.length, 0, 'local amendment must never self-approve');
    } finally {
      r.close();
    }
  });

  it('marks imported board plans with imported provenance and rejects secrets without echoing them', (t) => {
    const { home, repo, head } = makeTempRepo(t);
    const imported = captureImportedBoardPlan(repo, {
      home,
      boardRepo: BOARD.repo,
      cardNumber: 99,
      plan: { body: '<!-- kit:plan -->\n**Approved plan** (2026-12-19)\nExisting board plan', approvedOn: '2026-12-19', createdAt: '2026-12-19T10:00:00Z', commentId: 'issuecomment-99' },
      touches: ['src/a.ts'],
    });
    assert.ok(imported);
    assert.equal(imported.revision.kind, 'imported_plan');
    assert.equal(imported.revision.provenance, 'imported_from_board');
    assert.equal(imported.approval?.authority, 'imported_board_marker');

    const w = openHistoryStore(repo, { home, readonly: false });
    try {
      w.bindSession({
        origin: 'session:make',
        sessionId: 'sess-99',
        topic: 'card-99',
        startCommit: head,
        cards: [{ boardRepo: BOARD.repo, cardNumber: 99, pinnedRevisionId: imported.revision.revisionId }],
      });
    } finally {
      w.close();
    }

    const secret = 'ghp_' + 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2';
    assert.throws(() => recordLocalAmendment(repo, {
      home,
      sessionId: 'sess-99',
      boardRepo: BOARD.repo,
      cardNumber: 99,
      text: `Use token ${secret}`,
      paths: ['src/a.ts'],
    }), (err: unknown) => {
      assert.ok(err instanceof HistorySecretError);
      assert.equal(err.message.includes(secret), false);
      return true;
    });
  });
});
