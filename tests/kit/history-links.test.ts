// Cross-session decision links, stale assumption reporting, and advisory shared-file overlap pointers (Milestone 3).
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
} from '../../payload/workflow/tools/lib/history-store.mjs';
import { captureBoardPlanSave } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart } from '../../payload/workflow/tools/lib/history-session.mjs';
import { buildSessionReport } from '../../payload/workflow/tools/lib/history-diff.mjs';
import { renderHistoryReport } from '../../payload/workflow/tools/lib/history-render.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepo(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-m3-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'workflow', 'config'), { recursive: true });
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'workflow', 'config', 'board.json'), JSON.stringify({
    board: { owner: 'someone', repo: 'someone/app', project: 1, columns: ['Backlog', 'In progress', 'Done'] },
  }));
  writeFileSync(join(repo, 'src', 'store.ts'), 'export const s = 1;\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, home, repo };
}

describe('Milestone 3: cross-session decision links, stale assumptions, and advisory shared-file pointers', () => {
  it('flags explicitly linked stale assumptions when a referenced decision is superseded or rejected, and reports shared-file overlaps as advisory only', (t) => {
    const { temp, home, repo } = makeRepo(t);
    assert.equal(HISTORY_SCHEMA_VERSION, 3);

    // Card 41 (Session 1): approves decision D1 on src/store.ts.
    captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 41,
      text: 'Card 41 plan\n\n## Decisions\n- Store records in SQLite WAL mode — fast concurrent reads',
      touches: ['src/store.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-41',
    });
    const wt1 = join(temp, 'app-s1');
    git(repo, 'worktree', 'add', '-q', '-b', 's1', wt1, 'main');
    const s1 = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt1, topic: 's1', cards: [41], origin: 'session:make' });
    assert.ok(s1);

    // Card 42 (Session 2): approves decision D2 that explicitly assumes D1, also touching src/store.ts.
    captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Card 42 plan\n\n## Decisions\n- Batch writes in single SQLite transaction — avoids lock contention',
      touches: ['src/store.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-42',
    });
    const wt2 = join(temp, 'app-s2');
    git(repo, 'worktree', 'add', '-q', '-b', 's2', wt2, 'main');
    const s2 = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt2, topic: 's2', cards: [42], origin: 'session:make' });
    assert.ok(s2);

    const w = openHistoryStore(repo, { home, readonly: false });
    try {
      const d1 = w.listDecisions({ boardRepo: 'someone/app', cardNumber: 41 })[0];
      const d2 = w.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
      assert.ok(d1 && d2);

      // Self-link must be rejected.
      assert.throws(() => w.linkDecisions({
        origin: 'board:--decision',
        fromDecisionId: d2.decisionId,
        toDecisionId: d2.decisionId,
        relation: 'assumes',
      }), HistoryConflictError);

      w.linkDecisions({
        eventId: 'ev-link-1',
        origin: 'board:--decision',
        fromDecisionId: d2.decisionId,
        toDecisionId: d1.decisionId,
        relation: 'assumes',
        reason: 'Batching relies on WAL mode',
      });

      // Later, D1 is superseded by D1b -> D2's assumption becomes stale!
      w.recordDecision({
        origin: 'board:--decision',
        boardRepo: 'someone/app',
        cardNumber: 41,
        statement: 'Use append-only journal files instead of SQLite WAL',
        status: 'approved',
        authority: 'workflow_recorded',
        reason: 'Simpler backup',
        supersedesDecisionId: d1.decisionId,
      });
      // Also test a rejected target assumption.
      const d3 = w.recordDecision({
        origin: 'agent:plan',
        boardRepo: 'someone/app',
        cardNumber: 41,
        statement: 'Cache rows in memory only',
        status: 'proposed',
        authority: 'agent_suggestion',
      });
      w.linkDecisions({
        origin: 'board:--decision',
        fromDecisionId: d2.decisionId,
        toDecisionId: d3.decisionId,
        relation: 'depends_on',
      });
      w.transitionDecision({
        origin: 'board:--decision',
        decisionId: d3.decisionId,
        status: 'rejected',
        authority: 'workflow_recorded',
        reason: 'Must survive restarts',
      });
    } finally {
      w.close();
    }

    const report = buildSessionReport(repo, { home, sessionId: s2.sessionId });
    assert.equal(report.found, true);
    assert.equal(report.staleAssumptions?.length, 2);
    const supStale = report.staleAssumptions?.find((s) => s.targetStatus === 'superseded');
    const rejStale = report.staleAssumptions?.find((s) => s.targetStatus === 'rejected');
    assert.ok(supStale && rejStale);
    assert.match(supStale.supersededByStatement ?? '', /append-only journal/);

    // Concurrent session s1 shares src/store.ts -> reported as advisory pointer only, never contradiction.
    assert.equal(report.concurrentOverlaps?.length, 1);
    assert.equal(report.concurrentOverlaps?.[0].advisory, true);
    assert.equal(report.concurrentOverlaps?.[0].sessionId, s1.sessionId);
    assert.deepEqual(report.concurrentOverlaps?.[0].sharedPaths, ['src/store.ts']);

    const text = renderHistoryReport(report, { details: true });
    assert.match(text, /Stale assumption/i);
    assert.match(text, /Concurrent overlap \(advisory/i);
    assert.match(text, /src\/store\.ts/);
    for (const line of text.split('\n')) {
      assert.ok(line.length <= 100, `line exceeds 100 chars: ${line}`);
    }
  });

  it('reads v2 databases read-only without mutating user_version and upgrades v2->v3 on writable open', (t) => {
    const { home, repo } = makeRepo(t);
    const init = openHistoryStore(repo, { home, readonly: false });
    const dbPath = init.dbPath!;
    init.close();

    const raw = new DatabaseSync(dbPath);
    raw.exec('DROP TABLE decision_links; PRAGMA user_version = 2;');
    raw.close();

    const ro = openHistoryStore(repo, { home, readonly: true });
    try {
      assert.deepEqual(ro.listDecisionLinks(), []);
    } finally {
      ro.close();
    }
    const vCheck = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(Number((vCheck.prepare('PRAGMA user_version').get() as any).user_version), 2);
    vCheck.close();

    const rw = openHistoryStore(repo, { home, readonly: false });
    try {
      assert.deepEqual(rw.listDecisionLinks(), []);
    } finally {
      rw.close();
    }
    const vCheck3 = new DatabaseSync(dbPath, { readOnly: true });
    assert.equal(Number((vCheck3.prepare('PRAGMA user_version').get() as any).user_version), 3);
    const hasTable = vCheck3.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='decision_links'").get();
    assert.ok(hasTable, 'v2->v3 migration must create decision_links table');
    vCheck3.close();
  });
});
