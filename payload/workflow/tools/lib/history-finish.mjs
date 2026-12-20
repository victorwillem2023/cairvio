// Pre-cleanup archival, verified delivery recording, and idempotent interruption recovery (Milestone 1D).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { MAIN } from './branch.mjs';
import { captureWorkingSpec, sessionIdOf } from './history-session.mjs';
import { openHistoryStore } from './history-store.mjs';
import { mainOf } from './sessionclaims.mjs';

const VALID_STATUSES = new Set(['pending', 'pr_opened', 'landed', 'partial', 'abandoned']);
const asciiCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const shortHash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);

export class HistoryArchiveError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HistoryArchiveError';
  }
}

const gitQuiet = (cwd, ...args) => {
  try {
    return execFileSync('git', ['--no-optional-locks', ...args], {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 32 << 20,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch {
    return null;
  }
};

function isCommitAncestor(mainDir, commit, ref = MAIN) {
  if (!commit) return false;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, ref], {
      cwd: mainDir,
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return true;
  } catch {
    return false;
  }
}

function collectScopeSnapshot(projectRoot, worktreeDir, session, candidateCommit) {
  const cwd = worktreeDir && existsSync(worktreeDir) ? worktreeDir : projectRoot;
  if (!session.startCommit) return null;
  if (worktreeDir && existsSync(worktreeDir)) {
    const committed = gitQuiet(worktreeDir, '-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', '-z', session.startCommit);
    const untracked = gitQuiet(worktreeDir, '-c', 'core.quotePath=false', 'ls-files', '--others', '--exclude-standard', '-z');
    if (committed === null || untracked === null) return null;
    return [...new Set([...committed.split('\0'), ...untracked.split('\0')].filter((f) => f && f !== 'node_modules'))].sort(asciiCmp);
  }
  if (candidateCommit) {
    const diff = gitQuiet(cwd, '-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', '-z', session.startCommit, candidateCommit);
    if (diff === null) return null;
    return [...new Set(diff.split('\0').filter((f) => f && f !== 'node_modules'))].sort(asciiCmp);
  }
  return null;
}

/**
 * Persists the final working spec and pre-cleanup scope snapshot before destructive cleanup.
 * Returns `{ tracked: false, archived: false, sessionId: null }` for legacy sessions with no history ID.
 * Throws `HistoryArchiveError` if a tracked session cannot be archived so the caller preserves the working copy.
 */
export function archivePreCleanup(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = null,
  topic,
  candidateCommit = null,
  origin = 'session:archive',
}) {
  if (!topic) return { tracked: false, archived: false, sessionId: null };
  const sessionId = sessionIdOf(mainDir, topic);
  if (!sessionId) return { tracked: false, archived: false, sessionId: null };

  try {
    const specDir = worktreeDir && existsSync(worktreeDir) ? worktreeDir : mainDir;
    captureWorkingSpec(projectRoot, { home, mainDir, worktreeDir: specDir, topic, sessionId, origin });
    const store = openHistoryStore(projectRoot, { home, readonly: false });
    try {
      const sess = store.getSession(sessionId);
      if (!sess) {
        throw new HistoryArchiveError(`Session "${topic}" (${sessionId}) is missing from the local history database.`);
      }
      const head = candidateCommit || (worktreeDir && existsSync(worktreeDir) ? gitQuiet(worktreeDir, 'rev-parse', 'HEAD') : null) || null;
      const changedFiles = collectScopeSnapshot(projectRoot, worktreeDir, sess, head);
      const snapHash = shortHash({ origin, head, changedFiles });
      store.recordCustomEvent({
        eventId: `pre-cleanup:${sessionId}:${snapHash}`,
        kind: 'pre_cleanup_snapshot',
        origin,
        sessionId,
        payload: { topic, candidateCommit: head, changedFiles },
      });
      return { tracked: true, archived: true, sessionId };
    } finally {
      store.close();
    }
  } catch (err) {
    if (err instanceof HistoryArchiveError) throw err;
    throw new HistoryArchiveError(`Could not archive local plan history for "${topic}": ${err.message}. Working copy preserved; retry after resolving the history store.`);
  }
}

/** Returns true if a tracked session already archived a pre-cleanup snapshot for `candidateCommit` (proving a prior --finish ran on it). */
export function hasArchivedCandidate(projectRoot, { home, mainDir = mainOf(projectRoot), topic, candidateCommit }) {
  if (!topic || !candidateCommit) return false;
  const sessionId = sessionIdOf(mainDir, topic);
  if (!sessionId) return false;
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists) return false;
    const sess = store.getSession(sessionId);
    if (!sess) return false;
    if (sess.candidateCommit === candidateCommit || sess.landedCommit === candidateCommit) return true;
    const primaryCard = sess.cards[0];
    if (primaryCard) {
      const { events } = store.getCardHistory(primaryCard.boardRepo, primaryCard.cardNumber);
      return events.some((e) => e.sessionId === sessionId && e.kind === 'pre_cleanup_snapshot' && e.payload?.candidateCommit === candidateCommit);
    }
    return false;
  } finally {
    store.close();
  }
}

