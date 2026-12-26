// Decide once for gate, handover and finish. Identity includes ignored plans, reviewable decisions and the actual Git tree.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readConfig } from './config.mjs';
import { changeBase } from './branch.mjs';
import { readLevels, needs, FILE } from './levels.mjs';
import { standalone } from './standalone.mjs';
import { mainOf, specOf } from './sessionclaims.mjs';
import { agreedPlan } from './agreedplan.mjs';
import { ownMap, treeOf, writtenPages } from './shippass.mjs';
import { stands } from './reviewstands.mjs';
import { sensitiveFiles } from './signoff.mjs';
import { matchesAny } from './glob.mjs';
import { ghRun } from './gh.mjs';
import { envFiles } from './secrets.mjs';
import { latestPlan, PLAN_MARK, readCard, readComments } from './board.mjs';
import { comingBack, parseNumstat } from './shipped.mjs';
import { shippedRecords } from './codestate.mjs';
import { changeSize, reviewDue, securityYes } from './reviewdue.mjs';
import { extractDecisionsFromText } from './history-decisions.mjs';
import { canonicalizePlan } from './history-plan.mjs';
import { readSessionView, sessionIdOf } from './history-session.mjs';
import { openHistoryStore } from './history-store.mjs';

export const REVIEW_CONTRACT_VERSION = 2;
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const read = p => existsSync(p) ? readFileSync(p, 'utf8') : '';
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore','pipe','pipe'] }).trimEnd();
export const reviewFile = dir => resolve(dir, git(dir, 'rev-parse', '--git-path', 'workflow-review.json'));

function unwrapBoardPlan(body) {
  let text = String(body ?? '').trim();
  if (text.startsWith(PLAN_MARK)) {
    text = text.slice(PLAN_MARK.length).trimStart();
    text = text.replace(/^\*\*(?:Approved plan|Plan)\*\*[^\n]*\n+/, '');
  }
  const parseTouches = (raw) => raw.split(/[,\s]+/).map((p) => p.replace(/^`|`$/g, '').trim()).filter(Boolean);
  const trailing = /\n+\*\*Touches:\*\*\s*([^\n]*)$/.exec(text);
  if (trailing) {
    return {
      text: text.replace(/\n+\*\*Touches:\*\*[^\n]*$/, '').trim(),
      touches: parseTouches(trailing[1]),
    };
  }
  const midBody = /^\*\*Touches:\*\*\s*([^\n]*)$/m.exec(text);
  return {
    text: text.trim(),
    touches: midBody ? parseTouches(midBody[1]) : [],
  };
}

function requirements(board, cards, legacy) {
  const repo = board?.repo;
  if (cards.length && !repo && !legacy) throw Error('A linked card requires a board repository or a legacy plan.');
  const efforts = ['small','medium','large'];
  const plans = [], labels = [], cardPlans = [];
  for (const n of repo ? cards : []) {
    let issue;
    try {
      if (board.use === 'cairvio') issue = { comments: readComments(board, ghRun, n), labels: readCard(board, ghRun, n).labels.map((name) => ({ name })) };
      else {
        const r = ghRun(['issue','view',String(n),'--repo',repo,'--json','comments,labels'], undefined, {timeout: 20000});
        issue = r.status === 0 ? JSON.parse(r.stdout) : null;
      }
    } catch { issue = null; }
    if (!issue) throw Error('Cannot verify the current plan for #' + n + '. Retry when the board is available.');
    const plan = latestPlan(issue.comments);
    if (plan ? !plan.approvedOn : !legacy) throw Error('An approved plan is required for #' + n + '.');
    if (plan) {
      plans.push('#' + n + '\n' + plan.body);
      const unwrapped = unwrapBoardPlan(plan.body);
      cardPlans.push({ cardNumber: n, body: plan.body, unwrappedText: unwrapped.text, touches: unwrapped.touches, approvedOn: plan.approvedOn, commentId: plan.commentId ?? null });
    }
    for (const l of issue.labels ?? []) labels.push(/^effort:\s*(\w+)/i.exec(l.name)?.[1]?.toLowerCase());
  }
  return { plans, cardPlans, effort: efforts.findLast(e => labels.includes(e)) ?? null };
}

