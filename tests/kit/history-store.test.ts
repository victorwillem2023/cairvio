// Local plan history store, project identity, canonical plan digests, and security guards (Milestone 1A).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveHistoryTarget, HistoryIdentityError } from '../../payload/workflow/tools/lib/history-id.mjs';
import { canonicalizePlan, normalizeDeclaredPaths, assertSafePlanText, HistoryPathError, HistorySecretError } from '../../payload/workflow/tools/lib/history-plan.mjs';
import { openHistoryStore, HISTORY_SCHEMA_VERSION, HistorySchemaError, HistoryConflictError } from '../../payload/workflow/tools/lib/history-store.mjs';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeTemp(t: { after: (fn: () => void) => void }, prefix = 'cairvio-hist-') {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
}

function makeGitRepo(dir: string) {
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(dir, 'README.md'), '# fixture\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'init');
  return git(dir, 'rev-parse', 'HEAD');
}

describe('history-id: project identity, isolation and zero-allocation reads', () => {
  it('shares identity across linked worktrees and isolates subprojects and separate clones', (t) => {
    const temp = makeTemp(t);
    const home = join(temp, 'home');
    const repoA = join(temp, 'clone-a', 'app');
    const repoB = join(temp, 'clone-b', 'app'); // same folder name, different clone
    makeGitRepo(repoA);
    makeGitRepo(repoB);
    git(repoA, 'remote', 'add', 'origin', 'https://example.invalid/owner/app.git');
    git(repoB, 'remote', 'add', 'origin', 'https://example.invalid/owner/app.git');

    const wt = join(temp, 'clone-a', 'app-feat');
    git(repoA, 'worktree', 'add', '-q', '-b', 'feat', wt, 'main');

    const subA = join(repoA, 'packages', 'web');
    const subWt = join(wt, 'packages', 'web');
    mkdirSync(subA, { recursive: true });
    mkdirSync(subWt, { recursive: true });

    // Read-only lookup creates nothing on disk.
    const probe = resolveHistoryTarget(repoA, { home, create: false });
    assert.equal(probe.exists, false);
    assert.equal(existsSync(home), false);
    const commonDir = git(repoA, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    assert.equal(existsSync(join(commonDir, 'cairvio-checkout-id')), false);

    // Writable resolution creates checkout ID once in git-common-dir; linked worktree shares it.
    const mainTarget = resolveHistoryTarget(repoA, { home, create: true });
    const wtTarget = resolveHistoryTarget(wt, { home, create: false });
    assert.equal(mainTarget.projectId, wtTarget.projectId);
    assert.equal(mainTarget.dbPath, wtTarget.dbPath);
    assert.equal(existsSync(join(commonDir, 'cairvio-checkout-id')), true);
    assert.equal(git(repoA, 'status', '--porcelain'), '');

    // Subproject has its own distinct projectId, shared across linked worktrees.
    const subMainTarget = resolveHistoryTarget(subA, { home, create: true });
    const subWtTarget = resolveHistoryTarget(subWt, { home, create: false });
    assert.notEqual(subMainTarget.projectId, mainTarget.projectId);
    assert.equal(subMainTarget.projectId, subWtTarget.projectId);

    // Separate clone with identical name and remote URL gets a completely distinct projectId.
    const cloneBTarget = resolveHistoryTarget(repoB, { home, create: true });
    assert.notEqual(cloneBTarget.projectId, mainTarget.projectId);
    assert.notEqual(cloneBTarget.dbPath, mainTarget.dbPath);
  });

  it('rejects corrupt checkout IDs and hostile symlinks without silent overwrite', (t) => {
    const temp = makeTemp(t);
    const home = join(temp, 'home');
    const repo = join(temp, 'repo');
    makeGitRepo(repo);
    const commonDir = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir');

    // Corrupt checkout ID must throw, never silently regenerate.
    writeFileSync(join(commonDir, 'cairvio-checkout-id'), '../escape!\n');
    assert.throws(() => resolveHistoryTarget(repo, { home, create: true }), HistoryIdentityError);
    assert.equal(readFileSync(join(commonDir, 'cairvio-checkout-id'), 'utf8'), '../escape!\n');

    // Replace with valid ID, then plant a symlinked CAIRVIO_HOME.
    rmSync(join(commonDir, 'cairvio-checkout-id'));
    const realHome = join(temp, 'real-home');
    mkdirSync(realHome, { recursive: true });
    const linkHome = join(temp, 'link-home');
    symlinkSync(realHome, linkHome, 'junction');
    assert.throws(() => resolveHistoryTarget(repo, { home: linkHome, create: true }), HistoryIdentityError);

    // Reject CAIRVIO_HOME pointing inside the repository worktree.
    assert.throws(() => resolveHistoryTarget(repo, { home: join(repo, '.cairvio-home'), create: true }), HistoryIdentityError);
  });
});

describe('history-plan: canonicalization, path safety and secret redaction', () => {
  it('produces deterministic versioned digests over exact text and normalized paths', () => {
    const a = canonicalizePlan({
      text: 'Replace stored data when ID is reused.\n',
      paths: ['src\\store.ts', './src/server.ts', 'src/store.ts'],
    });
    const b = canonicalizePlan({
      text: 'Replace stored data when ID is reused.\n',
      paths: ['src/server.ts', 'src/store.ts'],
    });
    assert.deepEqual(a.paths, ['src/server.ts', 'src/store.ts']);
    assert.equal(a.digest, b.digest);
    assert.equal(a.schemaVersion, 1);

    // Changing text changes digest.
    const c = canonicalizePlan({
      text: 'Keep stored data when ID is reused.\n',
      paths: ['src/server.ts', 'src/store.ts'],
    });
    assert.notEqual(a.digest, c.digest);

    // Changing only declared paths changes digest.
    const d = canonicalizePlan({
      text: 'Replace stored data when ID is reused.\n',
      paths: ['src/server.ts'],
    });
    assert.notEqual(a.digest, d.digest);
  });

  it('rejects path escapes, absolute paths, drive letters and NUL bytes', () => {
    for (const bad of ['../secret.txt', 'a/../../b', '/etc/passwd', 'C:\\Windows\\win.ini', './C:\\Windows\\win.ini', 'src/a\0b.ts']) {
      assert.throws(() => normalizeDeclaredPaths([bad]), HistoryPathError, `should reject ${bad}`);
    }
  });

  it('rejects secret-like content including secrets past column 2000 without echoing the value', () => {
    const fakeToken = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
    const longLine = 'x'.repeat(2500) + ' ' + fakeToken;
    assert.throws(
      () => assertSafePlanText(longLine),
      (err: unknown) => {
        assert.ok(err instanceof HistorySecretError);
        assert.equal(err.message.includes(fakeToken), false, 'error must never echo the secret value');
        return true;
      },
    );
  });
});

describe('history-store: immutable events, revisions, approvals, forks, sessions and schema safety', () => {
  it('returns an empty read-only view without allocating storage when no DB exists', (t) => {
    const temp = makeTemp(t);
    const home = join(temp, 'home');
    const repo = join(temp, 'repo');
    makeGitRepo(repo);

    const store = openHistoryStore(repo, { home, readonly: true });
    try {
      assert.equal(store.exists, false);
      assert.deepEqual(store.getCardHistory('owner/app', 42), { revisions: [], approvals: [], sessions: [], events: [] });
      assert.equal(store.getSession('missing'), null);
      assert.equal(existsSync(home), false);
    } finally {
      store.close();
    }
  });

  it('records revisions, separate approvals, reapprovals, stale-write conflicts, forks, and retry-safe events', (t) => {
    const temp = makeTemp(t);
    const home = join(temp, 'home');
    const repo = join(temp, 'repo');
    const head = makeGitRepo(repo);

    const store = openHistoryStore(repo, { home, readonly: false });
    try {
      const v1 = store.recordPlanRevision({
        eventId: 'ev-plan-v1',
        origin: 'board:--plan-save',
        boardRepo: 'owner/app',
        cardNumber: 42,
        kind: 'board_plan',
        provenance: 'local_board_save',
        text: 'Original plan v1',
        paths: ['src/server.ts'],
        upstreamCommentId: 'issuecomment-100',
      });
      // Idempotent retry with same eventId returns existing revision without duplicating.
      const v1Retry = store.recordPlanRevision({
        eventId: 'ev-plan-v1',
        origin: 'board:--plan-save',
        boardRepo: 'owner/app',
        cardNumber: 42,
        kind: 'board_plan',
        provenance: 'local_board_save',
        text: 'Original plan v1',
        paths: ['src/server.ts'],
        upstreamCommentId: 'issuecomment-100',
      });
      assert.equal(v1Retry.revisionId, v1.revisionId);
      assert.equal(v1Retry.seq, v1.seq);

      const app1 = store.recordApproval({
        eventId: 'ev-approve-v1',
        origin: 'board:--plan-save',
        revisionId: v1.revisionId,
        digest: v1.digest,
      });
      assert.equal(app1.authority, 'workflow_recorded');

      // Amendment v2 has no approval yet; v1 approval remains intact.
      const v2 = store.recordPlanRevision({
        eventId: 'ev-plan-v2',
        origin: 'session:amend',
        boardRepo: 'owner/app',
        cardNumber: 42,
        parentRevisionId: v1.revisionId,
        expectedHeadRevisionId: v1.revisionId,
        kind: 'local_amendment',
        provenance: 'local_amendment',
        text: 'Original plan v1\n+ Replace stored data when ID is reused',
        paths: ['src/server.ts', 'src/store.ts'],
      });
      assert.equal(v2.parentRevisionId, v1.revisionId);

      // Competing write with stale expectedHeadRevisionId throws HistoryConflictError even when allowFork is true.
      assert.throws(() => store.recordPlanRevision({
        eventId: 'ev-plan-stale',
        origin: 'session:amend',
        boardRepo: 'owner/app',
        cardNumber: 42,
        parentRevisionId: v1.revisionId,
        expectedHeadRevisionId: v1.revisionId,
        allowFork: true,
        kind: 'local_amendment',
        provenance: 'local_amendment',
        text: 'Competing edit',
        paths: ['src/other.ts'],
      }), HistoryConflictError);

      // Explicit fork is allowed and preserved alongside v2.
      const v2Fork = store.recordPlanRevision({
        eventId: 'ev-plan-fork',
        origin: 'session:amend',
        boardRepo: 'owner/app',
        cardNumber: 42,
        parentRevisionId: v1.revisionId,
        allowFork: true,
        kind: 'local_amendment',
        provenance: 'local_amendment',
        text: 'Competing fork',
        paths: ['src/other.ts'],
      });
      assert.equal(v2Fork.parentRevisionId, v1.revisionId);

      // Deliberate reapproval of v1 is a separate event.
      const app1Again = store.recordApproval({
        eventId: 'ev-reapprove-v1',
        origin: 'board:--plan-save',
        revisionId: v1.revisionId,
        digest: v1.digest,
      });
      assert.notEqual(app1Again.approvalId, app1.approvalId);
      assert.ok(app1Again.seq > app1.seq);

      // Bind combined cards + parallel attempt + check evidence + squash delivery.
      store.bindSession({
        eventId: 'ev-sess-1',
        origin: 'session:make',
        sessionId: 'sess-1',
        topic: 'device-planning',
        startCommit: head,
        cards: [
          { boardRepo: 'owner/app', cardNumber: 42, pinnedRevisionId: v1.revisionId },
          { boardRepo: 'owner/app', cardNumber: 43, pinnedRevisionId: null },
        ],
      });
      store.bindSession({
        eventId: 'ev-sess-2',
        origin: 'session:make',
        sessionId: 'sess-2',
        topic: 'device-planning-alt',
        startCommit: head,
        stackedOnSessionId: 'sess-1',
        stackedOnTopic: 'device-planning',
        cards: [{ boardRepo: 'owner/app', cardNumber: 42, pinnedRevisionId: v1.revisionId }],
      });
      store.recordCheckEvidence({
        eventId: 'ev-gate-1',
        origin: 'gate',
        sessionId: 'sess-1',
        kind: 'gate',
        planRevisionId: v1.revisionId,
        candidateTree: 'tree-abc',
        candidateCommit: head,
        status: 'passed',
        summary: { base: head },
      });
      store.recordDelivery({
        eventId: 'ev-deliv-1',
        origin: 'session:merge',
        sessionId: 'sess-1',
        status: 'landed',
        candidateCommit: 'head-111',
        landedCommit: 'squash-222',
        prUrl: 'https://github.com/owner/app/pull/9',
      });

      const cardHistory = store.getCardHistory('owner/app', 42);
      assert.equal(cardHistory.revisions.length, 3);
      assert.equal(cardHistory.approvals.length, 2);
      assert.equal(cardHistory.sessions.length, 2);
      assert.ok(cardHistory.events.length > 0);
      assert.ok(cardHistory.events.every((e, i, arr) => i === 0 || e.seq > arr[i - 1].seq));

      const s1 = store.getSession('sess-1');
      assert.ok(s1);
      assert.equal(s1.cards.length, 2);
      assert.equal(s1.checks.length, 1);
      assert.equal(s1.deliveries.at(-1)?.candidateCommit, 'head-111');
      assert.equal(s1.deliveries.at(-1)?.landedCommit, 'squash-222');
      assert.equal(s1.status, 'landed');
    } finally {
      store.close();
    }
  });

  it('refuses corrupt databases and newer unknown schema versions without resetting', (t) => {
    const temp = makeTemp(t);
    const home = join(temp, 'home');
    const repo = join(temp, 'repo');
    makeGitRepo(repo);

    // Create a valid DB first, then bump user_version to a future schema.
    const store = openHistoryStore(repo, { home, readonly: false });
    const dbPath = store.dbPath;
    store.close();

    const db = new DatabaseSync(dbPath);
    db.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION + 5};`);
    db.close();

    assert.throws(() => openHistoryStore(repo, { home, readonly: true }), HistorySchemaError);
    assert.throws(() => openHistoryStore(repo, { home, readonly: false }), HistorySchemaError);

    // Overwrite with a DB claiming schema v1 but missing required tables -> must throw.
    rmSync(dbPath);
    const emptyV1 = new DatabaseSync(dbPath);
    emptyV1.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION};`);
    emptyV1.close();
    assert.throws(() => openHistoryStore(repo, { home, readonly: true }), HistorySchemaError);
    assert.throws(() => openHistoryStore(repo, { home, readonly: false }), HistorySchemaError);

    // Overwrite with garbage bytes -> corrupt DB must throw, not reset.
    writeFileSync(dbPath, 'not a sqlite database');
    assert.throws(() => openHistoryStore(repo, { home, readonly: false }), HistorySchemaError);
    assert.equal(readFileSync(dbPath, 'utf8'), 'not a sqlite database');
  });
});
