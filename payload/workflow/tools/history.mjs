#!/usr/bin/env node
// Offline, read-only local plan history review:
//   cairvio history --card 42 [--repo owner/name] [--json] [--details]
//   cairvio history --session <id> [--json] [--details]
import './lib/nowindow.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCardReport, buildSessionReport } from './lib/history-diff.mjs';
import { renderHistoryReport } from './lib/history-render.mjs';
import { standalone } from './lib/standalone.mjs';

const USAGE = 'Usage: cairvio history --card <number> [--repo owner/name] [--json] [--details] | --session <id> [--json] [--details]';

export function runHistoryCli(args, projectRoot) {
  const value = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const json = args.includes('--json');
  const details = args.includes('--details');
  const cardArg = value('--card');
  const sessionArg = value('--session');
  const repoArg = value('--repo');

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