/**
 * Collects reviewable approved decisions and deterministic freshness inputs from local history (read-only, zero-allocation).
 * Never exposes private local amendments, unapproved builder proposals, or other sessions to the reviewer prompt.
 */
function reviewDecisionInputs(dir, { topic, cards, boardRepo, cardPlans, legacy, home }) {
  const mainDir = mainOf(dir);
  const sessionId = sessionIdOf(mainDir, topic);
  const projectRoot = standalone?.projectRoot ?? mainDir;
  const decisionRefs = [];
  let unavailableLocalDecisions = 0;
  let baselineSig = [];
  let declarationSig = [];
  let resolutionSig = [];
  let linkSig = [];

  const view = sessionId ? readSessionView(projectRoot, { sessionId, home }) : null;
  const decisionResolutions = {};
  if (view) {
    let idx = 0;
    const seenCardNums = new Set();
    const cardsWithRecordedDecisions = new Set();
    const privateRevIds = new Set();
    const store = openHistoryStore(projectRoot, { home, readonly: true });
    try {
      if (store.exists) {
        const sess = store.getSession(sessionId);
        for (const r of sess?.revisions ?? []) {
          if (r.kind === 'local_amendment' || r.provenance === 'local_amendment') {
            privateRevIds.add(r.revisionId);
          }
        }
        for (const cv of view.cardViews) {
          const allCardDecs = store
            .listDecisions({ boardRepo: cv.boardRepo, cardNumber: cv.cardNumber })
            .filter((d) => d.boardRepo === cv.boardRepo && d.cardNumber === cv.cardNumber && (!d.sessionId || d.sessionId === sessionId));
          if (allCardDecs.some((d) => d.status !== 'proposed')) {
            cardsWithRecordedDecisions.add(cv.cardNumber);
          }
          for (const d of allCardDecs) {
            if (d.status === 'approved' || d.status === 'rejected' || d.status === 'superseded') {
              const kind = d.evidence?.kind === 'departure' ? 'departure' : 'idea';
              resolutionSig.push([cv.cardNumber, d.decisionId, d.status, d.authority, kind, d.supersedesDecisionId ?? null]);
              decisionResolutions[d.decisionId] = {
                status: d.status,
                cardNumber: cv.cardNumber,
                kind,
                supersedesDecisionId: d.supersedesDecisionId ?? null,
                location: typeof d.evidence?.location === 'string' ? d.evidence.location : null,
              };
            }
          }
        }
      }
    } finally {
      store.close();
    }

    for (const cv of view.cardViews) {
      seenCardNums.add(cv.cardNumber);
      const activeRev = cv.activeRevision ?? cv.pinnedRevision ?? null;
      // Finding 4: never silently switch to a newer approved board plan; require explicit reconciliation.
      if (cv.latestBoardPlan?.needsReconciliation && cv.latestBoardPlan.isApproved) {
        throw Error(
          `Board plan for #${cv.cardNumber} changed (${activeRev?.revisionId?.slice(0, 8) ?? 'none'} -> ${cv.latestBoardPlan.revisionId.slice(0, 8)}). ` +
          `Reconcile explicitly before review or delivery: cairvio board --plan-adopt ${cv.cardNumber} --session ${sessionId} --revision ${cv.latestBoardPlan.revisionId}`,
        );
      }
      // Finding 4 (6.2.1): also compare the live GitHub board plan against the active local revision,
      // even if the newer board revision has not been captured into local SQLite yet.
      const liveCardPlan = cardPlans.find((cp) => cp.cardNumber === cv.cardNumber);
      if (liveCardPlan && activeRev) {
        const liveCanonical = canonicalizePlan({
          text: liveCardPlan.unwrappedText || String(liveCardPlan.body ?? '').trim(),
          paths: liveCardPlan.touches ?? [],
        });
        if (liveCanonical.digest !== activeRev.digest) {
          throw Error(
            `Live board plan for #${cv.cardNumber} differs from active local revision ${activeRev.revisionId.slice(0, 8)} (uncaptured board update). ` +
            `Capture the updated board plan and reconcile explicitly with cairvio board --plan-adopt ${cv.cardNumber} --session ${sessionId} --revision <new-rev-id>.`,
          );
        }
      }
      baselineSig.push({
        boardRepo: cv.boardRepo,
        cardNumber: cv.cardNumber,
        pinnedRevId: cv.pinnedRevision?.revisionId ?? null,
        activeRevId: activeRev?.revisionId ?? null,
        activeDigest: activeRev?.digest ?? null,
        activeApproved: activeRev?.isApproved ?? false,
        latestApprovedRevId: cv.latestApprovedBoardPlan?.revisionId ?? null,
      });
      // Finding 2: only share authorized public board-plan decisions (sessionId === null AND backed by a public planRevisionId).
      // Local card-level or session-level proposals (even if approved) stay private and increment unavailableLocalDecisions.
      for (const d of cv.effectiveDecisions) {
        if (d.sessionId != null || !d.planRevisionId || privateRevIds.has(d.planRevisionId)) {
          unavailableLocalDecisions++;
          continue;
        }
        idx++;
        decisionRefs.push({
          ref: `D${idx}`,
          cardNumber: cv.cardNumber,
          decisionId: d.decisionId,
          statement: d.statement,
          reason: d.reason,
        });
      }
      // Track declarations and resolutions in freshness digest without leaking private text into prompts.
      for (const p of cv.pendingProposals) {
        declarationSig.push([cv.cardNumber, p.decisionId, p.status, p.kind, p.supersedesDecisionId ?? null]);
      }
      for (const am of cv.pendingAmendments) {
        declarationSig.push([cv.cardNumber, am.revisionId, am.digest]);
      }
      for (const st of cv.staleAssumptions) {
        linkSig.push([st.fromDecisionId, st.relation, st.targetDecisionId, st.targetStatus]);
      }
    }

    // Fall back to approved plan text ONLY for cards with zero recorded decisions in SQLite (never resurrect rejected ones).
    for (const cp of cardPlans) {
      if (cardsWithRecordedDecisions.has(cp.cardNumber)) continue;
      if (seenCardNums.has(cp.cardNumber) && decisionRefs.some((r) => r.cardNumber === cp.cardNumber)) continue;
      for (const item of extractDecisionsFromText(cp.body)) {
        if (item.hintStatus !== 'approved') continue;
        idx++;
        decisionRefs.push({
          ref: `D${idx}`,
          cardNumber: cp.cardNumber,
          decisionId: null,
          statement: item.statement,
          reason: item.reason,
        });
      }
    }
    // Also fall back to legacy spec when a tracked session has no board plans and no recorded decisions yet.
    if (!cardPlans.length && legacy && decisionRefs.length === 0 && cardsWithRecordedDecisions.size === 0) {
      for (const item of extractDecisionsFromText(legacy)) {
        if (item.hintStatus !== 'approved') continue;
        idx++;
        decisionRefs.push({
          ref: `D${idx}`,
          cardNumber: cards[0] ?? null,
          decisionId: null,
          statement: item.statement,
          reason: item.reason,
        });
      }
    }
  } else {
    let idx = 0;
    for (const cp of cardPlans) {
      for (const item of extractDecisionsFromText(cp.body)) {
        if (item.hintStatus !== 'approved') continue;
        idx++;
        decisionRefs.push({
          ref: `D${idx}`,
          cardNumber: cp.cardNumber,
          decisionId: null,
          statement: item.statement,
          reason: item.reason,
        });
      }
    }
    if (!cardPlans.length && legacy) {
      for (const item of extractDecisionsFromText(legacy)) {
        if (item.hintStatus !== 'approved') continue;
        idx++;
        decisionRefs.push({
          ref: `D${idx}`,
          cardNumber: cards[0] ?? null,
          decisionId: null,
          statement: item.statement,
          reason: item.reason,
        });
      }
    }
  }

  // Exclude timestamps, check events, report outputs, and findings from the freshness digest.
  const decisionInputDigest = digest({
    v: REVIEW_CONTRACT_VERSION,
    sessionId,
    boardRepo,
    baselineSig,
    decisionRefs: decisionRefs.map((r) => [r.ref, r.cardNumber, r.decisionId, r.statement]),
    declarationSig,
    resolutionSig,
    linkSig,
    unavailableLocalDecisions,
  });
  const decisionResolutionDigest = digest(resolutionSig);

  return {
    sessionId,
    decisionRefs,
    unavailableLocalDecisions,
    decisionInputDigest,
    decisionResolutionDigest,
    decisionResolutions,
  };
}

