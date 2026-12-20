// Deterministic evaluation benchmark against unseen synthetic scenarios and benign refactors (Milestone 4).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureBoardPlanSave, recordLocalAmendment } from './history-capture.mjs';
import { buildSessionReport } from './history-diff.mjs';
import { archivePreCleanup, recordSessionDelivery } from './history-finish.mjs';
import { captureSessionStart } from './history-session.mjs';
import { openHistoryStore } from './history-store.mjs';

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function createBenchRepo(root, name) {
  const repo = join(root, name);
  const home = join(root, `${name}-home`);
  mkdirSync(join(repo, 'workflow', 'config'), { recursive: true });
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'workflow', 'config', 'board.json'), JSON.stringify({
    board: { owner: 'bench', repo: 'bench/app', project: 1, columns: ['Backlog', 'In progress', 'Done'] },
  }));
  writeFileSync(join(repo, 'src', 'a.ts'), 'export const a = 1;\n');
  writeFileSync(join(repo, 'src', 'b.ts'), 'export const b = 1;\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Bench');
  git(repo, 'config', 'user.email', 'bench@example.com');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { repo, home };
}

/**
 * Runs deterministic ground-truth scenarios (unapproved rule change, cross-session stale assumption,
 * unmerged vs squash-merged PR, and a benign refactor) and measures missed decisions, false alarms, and latency.
 */
