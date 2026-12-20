// Product decision graph (before/after views), local export/restore, and evaluation benchmark (Milestone 4).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureBoardPlanSave } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart } from '../../payload/workflow/tools/lib/history-session.mjs';
import { openHistoryStore } from '../../payload/workflow/tools/lib/history-store.mjs';
import { buildDecisionGraph, renderDecisionGraph } from '../../payload/workflow/tools/lib/history-graph.mjs';
import { exportHistoryBundle, restoreHistoryBundle, HistoryTransferError } from '../../payload/workflow/tools/lib/history-transfer.mjs';
import { runHistoryBenchmark } from '../../payload/workflow/tools/lib/history-benchmark.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepo(t: { after: (fn: () => void) => void }, name = 'app') {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), `cairvio-m4-${name}-`)));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, name);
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

describe('Milestone 4: product decision graph, local export/restore, and benchmark', () => {
  it('builds a deterministic before/after product decision graph and round-trips through checksummed export/restore', (t) => {
    const a = makeRepo(t, 'source');
    const b = makeRepo(t, 'dest');

    captureBoardPlanSave(a.repo, {
      home: a.home,
      boardRepo: 'someone/app',
      cardNumber: 41,
      text: 'Plan 41\n\n## Decisions\n- Store data in SQLite WAL — fast local reads',
      touches: ['src/store.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-41',
    });
    const wt = join(a.temp, 'source-s1');
    git(a.repo, 'worktree', 'add', '-q', '-b', 's1', wt, 'main');
    const s1 = captureSessionStart(a.repo, { home: a.home, mainDir: a.repo, worktreeDir: wt, topic: 's1', cards: [41], origin: 'session:make' });
    assert.ok(s1);

    const w = openHistoryStore(a.repo, { home: a.home, readonly: false });
    try {
      const d1 = w.listDecisions({ boardRepo: 'someone/app', cardNumber: 41 })[0];
      const d2 = w.recordDecision({
        origin: 'board:--decision',
        boardRepo: 'someone/app',
        cardNumber: 42,
        statement: 'Use WAL checkpoints on backup',
        status: 'approved',
        authority: 'workflow_recorded',
        reason: 'Consistent backup snapshots',
      });
      w.linkDecisions({
        origin: 'board:--decision',
        fromDecisionId: d2.decisionId,
        toDecisionId: d1.decisionId,
        relation: 'assumes',
      });
      w.recordDecision({
        origin: 'board:--decision',
        boardRepo: 'someone/app',
        cardNumber: 41,
        statement: 'Use append-only JSONL files instead of SQLite WAL',
        status: 'approved',
        authority: 'workflow_recorded',
        reason: 'Simpler human inspection',
        supersedesDecisionId: d1.decisionId,
      });
    } finally {
      w.close();
    }

    const graph1 = buildDecisionGraph(a.repo, { home: a.home });
    const graph2 = buildDecisionGraph(a.repo, { home: a.home });
    assert.deepEqual(graph1, graph2, 'decision graph JSON must be deterministic');
    assert.equal(graph1.found, true);
    assert.equal(graph1.nodes.length, 3);
    assert.equal(graph1.beforeAfter.length, 1);
    assert.match(graph1.beforeAfter[0].before.statement, /SQLite WAL/);
    assert.match(graph1.beforeAfter[0].after.statement, /append-only JSONL/);
    assert.equal(graph1.beforeAfter[0].affectedAssumptions.length, 1);

    const text = renderDecisionGraph(graph1, { details: true });
    assert.match(text, /Product decision graph/);
    assert.match(text, /Before:/);
    assert.match(text, /After:/);
    for (const line of text.split('\n')) {
      assert.ok(line.length <= 100, `line exceeds 100 chars: ${line}`);
    }

    // Export from repo A and restore into clean repo B.
    const bundlePath = join(a.temp, 'history-backup.json');
    const exp = exportHistoryBundle(a.repo, { home: a.home, outFile: bundlePath });
    assert.equal(exp.counts.decisions, 3);
    assert.equal(exp.counts.decisionLinks, 1);

    const rest = restoreHistoryBundle(b.repo, { home: b.home, inFile: bundlePath });
    assert.equal(rest.restored, true);
    assert.equal(rest.counts.decisions, 3);

    // Restoring again without --force must refuse to overwrite existing non-empty DB.
    assert.throws(() => restoreHistoryBundle(b.repo, { home: b.home, inFile: bundlePath }), HistoryTransferError);

    // Restored graph and full card history (revisions, approvals, sessions) in repo B match repo A identically.
    const restoredGraph = buildDecisionGraph(b.repo, { home: b.home });
    assert.deepEqual(restoredGraph, graph1);
    const storeA = openHistoryStore(a.repo, { home: a.home, readonly: true });
    const storeB = openHistoryStore(b.repo, { home: b.home, readonly: true });
    try {
      assert.deepEqual(storeB.getCardHistory('someone/app', 41), storeA.getCardHistory('someone/app', 41));
    } finally {
      storeA.close();
      storeB.close();
    }

    // Tampered bundle checksum must be rejected.
    const tamperedPath = join(a.temp, 'tampered.json');
    const rawBundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    rawBundle.data.decisions[0].statement = 'Tampered decision';
    writeFileSync(tamperedPath, JSON.stringify(rawBundle));
    assert.throws(() => restoreHistoryBundle(b.repo, { home: b.home, inFile: tamperedPath, force: true }), HistoryTransferError);
  });

  it('benchmarks unseen ground-truth scenarios and benign refactors with zero missed decisions and zero false alarms', () => {
    const bench = runHistoryBenchmark();
    assert.ok(bench.totalScenarios >= 4);
    assert.equal(bench.missedDecisions, 0, `missed decisions: ${JSON.stringify(bench.scenarios)}`);
    assert.equal(bench.falseAlarms, 0, `false alarms: ${JSON.stringify(bench.scenarios)}`);
    assert.equal(bench.benignRefactorFalseAlarms, 0);
    assert.ok(bench.reviewLatencyMs >= 0);
  });
});
