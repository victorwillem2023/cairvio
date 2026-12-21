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

test('decision review end-to-end: multi-card isolation, freshness invalidation, resolution recheck, and TS/Python CLI parity', async (t) => {
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const { reviewContext } = await import('../payload/workflow/tools/lib/reviewcontext.mjs');
  const { checkDecisionReadiness, finalizeReviewPass, nextStep } = await import('../payload/workflow/tools/lib/reviewstate.mjs');
  const { proposeDecision, resolveDecision } = await import('../payload/workflow/tools/lib/history-decisions.mjs');
  const { openHistoryStore } = await import('../payload/workflow/tools/lib/history-store.mjs');
  const { readSessionView } = await import('../payload/workflow/tools/lib/history-session.mjs');

  const stageTemp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-dec-e2e-')));
  t.after(() => rmSync(stageTemp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const { stageDir } = stageRelease({ stageDir: join(stageTemp, 'pkg') });
  const packagedBin = join(stageDir, 'bin', 'cairvio.mjs');

  function runLangCheck(language, srcFile) {
    const temp = realpathSync.native(mkdtempSync(join(tmpdir(), `cairvio-dec-${language}-`)));
    t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
    const home = join(temp, 'home');
    const repo = join(temp, 'app');
    mkdirSync(join(repo, 'src'), { recursive: true });
    writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({
      schemaVersion: 1, version, profile: 'solo', language, modules: [], agents: ['claude'], repo: 'someone/app', board: { repo: 'someone/app', owner: 'someone', project: 1, columns: ['Backlog', 'Ready', 'In progress', 'Waiting for your check', 'Done'] },
    }));
    writeFileSync(join(repo, srcFile), 'x = 1\n');
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'config', 'user.name', 'Test');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'init');

    const env = { ...process.env, CAIRVIO_HOME: home };
    const cli = (...args) => spawnSync(process.execPath, [packagedBin, ...args], {
      cwd: repo, env, encoding: 'utf8', windowsHide: true,
    });

    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 42,
      text: `Refactor store.\n\n## Decisions\n- Keep the saved route when a duplicate ID arrives`,
      touches: [srcFile], approvedOn: '2026-12-21', commentId: 'c-42',
    });
    captureBoardPlanSave(repo, {
      home, boardRepo: 'someone/app', cardNumber: 43,
      text: `Logging cleanup.\n\n## Decisions\n- Log warnings to stderr`,
      touches: [srcFile], approvedOn: '2026-12-21', commentId: 'c-43',
    });

    git(repo, 'checkout', '-q', '-b', 'multi-card');
    git(repo, 'config', 'branch.multi-card.card', '42,43');
    const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'multi-card', cards: [42, 43] });

    // Private structured input file for proposal (no sensitive text in argv)
    const inputPath = join(temp, 'proposal.json');
    writeFileSync(inputPath, JSON.stringify({
      statement: 'Replace saved route on duplicate ID',
      reason: 'Allow edits',
      location: `${srcFile}:1`,
      kind: 'departure',
      sessionId: sess.sessionId,
    }));
    const p1 = cli('board', '--decision', '42', '--input-file', inputPath);
    assert.equal(p1.status, 0, p1.stderr);
    // Retry with same payload -> deduplicated
    const p2 = cli('board', '--decision', '42', '--input-file', inputPath);
    assert.equal(p2.status, 0, p2.stderr);
    assert.match(p2.stdout, /already recorded/);

    // Verify multi-card isolation via readSessionView
    const view = readSessionView(repo, { home, sessionId: sess.sessionId });
    assert.equal(view.cardViews.length, 2);
    const cv42 = view.cardViews.find((c) => c.cardNumber === 42);
    const cv43 = view.cardViews.find((c) => c.cardNumber === 43);
    assert.equal(cv42.pendingProposals.length, 1);
    assert.equal(cv43.pendingProposals.length, 0, 'card 42 proposal must not bleed into card 43');

    const histJson = cli('history', '--session', sess.sessionId, '--json');
    assert.equal(histJson.status, 0, histJson.stderr);
    const parsed = JSON.parse(histJson.stdout);
    assert.equal(parsed.decisionSummary.needsOwnerDecision, true);
    assert.equal(parsed.decisionSummary.items.length, 1);
    assert.equal(parsed.decisionSummary.items[0].cardNumber, 42);
    return {
      needsOwnerDecision: parsed.decisionSummary.needsOwnerDecision,
      itemCount: parsed.decisionSummary.items.length,
      cardViewCount: parsed.cardViews.length,
    };
  }

  const tsOut = runLangCheck('typescript', 'src/store.ts');
  const pyOut = runLangCheck('python', 'src/store.py');
  assert.deepEqual(tsOut, pyOut, 'TS and Python packaged CLI decision summaries must match');

  // Freshness invalidation, non-self-invalidation of check_evidence, and owner resolution -> recheck
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-fresh-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, 'workflow', 'specs'), { recursive: true });
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1, version: '6.1.0', language: 'typescript', repo: 'someone/app',
  }));
  writeFileSync(join(repo, 'src/store.ts'), 'export function save(id: string) { return id; }\n');
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');

  captureBoardPlanSave(repo, {
    home, boardRepo: 'someone/app', cardNumber: 42,
    text: 'Refactor store.\n\n## Decisions\n- Keep the saved route when a duplicate ID arrives',
    touches: ['src/store.ts'], approvedOn: '2026-12-21', commentId: 'c-42',
  });
  git(repo, 'checkout', '-q', '-b', 'fresh-check');
  git(repo, 'config', 'branch.fresh-check.card', '42');
  writeFileSync(join(repo, 'workflow/specs/fresh-check.md'), '# Spec\n## Decisions\n- Keep the saved route when a duplicate ID arrives\n');
  const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: repo, topic: 'fresh-check', cards: [42] });
  writeFileSync(join(repo, 'src/store.ts'), 'export function save(id: string) { return id + "!"; }\n');

  const prevHome = process.env.CAIRVIO_HOME;
  process.env.CAIRVIO_HOME = home;
  t.after(() => { if (prevHome === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = prevHome; });

  const ctx1 = reviewContext(repo, { home });
  const fin = finalizeReviewPass(repo, {
    ctx: ctx1,
    state: { history: [], repairs: 1 },
    verdict: {
      requirements: 'checked', architecture: 'ok', maintainability: 'ok', edgeCases: 'overwrite', tests: 'ok', uncertainty: 'low',
      findings: [
        { kind: 'requirements', action: 'owner', location: 'src/store.ts:1', evidence: 'Replaces saved route.', decisionRef: 'D1' },
      ],
      decisionAssessment: [{
        card: 42, ref: 'D1', assessment: 'contradicted', effect: 'Replaces saved route.', location: 'src/store.ts:1', unavailableReason: null,
      }],
    },
    seconds: 2,
    home,
  });
  assert.equal(fin.evidenceRecorded, true);
  assert.equal(fin.step, 'owner');

  // Recording check_evidence alone must NEVER invalidate ctx.key
  const ctxAfterEvidence = reviewContext(repo, { home });
  assert.equal(ctxAfterEvidence.key, ctx1.key, 'recording check evidence must not invalidate review key');

  // Readiness blocks while owner decision is unresolved (passing live review key for the dirty candidate)
  assert.equal(checkDecisionReadiness(repo, { home, expectedReviewKey: ctx1.key }).ready, false);

  // Builder proposes the departure and owner rejects it -> ctx.key changes & nextStep permits recheck while preserving repairs=1
  const store = openHistoryStore(repo, { home, readonly: true });
  const oldDec = store.listDecisions({ boardRepo: 'someone/app', cardNumber: 42 })[0];
  store.close();
  const prop = proposeDecision(repo, {
    home, mainDir: repo, worktreeDir: repo, boardRepo: 'someone/app', cardNumber: 42,
    sessionId: sess.sessionId, statement: 'Replace saved route', supersedesDecisionId: oldDec.decisionId, kind: 'departure',
  });
  const ctxWithProposal = reviewContext(repo, { home });
  assert.notEqual(ctxWithProposal.key, ctx1.key, 'new proposal must invalidate old review key');

  resolveDecision(repo, {
    home, boardRepo: 'someone/app', cardNumber: 42, decisionId: prop.decision.decisionId,
    status: 'rejected', reason: 'Keep original rule',
  });
  const ctxAfterResolve = reviewContext(repo, { home });
  assert.notEqual(ctxAfterResolve.decisionResolutionDigest, ctx1.decisionResolutionDigest);
  assert.equal(nextStep(ctxAfterResolve, fin.state), 'recheck', 'explicit owner resolution permits fresh recheck');
  assert.equal(nextStep(ctxAfterResolve, { ...fin.state, repairs: 2 }), 'owner', 'repair limit is never exceeded after resolution');
});
