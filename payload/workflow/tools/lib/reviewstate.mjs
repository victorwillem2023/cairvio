// Worktree-local evidence. Unfinished repairs survive chat changes and cannot be reset by changing a file.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { reviewContext, reviewFile } from './reviewcontext.mjs';
import { gatePassOf, shipPassOf, untrackedInputs } from './shippass.mjs';
import { standalone } from './standalone.mjs';

export const LIMIT = 2;
export function loadReview(dir) {
  const file = reviewFile(dir);
  if (!existsSync(file)) return {history:[], repairs:0};
  const state = JSON.parse(readFileSync(file,'utf8'));
  if (!Array.isArray(state.history) || !Number.isInteger(state.repairs)) throw Error('Invalid review record. Resolve before continuing.');
  return state;
}
export function saveReview(dir, state) {
  const file = reviewFile(dir);
  const tmp = file + '.' + process.pid;
  writeFileSync(tmp, JSON.stringify(state), { mode:0o600 });
  renameSync(tmp, file);
}

export function nextStep(ctx, state) {
  const last = state.history.at(-1);
  if (last?.key === ctx.key) {
    if (last.findings.some(f => f.action === 'owner')) return 'owner';
    if (last.findings.some(f => f.action === 'block')) return state.repairs >= LIMIT ? 'owner' : 'repair';
    return 'ready';
  }
  if (last?.findings.some(f => f.action !== 'advice')) {
    if (ctx.scope !== last.scope) return 'review';
    if (state.repairs >= LIMIT || last.findings.some(f => f.action === 'owner')) return 'owner';
    return 'recheck';
  }
  return ctx.due ? 'review' : 'skip';
}

export function recordVerdict(ctx, state, verdict, seconds) {
  const step = nextStep(ctx,state);
  if (!['review','recheck'].includes(step)) throw Error('No review pending: ' + step);
  const {key, tree, scope} = ctx;
  const entry = { ...verdict, key, tree, scope, seconds, recheck:step === 'recheck' };
  return { history:[...state.history,entry], repairs:entry.recheck ? state.repairs + 1 : 0 };
}

export function gatePassed(dir, tree, base, { extraBases = [] } = {}) {
  if (shipPassOf(dir) === tree) return true;
  if (base === undefined) return gatePassOf(dir)?.split(' ')[0] === tree;
  const recorded = gatePassOf(dir);
  const inputs = untrackedInputs(dir);
  if (recorded === [tree, base, '', inputs].join(' ')) return true;
  if (standalone && recorded) {
    const passKey = standalone.passKeyFor ? standalone.passKeyFor(dir) : (standalone.passKey ?? '');
    const bases = [...new Set([base, ...extraBases].filter(Boolean))];
    const suffix = ` ${inputs} ${passKey}`;
    if (recorded.endsWith(suffix)) {
      for (const b of bases) {
        const prefix = `${tree} ${b} `;
        if (!recorded.startsWith(prefix)) continue;
        const flagStr = recorded.slice(prefix.length, recorded.length - suffix.length);
        const tokens = flagStr.split(' ').filter(Boolean);
        let ok = tokens.includes('--all');
        for (let i = 0; ok && i < tokens.length; i++) {
          if (tokens[i] === '--all' || tokens[i] === '--ship') continue;
          if (tokens[i] === '--base' && tokens[i + 1] === b) { i++; continue; }
          ok = false;
        }
        if (ok) return true;
      }
    }
  }
  return false;
}

export function requireReview(dir, opts) {
  const ctx = reviewContext(dir);
  const state = loadReview(dir);
  const step = nextStep(ctx,state);
  if (!gatePassed(dir,ctx.tree,ctx.base,opts)) throw Error('Run the gate on the current files before handover or finish. Review pending.');
  if (step === 'skip') return;
  if (step !== 'ready')
    throw Error('Review pending (' + step + '). Follow the independent review step in /build in ' + dir + ' before handover or finish.');
  const last = state.history.at(-1);
  console.log('Independent review passed. Repair rounds: ' + state.repairs + '. Uncertainty: ' + last.uncertainty);
}

export function reviewMetrics(state) {
  const {history} = state;
  const findings = history.flatMap(h => h.findings);
  return {
    reviews:history.length, repairs:history.filter(h => h.recheck).length,
    seconds:history.reduce((s,h) => s+h.seconds,0),
    cost:history.length && history.every(h => Number.isFinite(h.cost)) ? history.reduce((s,h) => s+h.cost,0) : null,
    blocks:findings.filter(f => f.action === 'block').length,
    advice:findings.filter(f => f.action === 'advice').length,
    owners:findings.filter(f => f.action === 'owner').length,
    architecture:findings.filter(f => f.action === 'block' && ['two-ways','messier','rule-copied'].includes(f.kind)).length
  };
}