/**
 * Records a delivery transition (`pending`, `pr_opened`, `landed`, `partial`, `abandoned`) idempotently.
 * When `verifyMainAdvanced` is true, verifies `landedCommit` is an ancestor of `main` before recording.
 */
export function recordSessionDelivery(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  topic,
  status,
  candidateCommit = null,
  landedCommit = null,
  prUrl = null,
  note = null,
  verifyMainAdvanced = false,
  origin = 'session:delivery',
}) {
  if (!VALID_STATUSES.has(status)) {
    throw new HistoryArchiveError(`Unsupported delivery status: ${status}`);
  }
  if (!topic) return null;
  const sessionId = sessionIdOf(mainDir, topic);
  if (!sessionId) return null;

  if (verifyMainAdvanced) {
    if (!landedCommit || !isCommitAncestor(mainDir, landedCommit, MAIN)) {
      throw new HistoryArchiveError(`Refusing to record ${status} for "${topic}": ${MAIN} does not contain ${landedCommit ?? '(missing commit)'}.`);
    }
  }

  try {
    const store = openHistoryStore(projectRoot, { home, readonly: false });
    try {
      const sess = store.getSession(sessionId);
      if (!sess) return null;
      const deliveryHash = shortHash({ status, candidateCommit, landedCommit, prUrl, note });
      const eventId = `delivery:${sessionId}:${status}:${deliveryHash}`;
      return store.recordDelivery({
        eventId,
        origin,
        sessionId,
        status,
        candidateCommit,
        landedCommit,
        prUrl,
        note,
      });
    } finally {
      store.close();
    }
  } catch (err) {
    if (err instanceof HistoryArchiveError) throw err;
    throw new HistoryArchiveError(`Could not record ${status} delivery for "${topic}": ${err.message}`);
  }
}

/**
 * Idempotently reconciles a session whose commit has already landed on `main` (e.g., after a process
 * interruption between Git advancement and cleanup) without merging again or duplicating events.
 */
export function reconcileLandedSession(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = null,
  topic,
  candidateCommit = null,
  landedCommit,
  partialNote = null,
  prUrl = null,
  origin = 'session:recover',
}) {
  const archived = archivePreCleanup(projectRoot, {
    home,
    mainDir,
    worktreeDir,
    topic,
    candidateCommit: candidateCommit ?? landedCommit,
    origin,
  });
  const status = partialNote ? 'partial' : 'landed';
  const delivery = recordSessionDelivery(projectRoot, {
    home,
    mainDir,
    topic,
    status,
    candidateCommit: candidateCommit ?? landedCommit,
    landedCommit,
    prUrl,
    note: partialNote,
    verifyMainAdvanced: true,
    origin,
  });
  return { archived, delivery };
}