export function reviewContext(dir, { tree = treeOf(dir), base, home } = {}) {
  const config = readConfig(dir);
  const levelsPath = join(dir, standalone?.levelsFile ?? FILE);
  const levels = readLevels(existsSync(levelsPath) ? readFileSync(levelsPath, 'utf8') : null, (config.checks ?? []).map(c => c.name));
  const optional = (...args) => { try { return git(dir, ...args); } catch { return null; } };
  const topic = git(dir, 'branch','--show-current');
  if (!topic) throw Error('Review requires a session branch.');
  const setting = name => optional('config','--get','branch.' + topic + '.' + name);
  base ??= changeBase(optional);
  if (!base) throw Error('Cannot determine the review base.');
  const names = git(dir,'diff','--no-renames','--name-only','-z',base,tree).split('\0').filter(Boolean);
  const present = git(dir,'diff','--no-renames','--diff-filter=ACMR','--name-only','-z',base,tree).split('\0').filter(Boolean);
  if (envFiles(present).length) throw Error('Remove tracked environment files before review.');
  const size = changeSize(parseNumstat(git(dir,'diff','--no-renames','--numstat',base,tree)));
  const cards = (setting('card') ?? '').split(',').map(Number).filter(n => Number.isSafeInteger(n) && n > 0);
  const legacy = specOf(mainOf(dir), topic, dir);
  const { plans, cardPlans, effort } = requirements(config.board, cards, legacy);
  const agreed = legacy || (cards.length ? '' : agreedPlan(dir, topic));
  if (agreed) plans.push(agreed);
  const sensitive = sensitiveFiles(names, config.sensitive?.paths ?? [], matchesAny);
  const security = !!setting('kitSecurity') || plans.some(securityYes);
  const hot = new Set(comingBack(shippedRecords(dir)).files.map(f => f.file));
  const decision = reviewDue({size, effort, label: needs(levels.process.review, effort ?? 'medium'),
    at: levels.reviewAt, back: names.filter(f => hot.has(f)), security, sensitive, names,
    shared: names.filter(f => matchesAny(f, config.review?.shared ?? []))});
  const scope = digest([topic, cards, plans]);
  const boardRepo = config.board?.repo ?? config.repo ?? null;
  const decInputs = reviewDecisionInputs(dir, { topic, cards, boardRepo, cardPlans, legacy, home });
  let modelsText = read(join(dir, 'workflow/config/models.json'));
  if (!modelsText && standalone?.home) {
    const rawUser = read(join(standalone.home, 'config.json'));
    if (rawUser) {
      try {
        const u = JSON.parse(rawUser);
        modelsText = JSON.stringify({
          models: u?.models ?? null,
          assignments: u?.assignments ?? null,
          overrides: u?.overrides ?? null,
          defaultProfile: u?.defaultProfile ?? null,
          profiles: u?.profiles ?? null,
          retry: u?.retry ?? null,
          localCoding: u?.localCoding ?? null,
        });
      } catch { modelsText = rawUser; }
    }
  }
  const key = digest([REVIEW_CONTRACT_VERSION, base, tree, scope, decision, effort, security, sensitive, modelsText, decInputs.decisionInputDigest]);
  const ctx = {
    ...decision,
    key,
    scope,
    base,
    tree,
    topic,
    cards,
    boardRepo,
    plans,
    size,
    effort,
    security: security || !!sensitive.length,
    reviewContractVersion: REVIEW_CONTRACT_VERSION,
    pages: ownMap(dir) ? writtenPages(config.map) : [],
    ...decInputs,
  };
  return { ...ctx, stands: (look) => stands(dir, ctx, look) };
}