export function runHistoryBenchmark() {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-bench-')));
  const scenarios = [];
  let missedDecisions = 0;
  let falseAlarms = 0;
  let benignRefactorFalseAlarms = 0;
  let totalReviewMs = 0;

  try {
    // Scenario 1: Unapproved mid-build rule amendment + scope addition (must flag pending amendment & decision).
    {
      const { repo, home } = createBenchRepo(temp, 's1-unapproved');
      const v1 = captureBoardPlanSave(repo, {
        home, boardRepo: 'bench/app', cardNumber: 1, text: 'Plan v1\n\n## Decisions\n- Keep immutable rows — audit trail',
        touches: ['src/a.ts'], approvedOn: '2026-12-20', commentId: 'issuecomment-1',
      });
      const wt = join(temp, 's1-wt');
      git(repo, 'worktree', 'add', '-q', '-b', 's1', wt, 'main');
      const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 's1', cards: [1], origin: 'bench' });
      recordLocalAmendment(repo, {
        home, sessionId: sess.sessionId, boardRepo: 'bench/app', cardNumber: 1,
        text: 'Plan v1\n\n## Decisions\n- Overwrite rows in place — faster writes',
        paths: ['src/a.ts', 'src/b.ts'], parentRevisionId: v1.revision.revisionId,
      });
      writeFileSync(join(wt, 'src', 'b.ts'), 'export const b = 2;\n');
      const t0 = performance.now();
      const rep = buildSessionReport(repo, { home, sessionId: sess.sessionId });
      const ms = performance.now() - t0;
      totalReviewMs += ms;
      const caught = rep.pendingAmendments.length === 1 && rep.decisions.some((d) => d.authority === 'agent_suggestion' && d.status === 'proposed');
      if (!caught) missedDecisions++;
      scenarios.push({ name: 'unapproved_rule_amendment', passed: caught, reviewMs: Number(ms.toFixed(2)) });
    }

    // Scenario 2: Cross-session stale assumption after supersession (must flag stale assumption).
    {
      const { repo, home } = createBenchRepo(temp, 's2-stale');
      captureBoardPlanSave(repo, {
        home, boardRepo: 'bench/app', cardNumber: 2, text: 'Plan 2\n\n## Decisions\n- Use SQLite WAL — local reads',
        touches: ['src/a.ts'], approvedOn: '2026-12-20', commentId: 'issuecomment-2',
      });
      captureBoardPlanSave(repo, {
        home, boardRepo: 'bench/app', cardNumber: 3, text: 'Plan 3\n\n## Decisions\n- Checkpoint WAL on exit — clean shutdown',
        touches: ['src/b.ts'], approvedOn: '2026-12-20', commentId: 'issuecomment-3',
      });
      const wt = join(temp, 's2-wt');
      git(repo, 'worktree', 'add', '-q', '-b', 's2', wt, 'main');
      const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 's2', cards: [3], origin: 'bench' });
      const w = openHistoryStore(repo, { home, readonly: false });
      try {
        const d2 = w.listDecisions({ boardRepo: 'bench/app', cardNumber: 2 })[0];
        const d3 = w.listDecisions({ boardRepo: 'bench/app', cardNumber: 3 })[0];
        w.linkDecisions({ origin: 'bench', fromDecisionId: d3.decisionId, toDecisionId: d2.decisionId, relation: 'assumes' });
        w.recordDecision({
          origin: 'bench', boardRepo: 'bench/app', cardNumber: 2,
          statement: 'Switch to JSONL log', status: 'approved', authority: 'workflow_recorded', supersedesDecisionId: d2.decisionId,
        });
      } finally { w.close(); }
      const t0 = performance.now();
      const rep = buildSessionReport(repo, { home, sessionId: sess.sessionId });
      const ms = performance.now() - t0;
      totalReviewMs += ms;
      const caught = rep.staleAssumptions.length === 1;
      if (!caught) missedDecisions++;
      scenarios.push({ name: 'cross_session_stale_assumption', passed: caught, reviewMs: Number(ms.toFixed(2)) });
    }

    // Scenario 3: Benign refactor matching approved plan with squash landing (must detect change with ZERO false alarms).
    {
      const { repo, home } = createBenchRepo(temp, 's3-benign');
      captureBoardPlanSave(repo, {
        home, boardRepo: 'bench/app', cardNumber: 4, text: 'Refactor helper\n\n## Decisions\n- Extract pure helper — cleaner structure',
        touches: ['src/a.ts'], approvedOn: '2026-12-20', commentId: 'issuecomment-4',
      });
      const wt = join(temp, 's3-wt');
      git(repo, 'worktree', 'add', '-q', '-b', 's3', wt, 'main');
      const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 's3', cards: [4], origin: 'bench' });
      writeFileSync(join(wt, 'src', 'a.ts'), 'export const helper = () => 1;\nexport const a = helper();\n');
      git(wt, 'add', '-A');
      git(wt, 'commit', '-qm', 'Refactor: extract helper');
      const candidateHead = git(wt, 'rev-parse', 'HEAD');
      archivePreCleanup(repo, { home, mainDir: repo, worktreeDir: wt, topic: 's3', candidateCommit: candidateHead, origin: 'bench' });
      // Simulate a distinct squash-merge commit on main.
      writeFileSync(join(repo, 'src', 'a.ts'), 'export const helper = () => 1;\nexport const a = helper();\n');
      git(repo, 'add', '-A');
      git(repo, 'commit', '-qm', 'Refactor: extract helper (#4)');
      const squashLanded = git(repo, 'rev-parse', 'HEAD');
      recordSessionDelivery(repo, { home, mainDir: repo, topic: 's3', status: 'landed', candidateCommit: candidateHead, landedCommit: squashLanded, verifyMainAdvanced: true, origin: 'bench' });
      git(repo, 'worktree', 'remove', '--force', wt);
      const t0 = performance.now();
      const rep = buildSessionReport(repo, { home, sessionId: sess.sessionId });
      const ms = performance.now() - t0;
      totalReviewMs += ms;
      const scopeVerified = rep.scope.status === 'compared' && rep.scope.changedCount === 1;
      const squashVerified = rep.delivery.status === 'landed' && rep.delivery.candidateCommit === candidateHead && rep.delivery.landedCommit === squashLanded && candidateHead !== squashLanded;
      const hasAlarm = rep.pendingAmendments.length > 0 || rep.scope.outsideOriginal.length > 0 || rep.scope.untouchedPlanned.length > 0 || rep.staleAssumptions.length > 0;
      if (hasAlarm || !scopeVerified || !squashVerified) {
        falseAlarms++;
        benignRefactorFalseAlarms++;
      }
      scenarios.push({ name: 'benign_refactor_no_false_alarm', passed: !hasAlarm && scopeVerified && squashVerified, reviewMs: Number(ms.toFixed(2)) });
    }

    // Scenario 4: Unmerged PR must stay pr_opened, never landed.
    {
      const { repo, home } = createBenchRepo(temp, 's4-unmerged-pr');
      captureBoardPlanSave(repo, {
        home, boardRepo: 'bench/app', cardNumber: 5, text: 'Open PR only',
        touches: ['src/a.ts'], approvedOn: '2026-12-20', commentId: 'issuecomment-5',
      });
      const wt = join(temp, 's4-wt');
      git(repo, 'worktree', 'add', '-q', '-b', 's4', wt, 'main');
      const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 's4', cards: [5], origin: 'bench' });
      writeFileSync(join(wt, 'src', 'a.ts'), 'export const a = 5;\n');
      git(wt, 'add', '-A');
      git(wt, 'commit', '-qm', 'Feat: a = 5');
      const head = git(wt, 'rev-parse', 'HEAD');
      recordSessionDelivery(repo, { home, mainDir: repo, topic: 's4', status: 'pr_opened', candidateCommit: head, prUrl: 'https://github.com/bench/app/pull/5', origin: 'bench' });
      const t0 = performance.now();
      const rep = buildSessionReport(repo, { home, sessionId: sess.sessionId });
      const ms = performance.now() - t0;
      totalReviewMs += ms;
      const ok = rep.delivery.status === 'pr_opened' && rep.delivery.landedCommit === null;
      if (!ok) falseAlarms++;
      scenarios.push({ name: 'unmerged_pr_not_landed', passed: ok, reviewMs: Number(ms.toFixed(2)) });
    }
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  return {
    totalScenarios: scenarios.length,
    missedDecisions,
    falseAlarms,
    benignRefactorFalseAlarms,
    reviewLatencyMs: Number(totalReviewMs.toFixed(2)),
    scenarios,
  };
}
