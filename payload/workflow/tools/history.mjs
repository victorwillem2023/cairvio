#!/usr/bin/env node
// Offline local plan history review, decision graph, and local export/restore:
//   cairvio history --card 42 [--repo owner/name] [--json] [--details]
//   cairvio history --session <id> [--json] [--details]
//   cairvio history --graph [--card 42] [--repo owner/name] [--json] [--details]
//   cairvio history --export <file>
//   cairvio history --restore <file> [--force]
import './lib/nowindow.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCardReport, buildSessionReport } from './lib/history-diff.mjs';
import { buildDecisionGraph, renderDecisionGraph } from './lib/history-graph.mjs';
import { renderHistoryReport } from './lib/history-render.mjs';
import { exportHistoryBundle, restoreHistoryBundle } from './lib/history-transfer.mjs';
import { standalone } from './lib/standalone.mjs';

const USAGE = 'Usage: cairvio history --card <n> | --session <id> | --graph [--card <n>] | --export <file> | --restore <file> [--force] [--json] [--details]';

export function runHistoryCli(args, projectRoot) {
  const value = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const json = args.includes('--json');
  const details = args.includes('--details');
  const hasGraph = args.includes('--graph');
  const hasExport = args.includes('--export');
  const hasRestore = args.includes('--restore');
  const cardArg = value('--card');
  const sessionArg = value('--session');
  const repoArg = value('--repo');

  if (hasExport) {
    const outFile = value('--export');
    if (!outFile || outFile.startsWith('-')) throw new Error(USAGE);
    const res = exportHistoryBundle(projectRoot, { outFile });
    if (json) console.log(JSON.stringify(res, null, 2));
    else console.log(`history: exported ${res.counts.events} events, ${res.counts.decisions} decisions to ${res.outFile} (sha256:${res.checksum.slice(0, 12)})`);
    return res;
  }

  if (hasRestore) {
    const inFile = value('--restore');
    if (!inFile || inFile.startsWith('-')) throw new Error(USAGE);
    const res = restoreHistoryBundle(projectRoot, { inFile, force: args.includes('--force') });
    if (json) console.log(JSON.stringify(res, null, 2));
    else console.log(`history: restored ${res.counts.events} events, ${res.counts.decisions} decisions from ${res.inFile}`);
    return res;
  }

  if (hasGraph) {
    let cardNumber = null;
    if (cardArg !== undefined) {
      const n = Number(String(cardArg).replace(/^#/, ''));
      if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`Invalid card number: ${cardArg}. ${USAGE}`);
      cardNumber = n;
    }
    const graph = buildDecisionGraph(projectRoot, { boardRepo: repoArg ?? null, cardNumber });
    if (json) console.log(JSON.stringify(graph, null, 2));
    else console.log(renderDecisionGraph(graph, { details }));
    return graph;
  }

  if ((cardArg && sessionArg) || (!cardArg && !sessionArg)) {
    throw new Error(USAGE);
  }
  let report;
  if (cardArg !== undefined) {
    const n = Number(String(cardArg).replace(/^#/, ''));
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`Invalid card number: ${cardArg}. ${USAGE}`);
    report = buildCardReport(projectRoot, { boardRepo: repoArg ?? null, cardNumber: n });
  } else {
    if (!sessionArg || sessionArg.startsWith('-')) throw new Error(USAGE);
    report = buildSessionReport(projectRoot, { sessionId: sessionArg });
  }

  if (json) console.log(JSON.stringify(report, null, 2));
  else console.log(renderHistoryReport(report, { details }));
  return report;
}

const isMain = import.meta.main || (Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href);
if (isMain) {
  const root = standalone?.projectRoot ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  try {
    runHistoryCli(process.argv.slice(2), root);
  } catch (err) {
    console.error(`history: ${err.message}`);
    process.exitCode = 1;
  }
}
