// Session binding, durable session IDs, working spec capture, and gate/review evidence recording.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config.mjs';
import { specFiles } from './claims.mjs';
import { captureDecisionsFromPlan } from './history-decisions.mjs';
import { canonicalizePlan } from './history-plan.mjs';
import { openHistoryStore } from './history-store.mjs';
import { mainOf, specOf } from './sessionclaims.mjs';

const SESSION_ID_RE = /^[0-9a-f-]{8,64}$/i;

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const gitQuiet = (cwd, ...args) => {
  try { return git(cwd, ...args); } catch { return ''; }
};

/** Returns the durable session ID stored on `branch.<topic>.kitSessionId`, or null if absent. */
export function sessionIdOf(mainDir, topic) {
  if (!topic) return null;
  const val = gitQuiet(mainDir, 'config', '--get', `branch.${topic}.kitSessionId`);
  return SESSION_ID_RE.test(val) ? val : null;
}

/** Returns the durable session ID for `topic`, creating and persisting one on the branch config if absent. */
export function ensureSessionId(mainDir, topic) {
  const existing = sessionIdOf(mainDir, topic);
  if (existing) return existing;
  const id = randomUUID();
  git(mainDir, 'config', `branch.${topic}.kitSessionId`, id);
  return id;
}

function boardRepoOf(projectRoot) {
  try {
    const repo = readConfig(projectRoot).board?.repo;
    if (repo) return repo;
  } catch { /* fall through */ }
  try {
    const p = join(projectRoot, 'cairvio.json');
    if (existsSync(p)) {
      const doc = JSON.parse(readFileSync(p, 'utf8'));
      return doc?.board?.repo ?? doc?.repo ?? null;
    }
  } catch { /* ignore */ }
  return null;
}

/** Captures an updated working spec (from standalone `.cairvio/specs` or legacy `workflow/specs`) when changed. */
export function captureWorkingSpec(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  topic,
  sessionId = sessionIdOf(mainDir, topic),
  origin = 'session:spec',
}) {
  if (!topic || !sessionId) return null;
  const specText = specOf(mainDir, topic, worktreeDir);
  if (!specText || !specText.trim()) return null;
  const paths = specFiles(specText);
  const canonical = canonicalizePlan({ text: specText.trim(), paths });

  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const sess = store.getSession(sessionId);
    if (!sess) return null;
    const prevSpecs = sess.revisions.filter((r) => r.kind === 'working_spec');
    const last = prevSpecs.at(-1) ?? null;
    if (last && last.digest === canonical.digest) return null;
    const primaryCard = sess.cards[0] ?? null;
    const rev = store.recordPlanRevision({
      origin,
      boardRepo: primaryCard?.boardRepo ?? null,
      cardNumber: primaryCard?.cardNumber ?? null,
      sessionId,
      parentRevisionId: last?.revisionId ?? primaryCard?.pinnedRevisionId ?? null,
      allowFork: true,
      kind: 'working_spec',
      provenance: 'working_spec',
      text: canonical.text,
      paths: canonical.paths,
    });
    captureDecisionsFromPlan(store, {
      origin,
      boardRepo: primaryCard?.boardRepo ?? null,
      cardNumber: primaryCard?.cardNumber ?? null,
      sessionId,
      planRevisionId: rev.revisionId,
      text: canonical.text,
      approved: false,
      imported: false,
      paths: canonical.paths,
    });
    return rev;
  } finally {
    store.close();
  }
}

/**
 * Binds a newly created or adopted session to its durable ID, starting commit, stacked parent,
 * exact pinned board plan revision(s) per card, and any existing working spec.
 */
export function captureSessionStart(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  topic,
  cards = [],
  stackedOnTopic = null,
  origin = 'session:make',
}) {
  if (!topic) return null;
  const sessionId = ensureSessionId(mainDir, topic);
  const startCommit = gitQuiet(worktreeDir, 'rev-parse', 'HEAD') || gitQuiet(mainDir, 'rev-parse', 'HEAD');
  if (!startCommit) return null;
  const stackedOnSessionId = stackedOnTopic ? sessionIdOf(mainDir, stackedOnTopic) : null;
  const boardRepo = boardRepoOf(projectRoot);
  const cardNumbers = (Array.isArray(cards) ? cards : String(cards ?? '').split(','))
    .map((n) => Number(n))
    .filter((n) => Number.isSafeInteger(n) && n > 0);

  const store = openHistoryStore(projectRoot, { home, readonly: false });
  let bound;
  try {
    const existingSession = store.getSession(sessionId);
    const existingPins = new Map(
      (existingSession?.cards ?? []).map((c) => [`${c.boardRepo}\0${c.cardNumber}`, c.pinnedRevisionId]),
    );
    const bindings = [];
    if (boardRepo) {
      for (const cardNumber of cardNumbers) {
        const key = `${boardRepo}\0${cardNumber}`;
        if (existingPins.has(key) && existingPins.get(key) != null) {
          bindings.push({ boardRepo, cardNumber, pinnedRevisionId: existingPins.get(key) });
        } else {
          const cardHistory = store.getCardHistory(boardRepo, cardNumber);
          const latestBoard = cardHistory.revisions.filter((r) => r.sessionId === null).at(-1) ?? null;
          bindings.push({ boardRepo, cardNumber, pinnedRevisionId: latestBoard?.revisionId ?? null });
        }
      }
    }
    bound = store.bindSession({
      origin,
      sessionId,
      topic,
      startCommit,
      stackedOnSessionId,
      stackedOnTopic: stackedOnTopic || null,
      cards: bindings,
    });
  } finally {
    store.close();
  }

  captureWorkingSpec(projectRoot, { home, mainDir, worktreeDir, topic, sessionId, origin });

  const reader = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    return reader.getSession(sessionId) ?? bound;
  } finally {
    reader.close();
  }
}

/**
 * Records gate or independent review evidence for a tracked session, bound to its current plan revision
 * and candidate Git tree / review key. No-ops cleanly for legacy sessions with no recorded session ID.
 */
export function captureCheckEvidence(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  topic,
  kind,
  candidateTree = null,
  candidateCommit = null,
  reviewKey = null,
  status,
  summary = {},
  origin = kind,
}) {
  if (!topic) return null;
  const sessionId = sessionIdOf(mainDir, topic);
  if (!sessionId) return null;
  try { captureWorkingSpec(projectRoot, { home, mainDir, worktreeDir, topic, sessionId, origin }); } catch { /* best-effort */ }
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const sess = store.getSession(sessionId);
    if (!sess) return null;
    const planRevisionId = sess.revisions.at(-1)?.revisionId ?? sess.cards.find((c) => c.pinnedRevisionId)?.pinnedRevisionId ?? null;
    return store.recordCheckEvidence({
      origin,
      sessionId,
      kind,
      planRevisionId,
      candidateTree,
      candidateCommit,
      reviewKey,
      status,
      summary,
    });
  } finally {
    store.close();
  }
}
