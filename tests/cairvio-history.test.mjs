// Standalone CLI integration tests for `cairvio history` (offline, read-only, deterministic JSON, subprojects).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot, version } from '../src/project.mjs';
import { captureBoardPlanSave, recordLocalAmendment } from '../payload/workflow/tools/lib/history-capture.mjs';
import { captureSessionStart } from '../payload/workflow/tools/lib/history-session.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeProject(t) {
  const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-hist-cli-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(temp, 'home');
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig') };
  delete env.CI;
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const cli = (cwd, ...args) => spawnSync(process.execPath, [bin, ...args], { cwd, env, windowsHide: true, encoding: 'utf8' });

  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'src'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    repo: 'example/app',
    board: { project: 1, owner: 'example', repo: 'example/app' },
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  }, null, 2));
  writeFileSync(join(repo, 'src', 'server.ts'), 'export const s = 1;\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'init');
  return { temp, home, repo, git, cli, env };
}

test('cairvio history reads offline without allocating storage, outputs deterministic JSON, and lists in help', (t) => {
  const { temp, home, repo, git, cli } = makeProject(t);

  const help = cli(repo, 'help');
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^\s+history --card N \| --session ID/m);

  // Empty read-only lookup must not allocate CAIRVIO_HOME.
  const empty = cli(repo, 'history', '--card', '42');
  assert.equal(empty.status, 0, empty.stderr);
  assert.match(empty.stdout, /No plan recorded/i);
  assert.equal(existsSync(home), false);

  // Record a plan, start a session, add a local amendment + change a file.
  const saved = captureBoardPlanSave(repo, {
    home,
    boardRepo: 'example/app',
    cardNumber: 42,
    text: 'Original plan v1',
    touches: ['src/server.ts'],
    approvedOn: '2026-12-20',
    commentId: 'issuecomment-1',
  });
  const wt = join(temp, 'app-feat');
  git(repo, 'worktree', 'add', '-q', '-b', 'feat', wt, 'main');
  const sess = captureSessionStart(repo, { home, mainDir: repo, worktreeDir: wt, topic: 'feat', cards: [42], origin: 'session:make' });
  assert.ok(sess);
  recordLocalAmendment(repo, {
    home,
    sessionId: sess.sessionId,
    boardRepo: 'example/app',
    cardNumber: 42,
    text: 'Original plan v1\n+ add store.ts',
    paths: ['src/server.ts', 'src/store.ts'],
    parentRevisionId: saved.revision.revisionId,
  });
  writeFileSync(join(wt, 'src', 'store.ts'), 'export const store = 1;\n');

  const j1 = cli(repo, 'history', '--session', sess.sessionId, '--json');
  const j2 = cli(repo, 'history', '--session', sess.sessionId, '--json');
  assert.equal(j1.status, 0, j1.stderr);
  assert.equal(j1.stdout, j2.stdout, 'repeated --json reads must be byte-identical');
  const parsed = JSON.parse(j1.stdout);
  assert.equal(parsed.found, true);
  assert.equal(parsed.pendingAmendments.length, 1);
  assert.deepEqual(parsed.scope.outsideOriginal, ['src/store.ts']);
  assert.deepEqual(parsed.scope.coveredByAmendment, ['src/store.ts']);

  const textCard = cli(repo, 'history', '--card', '42');
  assert.equal(textCard.status, 0, textCard.stderr);
  assert.match(textCard.stdout, /Card 42/);
  assert.match(textCard.stdout, /src\/store\.ts/);
  assert.equal(git(repo, 'status', '--porcelain'), '', 'no tracked or untracked project artifacts created');
});

test('cairvio board --decision manages proposed, approved, superseded, and rejected choices offline and renders them in cairvio history', (t) => {
  const { temp, repo, cli, env } = makeProject(t);
  // Block any GitHub call by pointing WORKFLOW_GH at a stub that fails loudly if invoked.
  const noGh = join(temp, 'no-gh.mjs');
  writeFileSync(noGh, 'console.error("unexpected gh call"); process.exit(99);\n');
  env.WORKFLOW_GH = noGh;

  const p1 = cli(repo, 'board', '--decision', '42', '--propose', 'Replace stored data on ID reuse', '--reason', 'Simpler upsert');
  assert.equal(p1.status, 0, p1.stderr);
  const id1 = /\(([0-9a-f-]+)\)/.exec(p1.stdout)?.[1];
  assert.ok(id1, `expected decision ID in: ${p1.stdout}`);

  // Verify initial proposed state + agent_suggestion authority before approving.
  const beforeApprove = JSON.parse(cli(repo, 'history', '--card', '42', '--json').stdout);
  assert.equal(beforeApprove.decisions[0].status, 'proposed');
  assert.equal(beforeApprove.decisions[0].authority, 'agent_suggestion');

  const a1 = cli(repo, 'board', '--decision', '42', '--approve', id1, '--reason', 'Owner confirmed');
  assert.equal(a1.status, 0, a1.stderr);

  const p2 = cli(repo, 'board', '--decision', '42', '--propose', 'Reject duplicate IDs with conflict error', '--supersedes', id1, '--reason', 'Avoid silent data loss');
  assert.equal(p2.status, 0, p2.stderr);
  const id2 = /\(([0-9a-f-]+)\)/.exec(p2.stdout)?.[1];
  assert.ok(id2);

  const a2 = cli(repo, 'board', '--decision', '42', '--approve', id2);
  assert.equal(a2.status, 0, a2.stderr);

  const p3 = cli(repo, 'board', '--decision', '42', '--propose', 'Auto-delete history after 7 days');
  assert.equal(p3.status, 0, p3.stderr);
  const id3 = /\(([0-9a-f-]+)\)/.exec(p3.stdout)?.[1];
  assert.ok(id3);

  const r3 = cli(repo, 'board', '--decision', '42', '--reject', id3, '--reason', 'Need durable local history');
  assert.equal(r3.status, 0, r3.stderr);

  const histJson = cli(repo, 'history', '--card', '42', '--json');
  assert.equal(histJson.status, 0, histJson.stderr);
  const parsed = JSON.parse(histJson.stdout);
  assert.equal(parsed.found, true);
  assert.equal(parsed.decisions.length, 3);
  assert.equal(parsed.decisions.find((d) => d.decisionId === id1)?.status, 'superseded');
  assert.equal(parsed.decisions.find((d) => d.decisionId === id2)?.status, 'approved');
  assert.equal(parsed.decisions.find((d) => d.decisionId === id3)?.status, 'rejected');

  const histText = cli(repo, 'history', '--card', '42', '--details');
  assert.equal(histText.status, 0, histText.stderr);
  assert.match(histText.stdout, /Decisions · 1 confirmed, 1 rejected, 1 superseded/);
  assert.match(histText.stdout, /Reject duplicate IDs with conflict error/);
});
