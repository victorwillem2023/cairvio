// End-to-end acceptance tests for Milestone 1: cross-language parity (TypeScript vs Python) and clean packaged CLI execution.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { stageRelease } from '../scripts/pack-cairvio.mjs';
import { version } from '../src/project.mjs';
import { captureBoardPlanSave, recordLocalAmendment } from '../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart } from '../payload/workflow/tools/lib/history-session.mjs';
import { archivePreCleanup, recordSessionDelivery } from '../payload/workflow/tools/lib/history-finish.mjs';

function runScenario(t, { language, mainFile, extraFile, cliBin }) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), `cairvio-e2e-${language}-`)));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig') };
  delete env.CI;
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const cli = (cwd, ...args) => spawnSync(process.execPath, [cliBin, ...args], { cwd, env, windowsHide: true, encoding: 'utf8' });

  const repo = join(temp, 'project');
  mkdirSync(join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1,
    version,
    profile: 'solo',
    language,
    modules: [],
    repo: 'example/app',
    board: { project: 1, owner: 'example', repo: 'example/app' },
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  }, null, 2));
  writeFileSync(join(repo, mainFile), '# initial\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');

  // 1. Save approved plan v1.
  const v1 = captureBoardPlanSave(repo, {
    home,
    boardRepo: 'example/app',
    cardNumber: 42,
    text: 'Original plan v1',
    touches: [mainFile],
    approvedOn: '2026-12-20',
    commentId: 'issuecomment-42',
  });

  // 2. Start linked worktree session, record private local amendment, edit extraFile.
  const wt = join(temp, 'project-device');
  git(repo, 'worktree', 'add', '-q', '-b', 'device', wt, 'main');
  const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'device', cards: [42], origin: 'session:make' });
  assert.ok(sess);

  recordLocalAmendment(repo, {
    home,
    sessionId: sess.sessionId,
    boardRepo: 'example/app',
    cardNumber: 42,
    text: 'Original plan v1\nproposes replacing stored data when an ID is reused',
    paths: [mainFile, extraFile],
    parentRevisionId: v1.revision.revisionId,
  });

  writeFileSync(join(wt, extraFile), '# added\n');
  git(wt, 'add', '-A');
  git(wt, 'commit', '-qm', 'Feat: add store');
  const candidate = git(wt, 'rev-parse', 'HEAD');

  // 3. Archive, advance main, record delivery, and remove worktree (normal cleanup).
  archivePreCleanup(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'device', candidateCommit: candidate, origin: 'session:finish' });
  git(repo, 'merge', '--ff-only', 'device');
  const landed = git(repo, 'rev-parse', 'main');
  recordSessionDelivery(repo, {
    home,
    mainDir: repo,
    topic: 'device',
    status: 'landed',
    candidateCommit: candidate,
    landedCommit: landed,
    verifyMainAdvanced: true,
    origin: 'session:finish',
  });
  git(repo, 'worktree', 'remove', '--force', wt);
  git(repo, 'branch', '-D', 'device');

  // 4. Read history offline via the packaged CLI and verify determinism + zero repo artifacts.
  const r1 = cli(repo, 'history', '--card', '42', '--json');
  const r2 = cli(repo, 'history', '--card', '42', '--json');
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(r1.stdout, r2.stdout, 'repeated JSON reads must be deterministic');
  assert.equal(git(repo, 'status', '--porcelain'), '', 'no tracked or untracked project artifacts');

  const textRes = cli(repo, 'history', '--card', '42');
  assert.equal(textRes.status, 0, textRes.stderr);
  assert.match(textRes.stdout, /Card 42/);
  assert.match(textRes.stdout, /approval recorded by the workflow/);
  assert.match(textRes.stdout, /proposes replacing stored data when an ID is reused/);
  assert.match(textRes.stdout, /landed/i);

  const normPath = (p) => p.replace(/\.(?:ts|py)$/, '.ext');
  const json = JSON.parse(r1.stdout);
  const s = json.sessions[0];
  return {
    text: textRes.stdout,
    normalized: {
      found: json.found,
      cardNumber: json.cardNumber,
      sessionCount: json.sessions.length,
      originalApproved: s.originalPlan.approvals.map((a) => a.authority),
      pendingCount: s.pendingAmendments.length,
      pendingAddedText: s.pendingAmendments[0].textDelta.added,
      scopeStatus: s.scope.status,
      outsideOriginal: s.scope.outsideOriginal.map(normPath),
      coveredByAmendment: s.scope.coveredByAmendment.map(normPath),
      unexplained: s.scope.unexplained.map(normPath),
      untouchedPlanned: s.scope.untouchedPlanned.map(normPath),
      checksStatus: s.checks.status,
      deliveryStatus: s.delivery.status,
      landedMatchesMain: s.delivery.landedCommit === landed,
    },
  };
}

test('packaged Cairvio CLI produces identical normalized offline history across TypeScript and Python projects', (t) => {
  const stageTemp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-stage-e2e-')));
  t.after(() => rmSync(stageTemp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const { stageDir } = stageRelease({ stageDir: join(stageTemp, 'pkg') });
  const packagedBin = join(stageDir, 'bin', 'cairvio.mjs');
  assert.equal(existsSync(packagedBin), true);

  const ts = runScenario(t, { language: 'typescript', mainFile: 'src/server.ts', extraFile: 'src/store.ts', cliBin: packagedBin });
  const py = runScenario(t, { language: 'python', mainFile: 'src/server.py', extraFile: 'src/store.py', cliBin: packagedBin });

  assert.deepEqual(ts.normalized, py.normalized, 'TypeScript and Python projects must produce identical normalized history');
  assert.equal(ts.normalized.found, true);
  assert.deepEqual(ts.normalized.originalApproved, ['workflow_recorded']);
  assert.equal(ts.normalized.pendingCount, 1);
  assert.deepEqual(ts.normalized.pendingAddedText, ['proposes replacing stored data when an ID is reused']);
  assert.deepEqual(ts.normalized.outsideOriginal, ['src/store.ext']);
  assert.deepEqual(ts.normalized.coveredByAmendment, ['src/store.ext']);
  assert.deepEqual(ts.normalized.unexplained, []);
  assert.deepEqual(ts.normalized.untouchedPlanned, ['src/server.ext']);
  assert.equal(ts.normalized.checksStatus, 'none');
  assert.equal(ts.normalized.deliveryStatus, 'landed');
  assert.equal(ts.normalized.landedMatchesMain, true);
});
