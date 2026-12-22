#!/usr/bin/env node
// Opt-in build loop: one approved implementation turn, deterministic validation, targeted repairs and independent review.
import './lib/nowindow.mjs';
import { cmd } from './lib/standalone.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runBuildLoop } from './lib/buildrunner.mjs';

function parse(args) {
  const opts = { dryRun: false, json: false, resume: false, confirmRemote: false, allowRedBaseline: false, profile: undefined, card: undefined, ackHold: undefined };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--resume') opts.resume = true;
    else if (a === '--confirm-remote') opts.confirmRemote = true;
    else if (a === '--allow-red-baseline') opts.allowRedBaseline = true;
    else if (a === '--ack-hold') { const v = args[++i]; if (!v || v.startsWith('--')) throw new Error('--ack-hold needs a hold ID'); opts.ackHold = v; }
    else if (a.startsWith('--ack-hold=') && a.length > 11) opts.ackHold = a.slice(11);
    else if (a === '--profile') { const v = args[++i]; if (!v || v.startsWith('--')) throw new Error('--profile needs a profile name'); opts.profile = v; }
    else if (a.startsWith('--profile=') && a.length > 10) opts.profile = a.slice(10);
    else if (a.startsWith('--')) throw new Error('Unknown option ' + a);
    else if (opts.card === undefined) opts.card = a;
    else throw new Error('Unexpected argument ' + a);
  }
  if (opts.card === undefined) throw new Error(`Usage: ${cmd('build:loop <approved-card> [--profile <name>] [--dry-run] [--json] [--resume] [--confirm-remote]')}`);
  return opts;
}

function human(r) {
  const lines = [];
  lines.push(`build:loop ${r.status}${r.reason ? ' (' + r.reason + ')' : ''}${r.profile ? ' - profile ' + r.profile : ''}`);
  if (r.message) lines.push('  ' + r.message);
  if (r.detail) lines.push('  ' + r.detail);
  if (r.decisionSummary) {
    for (const l of String(r.decisionSummary).split(/\r?\n/)) lines.push('  ' + l);
  }
  if (r.proposalErrors?.length) lines.push('  proposal recording errors: ' + r.proposalErrors.join('; '));
  if (r.holdId) lines.push('  hold ID: ' + r.holdId + ' (resume after inspection with --resume --ack-hold ' + r.holdId + ')');
  if (r.tasks) r.tasks.forEach((files, i) => lines.push('  task ' + (i + 1) + '  ' + files.join(', ')));
  if (r.dryRun) {
    for (const [name, route] of Object.entries(r.routes ?? {})) {
      if (route.error) lines.push(`  ${name}: unavailable - ${route.error}${route.fieldPath ? ' [' + route.fieldPath + ']' : ''}`);
      else lines.push(`  ${name}: ${route.role} -> ${route.hostId} (${route.local ? 'local' : 'remote'}, effort=${route.effort}, cap=${route.outputCap ?? 'provider'}, timeout=${route.timeoutSeconds ? route.timeoutSeconds + 's' : 'role'})`);
    }
    const b = r.budgets ?? {};
    if (b.retry) lines.push(`  retry: maxRetries=${b.retry.maxRetries} maxMinutes=${b.retry.maxMinutes} targeted=${b.retry.targeted ? 'on' : 'off'} continuations=${b.retry.maxContinuations}`);
    if (b.localCoding) lines.push(`  localCoding: ceiling=${b.localCoding.maxEffort} cap=${b.localCoding.maxOutputTokens}${b.localCoding.difficultRetry ? ` raised=${b.localCoding.difficultRetry.maxOutputTokens} uses=${b.localCoding.difficultRetry.maxUses}` : ''}`);
    if (r.allowedPaths?.length) lines.push('  allowed files: ' + r.allowedPaths.join(', '));
    if (r.missing?.length) lines.push('  missing capabilities: ' + r.missing.map((m) => `${m.route}${m.field ? ' ' + m.field : ''}: ${m.error ?? m.reason}`).join('; '));
    if (r.dirtyFiles?.length) lines.push('  dirty workspace files: ' + r.dirtyFiles.join(', '));
  }
  if (r.counters) lines.push(`  attempts: dispatches=${r.counters.dispatches} repairs=${r.counters.repairs} raised=${r.counters.raised} compilerCorrections=${r.counters.compilerCorrections}`);
  if (r.usage) {
    const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
    if (r.usage.total > 0) {
      const parts = [`${fmt(r.usage.input)} in`, `${fmt(r.usage.output)} out`];
      if (r.usage.cacheRead > 0) parts.push(`${fmt(r.usage.cacheRead)} cache-read`);
      if (r.usage.cacheWrite > 0) parts.push(`${fmt(r.usage.cacheWrite)} cache-write`);
      if (r.usage.reasoning > 0) parts.push(`${fmt(r.usage.reasoning)} reasoning`);
      const unmeasured = r.usage.unmeasuredCalls > 0 ? `; ${r.usage.unmeasuredCalls} call(s) unmeasured` : '';
      lines.push(`  tokens: ${fmt(r.usage.total)} ${unmeasured ? 'measured' : 'total'} (${parts.join(', ')}${unmeasured})`);
    } else if (r.usage.promptChars > 0) {
      lines.push(`  prompts: ~${fmt(Math.round(r.usage.promptChars / 4))} est. tokens (${fmt(r.usage.promptChars)} chars; host reported no token counts)`);
    }
  }
  if (r.remaining) lines.push(`  remaining: repairs=${r.remaining.repairs} raised=${r.remaining.raised} timeMs=${r.remaining.timeMs}`);
  if (r.reviewHistory?.length) lines.push(`  reviews: ${r.reviewHistory.map((x) => x.action).join(', ')}`);
  if (r.status === 'passed') lines.push('  Owner verification is required before commit, push or ship.');
  if (r.handoff) lines.push('  Handoff: ' + (r.handoff.reason ?? r.handoff.message ?? 'inspect the frozen candidate'));
  return lines.join('\n');
}

async function main(args) {
  const opts = parse(args);
  const report = await runBuildLoop(opts);
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else console.log(human(report));
  if (report.ok || report.dryRun) process.exitCode = 0;
  else process.exitCode = 1;
}

const isMain = import.meta.main || (Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href);
if (isMain) {
  main(process.argv.slice(2)).catch((error) => { console.error('build:loop stopped. ' + error.message); process.exitCode = 1; });
}
