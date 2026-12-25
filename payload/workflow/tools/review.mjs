#!/usr/bin/env node
// Run one independent pass on the gated change. Repairs stay with the builder in /work or /build.
import './lib/nowindow.mjs';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { reviewContext, reviewFile } from './lib/reviewcontext.mjs';
import { launchReview } from './lib/reviewer.mjs';
import { askOwner, checkDecisionReadiness, finalizeReviewPass, flushPendingEvidence, gatePassed, loadReview, nextStep, sanitizeReviewEntryForOutput, saveReview } from './lib/reviewstate.mjs';
import { lookBefore, unlooked } from './lib/reviewstands.mjs';
import { standalone } from './lib/standalone.mjs';

function run(dir, { shouldRun = false, builder, by } = {}) {
  const flushed = flushPendingEvidence(dir);
  if (!flushed.ok) throw Error(`Pending review evidence write could not be saved (${flushed.error}). Fix local history and retry.`);
  const ctx = reviewContext(dir);
  let state = loadReview(dir);
  let step = nextStep(ctx,state);
  if (!gatePassed(dir,ctx.tree,ctx.base)) throw Error(standalone ? 'Run cairvio gate on the current files first.' : 'Run npm run gate on the current files first.');
  if (step === 'skip') {
    console.log('Review skipped. No required trigger.');
    const readiness = checkDecisionReadiness(dir, { reviewSkipped: true });
    if (readiness.summaryText) console.log(readiness.summaryText);
    return;
  }
  if (step === 'review' || step === 'recheck') {
    console.log('Independent ' + step + ' required. ' + ctx.why.join(', '));
    if (!shouldRun) throw Error(standalone ? 'Run cairvio review --run [builder] in the session.' : 'Run node workflow/tools/review.mjs --run [builder] in the session.');
    const started = Date.now();
    // another reviewer than the owner's is only for when theirs said nothing about these very files
    if (by && state.silent?.key !== ctx.key) throw Error('--by is only for when the reviewer the owner chose gave no answer on these files. Run review --run without it first.');
    let verdict;
    try { verdict = launchReview(dir,ctx,lookBefore(dir,ctx,state.history.at(-1)),builder,{ by }); }
    catch (e) {
      if (e.noAnswer && !by) saveReview(dir, { ...state, silent: { key: ctx.key, model: e.noAnswer } });
      throw e;
    }
    if (by) {
      verdict = { ...verdict, insteadOf: state.silent.model };
      console.log('Reviewed by ' + verdict.model + ', because ' + state.silent.model + ' gave no answer. Say so to the owner.');
    }
    const finalized = finalizeReviewPass(dir, {
      ctx,
      state,
      verdict,
      seconds: Math.ceil((Date.now() - started) / 1000),
      origin: 'review',
    });
    state = finalized.state;
    step = finalized.step;
    if (!finalized.evidenceRecorded) {
      console.error(`Warning: review passed locally, but saving local history evidence failed (${finalized.evidenceError}). Retry saving evidence before finish.`);
    }
  }
  const over = step === 'owner' ? unlooked(dir, ctx, state.history) : null, newest = state.history.at(-1);
  const last = over ? { ...newest, findings: [...newest.findings.filter((f) => f.action !== 'advice'), over] } : newest;
  console.log('Review ' + step + '. Repairs used: ' + state.repairs + '/2.');
  if (step === 'owner') {
    const readiness = checkDecisionReadiness(dir);
    if (readiness.summaryText) console.log(readiness.summaryText);
  }
  console.log(JSON.stringify(sanitizeReviewEntryForOutput(last),null,2));
  if (step === 'owner') console.log(askOwner(ctx.topic));
  if (step === 'ready') console.log('This holds for as long as the change stays the same, also after a commit or when main moves. Leave the advice for the owner: changing something now costs another look.');
  if (step !== 'ready') process.exitCode = step === 'repair' ? 2 : 3;
}

function claim(lock) {
  const create = () => writeFileSync(lock,String(process.pid),{flag:'wx'});
  try { create(); } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const owner = Number(readFileSync(lock,'utf8'));
    if (!Number.isSafeInteger(owner) || owner <= 0) throw Error('Review lock has no owner. Check ' + lock);
    try { process.kill(owner,0); } catch (err) {
      if (err.code !== 'ESRCH') throw err;
      if (readFileSync(lock,'utf8') !== String(owner)) throw e;
      rmSync(lock);
      return create();
    }
    throw Error('Another review is running.');
  }
}

const isMain = import.meta.main || (Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href);
if (isMain) {
  try {
    const dir = process.cwd();
    const lock = reviewFile(dir) + '.lock';
    const args = process.argv.slice(2), at = args.indexOf('--run');
    const raw = at >= 0 ? args[at + 1] : undefined;
    const builder = raw && !raw.startsWith('--') ? raw.replace(/^builder=/, '') : undefined;
    const other = args.indexOf('--by'), by = other >= 0 ? args[other + 1] : undefined;
    if (other >= 0 && (!by || by.startsWith('--'))) throw Error('--by needs the name of a model role.');
    claim(lock);
    try { run(dir, { shouldRun: at >= 0, builder, by }); }
    finally { rmSync(lock); }
  } catch (e) { console.error('Review stopped. ' + e.message); process.exitCode = 1; }
}
