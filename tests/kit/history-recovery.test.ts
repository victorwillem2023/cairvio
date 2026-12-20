// Finish, PR open/squash-merge, partial, drop, and idempotent interruption recovery (Milestone 1D).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { captureBoardPlanSave } from '../../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart } from '../../payload/workflow/tools/lib/history-session.mjs';
import { buildSessionReport } from '../../payload/workflow/tools/lib/history-diff.mjs';
import { openHistoryStore } from '../../payload/workflow/tools/lib/history-store.mjs';
import {
  archivePreCleanup,
  recordSessionDelivery,
  reconcileLandedSession,
  HistoryArchiveError,
} from '../../payload/workflow/tools/lib/history-finish.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeRepo(t: { after: (fn: () => void) => void }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-fin-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'workflow', 'config'), { recursive: true });
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'workflow', 'config', 'board.json'), JSON.stringify({
    board: { owner: 'someone', repo: 'someone/app', project: 1, columns: ['Backlog', 'In progress', 'Done'] },
  }));
  writeFileSync(join(repo, 'src', 'a.ts'), 'export const a = 1;\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, home, repo };
}

describe('history-finish: direct finish, PR squash merge, drop, legacy bypass, and crash recovery', () => {
  it('refuses to record landing before main advances, records PR opened separately from squash merge, and survives cleanup', (t) => {
    const { temp, home, repo } = makeRepo(t);
    captureBoardPlanSave(repo, {
      home,
      boardRepo: 'someone/app',
      cardNumber: 42,
      text: 'Ship feature A',
      touches: ['src/a.ts'],
      approvedOn: '2026-12-20',
      commentId: 'issuecomment-42',
    });

    const wt = join(temp, 'app-feat-a');
    git(repo, 'worktree', 'add', '-q', '-b', 'feat-a', wt, 'main');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'feat-a', cards: [42], origin: 'session:make' });
    assert.ok(sess);

    writeFileSync(join(wt, 'src', 'a.ts'), 'export const a = 2;\n');
    git(wt, 'add', '-A');
    git(wt, 'commit', '-qm', 'Feat: update a');
    const candidateHead = git(wt, 'rev-parse', 'HEAD');

    // Opening a PR records pr_opened, never landed.
    const prEv = recordSessionDelivery(repo, {
      home,
      mainDir: repo,
      topic: 'feat-a',
      status: 'pr_opened',
      candidateCommit: candidateHead,
      prUrl: 'https://github.com/someone/app/pull/7',
      origin: 'session:pr',
    });
    assert.equal(prEv?.status, 'pr_opened');

    // Trying to record landed before main actually contains the commit must fail.
    assert.throws(() => recordSessionDelivery(repo, {
      home,
      mainDir: repo,
      topic: 'feat-a',
      status: 'landed',
      candidateCommit: candidateHead,
      landedCommit: candidateHead,
      verifyMainAdvanced: true,
      origin: 'session:merge',
    }), HistoryArchiveError);

    // Simulate a squash merge on main (distinct commit OID from reviewed candidateHead).
    writeFileSync(join(repo, 'src', 'a.ts'), 'export const a = 2;\n');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'Feat: update a (#7)');
    const squashOid = git(repo, 'rev-parse', 'HEAD');
    assert.notEqual(squashOid, candidateHead);

    const arch = archivePreCleanup(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'feat-a', candidateCommit: candidateHead, origin: 'session:merge' });
    assert.equal(arch.archived, true);

    const landedEv = recordSessionDelivery(repo, {
      home,
      mainDir: repo,
      topic: 'feat-a',
      status: 'landed',
      candidateCommit: candidateHead,
      landedCommit: squashOid,
      prUrl: 'https://github.com/someone/app/pull/7',
      verifyMainAdvanced: true,
      origin: 'session:merge',
    });
    assert.equal(landedEv?.status, 'landed');

    // Remove worktree and branch; offline history must keep distinct candidateHead and squashOid.
    git(repo, 'worktree', 'remove', '--force', wt);
    git(repo, 'branch', '-D', 'feat-a');

    const report = buildSessionReport(repo, { home, sessionId: sess.sessionId });
    assert.equal(report.found, true);
    assert.equal(report.delivery?.status, 'landed');
    assert.equal(report.delivery?.candidateCommit, candidateHead);
    assert.equal(report.delivery?.landedCommit, squashOid);
    assert.equal(report.delivery?.prUrl, 'https://github.com/someone/app/pull/7');
  });

  it('reconciles idempotently after interruption, records abandoned spikes, preserves working copy on DB failure, and skips legacy sessions', (t) => {
    const { temp, home, repo } = makeRepo(t);

    // Legacy session with no kitSessionId -> never blocked.
    const wtLegacy = join(temp, 'app-legacy');
    git(repo, 'worktree', 'add', '-q', '-b', 'legacy', wtLegacy, 'main');
    const legacyArch = archivePreCleanup(repo, { home, mainDir: repo, worktreeDir: wtLegacy, topic: 'legacy', origin: 'session:finish' });
    assert.deepEqual(legacyArch, { tracked: false, archived: false, sessionId: null });

    // Tracked session interrupted after main advanced -> reconcileLandedSession is idempotent.
    const wt2 = join(temp, 'app-recover');
    git(repo, 'worktree', 'add', '-q', '-b', 'recover', wt2, 'main');
    const sess2 = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt2, topic: 'recover', cards: [], origin: 'session:make' });
    assert.ok(sess2);
    writeFileSync(join(wt2, 'src', 'a.ts'), 'export const a = 3;\n');
    git(wt2, 'add', '-A');
    git(wt2, 'commit', '-qm', 'Feat: a = 3');
    const c2 = git(wt2, 'rev-parse', 'HEAD');
    git(repo, 'merge', '--ff-only', 'recover');

    const r1 = reconcileLandedSession(repo, { home, mainDir: repo, worktreeDir: wt2, topic: 'recover', candidateCommit: c2, landedCommit: c2, origin: 'session:finish' });
    const r2 = reconcileLandedSession(repo, { home, mainDir: repo, worktreeDir: wt2, topic: 'recover', candidateCommit: c2, landedCommit: c2, origin: 'session:finish' });
    assert.ok(r1.delivery?.deliveryId, 'reconcile must record a delivery');
    assert.equal(r1.delivery.deliveryId, r2.delivery?.deliveryId);

    // Dropped spike records abandoned (never landed).
    const wt3 = join(temp, 'app-spike-x');
    git(repo, 'worktree', 'add', '-q', '-b', 'spike-x', wt3, 'main');
    const sess3 = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt3, topic: 'spike-x', cards: [], origin: 'session:make' });
    assert.ok(sess3);
    const dropEv = recordSessionDelivery(repo, { home, mainDir: repo, topic: 'spike-x', status: 'abandoned', note: 'spike dropped', origin: 'session:drop' });
    assert.equal(dropEv?.status, 'abandoned');

    // Corrupt DB on a tracked session -> archivePreCleanup throws HistoryArchiveError so caller keeps worktree.
    const store = openHistoryStore(repo, { home, readonly: true });
    const dbPath = store.dbPath!;
    store.close();
    writeFileSync(dbPath, 'corrupt-db');
    assert.throws(() => archivePreCleanup(repo, { home, mainDir: repo, worktreeDir: wt3, topic: 'spike-x', origin: 'session:drop' }), HistoryArchiveError);
  });
});
