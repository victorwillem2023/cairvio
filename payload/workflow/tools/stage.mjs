#!/usr/bin/env node
// Where the project is and what stage comes next, in a line or two (/next runs it first): the first version built and nothing
// says where it runs (/launch), a card that must come before the first deploy, a launch plan with nobody to tell (/market), a week
// shipped without a retro (/retro), a working first version nobody asked yet whether AI could make better (/advise ai), and the roadmap's own stage and sign (docs/company/ROADMAP.md). Facts only (the board, docs/decisions/*-launch.md, docs/market/MARKET.md, git); the rules are in
// lib/stage.mjs. A board that cannot be reached leaves its rules out. Prints nothing when there is nothing to say.
//   cairvio stage
//   cairvio stage --enter run|market   show how to start the run (/launch) or market (/market) stage in Cairvio
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listCards } from './lib/board.mjs';
import { shipping } from './lib/retro.mjs';
import { BEFORE_DEPLOY, readRoadmap, stageNudges } from './lib/stage.mjs'; import { MAIN, ORIGIN_MAIN } from './lib/branch.mjs';
import { ghRun } from './lib/gh.mjs';
import { readConfig } from './lib/config.mjs';
import { standalone } from './lib/standalone.mjs';

const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).trim(); } catch { return null; } };
process.chdir(standalone?.projectRoot ?? (git('rev-parse', '--show-toplevel') ?? '.'));
const config = readConfig();
const board = config.board;

const enterAt = process.argv.indexOf('--enter');
if (enterAt >= 0) {
  const stage = process.argv[enterAt + 1];
  if (!['run', 'market'].includes(stage)) { console.error('Say which stage: --enter run (where it runs, /launch) or --enter market (/market).'); process.exit(1); }
  console.log(`stage: ${stage} is available directly in Cairvio (use cairvio skill guides${stage === 'run' ? ' and cairvio module add deploy|production --scaffold' : ' and /market'}).`);
  process.exit(0);
}

const run = (args, input) => ghRun(args, input); // lib/gh.mjs
let cards = null;
try { if (board?.project || board?.use === 'cairvio') cards = listCards(board, run, { wholeText: true }).filter((c) => c.column); } catch { cards = null; }

const milestone = board?.labels?.milestone?.[0];
const done = (c) => c.state !== 'open' || c.column === 'Done';
const v1 = cards && milestone ? cards.filter((c) => c.labels.includes(milestone)) : null;
const decisions = existsSync('docs/decisions') ? readdirSync('docs/decisions') : [];
const log = git('log', MAIN, '--first-parent', '--since=9.weeks', '--format=%cI%x09%s') ?? '';
const commits = log.split('\n').filter(Boolean).map((l) => { const [date, ...rest] = l.split('\t'); return { date, subject: rest.join('\t') }; });
const weeks = shipping(commits, new Date()).weeks;
const roadmapAt = 'docs/company/ROADMAP.md';
const roadmapChanged = existsSync(roadmapAt) ? git('log', '-1', '--format=%ct', '--', roadmapAt) : null;
const roadmap = existsSync(roadmapAt) ? { ...readRoadmap(readFileSync(roadmapAt, 'utf8')), daysSinceChange: roadmapChanged ? Math.floor((Date.now() / 1000 - Number(roadmapChanged)) / 86400) : 0 } : null;
// the last retro: the mark `npm run retro` leaves (git config workflow.lastRetro), or a commit that names one, the newer of them
const retroMark = Date.parse(git('config', 'workflow.lastRetro') ?? '') / 1000;
const retroCommit = Number(git('log', MAIN, '-1', '--format=%ct', '--grep=retro of week', '-i') || NaN);
const lastRetro = [retroMark, retroCommit].filter((t) => Number.isFinite(t)).sort((a, b) => b - a)[0] ?? null;

const facts = {
  firstVersion: v1 ? { total: v1.length, open: v1.filter((c) => !done(c)).length } : null,
  beforeDeploy: (cards ?? []).filter((c) => !done(c) && BEFORE_DEPLOY.test(`${c.title}\n${c.body ?? ''}`)).map((c) => ({ number: c.number, title: c.title })),
  launched: decisions.some((f) => /-launch\.md$/.test(f)),
  marketPage: existsSync('docs/market/MARKET.md'),
  aiConsidered: decisions.some((f) => /-ai\.md$/.test(f)),
  installed: Object.fromEntries(['launch', 'market', 'retro', 'advise'].map((p) => [p, standalone?.runtimeRoot ? existsSync(join(standalone.runtimeRoot, 'payload', '.claude', 'skills', p, 'SKILL.md')) : existsSync(join('.claude', 'skills', p, 'SKILL.md'))])),
  shippedThisWeek: weeks.at(-1)?.features ?? 0,
  roadmap,
  daysSinceRetro: lastRetro ? Math.floor((Date.now() / 1000 - Number(lastRetro)) / 86400) : null,
};
const lines = stageNudges(facts);
if (lines.length) console.log(lines.map((l) => `stage: ${l}`).join('\n'));
