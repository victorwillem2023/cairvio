#!/usr/bin/env node
// Run one independent pass on the gated change. Repairs stay with the builder in /work or /build.
import './lib/nowindow.mjs';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { reviewContext, reviewFile } from './lib/reviewcontext.mjs';
import { launchReview } from './lib/reviewer.mjs';
import { gatePassed, loadReview, nextStep, recordVerdict, saveReview } from './lib/reviewstate.mjs';
import { standalone } from './lib/standalone.mjs';
import { captureCheckEvidence } from './lib/history-session.mjs';
import { mainOf } from './lib/sessionclaims.mjs';
import { execFileSync } from 'node:child_process';

function run(dir, { shouldRun = false, builder } = {}) {
  const ctx = reviewContext(dir);
  let state = loadReview(dir);
  let step = nextStep(ctx,state);
  if (!gatePassed(dir,ctx.tree,ctx.base)) throw Error(standalone ? 'Run cairvio gate on the current files first.' : 'Run npm run gate on the current files first.');
  if (step === 'skip') return console.log('Review skipped. No required trigger.');
  if (step === 'review' || step === 'recheck') {
    console.log('Independent ' + step + ' required. ' + ctx.why.join(', '));
    if (!shouldRun) throw Error(standalone ? 'Run cairvio review --run [builder] in the session.' : 'Run node workflow/tools/review.mjs --run [builder] in the session.');
    const started = Date.now();
    const verdict = launchReview(dir,ctx,state.history.at(-1),builder);
    if (reviewContext(dir).key !== ctx.key) throw Error('The review inputs changed. Run checks again.');
    state = recordVerdict(ctx,state,verdict,Math.ceil((Date.now()-started)/1000));
    saveReview(dir,state);
    step = nextStep(ctx,state);
    try {
      let head = null;
      try { head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { /* ignore */ }
      captureCheckEvidence(standalone?.projectRoot ?? dir, {
        mainDir: mainOf(dir),
        worktreeDir: dir,
        topic: ctx.topic,
        kind: 'review',
        candidateTree: ctx.tree,
        candidateCommit: head,
        reviewKey: ctx.key,
        status: step,
        summary: {
          findings: verdict.findings.length,
          blocks: verdict.findings.filter((f) => f.action === 'block').length,
          owners: verdict.findings.filter((f) => f.action === 'owner').length,
          advice: verdict.findings.filter((f) => f.action === 'advice').length,
          uncertainty: verdict.uncertainty,
        },
        origin: 'review',
      });
    } catch { /* best-effort */ }
  }
  const last = state.history.at(-1);
  console.log('Review ' + step + '. Repairs used: ' + state.repairs + '/2.');
  console.log(JSON.stringify(last,null,2));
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
    claim(lock);
    try { run(dir, { shouldRun: at >= 0, builder }); }
    finally { rmSync(lock); }
  } catch (e) { console.error('Review stopped. ' + e.message); process.exitCode = 1; }
}
