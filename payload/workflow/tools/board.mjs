#!/usr/bin/env node
// The backlog board from the command line (npm run board -- ...), on lib/board.mjs; settings: `board` in workflow/config/board.json.
//   --init                       makes what the config describes and GitHub lacks: labels, the project (when board.project is not set; the number is
//                                written into the config), the columns. Safe to run again.
//   --labels                     the labels the config allows, grouped (types, areas, effort, feasibility); /idea reads this
//   --gaps                       the app map's gap and weak ends no open card is on (with the map module; nothing without)
//   --map [--all]                the worksheet (with the map module): open cards by column with the app map ends they are on, and the map's hygiene problems
//   --check                      which columns from the config the project lacks, open cards with no type label, and config labels the repo lacks
//   --add "<title>" --label <type> [--label <name>]... [--body-file <file>] [--column "<column>"]   a new card (Backlog by default)
//   --move <number> "<column>"   move a card          --block <number> "<reason>"   to Blocked, the reason as a comment
//   --show <number>              a card's title, column, labels and text; a "code:" line when it is likely to change a file the code's state points at (lib/cardcode.mjs),
//                                its "flow:" line, a "feel:" line for a ui card on a gesture or motion when the app is used on a phone, and a
//                                "needs first:" line with the open cards its "Depends on:" line names
//   --search "<words>"           cards (open and closed) whose title or text has the words: number, title, column
//   --next [n]                   the n (5) startable cards to build next: first-version cards first, then value for the effort (lib/rank.mjs),
//                                the effort counted as what such cards really took here once enough shipped (lib/shipped.mjs); under a card a
//                                "code:" line only for an existing clean-up prerequisite (lib/cardcode.mjs)
//   --focus [--all]              the focus block: where the picked one stands, or the best blocks to pick from (one theme each, lib/focus.mjs)
//   --focus "<theme>" [n,m]      picks a block (its proposed cards, or the ones named); --focus --add <n>[,m] puts more cards in it;
//                                --focus --clear drops it. While a block is picked, --next offers only its cards
//   --focus                      with the app map, goals come first: a kind of request or a part of the app with a count of how far it is, and
//                                code health with its numbers (--focus "<goal id>" picks one; --all every goal; --areas the blocks by area)
//   --add ... --unsorted         a card the agent made on its own: it waits for the owner's yes; --unsorted lists those, --accept <n,m|all> lets them in
//   --expire [--yes]             cards untouched for eight weeks, not of high value: listed, and closed with --yes
//   --together [n,m]             which of the cards to start (or the ones named) go together: in one session, one after another, or side by side;
//                                one card: whether it fits beside the work running
//   --today                      the free room filled (lib/today.mjs): one /work command for today, and what waits after it
//   --room                       whether one more piece of work may be started (the limit board.wip; a session's cards count once): exit code 3 when not
//   --stopped "<line>"           where this session stopped and what comes next: the next --next starts with it
//   --sweep ["<theme>" [--from n]]   every open card for a full clean-up (/sweep): the count per theme, or one theme's cards, 25 at a
//                                time, each with what it lacks (area, type, value, effort) and how long it is untouched
//   --triage                     the view for /tidy: too much in progress, cards waiting for you, stalled or long-blocked work, the inbox,
//                                cards without a value, likely duplicates, an old backlog to prune; and the focus (lib/triage.mjs)
//   --graph                      which card needs which, as a tree (a "Depends on: #n" line in a card's text; lib/cardgraph.mjs)
//   --plan [--finish "<line>"]   the picked goal's plan: its cards in waves (what they need first, no two in a wave on one file;
//                                lib/goalplan.mjs), its finish line (--finish writes it), what waits outside it, and how much it grew
//   --later <n> "<what>"         work noticed while building that the goal does not need: a "maybe later" comment on #n
//   --park <n,m>                 cards made along the way that the goal's finish line does not need: out of the goal, offered when it is done
//   --focus --gather [--all]     the open cards that look like they belong to the picked goal and are not in it, best first, each with why
//                                (lib/goalcards.mjs); --focus --not <n,m>: not this goal's, never offered for it again
//   --focus --split [--yes | --none | "<name>: <n,m>"...]   a goal too big for one go in parts, one after another: the proposal, taken
//                                with --yes, or your own; --next offers only the part now
//   --touches <number> "<paths>" writes card <number>'s "Touches" line: the files it will change, for the plan and today's work
//   --depends <number> <n,m>     card <number> needs #n and #m done first: writes or extends its "Depends on:" line
//   --rate <number> value high   set one label of a group (value, effort, feasibility) and take off its others
//   --undepend <number> <n,m>    takes #n and #m off that line (both print the full list the card ends up with)
//   --close <number> "<reason>"  close a card the owner decided against, the reason as its last comment
//   --move-to <owner/name> <n,m> [--project <number>] [--go]   cards to another repo's board (a part split off): what would move;
//                                with --go made there in the same columns, links rewritten both ways, the old ones closed and taken off
//   --inbox                      open issues not on the board yet (feedback, error alerts); --adopt <number> --label <type>... puts one on it
// A failure prints one plain sentence and exits 1.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderTriage, triage, triageLine } from './lib/triage.mjs';
import { changeBody, relabelCard, commentCard, missingLabels, unlabelCard, adoptCard, closeCard, createCard, dependCard, touchCard, savePlan, readPlan, moveCard, rateCard, blockCard, readCard, searchCards, cardsSaying, checkBoard, initBoard, labelGroups, listCards, BoardError } from './lib/board.mjs';
import { inbox, rankCards, STARTABLE, TO_SORT, TOOL_ISSUES, topTie, waitingCards } from './lib/rank.mjs';
import { cardGraph, cardTag, dependsElsewhere, dependsOn, freshlyUnlocked, isDone, needsLine, renderTree } from './lib/cardgraph.mjs';
import { ghRun } from './lib/gh.mjs';
import { moveCards } from './lib/cardmove.mjs';
import { MAIN, ORIGIN_MAIN } from './lib/branch.mjs';
import { STOPPED_FILE, staleCards, stoppedLines } from './lib/stopped.mjs';
import { codeHotspots, recentFixes, shippedRecords } from './lib/codestate.mjs';
import { backLine, fixStreaks, scatterLine, streakLine } from './lib/hotspots.mjs';
import { addSkip, MAX_SKIPS, partKey, quietParts, readSeen, readSkips, readSkipsSinceLook } from './lib/stepskip.mjs';
import { anatomyLine, pageStates, planCards, slug } from './lib/anatomy.mjs';
import { archLine, listProposals } from './lib/proposals.mjs';
import { codeTest } from './lib/lang.mjs';
import { matchesAny } from './lib/glob.mjs';
import { areaFiles, calibrate, comingBack, sizedEffort as sizedEffortOf, smallAreas, withSized } from './lib/shipped.mjs';
import { flowLine, flowsFor, flowsOf } from './lib/flows.mjs';
import { boardBrief, boardColumns, boardText } from './lib/boardtext.mjs'; import { IN_WINDOW, toWindow } from './lib/inwindow.mjs';
import { codeAdvice, feelLine, filesNamed, shapeEvidence } from './lib/cardcode.mjs'; import { onPhone, surfacesOf } from './lib/surfaces.mjs';
import { together, togetherAnswer, togetherLines } from './lib/together.mjs'; import { claimOf, looksLikeFile, touchedPaths } from './lib/claims.mjs'; import { growthLine, growthOf, planLines, waveLine, wavesOf } from './lib/goalplan.mjs'; import { mainOf, neverIn, resolverFor, sessionClaims } from './lib/sessionclaims.mjs'; import { afterWords, besideLine, today, todayLines } from './lib/today.mjs'; import { currentPart, gatherFor, gatherLines, laterCards, laterLines, laterNotes, partLine, splitGoal, splitLines } from './lib/goalcards.mjs';
import { balanceLine, expired, focusLine, focusState, goalCount, goalLine, healthGoal, HEALTH, labelGoal, proposeBlocks, renderBlocks, renderGoals, renderSweep, roomLines, roomToStart, sourcesFor, suggestGoals, sweepGroups, toSort, upkeepDue, urgentOutside, whereYouWere } from './lib/focus.mjs';
import { fileFor, readConfig, updateConfig } from './lib/config.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { linkedRepos, parseCardRef } from './lib/workspace.mjs';
import { captureBoardPlanSave, findPendingPartialSave, recordLocalAmendment } from './lib/history-capture.mjs';
import { proposeDecision, resolveDecision } from './lib/history-decisions.mjs';
import { adoptBoardPlanRevision } from './lib/history-session.mjs';
import { openHistoryStore } from './lib/history-store.mjs';

const root = standalone?.projectRoot ?? join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// where a goal is picked and planned: /tidy focus, or the command itself in a lean install without /tidy
const FOCUS_STEP = standalone || existsSync(join(root, '.claude', 'skills', 'tidy')) ? '/tidy focus' : inMode`npm run board -- --focus`;
const mapLib = (file) => (standalone
  ? (standalone.modules?.includes('map') ? join(standalone.runtimeRoot, 'modules/map/payload/workflow/tools/lib', file) : '')
  : join(root, 'workflow', 'tools', 'lib', file));
const run = (args, input, o) => ghRun(args, input, o); // lib/gh.mjs

// The cards each session folder carries (branch.<topic>.card, kept by workflow/scripts/session.mjs), for the limit on work in
// progress (lib/focus.mjs roomToStart): [{ topic, cards, finished }]. Read once per run; no git, no sessions: every card counts.
let sessionsNow;
let sessionsRepos = [];
const sessionCards = (repos = sessionsRepos) => (sessionsNow ??= (() => {
  const git = (cwd, ...args) => { try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim(); } catch { return null; } };
  const fromDir = (cwd, alias = null) => {
    const defBranch = alias ? (git(cwd, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')?.replace(/^origin\//, '') || (git(cwd, 'rev-parse', '--verify', MAIN) ? MAIN : 'master')) : MAIN;
    return (git(cwd, 'worktree', 'list', '--porcelain') ?? '').split(/\r?\n\r?\n/).filter((b) => b.trim()).slice(1).flatMap((block) => {
      const dir = /^worktree (.+)$/m.exec(block)?.[1]?.trim();
      const topic = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1]?.trim();
      if (!dir || !topic || !existsSync(dir)) return [];
      const cards = (git(cwd, 'config', '--get', `branch.${topic}.card`) ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0)
        .map((n) => (alias ? `${alias}#${n}` : n));
      // without a card only the folder can say: finished when nothing is loose and its commits are on its default branch (what session.mjs --clean takes away)
      const finished = !cards.length && git(dir, 'status', '--porcelain') === '' && git(cwd, 'merge-base', '--is-ancestor', topic, defBranch) !== null
        && (git(cwd, 'reflog', 'show', '--format=%H', `refs/heads/${topic}`) ?? '').split('\n').filter(Boolean).length > 1;
      return [{ topic: alias ? `${alias}/${topic}` : topic, cards, finished }];
    });
  };
  return [...fromDir(root), ...repos.filter((r) => r.absPath && existsSync(r.absPath)).flatMap((r) => fromDir(r.absPath, r.alias))];
})());

const argv = process.argv.slice(2);
const value = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const values = (name) => argv.flatMap((a, i) => (a === name && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
const usage = 'Use --init, --labels, --map, --gaps, --check, --add "<title>" --label <type>, --move <number> "<column>", --block <number> "<reason>", --show <number>, --search "<words>", --next [n], --focus ["<theme>" [n,m] | --add <number> | --clear], --sweep ["<theme>"], --graph, --depends <number> <n,m>, --undepend <number> <n,m>, --rate <number> value|effort <word>, --triage, --close <number> "<reason>", --inbox or --adopt <number> --label <type>, --tag or --untag <number> "<label>", --comment <number> "<text>", --list ["<label>"], --where, --copy-from github, --compare github, --use cairvio|github [--empty|--anyway], --export <file>, --restore <file>.';

function cardNumber(s) {
  const n = Number(String(s ?? '').replace(/^#/, ''));
  if (!Number.isInteger(n) || n <= 0) throw new BoardError(`"${s ?? ''}" is not a card number. ${usage}`);
  return n;
}

// The picked focus, the stopping note and the health numbers last seen live in git's common folder: no commit, and every
// session folder of the project reads the same ones.
function commonFile(name) {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
  return join(resolve(root, common), name);
}
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const focusFile = () => commonFile('workflow-focus.json');
function readFocus() {
  const f = readJson(focusFile());
  return f?.theme && Array.isArray(f.cards) ? f : null;
}
// what the effort labels really cost here, once enough cards shipped (lib/shipped.mjs calibrate); read once per run
let measuredNow;
const measured = () => (measuredNow ??= (() => { const m = calibrate(shippedRecords(root)); return m.cost || Object.keys(m.areas).length ? m : null; })());
// a card's effort once its area's measure is counted (lib/shipped.mjs sizedEffort)
const sizedEffort = (board, label, labels) => sizedEffortOf(label, labels, measured()?.areas, labelGroups(board).effort);
const focusOptions = (board) => ({ areas: board.labels?.areas ?? [], firstVersion: board.labels?.milestone?.[0], size: board.focusSize ?? 5, measured: measured() });
/** Only advertise an existing prerequisite while choosing a card. Investigate the other signals on --show. */
function codeLines(config, cards, open) {
  return new Map([...codeAdvices(config, cards, open)].filter(([, a]) => a.card).map(([n, a]) => [n, a.line]));
}
/** The same, each as lib/cardcode.mjs gives it ({ file, kind, line }): the file is what the trouble spots' figure is about. */
function codeAdvices(config, cards, open, { useQuiet = true } = {}) {
  const spots = codeHotspots(root, config, { n: 12 });
  const records = shippedRecords(root);
  const health = config.board.health ?? HEALTH;
  const quiet = useQuiet ? quietParts(readSeen(root), records, { health }) : new Set();
  const o = { spots, records, areas: config.board.labels?.areas ?? [], open, health, quiet, back: comingBack(records).files };
  return new Map(cards.map((c) => [c.number, codeAdvice(c, o)]).filter(([, a]) => a?.line));
}
const upkeepOf = (board, all) => upkeepDue(all, { health: board.health ?? HEALTH, every: board.upkeepEvery ?? 8 });

/** Today's health numbers, from the gate's baseline and the flaky list: what a code health goal brings down. */
function healthNumbers(config) {
  const base = readJson(join(root, config.baseline ?? 'workflow/tools/baseline.json')) ?? {};
  const n = (x) => (Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x).length : 0);
  let flaky = 0;
  try { flaky = n(readJson(commonFile('workflow-flaky.json'))); } catch { /* no git: no list */ }
  return { 'files over the size limit': n(base.sizes), 'long functions': n(base.functions), 'functions copied': n(base.copies), 'import circles': n(base.cycles), 'files without a test': n(base.untested), 'flaky tests': flaky };
}

/**
 * The goals to choose from, by where the phase says they come from (lib/focus.mjs DIRECTION; `direction.goals` in
 * workflow/levels.json overrides): the app map's kinds of request and parts (lib/goals.mjs, with the map module), code
 * health with its numbers, and once people use the app what they reported and what the running app reports.
 */
async function gatherGoals(config, all) {
  const board = config.board;
  const levels = readJson(join(root, standalone?.levelsFile ?? 'workflow/levels.json')) ?? {};
  const sources = sourcesFor(levels.phase ?? levels.preset ?? 'production', levels.direction?.goals);
  const goals = [];
  const lib = mapLib('goals.mjs');
  let mapped = null;
  if ((sources.includes('requests') || sources.includes('parts')) && lib && existsSync(lib) && existsSync(join(root, 'docs', 'flow', 'map.js'))) {
    try {
      const { loadFlow } = await import(pathToFileURL(mapLib('worksheet.mjs')).href);
      mapped = (await import(pathToFileURL(lib).href)).mapGoals(loadFlow(root), all, { plans: anatomyPlans() });
    } catch { /* a map that cannot be read gives no goals; npm run board -- --map says what is wrong with it */ }
  }
  for (const s of sources) {
    if (s === 'signals') goals.push(labelGoal('signals', 'What the running app reports', all, board.signalLabels ?? ['alert', 'error', 'incident']));
    if (s === 'feedback') goals.push(labelGoal('feedback', 'What your users reported', all, [board.feedbackLabel ?? 'feedback']));
    if (s === 'requests') goals.push(...(mapped ?? []).filter((g) => g.kind === 'request'));
    if (s === 'parts') goals.push(...(mapped ?? []).filter((g) => g.kind === 'part'));
    if (s === 'health' || s === 'bugs') {
      // what the state of the code says (lib/hotspots.mjs): the first suggestions go into the code health goal's notes, and an
      // area with several open bugs is a goal of its own (stabilise it before building more on it)
      const bugs = all.filter((c) => !isDone(c) && c.column && c.labels.includes('bug')).map((c) => ({ number: c.number, area: (board.labels?.areas ?? []).find((a) => c.labels.includes(a)) ?? null }));
      const spots = codeHotspots(root, config, { bugs });
      if (s === 'bugs') for (const h of spots.filter((x) => x.kind === 'bug-cluster')) {
        const area = bugs.find((b) => h.what.includes(String(b.area ?? 'no area').replace(/^area:\s*/i, '')))?.area;
        const g = labelGoal(`bugs:${String(area ?? 'none').replace(/^area:\s*/i, '').toLowerCase().replace(/\W+/g, '-')}`, `Stabilise ${String(area ?? 'the cards with no area').replace(/^area:\s*/i, '')}: its open bugs`, all.filter((c) => c.labels.includes('bug') && (area ? c.labels.includes(area) : !(board.labels?.areas ?? []).some((a) => c.labels.includes(a)))), ['bug']);
        // a goal like the others, never "due": it is offered beside the product's own goals, not before them
        goals.push({ ...g, kind: 'bugs', due: false, notes: [h.principle], area });
      }
      if (s === 'health') {
        const g = healthGoal(all, healthNumbers(config), readJson(commonFile('workflow-health-seen.json')), { health: board.health ?? HEALTH, every: board.upkeepEvery ?? 8 });
        goals.push({ ...g, area: board.health ?? HEALTH, notes: [...g.notes, ...spots.filter((x) => x.kind !== 'bug-cluster' && x.kind !== 'fix-streak').slice(0, 3).map((x) => `${x.what} (${x.principle.split(':')[0]})`)] });
      }
    }
  }
  return goals.filter((g) => g.total > 0 || g.kind === 'request');
}

/** --focus: shows the picked goal or block, or the ones to pick from; with a name picks one; --add and --clear change it. */
async function focusCommand(config, all) {
  const board = config.board;
  const at = argv.indexOf('--focus');
  const word = argv[at + 1];
  const now = readFocus();
  if (word === '--clear') { rmSync(focusFile(), { force: true }); console.log(now ? `board: the focus "${now.theme}" is dropped; --next offers every card again` : 'board: no focus was picked'); return; }
  if (word === '--add') {
    if (!now) throw new BoardError(`No focus is picked yet: ${cmd('board --focus')} shows what to pick from.`);
    // one card or several: --focus --add 590 or --focus --add 590,593,595
    const ns = String(argv[at + 2] ?? '').split(',').map(cardNumber);
    const shut = ns.filter((n) => !all.some((c) => c.number === n && c.state === 'open'));
    if (shut.length) throw new BoardError(`#${shut.join(', #')} ${shut.length === 1 ? 'is not an open card' : 'are not open cards'}.`);
    // a parked card put in again is not parked any more; until the finish line is written the plan is still being made, so
    // what goes in is part of it, not growth (lib/goalplan.mjs growthOf)
    const picked = now.finish || !Array.isArray(now.picked) ? now.picked : [...new Set([...now.picked, ...ns])];
    // a goal in parts: what joins it joins the part now (the last one when all are built), so --next and the part line count it
    const cur = now.parts?.length ? currentPart(now.parts, all, now.parked ?? []) : -1;
    const into = !now.parts?.length ? -1 : cur < 0 ? now.parts.length - 1 : cur;
    const parts = into < 0 ? now.parts : now.parts.map((p, i) => ({ ...p, cards: i === into ? [...new Set([...p.cards, ...ns])] : p.cards.filter((n) => !ns.includes(n)) }));
    writeFileSync(focusFile(), JSON.stringify({ ...now, cards: [...new Set([...now.cards, ...ns])], picked, parked: (now.parked ?? []).filter((n) => !ns.includes(n)), parts }, null, 2) + '\n');
    console.log(`board: #${ns.join(', #')} ${ns.length === 1 ? 'is' : 'are'} in the focus "${now.theme}" now`);
    return;
  }
  if (word === '--not') {
    if (!now?.goal) throw new BoardError(`No goal is picked, so no card can be left out of one: ${cmd('board --focus')} shows what to pick from.`);
    const ns = String(argv[at + 2] ?? '').split(',').map(cardNumber);
    const no = notThis();
    writeFileSync(notThisFile(), JSON.stringify({ ...no, [now.goal]: [...new Set([...(no[now.goal] ?? []), ...ns])] }, null, 2) + '\n');
    console.log(`board: #${ns.join(', #')} ${ns.length === 1 ? 'is' : 'are'} not of the goal "${now.theme}": never offered for it again`);
    return;
  }
  const goals = await gatherGoals(config, all);
  const blocks = proposeBlocks(all, focusOptions(board));
  if (word === '--gather' || word === '--split') {
    const f = now?.goal ? focusNow(board, all, goals) : null;
    if (!f) throw new BoardError(`No goal is picked: ${cmd('board --focus')} shows what to pick from (/tidy focus).`);
    if (word === '--gather') console.log(gatherLines(await gathered(board, all, goals, f), now.theme, { shown: argv.includes('--all') ? Infinity : 15 }).join('\n'));
    else await splitCommand(board, all, now, f, argv.slice(at + 2));
    return;
  }
  if (word && !word.startsWith('--')) { await pickFocus(config, all, goals, blocks, word, argv[at + 2]); return; }
  const f = focusNow(board, all, goals);
  if (f && !f.finished) {
    console.log(f.line);
    for (const c of f.state.left) console.log(`  #${c.number} ${c.title} (${c.why})`);
    for (const l of f.extra) console.log(l.replace(/^next goal: /, '').replace(/ \([^()]*\)$/, '')); // (this is the focus step already)
    if (now.goal) for (const l of await goalCardLines(board, all, goals, f)) console.log(l);
    // what comes after it, without dropping it: --all lists the other goals (or blocks) to pick from next
    const others = goals.filter((g) => g.left > 0 && g.id !== now.goal);
    if (argv.includes('--all')) {
      if (others.length && !argv.includes('--areas')) console.log(`after this one:\n${renderGoals(suggestGoals(others), others).split('\n').filter((l) => !l.startsWith('(')).join('\n')}`);
      else console.log(`after this one:\n${renderBlocks(blocks.filter((b) => b.theme !== now.theme), upkeepOf(board, all), { health: board.health ?? HEALTH, show: 4 })}`);
    }
    console.log(`(${argv.includes('--all') ? '' : 'what comes after it: --focus --all; '}another one now: ${cmd('board --focus "<goal or theme>"')}; none: --focus --clear)`);
    return;
  }
  if (f) console.log(`focus: "${now.theme}" is done${f.state.check.length ? ` (#${f.state.check.map((c) => c.number).join(', #')} still wait for you to try)` : ''}. Pick the next one:`);
  const live = goals.filter((g) => g.left > 0);
  if (live.length && !argv.includes('--areas')) console.log(renderGoals(argv.includes('--all') ? live : suggestGoals(goals), goals));
  else console.log(renderBlocks(blocks, upkeepOf(board, all), { health: board.health ?? HEALTH, show: argv.includes('--all') ? 99 : 4 }));
}

/** The picked focus as it stands: { state, line, finished, extra, cards } (a goal is measured again, so its count moves), or null. */
function focusNow(board, all, goals) {
  const now = readFocus();
  if (!now) return null;
  const g = now.goal ? goals.find((x) => x.id === now.goal) : null;
  // a parked card stays out, also one the goal itself would take in (its area, its flow page); so do the cards of a later part
  const later = laterCards(now.parts, all, now.parked ?? []);
  const cards = [...new Set([...now.cards, ...(g?.cards ?? [])])].filter((n) => !(now.parked ?? []).includes(n) && !later.includes(n));
  const state = focusState(all, { ...now, cards }, focusOptions(board));
  const say = { sessions: sessionCards() }; // the work in progress by session folder, as --room counts it
  if (!g) return { state, cards, later, plan: [], line: focusLine(state, say), finished: state.finished, extra: [] };
  // what is left, without the parked cards: they wait for after the goal, so they never hold it open
  const parkedOpen = (now.parked ?? []).filter((n) => (g.cards ?? []).includes(n) && all.some((c) => c.number === n && !isDone(c))).length;
  const left = Math.max(0, g.left - parkedOpen);
  const stuck = state.finished && left > 0 && !later.length;
  // said at the top of --next (withinFocus): the goal cannot move, so its next step comes before any card or clean-up
  const extra = stuck ? [`next goal: nothing of this goal can be started (${g.uncarded || left} thing${(g.uncarded || left) === 1 ? '' : 's'} left ${g.uncarded ? 'with no card yet' : 'on cards that wait'}${g.notes[0] ? `, ${g.notes[0]}` : ''}): make ${g.uncarded ? 'those cards' : 'what they wait for'}, or finish it and pick the next goal (${FOCUS_STEP})`] : [];
  const part = partLine(now.parts, all, now.parked ?? []);
  return { state, cards, later, plan: g.plan ?? [], line: `${goalLine({ ...g, left }, state, say)}${part ? `; ${part}` : ''}`, finished: state.finished && left === 0 && !later.length, extra };
}

// The cards the owner said are not a goal's (--focus --not): { <goal id>: [n] }, in git's common folder like the focus.
const notThisFile = () => commonFile('workflow-gather-no.json');
const notThis = () => readJson(notThisFile()) ?? {};

/** The open cards that look like they belong to the picked goal and are not in it (lib/goalcards.mjs gatherFor). `f`: focusNow(). */
async function gathered(board, all, goals, f) {
  const now = readFocus();
  if (!now?.goal || !f) return [];
  const g = goals.find((x) => x.id === now.goal) ?? { name: now.theme };
  const mine = [...new Set([...f.cards, ...f.later, ...(now.picked ?? [])])];
  return gatherFor(g, all, { mine, skip: [...(now.parked ?? []), ...(notThis()[now.goal] ?? [])], areas: board.labels?.areas ?? [], places: await cardPlaces(), files: writtenFiles(all) });
}

/** How many open cards a goal holds before it is cut in parts (`board.goalSize`, 30: goals of 20 to 30 cards work in one go), and about how many a part holds (`board.partSize`, 10). */
const goalMax = (board) => board.goalSize ?? 30;
const partMax = (board) => Math.min(board.partSize ?? 10, goalMax(board));
const openOf = (all, ns) => ns.filter((n) => all.some((c) => c.number === n && !isDone(c)));

/** The picked goal in parts (lib/goalcards.mjs splitGoal): all its cards, in its plan's order, grouped by where they sit. */
async function proposedSplit(board, all, f) {
  const whole = { ...f, cards: [...new Set([...f.cards, ...f.later])] };
  const plan = goalPlan(all, whole, rankedOf(board, all));
  const order = [...plan.waves.flat().map((x) => x.card), ...whole.cards];
  const open = openOf(all, whole.cards).length;
  // up to goalMax it is one go; your own parts (--focus --split "<name>: <n,m>") still cut a smaller one
  return { open, parts: open > goalMax(board) ? splitGoal(order, { all, places: await cardPlaces(), areas: board.labels?.areas ?? [], size: partMax(board) }) : [] };
}

/** What the goal's own rule missed (gather:, when anything) and a split when it is too big and has no parts: for --focus and a pick. */
async function goalCardLines(board, all, goals, f) {
  const found = await gathered(board, all, goals, f);
  const split = Array.isArray(readFocus()?.parts) ? null : await proposedSplit(board, all, f); // (cut, or kept whole on purpose)
  return [...(found.length ? gatherLines(found, readFocus().theme) : []), ...(split?.parts.length ? splitLines(split.parts, split.open) : [])];
}

/** --focus --split: the parts now, or the proposal; --yes takes it, "<name>: <n,m>" writes your own, --none drops them. */
async function splitCommand(board, all, now, f, args) {
  const save = (parts, said) => {
    writeFileSync(focusFile(), JSON.stringify({ ...now, cards: [...new Set([...now.cards, ...(parts ?? []).flatMap((p) => p.cards)])], parts }, null, 2) + '\n');
    console.log(said);
  };
  // an empty list: the owner keeps it whole, so it is not proposed again for this round of the goal
  if (args[0] === '--none') { save([], `board: "${now.theme}" is kept whole: --next offers all its cards, and no split is proposed again`); return; }
  const own = args.filter((a) => !a.startsWith('--'));
  if (own.length) {
    const parts = own.map((a) => {
      const m = /^(.+?):\s*([#\d,\s]+)$/.exec(a);
      if (!m) throw new BoardError(`"${a}" is no part: write it as "<name>: <n,m>", for example "Offline: 12,15".`);
      return { name: m[1].trim(), cards: m[2].split(/[\s,]+/).filter(Boolean).map(cardNumber) };
    });
    const shut = parts.flatMap((p) => p.cards).filter((n) => !all.some((c) => c.number === n && c.state === 'open'));
    if (shut.length) throw new BoardError(`#${shut.join(', #')} ${shut.length === 1 ? 'is not an open card' : 'are not open cards'}: no part was saved.`);
    save(parts, `board: "${now.theme}" in ${parts.length} parts now; ${partLine(parts, all) || 'every part is done'}`);
    return;
  }
  const { open, parts } = await proposedSplit(board, all, f);
  if (args[0] === '--yes') {
    if (!parts.length) throw new BoardError(`"${now.theme}" has ${open} open cards: small enough for one go, so there is nothing to split.`);
    save(parts, `board: "${now.theme}" in ${parts.length} parts now; ${partLine(parts, all)}`);
    return;
  }
  if (now.parts?.length) console.log([`parts of "${now.theme}": ${partLine(now.parts, all) || 'all done'}`, ...now.parts.map((p, i) => `  ${i + 1}. ${p.name}: #${p.cards.join(', #')}`), '(cut again: --focus --split --yes takes a new proposal; none: --focus --split --none)'].join('\n'));
  else console.log(splitLines(parts, open).join('\n'));
}

/** Picks a goal (by its id or name) or an area's block: the cards named, else the goal's or the block's own. */
async function pickFocus(config, all, goals, blocks, name, numbers) {
  const board = config.board;
  const low = name.toLowerCase();
  const named = String(numbers ?? '').split(/[\s,]+/).filter((x) => x && !x.startsWith('--'));
  // `picked`: the cards it had then, so what it takes in later is counted (lib/goalplan.mjs growthOf)
  // the same goal or block picked again while it runs keeps its finish line, its parked cards and when it was picked; once it
  // was done, picking it again is a new round
  const was = readFocus();
  const running = was && !focusNow(board, all, goals)?.finished;
  const again = (focus) => running && (focus.goal ? was.goal === focus.goal : !was.goal && was.theme === focus.theme);
  const save = (focus, said) => {
    // what it holds from the start: the cards named and the goal's own (focusNow takes those in too), never counted as growth
    const start = [...new Set([...focus.cards, ...(goals.find((x) => x.id === focus.goal)?.cards ?? [])])];
    const kept = again(focus) ? { picked: was.picked ?? start, since: was.since, finish: was.finish, parked: was.parked, parts: was.parts } : { picked: start, since: new Date().toISOString().slice(0, 10) };
    // picked again while it runs: the cards added to it (gathered, --add) and its parts' cards stay in it, unless cards are named
    const held = again(focus) ? [...(named.length ? [] : was.cards), ...(was.parts ?? []).flatMap((p) => p.cards)] : [];
    writeFileSync(focusFile(), JSON.stringify({ ...focus, ...kept, cards: [...new Set([...focus.cards, ...held])].filter((n) => !(kept.parked ?? []).includes(n)) }, null, 2) + '\n');
    console.log(said);
  };
  const g = goals.find((x) => x.id.toLowerCase() === low || x.name.toLowerCase() === low);
  if (g) {
    const cards = named.length ? named.map(cardNumber) : g.cards;
    // the numbers as they are now: the goal is due again when one of them is worse than this
    if (g.kind === 'health') writeFileSync(commonFile('workflow-health-seen.json'), JSON.stringify(healthNumbers(config), null, 2) + '\n');
    save({ theme: g.name, goal: g.id, cards }, `board: the goal is "${g.name}" now (${goalCount(g)}): ${cards.length ? cards.map((n) => `#${n}`).join(', ') : 'no card yet'}${g.uncarded ? `; ${g.uncarded} thing${g.uncarded === 1 ? '' : 's'} left with no card yet` : ''}. --next offers only its cards until it is done; new cards wait.`);
    // what the goal's own rule missed, and whether it is too big for one go: said at once, so nothing is forgotten
    const lines = await goalCardLines(board, all, goals, focusNow(board, all, goals));
    console.log((lines.length ? lines : ['(nothing else on the board looks like it belongs to this goal, and it is small enough for one go)']).join('\n'));
    return;
  }
  const same = (a) => a.toLowerCase() === low || a.toLowerCase().replace(/^area:\s*/, '') === low;
  const themes = [...new Set([...(board.labels?.areas ?? []), ...blocks.map((x) => x.theme)])];
  const known = themes.find(same);
  if (!known) throw new BoardError(`"${name}" is no goal and no theme of this board. The goals: ${goals.filter((x) => x.left > 0).map((x) => x.id).join(', ') || 'none'}. The themes: ${themes.join(', ')}.`);
  const cards = named.length ? named.map(cardNumber) : (blocks.find((x) => x.theme === known)?.cards ?? []).map((c) => c.number);
  if (!cards.length) throw new BoardError(`No card of "${known}" can be started, so there is no block to pick.`);
  save({ theme: known, cards }, `board: the focus is ${known} now: ${cards.map((n) => `#${n}`).join(', ')}. --next offers only these until they are done; new cards wait in the backlog.`);
}

/** Which places of the app map each card is on (card number -> places), when the project has the map; else an empty map. */
async function cardPlaces() {
  const lib = mapLib('worksheet.mjs');
  const places = new Map();
  if (!lib || !existsSync(lib) || !existsSync(join(root, 'docs', 'flow', 'map.js'))) return places;
  try {
    const { loadFlow, mapEnds } = await import(pathToFileURL(lib).href);
    // only where the code is: a row of a request page says what is asked, not which files change
    for (const e of mapEnds(loadFlow(root)).filter((x) => !x.where.startsWith('What someone asks'))) for (const n of e.cards) places.set(n, [...new Set([...(places.get(n) ?? []), e.where])]);
  } catch { /* a map that cannot be read: the areas decide */ }
  return places;
}

/**
 * The files each card changes, where that is known (lib/claims.mjs): a running session's claim for its cards, else the spec waiting
 * in workflow/specs/ that names the card ("Card: #n"). `held`: what each running session changes. Read once per run.
 */
let claimsNow;
function cardClaims() {
  if (claimsNow) return claimsNow;
  const byCard = new Map(), held = [];
  try {
    const main = mainOf(root); // the waiting specs are the main folder's, also when the board runs in a session folder
    const never = neverIn(main);
    const dir = join(main, standalone?.specDir ?? 'workflow/specs');
    for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.md')) : []) {
      const spec = readFileSync(join(dir, f), 'utf8');
      const line = /^Card:\s*(.+)$/m.exec(spec)?.[1] ?? '';
      // a spec that names no file yet leaves the card to its Touches line
      const files = claimOf({ spec }, never, resolverFor(main));
      // (the cards combined into one commit are inside the line's brackets: every #n counts)
      if (files.length) for (const m of line.matchAll(/#(\d+)/g)) byCard.set(Number(m[1]), files);
    }
    // a session holding nothing yet leaves its cards to their Touches lines (lib/today.mjs reads them)
    for (const s of sessionClaims(main)) { if (s.files.length) { held.push(s); for (const n of s.cards) byCard.set(n, s.files); } }
  } catch { /* no git or no specs: the map, the Touches lines and the areas decide */ }
  return (claimsNow = { byCard, held });
}

/** Each card's Touches line read as a claim is (lib/claims.mjs): short paths made whole, docs and shared files left out. */
function writtenFiles(all) {
  let toClaim = (c) => touchedPaths(c.body);
  try { const main = mainOf(root); const never = neverIn(main); const resolve = resolverFor(main); toClaim = (c) => claimOf({ touches: touchedPaths(c.body) }, never, resolve); } catch { /* no git: as written */ }
  return new Map(all.filter((c) => touchedPaths(c.body).length).map((c) => [c.number, toClaim(c)]));
}

/** The cards that go together among `candidates` (lib/together.mjs), as lines; side by side fills the free room, not a fixed three. */
// the areas whose cards ship at a small card's size here (lib/shipped.mjs): a card there with no effort label groups as small
const smallNow = () => smallAreas(shippedRecords(root));
async function togetherFor(board, all, candidates, { whole = false } = {}) {
  const o = { all, places: await cardPlaces(), areas: board.labels?.areas ?? [], claims: cardClaims().byCard, written: writtenFiles(all), smallAreas: smallNow() };
  // asked the question itself: a card that changes what running work changes waits for it (lib/today.mjs), said first
  const busy = whole ? (await todayFor(board, all, candidates)).after.filter((a) => a.running) : [];
  const free = candidates.filter((c) => !busy.some((a) => a.card === c.number));
  const room = Math.max(2, roomToStart(all, board.wip ?? 2, sessionCards()).room);
  // then every group, what goes alone and what nothing could place; --next: its four best lines
  if (whole) return [...togetherAnswer(free, { ...o, room, repo: board.repo }), ...(busy.length ? [`waits for work in progress: ${busy.map(afterWords).join('; ')}`] : [])];
  return togetherLines(together(free, { ...o, room })).slice(0, 4);
}
/** Today's plan among the cards to start (lib/today.mjs): the free room filled, in the goal's order, checked against the files the running sessions change. */
async function todayFor(board, all, ranked) {
  const { byCard, held } = cardClaims();
  return today(ranked, { all, places: await cardPlaces(), areas: board.labels?.areas ?? [], limit: board.wip ?? 2, sessions: sessionCards(), claims: byCard, written: writtenFiles(all), held, smallAreas: smallNow() });
}

/** Each flow page's clean-up plan (docs/anatomy/<flow>.md, its "Cards:" line): { <flow slug>: [card numbers in order] }. */
function anatomyPlans() {
  const dir = join(root, 'docs', 'anatomy');
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.md') && !/^readme\.md$/i.test(f))
    .map((f) => [slug(f.replace(/\.md$/, '')), planCards(readFileSync(join(dir, f), 'utf8'))]).filter(([, cards]) => cards.length));
}

/**
 * For --next: the cards a card finished in the last days lets start (lib/cardgraph.mjs freshlyUnlocked), first, so a planned
 * card is not lost when its turn comes, even one that still waits for the owner's yes (to sort).
 */
function unlockedLines(all) {
  const shippedAt = Object.fromEntries(shippedRecords(root).flatMap((r) => r.cards.map((n) => [n, r.at])));
  return freshlyUnlocked(all, { startable: STARTABLE, shippedAt }).map(({ card, by }) => `unlocked: ${by.map(cardTag).join(', ')} ${by.length === 1 ? 'is' : 'are'} done, so ${cardTag(card.number)} ${card.title} can start${card.labels.includes(TO_SORT) ? ` (still to sort: /work ${card.number} lets it in and starts it)` : ''}`);
}

/** The stopping note (board --stopped "<text>") and, asked of git now, the finished features not pushed (lib/stopped.mjs). */
function stoppedLine(all = []) {
  let ahead = 0;
  try { ahead = Number(execFileSync('git', ['rev-list', '--count', `${ORIGIN_MAIN}..${MAIN}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim()) || 0; } catch { /* no origin: nothing to say */ }
  return stoppedLines(readJson(commonFile(STOPPED_FILE)), { ahead, done: all.filter(isDone).map((c) => c.number) });
}

/**
 * For --next: "anatomy: ..." when no flow of the code has been looked at yet, or one not for `anatomy.every` (60) days
 * (lib/anatomy.mjs anatomyLine); only where /anatomy is installed. Counting the code files is one `git ls-files`.
 */
function anatomyNote(config) {
  const code = codeCount(config);
  if (!existsSync(join(root, '.claude', 'skills', 'anatomy'))) return archNote(config, code);
  const dir = join(root, 'docs', 'anatomy');
  const pages = existsSync(dir) ? pageStates(readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => ({ name: f.replace(/\.md$/, ''), text: readFileSync(join(dir, f), 'utf8') }))) : [];
  const line = anatomyLine(pages, code, { every: config.anatomy?.every ?? 60 });
  return [...(line ? [line] : []), ...archNote(config, code)];
}

/** The project's code files the gate reads, counted with one `git ls-files` (0 without git). */
function codeCount(config) {
  try { const isCode = codeTest(config); return execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true }).split('\n').filter((f) => f && isCode(f) && matchesAny(f, config.size?.include ?? ['src/**'])).length; } catch { return 0; }
}

/** For --next: "arch: ..." when the architecture needs the owner (lib/proposals.mjs archLine); only where /arch is installed. */
function archNote(config, code) {
  if (!existsSync(join(root, '.claude', 'skills', 'arch'))) return [];
  let baseline = {};
  try { baseline = JSON.parse(readFileSync(join(root, config.baseline ?? 'workflow/tools/baseline.json'), 'utf8')); } catch { /* none yet */ }
  const fs = { existsSync: (p) => existsSync(join(root, p)), readdirSync: (p) => readdirSync(join(root, p)), readFileSync: (p) => readFileSync(join(root, p), 'utf8') };
  const line = archLine({ map: config.modules, proposals: listProposals(fs), baseline, today: new Date().toISOString().slice(0, 10), codeFiles: code });
  return line ? [line] : [];
}

/**
 * For --show: "step back: ..." when the records say a part keeps coming back: a streak of fixes in an area (lib/hotspots.mjs
 * fixStreaks: closed bug cards and shipped bug records, `board.fixStreak`), an area whose ships scatter, or a file repaired
 * twice right after features changed it, or a card that took a third round with the owner (comingBack). The card gets a focused investigation
 * during planning. The records alone cannot decide which change fixes the cause.
 */
function stepBacks(config, all, { quiet = true } = {}) {
  if (config.board.fixStreak === false) return []; // the owner turned the step back off
  const areas = config.board.labels?.areas ?? [];
  const closed = all.filter((c) => c.state === 'closed' && c.labels.includes('bug'))
    .map((c) => ({ card: c.number, area: areas.find((a) => c.labels.includes(a)) ?? null, at: c.closedAt ?? c.updatedAt }));
  const streaks = fixStreaks(recentFixes(root, closed), config.board.fixStreak);
  // a part the records flag counts while it is fresh: its last such ship within 14 days, as the fix streak counts 7
  const fresh = (at) => at && Date.now() - Date.parse(at) <= 14 * 864e5;
  const back = comingBack(shippedRecords(root));
  const name = (a) => String(a).replace(/^area:\s*/i, '');
  // in this order: a run of fixes, an area whose changes spread, a file that keeps coming back after features, a third round
  const found = [
    ...streaks.map((s) => ({ part: name(s.area), what: `${s.fixes.length} fixes in ${name(s.area)} in ${s.days} days (${s.fixes.slice(0, 6).join(', ')})` })),
    ...back.scatter.filter((s) => fresh(s.lastAt)).map((s) => ({ part: name(s.area), what: scatterLine(s) })),
    ...back.files.filter((f) => f.back >= 2 && fresh(f.lastAt)).map((f) => ({ part: f.file, what: backLine(f) })),
    ...back.rounds.filter((r) => fresh(r.at)).map((r) => ({ part: r.part, what: `${r.ship} was sent back ${r.rounds} times in ${r.part}` })),
  ];
  // a part the owner skipped, or whose shape was kept after the short round, stays quiet until a new repair (a bug or code health ship, a closed bug
  // card) touches it (lib/stepskip.mjs); --show still finds it, to say a card's own skip
  if (quiet) {
    const still = quietParts(readSeen(root), [...shippedRecords(root), ...closed.map((c) => ({ at: c.at, type: 'bug', areas: c.area ? [c.area] : [], cards: [c.card] }))], { health: config.board.health ?? HEALTH });
    found.splice(0, found.length, ...found.filter((f) => !still.has(partKey(f.part))));
  }
  if (!found.length) return [];
  return found.map(f => ({ ...f, line: "step back: " + f.what + ". Inspect " + f.part + " during planning and include any needed reshape before the fix." }));
}
/** The step back that falls on this card (its area, or a file it names), or null. */
function stepBackOf(config, c, opts = {}) {
  const area = String((config.board.labels?.areas ?? []).find((a) => c.labels.includes(a)) ?? '').replace(/^area:\s*/i, '');
  const named = filesNamed(`${c.title}\n${c.body ?? ''}`);
  let cards = [];
  try { cards = listCards(config.board, run); } catch { /* no board list: the records alone */ }
  return stepBacks(config, cards, opts).find((f) => f.part === area || named.includes(f.part)) ?? null;
}

/**
 * The picked goal's plan (lib/goalplan.mjs): its cards in waves by what they need and the files they change. Taken in the goal's
 * own order, so of two cards on one file the one that comes first gets the earlier wave: its clean-up plan's order (its flow
 * page's "Cards:" line: the reshaping before fixes on the old shape), then the ranking (`ranked`), then the rest.
 */
function goalPlan(all, f, ranked = []) {
  const written = writtenFiles(all);
  const files = new Map(all.map((c) => [c.number, cardClaims().byCard.get(c.number) ?? written.get(c.number) ?? []]));
  const mine = new Set(f.cards);
  const order = [...new Set([...f.plan.filter((n) => mine.has(n)), ...ranked.map((c) => c.number).filter((n) => mine.has(n)), ...f.cards])];
  return wavesOf(order, { all, files });
}
const rankedOf = (board, all) => rankCards(all, { firstVersion: board.labels?.milestone?.[0], columns: board.columns.filter((c) => STARTABLE.includes(c)), measured: measured() });

/** The picked goal as the triage reads it (lib/triage.mjs): its name, cards and the order to start them, from withinFocus; null without one. */
const goalOf = (focus) => (focus.goal ? { ...focus.goal, ranked: focus.ranked } : null);

/** --plan --finish "<what must work>": the goal's finish line, written before the board is read (it needs no board). */
function saveFinish() {
  const now = readFocus();
  if (!now) throw new BoardError(`No goal is picked: ${cmd('board --focus')} shows what to pick from (/tidy focus).`);
  if (!argv.includes('--finish')) return;
  const finish = value('--finish');
  if (!String(finish ?? '').trim() || String(finish).startsWith('--')) throw new BoardError('--finish needs the finish line: what must work when the goal is done.');
  writeFileSync(focusFile(), JSON.stringify({ ...now, finish: String(finish).trim().slice(0, 400) }, null, 2) + '\n');
  console.log('board: the finish line is written');
}

/** --plan: the goal's plan. */
async function planCommand(config, all) {
  const now = readFocus();
  const f = focusNow(config.board, all, await gatherGoals(config, all));
  console.log(planLines(goalPlan(all, f, rankedOf(config.board, all)), { name: now.theme, finish: now.finish, since: now.since, growth: growthOf(now, f.cards), byNo: new Map(all.map((c) => [c.number, c])) }).join('\n'));
}

/** --park <n,m>: cards made while a goal runs that its finish line does not need: kept out of it, offered when it is done. */
function parkCommand(all) {
  const now = readFocus();
  if (!now) throw new BoardError('No goal is picked, so there is nothing to park a card outside of: it simply waits in the backlog.');
  const ns = String(value('--park') ?? '').split(/[\s,]+/).filter(Boolean).map(cardNumber);
  if (!ns.length) throw new BoardError('--park needs card numbers, for example --park 612,613.');
  const shut = ns.filter((n) => !all.some((c) => c.number === n && c.state === 'open'));
  if (shut.length) throw new BoardError(`#${shut.join(', #')} ${shut.length === 1 ? 'is not an open card' : 'are not open cards'}.`);
  writeFileSync(focusFile(), JSON.stringify({ ...now, cards: now.cards.filter((n) => !ns.includes(n)), parked: [...new Set([...(now.parked ?? []), ...ns])] }, null, 2) + '\n');
  console.log(`board: #${ns.join(', #')} parked: outside the goal "${now.theme}", offered when it is done`);
}

/** The "maybe later: ..." comments builders left on the goal's cards (one search; none when the board cannot be read). */
function notedLater(board, cards, since) {
  try { return laterNotes(cardsSaying(board, run, 'maybe later'), cards, since); } catch { return []; }
}

/**
 * The trouble spots (picture.mjs --trouble, lib/troublemap.mjs) for a card a "code:" or "step back:" line falls on: the parts
 * the records flag, with what keeps coming back there, as a figure for the answer. A file or an area, as the lines name them. Never fails --show.
 */
function troubleMap(config, c, why, named) {
  const tool = standalone?.cliBin ? [standalone.cliBin, 'picture'] : [join(root, 'workflow', 'tools', 'picture.mjs')];
  if (!standalone?.cliBin && !existsSync(tool[0])) return;
  // a step back names an area (one of the board's) or a file; a code: line always a file
  // (the board's areas and the records' own, an area renamed since included)
  const areas = new Set([...(config.board.labels?.areas ?? []), ...shippedRecords(root).flatMap((r) => r.areas ?? [])].map((a) => String(a).replace(/^area:\s*/i, '').toLowerCase()));
  const isFile = (p) => !areas.has(String(p).toLowerCase());
  const input = { card: { number: c.number, title: c.title, url: c.url ?? null }, why, files: named.filter((p) => p && isFile(p)), areas: named.filter((p) => p && !isFile(p)) };
  const r = spawnSync(process.execPath, [...tool, '--trouble', JSON.stringify(input)], { cwd: root, encoding: 'utf8', timeout: 60_000, windowsHide: true });
  // its figure whole (between its two lines), or its one line saying there is none
  const said = String(r.stdout ?? '').split('\n'), from = said.findIndex((l) => l.startsWith('figure:')), to = said.indexOf('end of figure');
  console.log(from < 0 ? `figure: the trouble spots could not be drawn (${r.error?.code ?? 'exit ' + r.status})` : said.slice(from, to < 0 ? from + 1 : to + 1).join('\n'));
}

/**
 * The board as a figure in text (lib/boardtext.mjs), for the answer as it is: what is in progress, what starts now, what waits
 * and why, what comes later, with the goal's cards marked. Nothing to show: one line.
 */
function boardFigure(config, all, ranked, plan, goal, lines, brief = false) {
  const offers = lines.filter((l) => l.startsWith('together, ')).map((l) => l.slice(10));
  const data = boardColumns({ ranked, all, plan, startable: STARTABLE, unsorted: TO_SORT, goal: goal?.cards ?? [], types: config.board.types ?? [], repo: config.board.repo });
  if (brief) {
    const summary = boardBrief(data, all);
    if (summary.length) console.log(['figure:', ...summary, 'end of figure'].join('\n'));
    return;
  }
  // --draw: the answer shows the board, so Cairvio's window draws it when there is one
  if (data && process.argv.includes('--draw') && toWindow('board', { ...data, goal: goal?.name ?? null, offers })) { console.log(IN_WINDOW); return; }
  console.log(data ? ['figure:', ...boardText({ ...data, goal: goal?.name ?? null, offers }), 'end of figure'].join('\n') : 'figure: none, no card is in progress or can start');
}

/** For --next: the ranking kept to the picked focus while it is not finished, and the lines to say around it. */
async function withinFocus(config, all, ranked) {
  const board = config.board;
  const was = whereYouWere(all);
  const room = roomToStart(all, board.wip ?? 2, sessionCards());
  const before = [...stoppedLine(all), ...unlockedLines(all), ...(was ? [`you were on: ${was}`] : []),
    ...(room.room ? [] : [`STOP: ${room.count} pieces of work are in progress and the limit is ${room.limit}: finish or park one before starting another (park: ${cmd('board --move <n> "Ready"')})`])];
  const waiting = toSort(all, TO_SORT).length;
  const sort = waiting ? [`(${waiting} card${waiting === 1 ? '' : 's'} made along the way wait${waiting === 1 ? 's' : ''} for your yes before ${waiting === 1 ? 'it is' : 'they are'} offered: ${cmd('board --unsorted')})`] : [];
  const goals = await gatherGoals(config, all);
  const f = focusNow(board, all, goals);
  const dueGoals = goals.filter((g) => g.due && g.left > 0 && g.id !== readFocus()?.goal);
  const due = dueGoals.length ? [`(due: ${dueGoals.map((g) => `${g.name} (${g.notes.at(-1) ?? goalCount(g)})`).join('; ')}; ${FOCUS_STEP})`] : [];
  if (!f) {
    // the next step itself, at the top: without a goal every card competes, and the owner has to ask for the order
    const hint = ranked.length > 5 ? [`next goal: no goal picked, so ${ranked.length} cards compete: pick what the coming days are about, with its plan (${FOCUS_STEP})`] : [];
    return { ranked, before: [...before, ...hint], after: [...sort, ...due, ...anatomyNote(config)], line: null };
  }
  const parked = readFocus()?.parked?.filter((n) => all.some((c) => c.number === n && !isDone(c))) ?? [];
  const parkedLine = parked.length ? [`(parked while it ran: #${parked.join(', #')}: look at them first for the next goal)`] : [];
  if (f.finished) return { ranked, before: [...before, `next goal: "${readFocus().theme}" is done: pick the next one, with its plan (${FOCUS_STEP})`, ...parkedLine, ...laterLines(notedLater(board, f.cards, readFocus()?.picked ?? readFocus()?.since))], after: [...sort, ...due, ...anatomyNote(config)], line: null };
  const mine = new Set(f.cards);
  // any card (including in a linked child repo) that a goal card transitively depends on is part of the goal
  const { waitsFor: goalWaits } = cardGraph(all);
  const queue = [...f.cards];
  while (queue.length) {
    for (const d of goalWaits.get(queue.shift()) ?? []) if (!mine.has(d)) { mine.add(d); queue.push(d); }
  }
  // a later part of the goal is the goal's, not outside it
  const goalOwn = new Set([...mine, ...f.later]);
  const outside = ranked.filter((c) => !goalOwn.has(c.number) && !c.alias).length;
  const urgent = urgentOutside(all, { cards: [...goalOwn] });
  const after = [
    ...(urgent.length ? [`(outside the focus but urgent: ${urgent.map((c) => `${cardTag(c.number)} ${c.title}`).join('; ')}: a bug of high value)`] : []),
    ...(outside ? [`(${outside} other card${outside === 1 ? '' : 's'} can be started but wait${outside === 1 ? 's' : ''} for a later goal)`] : []), ...sort, ...due, ...anatomyNote(config)];
  // the goal's waves first (lib/goalplan.mjs), then its clean-up plan's order (its flow page's "Cards:" line): the reshaping
  // before fixes on the old shape; linked child repo cards outside the goal come after goal cards so the unified board shows them
  const plan = goalPlan(all, f, ranked);
  const waveAt = new Map(plan.waves.flatMap((w, i) => w.map((x) => [x.card, i])));
  const planAt = (c) => { const i = f.plan.indexOf(c.number); return i < 0 ? Infinity : i; };
  const key = (c) => [mine.has(c.number) ? 0 : 1, waveAt.get(c.number) ?? Infinity, planAt(c)];
  const kept = ranked.filter((c) => mine.has(c.number) || Boolean(c.alias));
  const byKey = (a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] !== y[0] ? x[0] - y[0] : x[1] !== y[1] ? (x[1] < y[1] ? -1 : 1) : x[2] === y[2] ? 0 : x[2] < y[2] ? -1 : 1;
  };
  const focus = readFocus();
  const planSaid = [waveLine(plan), growthLine(growthOf(focus, f.cards)), ...(focus?.goal && !focus.finish ? ['(no finish line written for this goal: /tidy focus writes it with its plan, so new cards know whether they belong in it)'] : [])].filter(Boolean);
  // what the goal's own rule missed, and a goal too big for one go (lib/goalcards.mjs)
  const found = await gathered(board, all, goals, f);
  if (found.length) planSaid.push(`(${found.length} open card${found.length === 1 ? ' looks' : 's look'} like ${found.length === 1 ? 'it belongs' : 'they belong'} to this goal and ${found.length === 1 ? 'is' : 'are'} not in it: ${found.slice(0, 5).map((x) => `#${x.number}`).join(', ')}${found.length > 5 ? ', ...' : ''}; ${FOCUS_STEP} gathers them)`);
  const open = openOf(all, [...f.cards, ...f.later]).length;
  if (focus?.goal && !Array.isArray(focus.parts) && open > goalMax(board)) planSaid.push(`(this goal has ${open} open cards, too many for one go: ${FOCUS_STEP} cuts it in parts)`);
  return { ranked: [...kept].sort(byKey), before: [...before, f.line, ...f.extra, ...planSaid], after, line: f.line, goal: { name: focus?.theme ?? f.line, cards: [...goalOwn] } };
}

async function main() {
  const config = readConfig(root);
  const board = config.board;
  if (!board) throw new BoardError(`${fileFor('board')} has no "board" block.`);
  try { board.cacheDir = commonFile('cairvio-board-cache'); if (argv.includes('--fresh') || argv.includes('--next')) board.cacheFresh = true; /* --next hands out work, so it asks GitHub itself: someone else can have taken it */ } catch { /* non-git dir: no disk cache */ }
  if (standalone && !board.repo && !['--labels', '--gaps', '--map', '--stopped'].some((f) => argv.includes(f))) {
    throw new BoardError('Set repo to owner/name in cairvio.json before using the GitHub board.');
  }
  if (await placesCommand(board)) return;
  // board.wip: how many cards may be in progress at once (2 for one person); board.backlogMax: when the backlog needs pruning
  // the issues tools keep open (Renovate's dashboard, under the title renovate.json gives it) are never inbox items
  let renovateTitle;
  try { renovateTitle = JSON.parse(readFileSync(join(root, 'renovate.json'), 'utf8')).dependencyDashboardTitle; } catch {}
  const toolIssues = [...TOOL_ISSUES, ...(renovateTitle ? [renovateTitle] : [])];
  const triageOptions = () => ({ wip: board.wip ?? 2, backlogMax: board.backlogMax ?? 30, firstVersion: board.labels?.milestone?.[0], columns: board.columns, toolIssues, sessions: sessionCards() });
  const sameRepo = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
  const repos = linkedRepos(config, mainOf(root));
  sessionsRepos = repos;
  if (repos.length) board.linked = repos;
  // another project's board as this one's settings with its own place: its cards may be here while this project's are on GitHub, or the other way round
  const boardOf = (repo) => {
    const r = repos.find((x) => sameRepo(x.repo, repo));
    return { ...board, repo, use: r?.use ?? 'github', unsure: r?.unsure, ...(r ? { at: r.absPath } : {}) };
  };
  const workspaceCards = () => {
    const own = listCards(board, run).map((c) => ({ ...c, repo: board.repo, alias: null, rawNumber: c.number }));
    const children = [];
    for (const r of repos) {
      if (!r.repo || sameRepo(r.repo, board.repo)) continue;
      try {
        for (const c of listCards(boardOf(r.repo), run)) {
          children.push({ ...c, number: `${r.alias}#${c.number}`, rawNumber: c.number, repo: r.repo, alias: r.alias });
        }
      } catch { /* sibling unreadable: carry on */ }
    }
    return [...own, ...children];
  };
  const cardRef = (s) => {
    const r = parseCardRef(s, board.repo, repos);
    if (!r) throw new BoardError(`"${s ?? ''}" is not a card number${repos.length ? ` (or alias#n: ${repos.map((x) => x.alias).join(', ')})` : ''}. ${usage}`);
    return { ...r, board: sameRepo(r.repo, board.repo) ? board : boardOf(r.repo) };
  };
  const targetBoardFor = (rawRepo) => {
    if (!rawRepo || rawRepo.startsWith('--')) return board;
    const byAlias = repos.find((r) => r.alias.toLowerCase() === rawRepo.toLowerCase());
    if (byAlias?.repo) return sameRepo(byAlias.repo, board.repo) ? board : boardOf(byAlias.repo);
    if (/^[\w.-]+\/[\w.-]+$/.test(rawRepo)) return sameRepo(rawRepo, board.repo) ? board : boardOf(rawRepo);
    throw new BoardError(`Unknown repo "${rawRepo}"${repos.length ? ` (linked: ${repos.map((r) => r.alias).join(', ')})` : ''}.`);
  };
  if (argv.includes('--init') && board.use === 'cairvio') {
    console.log('board: the cards are on this computer, nothing to set up');
  } else if (argv.includes('--init')) {
    const r = initBoard(board, run, undefined, { title: config.name });
    if (r.created) {
      updateConfig(root, (c) => ({ ...c, board: { ...c.board, project: r.project } }));
      console.log(`board: project ${r.project} made for ${board.owner} and written into ${fileFor('board')}`);
    }
    console.log(`board: ${r.labelsMade.length ? 'labels made: ' + r.labelsMade.join(', ') : 'every label exists'}`);
    console.log(`board: ${r.columnsAdded.length ? 'columns added: ' + r.columnsAdded.join(', ') : 'every column exists'}`);
    console.log(`board: https://github.com/${board.owner.includes('/') ? board.owner : 'users/' + board.owner}/projects/${r.project}`);
  } else if (argv.includes('--map')) {
    // the worksheet lives with the app map (the map module): without it there is nothing to map the cards to
    const lib = mapLib('worksheet.mjs');
    if (!lib || !existsSync(lib)) throw new BoardError(inMode`--map needs the app map (the kit's map module: docs/flow and workflow/tools/lib/worksheet.mjs).`);
    const { loadFlow, worksheet } = await import(pathToFileURL(lib).href);
    console.log(worksheet(loadFlow(root), listCards(board, run), board.columns, { all: argv.includes('--all') }).text);
  } else if (argv.includes('--gaps')) {
    // the app map's `gap` and `weak` ends that no open card is on: what nobody plans yet (/next and /tidy pass them on)
    const lib = mapLib('worksheet.mjs');
    if (!lib || !existsSync(lib) || !existsSync(join(root, 'docs', 'flow', 'map.js'))) return;
    const { loadFlow, mapGaps, mapFiles } = await import(pathToFileURL(lib).href);
    const flow = loadFlow(root);
    const gaps = mapGaps(flow, listCards(board, run));
    if (gaps.length) console.log([`map: ${gaps.length} end${gaps.length === 1 ? '' : 's'} not built or weak, with no card on ${gaps.length === 1 ? 'it' : 'them'}:`,
      ...gaps.slice(0, 10).map((e) => `  ${e.status}: ${e.where} › ${e.text}${e.note ? ` (${e.note})` : ''}`), ...(gaps.length > 10 ? [`  and ${gaps.length - 10} more`] : [])].join('\n'));
    const { unnamed } = mapFiles(flow);
    if (unnamed) console.log(`map: ${unnamed} decision${unnamed === 1 ? '' : 's'} name no file (f:), so the gate cannot tell when ${unnamed === 1 ? 'it goes' : 'they go'} stale`);
  } else if (argv.includes('--labels')) {
    const g = labelGroups(board);
    for (const [k, names] of Object.entries(g)) console.log(`${k}: ${names.join(' | ') || '(none in the config)'}`);
  } else if (argv.includes('--check')) {
    const { missing, untyped, unknownLabels } = checkBoard(board, run);
    const problems = [];
    if (missing.length) problems.push(`The board lacks these columns: ${missing.join(', ')}.`);
    if (untyped.length) {
      problems.push(`${untyped.length} open card(s) have no type label (${board.types.join(', ')}):`,
        ...untyped.map((c) => `  #${c.number} ${c.title}`));
    }
    if (unknownLabels.length) problems.push(`The config names labels the repo does not have (${cmd('board --init')} makes them): ${unknownLabels.join(', ')}.`);
    if (problems.length) throw new BoardError(problems.join('\n'));
    console.log(`board: ${board.use === 'cairvio' ? "Cairvio's own board" : `project ${board.project} of ${board.owner}`} has all ${board.columns.length} columns` +
      (board.types?.length ? ', and every open card has a type label' : '') + '; every label the config names exists');
  } else if (argv.includes('--focus')) {
    // before --add: --focus --add <n> puts a card in the focus, it does not make a new card
    await focusCommand(config, listCards(board, run));
  } else if (argv.includes('--add')) {
    const targetBoard = targetBoardFor(value('--repo'));
    const title = value('--add');
    if (!title?.trim()) throw new BoardError(`--add needs a title. ${usage}`);
    const file = value('--body-file');
    let body = file ? readFileSync(file, 'utf8') : '';
    // --unsorted: a card the agent made on its own (an open point, something noticed): it waits for the owner's yes (--accept)
    const unsorted = argv.includes('--unsorted');
    // an effort in an area whose cards run bigger (or smaller) than their label goes a size up (or down), and the card says so
    const localTarget = sameRepo(targetBoard.repo, board.repo);
    const given = values('--label');
    const effort = given.find((l) => /^effort:/i.test(l));
    const sizing = localTarget && effort ? sizedEffort(targetBoard, effort, given) : { sized: null, say: '', label: effort };
    const labels = given.map((l) => (l === effort ? sizing.label : l));
    if (sizing.sized) body = withSized(body, sizing.sized);
    const card = createCard(targetBoard, run, { title, body, labels: [...labels, ...(unsorted ? [TO_SORT] : [])], column: value('--column') ?? targetBoard.columns[0] });
    // a missing label is said with the command that sets it, never refused: cards are added by hand too
    const prefix = localTarget ? '' : `${repos.find((r) => sameRepo(r.repo, targetBoard.repo))?.alias ?? targetBoard.repo}`;
    const cardLabel = `${prefix}#${card.number}`;
    const lacks = missingLabels(targetBoard, card.number, labels).map((l) => (prefix ? l.replace(new RegExp(`--(rate|tag) ${card.number} `), `--$1 ${cardLabel} `) : l));
    console.log(`board: ${cardLabel} made in ${value('--column') ?? targetBoard.columns[0]}${unsorted ? `, waiting for the owner's yes before it is offered (${cmd(`board --accept ${cardLabel}`)})` : ''}: ${card.url}${sizing.say}${lacks.length ? `; ${lacks.join(', ')}` : ''}`);
  } else if (argv.includes('--move')) {
    const ref = cardRef(value('--move'));
    const column = argv[argv.indexOf('--move') + 2];
    if (!column) throw new BoardError(`--move needs a column. The columns are: ${board.columns.join(', ')}.`);
    moveCard(ref.board, run, ref.number, column);
    console.log(`board: ${ref.label} moved to ${column}`);
  } else if (argv.includes('--later')) {
    // work a builder noticed that the goal's finish line does not need: one comment on the card being built, offered as a card
    // when the goal is done (try-it.md, *Open points are sorted*)
    const ref = cardRef(value('--later'));
    const what = String(argv[argv.indexOf('--later') + 2] ?? '').trim().replace(/^maybe later\W*/i, '');
    if (!what) throw new BoardError('--later needs what was noticed: --later <number> "<what, in a few words>".');
    commentCard(ref.board, run, ref.number, `maybe later: ${what}`);
    console.log(`board: noted on ${ref.label}: "maybe later: ${what}" (offered as a card when the goal is done)`);
  } else if (argv.includes('--skip-step-back')) {
    // the owner's reason to fix before the reshape, kept on the card and in git's common folder (lib/stepskip.mjs)
    const number = cardNumber(value('--skip-step-back'));
    const reason = String(argv[argv.indexOf('--skip-step-back') + 2] ?? '').trim();
    if (!reason || reason.startsWith('--')) throw new BoardError('--skip-step-back needs the owner\'s reason: --skip-step-back <number> "<why the fix goes before the reshape>".');
    let part = null;
    // the step back that is showing; else one found while its part is quiet: a better reason, or a second card
    try { const c = readCard(board, run, number); part = (stepBackOf(config, c) ?? stepBackOf(config, c, { quiet: false }))?.part ?? null; } catch { /* the records cannot be read: no step back to skip */ }
    if (!part) throw new BoardError(`no step back falls on #${number} now (${cmd(`board --show ${number}`)}): nothing to skip`);
    // skipped again and again, a part never gets its look: after MAX_SKIPS the next card there waits for the short round
    const before = readSkipsSinceLook(root, part, shippedRecords(root), { health: config.board.health ?? HEALTH });
    if (before.length >= MAX_SKIPS && !before.some((x) => x.card === Number(number))) throw new BoardError(`${part}: its step back was skipped ${before.length} times since its shape was last looked at (${before.slice(-MAX_SKIPS).map((x) => `#${x.card} on ${String(x.at).slice(0, 10)}`).join(', ')}). #${number} waits for the short round: ${cmd(`anatomy --short "${part}"`)}, then the owner picks: keep the shape (${cmd(`anatomy --kept "${part}"`)}) or a reshape card first.`);
    commentCard(board, run, number, `Step back skipped by the owner: ${reason}`);
    addSkip(root, { card: number, part, reason });
    console.log(`board: #${number}: the step back is skipped, the reason kept on the card ("${reason}"); ${part} stays quiet until a new bug or code health fix lands there; ${cmd('health')} counts it`);
  } else if (argv.includes('--block')) {
    const ref = cardRef(value('--block'));
    blockCard(ref.board, run, ref.number, argv[argv.indexOf('--block') + 2]);
    console.log(`board: ${ref.label} moved to Blocked, the reason added as a comment`);
  } else if (argv.includes('--show')) {
    const ref = cardRef(value('--show'));
    const c = readCard(ref.board, run, ref.number);
    const localCard = sameRepo(ref.repo, board.repo);
    // the code's state, when this card is likely to change a file it points at; the open cards are read only then (is one that work already?)
    let adv = localCard ? codeAdvices(config, [c], []).get(c.number) : null;
    if (localCard && (adv || codeAdvices(config, [c], [], { useQuiet: false }).get(c.number))) { try { adv = codeAdvices(config, [c], listCards(board, run, { wholeText: true })).get(c.number) ?? adv; } catch { /* the line without the card that does it */ } }
    // the flow the card lands in, with its page or the first card's job of writing it (lib/flows.mjs): from the files it names
    // or its "Touches" line, else its area's usual files
    let flow = null;
    if (localCard) try {
      const area = (config.board.labels?.areas ?? []).find((a) => c.labels.includes(a));
      const own = [...new Set([...filesNamed(`${c.title}\n${c.body ?? ''}`), ...(writtenFiles([c]).get(c.number) ?? [])])];
      // its own files decide; its area's usual files only for a card that names none
      const mine = own.length ? own : area ? areaFiles(shippedRecords(root), area).map((u) => u.file) : [];
      if (mine.length) flow = flowLine(flowsFor(mine, await flowsOf(root, config)));
    } catch { /* no flows to read: the card without the line */ }
    // a gesture or motion on a phone is proven there first (lib/cardcode.mjs; the words: ui.feel in the config)
    // a part that keeps coming back: the step back under the card too, so /work <n> offers it before the fix
    let back = null, hit = null;
    // (a code health card is that step back itself, as it gets no code: line)
    if (localCard && !c.labels.includes(config.board.health ?? HEALTH)) try {
      // the step back that is due on this card first (a skip a repair has overtaken is not said); else this card's own skip of a
      // part now quiet (lib/stepskip.mjs)
      const live = stepBackOf(config, c);
      const quiet = live ? null : stepBackOf(config, c, { quiet: false });
      const skip = quiet && readSkips(root).findLast((s) => s.card === c.number && partKey(s.part) === partKey(quiet.part));
      hit = live ?? (skip ? quiet : null);
      back = !hit ? null : skip ? `step back skipped by the owner on ${skip.at.slice(0, 10)}: "${skip.reason}" (the fix goes on; the reshape stays due)` : hit.line;
    } catch { /* no records: the card without the line */ }
    // The same repair history can trigger both detectors. Keep a distinct test gap or prerequisite.
    const duplicate = hit && adv?.kind === 'comes-back' && !adv.card && partKey(adv.file) === partKey(hit.part);
    const code = duplicate ? null : adv?.line;
    const feel = localCard ? feelLine(c, { words: config.ui?.feel, phone: onPhone(surfacesOf(config).names), spike: existsSync(join(root, '.claude', 'skills', 'spike')) }) : null;
    // the cards its "Depends on:" line names, with their state: one read instead of a --graph of the whole board
    let needs = null;
    const readOrMissing = (n) => { try { return readCard(ref.board, run, n); } catch { return { number: n, missing: true }; } };
    needs = needsLine(dependsOn(c.body).map(readOrMissing), dependsElsewhere(c.body));
    console.log(`${ref.label} ${c.title}\nColumn: ${c.column ?? 'not on the board'} (${c.state.toLowerCase()})\n` +
      `Labels: ${c.labels.join(', ') || 'none'}\n${c.url}${[code, back, flow, feel, needs].filter(Boolean).map((l) => `\n${l}`).join('')}\n\n${c.body}`);
    // --spots (/work, the card it starts): the trouble spots as a figure; a card read for its text or label gets none
    if (localCard && (adv || hit) && argv.includes('--spots')) {
      const parts = [adv?.file, hit?.part].filter(Boolean);
      if (!back?.startsWith('step back skipped')) console.log(shapeEvidence(parts, shippedRecords(root)).join('\n'));
      troubleMap(config, c, [code, back].filter(Boolean), parts);
    }
  } else if (argv.includes('--next')) {
    // what to build next, by the owner's labels and a fixed sum (lib/rank.mjs), never by a model's taste
    const all = workspaceCards();
    const everyRanked = rankCards(all, { firstVersion: board.labels?.milestone?.[0], columns: board.columns.filter((c) => STARTABLE.includes(c)), measured: measured() });
    // a picked focus block keeps the offer to its own cards (lib/focus.mjs); what the owner was on is said first
    const focus = await withinFocus(config, all, everyRanked);
    const ranked = focus.ranked;
    const n = Number(value('--next')) || 5;
    for (const l of focus.before) console.log(l);
    if (!ranked.length) console.log('board: no open card can be started (Backlog, Needs a board or decision, Ready), or each waits for another');
    // a tie at the top is said as one, never dressed up as an order (the card number is no reason): the owner picks, once
    const tie = topTie(ranked);
    if (tie.length) console.log(`board: ${tie.map((c) => cardTag(c.number)).join(', ')} are equal: nothing in the graph or the labels puts one first, so which comes first is yours to say (the board tidy-up, /tidy, asks once and keeps it as value labels)`);
    const tied = new Set(tie.map((c) => c.number));
    // under a card, the file it is likely to change that the code's state points at (lib/cardcode.mjs): from its title and its area's shipped cards
    const shown = ranked.slice(0, Math.max(n, tie.length));
    const code = codeLines(config, shown, all);
    for (const c of shown) console.log(`${tied.has(c.number) ? '= ' : ''}${cardTag(c.number)} ${c.title} | ${c.column} | ${c.why} (score ${c.score})${code.has(c.number) ? `\n  ${code.get(c.number)}` : ''}`);
    // the graph first: cards that wait for an open card are not offered, but said, with what they wait for
    const { waiting: held, loops, elsewhere: away } = waitingCards(all, { columns: board.columns.filter((c) => STARTABLE.includes(c)) });
    if (held.length) console.log(`(waiting for other cards: ${held.map((c) => `${cardTag(c.number)} for ${c.waitsFor.map(cardTag).join(', ')}`).join('; ')}; the tree: ${cmd('board --graph')})`);
    // a card waiting on one in another repo that is still open there (lib/board.mjs reads it): not offered, said
    if (away.length) console.log(`(waiting on another repo until it is closed there: ${away.map((c) => `${cardTag(c.number)} for ${c.on.join(', ')}`).join('; ')})`);
    for (const l of loops) console.log(`(LOOP: ${l.map(cardTag).join(' -> ')} -> ${cardTag(l[0])} wait for each other, so none can start)`);
    const noEdges = all.filter((c) => c.state === 'open' && c.column).every((c) => !c.body);
    if (noEdges && ranked.length > 1) console.log(`(no card says what it depends on: a card that needs another first gets "Depends on: #n" (${cmd('board --depends <n> <m>')}), or the order can start one too early)`);
    const unvalued = ranked.filter((c) => /value not set/.test(c.why) && !tied.has(c.number)).length;
    if (unvalued) console.log(`(${unvalued} startable card${unvalued === 1 ? ' has' : 's have'} no value label: set one, the order is only as good as the labels)`);
    const waiting = inbox(all, undefined, toolIssues).length;
    if (waiting) console.log(`(${waiting} open issue${waiting === 1 ? ' is' : 's are'} not on the board yet: ${cmd('board --inbox')})`);
    // today's plan first (lib/today.mjs), then which of the cards to start go together (lib/together.mjs)
    const plan = ranked.length ? await todayFor(board, all, ranked) : null;
    if (plan) for (const l of todayLines(plan)) console.log(l);
    const brief = argv.includes('--brief');
    const offers = brief ? [] : await togetherFor(board, all, ranked.slice(0, 12));
    for (const l of offers) console.log(l);
    boardFigure(config, all, ranked, plan, focus.goal, offers, brief);
    for (const l of focus.after) console.log(l);
    // more cards opened than closed this week: said, never asked (lib/focus.mjs)
    const balance = balanceLine(all);
    if (balance) console.log(balance);
    const line = triageLine(triage(all, triageOptions()));
    if (line) console.log(line);
  } else if (argv.includes('--today')) {
    const all = workspaceCards();
    const ranked = (await withinFocus(config, all, rankCards(all, { firstVersion: board.labels?.milestone?.[0], columns: board.columns.filter((c) => STARTABLE.includes(c)), measured: measured() }))).ranked;
    console.log(todayLines(await todayFor(board, all, ranked)).join('\n'));
  } else if (argv.includes('--unsorted')) {
    const waiting = toSort(listCards(board, run), TO_SORT);
    if (!waiting.length) console.log('board: no card waits for your yes');
    for (const c of waiting) console.log(`#${c.number} ${c.title} [${c.labels.filter((l) => l !== TO_SORT).join(', ')}]`);
    if (waiting.length) console.log(`Let them in: ${cmd('board --accept <n,m>')} (or --accept all); drop one: ${cmd('board --close <n> "<reason>"')}.`);
  } else if (argv.includes('--accept')) {
    const word = value('--accept');
    if (word === 'all') {
      const waiting = toSort(listCards(board, run), TO_SORT).map((c) => c.number);
      if (!waiting.length) throw new BoardError('--accept needs card numbers (--accept 12,15) or "all".');
      for (const n of waiting) unlabelCard(board, run, n, TO_SORT);
      console.log(`board: ${waiting.map((n) => `#${n}`).join(', ')} can be ranked and offered now`);
    } else {
      const refs = String(word ?? '').split(/[\s,]+/).filter(Boolean).map(cardRef);
      if (!refs.length) throw new BoardError('--accept needs card numbers (--accept 12,15) or "all".');
      const byRepo = new Map();
      const accepted = [];
      for (const ref of refs) {
        const rk = ref.repo.toLowerCase();
        if (!byRepo.has(rk)) byRepo.set(rk, new Set(toSort(listCards(ref.board, run), TO_SORT).map((c) => c.number)));
        if (byRepo.get(rk).has(ref.number)) { unlabelCard(ref.board, run, ref.number, TO_SORT); accepted.push(ref.label); }
      }
      console.log(`board: ${accepted.join(', ') || 'none of them'} can be ranked and offered now`);
    }
  } else if (argv.includes('--expire')) {
    // cards nobody touched for eight weeks, not of high value: listed; closed only with --yes (the owner's), each reopenable
    const old = expired(listCards(board, run), { days: board.expireDays ?? 56, firstVersion: board.labels?.milestone?.[0] });
    if (!old.length) { console.log('board: no card is old enough to let go'); return; }
    for (const c of old) console.log(`#${c.number} ${c.title} | untouched ${c.days} days`);
    if (!argv.includes('--yes')) { console.log(`${old.length} card${old.length === 1 ? '' : 's'} to let go. Close them: ${cmd('board --expire --yes')} (each can be reopened).`); return; }
    for (const c of old) closeCard(board, run, c.number, `Closed after ${c.days} days untouched, in a backlog clean-up: reopen it if it matters again.`);
    console.log(`board: ${old.length} closed`);
  } else if (argv.includes('--together')) {
    // the cards named, or the ones to start (every one of the picked goal's, else every one): which go together, and how
    const all = listCards(board, run);
    const named = String(value('--together') ?? '').split(/[\s,]+/).filter((x) => x && !x.startsWith('--')).map(cardNumber);
    const ranked = rankCards(all, { firstVersion: board.labels?.milestone?.[0], columns: board.columns.filter((c) => STARTABLE.includes(c)), measured: measured() });
    const focus = named.length ? null : await withinFocus(config, all, ranked);
    const candidates = named.length ? named.map((n) => all.find((c) => c.number === n)).filter(Boolean) : focus.ranked;
    // one card: whether it fits beside the work already running, not "nothing goes with it"
    if (named.length === 1 && candidates.length) { console.log(besideLine(await todayFor(board, all, candidates), named[0])); return; }
    const lines = await togetherFor(board, all, candidates, { whole: !named.length });
    console.log(lines.length ? lines.join('\n') : 'board: nothing says these go together: one card at a time, best first');
    if (!named.length) boardFigure(config, all, candidates, candidates.length ? await todayFor(board, all, candidates) : null, focus.goal, lines);
  } else if (argv.includes('--room')) {
    // the limit on work in progress, as an exit code: /work and /build ask before they start one more
    // work, not cards: the cards one session carries count once (lib/focus.mjs roomToStart)
    const r = roomToStart(workspaceCards(), board.wip ?? 2, sessionCards());
    if (r.room) { console.log([`board: ${r.count} in progress, the limit is ${r.limit}: room for ${r.room} more`, ...roomLines(r)].join('\n')); return; }
    console.log(`board: STOP, ${r.count} pieces of work are in progress and the limit is ${r.limit}:\n${roomLines(r).join('\n')}\nFinish one, or park one (${cmd('board --move <n> "Ready"')}), before starting another.`);
    process.exitCode = 3;
  } else if (argv.includes('--stopped')) {
    const text = String(value('--stopped') ?? '').trim();
    if (!text || text.startsWith('--')) throw new BoardError('--stopped needs one line: where you stopped and what comes next.');
    writeFileSync(commonFile(STOPPED_FILE), JSON.stringify({ at: new Date().toISOString(), text: text.slice(0, 400) }, null, 2) + '\n');
    // a card the note names that is done already: the note likely points at the wrong next card; say so while it is written
    let stale = [];
    if (/#\d+/.test(text)) { try { stale = staleCards(text, listCards(board, run).filter(isDone).map((c) => c.number)); } catch { /* no board: kept as it is */ } }
    console.log(stale.length ? `board: kept, but #${stale.join(', #')} ${stale.length === 1 ? 'is' : 'are'} done already: check the next card (${cmd('board --next 3')}) and write the note again` : 'board: kept; the next "what now" starts with it');
  } else if (argv.includes('--sweep')) {
    // every open card for a full clean-up (/sweep): the themes with their counts, or one theme's cards, 25 at a time
    const theme = value('--sweep');
    const groups = sweepGroups(listCards(board, run), { areas: board.labels?.areas ?? [], types: board.types ?? [] });
    console.log(renderSweep(groups, theme && !theme.startsWith('--') ? theme : null, Number(value('--from')) || 0));
  } else if (argv.includes('--plan')) {
    saveFinish();
    await planCommand(config, listCards(board, run));
  } else if (argv.includes('--park')) {
    parkCommand(listCards(board, run));
  } else if (argv.includes('--plan-save')) {
    const ref = cardRef(value('--plan-save'));
    const rawTouches = value('--touches');
    const touches = rawTouches && !rawTouches.startsWith('--') ? rawTouches.split(/[\s,]+/).filter(looksLikeFile) : [];
    const approvedOn = argv.includes('--approved') ? new Date().toISOString().slice(0, 10) : null;
    const rawText = value('--text'), bodyFile = value('--body-file');
    const text = rawText && !rawText.startsWith('--') ? rawText
      : bodyFile && !bodyFile.startsWith('--') ? readFileSync(bodyFile, 'utf8')
      : !process.stdin.isTTY ? readFileSync(0, 'utf8') : '';
    if (!text.trim()) throw new BoardError(`Pass plan text with --text "...", --body-file <file>, or piped stdin for ${ref.label}.`);
    let pending = null;
    try { pending = findPendingPartialSave(root, { boardRepo: ref.board.repo, cardNumber: ref.number, text, touches, approvedOn }); } catch { /* best-effort */ }
    try {
      const saved = savePlan(ref.board, run, ref.number, {
        text,
        touches,
        approvedOn,
        skipComment: Boolean(pending?.commentId),
        existingCommentId: pending?.commentId ?? null,
        existingCommentUrl: pending?.commentUrl ?? null,
      });
      try {
        captureBoardPlanSave(root, {
          boardRepo: ref.board.repo,
          cardNumber: ref.number,
          text,
          touches: saved.touches.length ? saved.touches : touches,
          approvedOn: saved.approvedOn,
          commentId: saved.commentId,
          commentUrl: saved.commentUrl,
        });
      } catch (err) {
        console.error(`history warning: ${err.message}`);
      }
      console.log(`board: ${ref.label} plan saved${saved.approvedOn ? ` (approved ${saved.approvedOn})` : ''}${saved.touches.length ? ` · touches ${saved.touches.join(', ')}` : ''}`);
    } catch (err) {
      if (err instanceof BoardError && err.partialSave) {
        try {
          captureBoardPlanSave(root, {
            boardRepo: ref.board.repo,
            cardNumber: ref.number,
            text,
            touches: err.partialSave.touchesRequested,
            approvedOn: err.partialSave.approvedOn,
            commentId: err.partialSave.commentId,
            commentUrl: err.partialSave.commentUrl,
            partialTouchesError: err.message,
          });
        } catch (capErr) {
          console.error(`history warning: ${capErr.message}`);
        }
      }
      throw err;
    }
  } else if (argv.includes('--plan-adopt')) {
    const ref = cardRef(value('--plan-adopt'));
    const sessionId = value('--session');
    const revisionId = value('--revision');
    if (!sessionId || sessionId.startsWith('--')) throw new BoardError(`Pass --session <full-id> for --plan-adopt on ${ref.label}.`);
    if (!revisionId || revisionId.startsWith('--')) throw new BoardError(`Pass --revision <revision-id> for --plan-adopt on ${ref.label}.`);
    const res = adoptBoardPlanRevision(root, {
      sessionId,
      boardRepo: ref.board.repo,
      cardNumber: ref.number,
      expectedRevisionId: revisionId,
      origin: 'board:--plan-adopt',
    });
    console.log(`history: ${ref.label} adopted approved board plan ${res.adoptedRevisionId.slice(0, 8)} for session ${sessionId}`);
  } else if (argv.includes('--plan-amend')) {
    const ref = cardRef(value('--plan-amend'));
    const sessionId = value('--session');
    if (!sessionId || sessionId.startsWith('--')) throw new BoardError(`Pass --session <id> for a local amendment on ${ref.label}.`);
    const rawTouches = value('--touches');
    const paths = rawTouches && !rawTouches.startsWith('--') ? rawTouches.split(/[\s,]+/).filter(Boolean) : [];
    const parentRevisionId = value('--parent') && !value('--parent').startsWith('--') ? value('--parent') : null;
    const rawText = value('--text'), bodyFile = value('--body-file');
    const text = rawText && !rawText.startsWith('--') ? rawText
      : bodyFile && !bodyFile.startsWith('--') ? readFileSync(bodyFile, 'utf8')
      : !process.stdin.isTTY ? readFileSync(0, 'utf8') : '';
    if (!text.trim()) throw new BoardError(`Pass amendment text with --text "...", --body-file <file>, or piped stdin for ${ref.label}.`);
    const rev = recordLocalAmendment(root, {
      sessionId,
      boardRepo: ref.board.repo,
      cardNumber: ref.number,
      text,
      paths,
      parentRevisionId,
      allowFork: argv.includes('--allow-fork'),
      origin: 'board:--plan-amend',
    });
    console.log(`history: ${ref.label} local amendment saved for session ${sessionId} (${rev.revisionId.slice(0, 8)}, pending approval)`);
  } else if (argv.includes('--decision')) {
    const ref = cardRef(value('--decision'));
    const hasPropose = argv.includes('--propose') || argv.includes('--input-file') || argv.includes('--stdin');
    const hasApprove = argv.includes('--approve');
    const hasReject = argv.includes('--reject');
    const hasLink = argv.includes('--link');
    if ([hasPropose, hasApprove, hasReject, hasLink].filter(Boolean).length !== 1) {
      throw new BoardError(`Pass exactly one of --propose "<text>" (or --input-file/--stdin), --approve <id>, --reject <id>, or --link <from-id> for ${ref.label}.`);
    }
    const rawReason = value('--reason');
    const reason = rawReason && !rawReason.startsWith('--') ? rawReason : null;
    if (hasLink) {
      const store = openHistoryStore(root, { readonly: false });
      try {
        const cardDecisions = store
          .listDecisions({ boardRepo: ref.board.repo, cardNumber: ref.number })
          .filter((d) => d.boardRepo === ref.board.repo && d.cardNumber === ref.number);
        const fromId = value('--link');
        if (!fromId || fromId.startsWith('--')) throw new BoardError(`Pass a source decision ID after --link for ${ref.label}.`);
        if (!cardDecisions.some((d) => d.decisionId === fromId)) {
          throw new BoardError(`Source decision "${fromId}" not found on ${ref.label}.`);
        }
        const relFlagList = argv.filter((a) => a === '--assumes' || a === '--depends-on' || a === '--related');
        if (relFlagList.length !== 1) throw new BoardError(`Pass exactly one of --assumes <id>, --depends-on <id>, or --related <id> with --link.`);
        const relFlag = relFlagList[0];
        const relation = relFlag === '--assumes' ? 'assumes' : relFlag === '--depends-on' ? 'depends_on' : 'related';
        const toId = value(relFlag);
        if (!toId || toId.startsWith('--')) throw new BoardError(`Pass a target decision ID after ${relFlag}.`);
        const link = store.linkDecisions({
          origin: 'board:--decision',
          fromDecisionId: fromId,
          toDecisionId: toId,
          relation,
          reason,
        });
        console.log(`history: ${ref.label} linked decision ${fromId.slice(0, 8)} ${relation} ${toId.slice(0, 8)} (${link.linkId})`);
      } finally {
        store.close();
      }
    } else if (hasPropose) {
      let payload = null;
      if (argv.includes('--input-file')) {
        const inputFile = value('--input-file');
        if (!inputFile || inputFile.startsWith('--')) throw new BoardError(`Pass a JSON file path after --input-file for ${ref.label}.`);
        try { payload = JSON.parse(readFileSync(inputFile, 'utf8')); } catch (err) { throw new BoardError(`Could not parse --input-file JSON: ${err.message}`); }
      } else if (argv.includes('--stdin')) {
        try { payload = JSON.parse(readFileSync(0, 'utf8')); } catch (err) { throw new BoardError(`Could not parse --stdin JSON: ${err.message}`); }
      }
      const proposeText = payload ? payload.statement : value('--propose');
      if (!proposeText || String(proposeText).startsWith('--')) throw new BoardError(`Pass decision text after --propose for ${ref.label}.`);
      let sessionId = undefined;
      if (argv.includes('--session')) {
        const rawSess = value('--session');
        if (!rawSess || rawSess.startsWith('--')) throw new BoardError(`Pass a session ID after --session for ${ref.label}.`);
        sessionId = rawSess;
      } else if (payload && payload.sessionId !== undefined) {
        sessionId = payload.sessionId;
      }
      let supersedesDecisionId = payload?.supersedesDecisionId ?? null;
      if (argv.includes('--supersedes')) {
        const rawSup = value('--supersedes');
        if (!rawSup || rawSup.startsWith('--')) throw new BoardError(`Pass a decision ID after --supersedes for ${ref.label}.`);
        supersedesDecisionId = rawSup;
      }
      let location = payload?.location ?? null;
      if (argv.includes('--location')) {
        const rawLoc = value('--location');
        if (!rawLoc || rawLoc.startsWith('--')) throw new BoardError(`Pass a relative path or file:line after --location for ${ref.label}.`);
        location = rawLoc;
      }
      const kind = argv.includes('--idea') ? 'idea' : (payload?.kind ?? 'departure');
      const { decision: dec, deduplicated } = proposeDecision(root, {
        boardRepo: ref.board.repo,
        cardNumber: ref.number,
        sessionId,
        statement: proposeText,
        reason: payload?.reason ?? reason,
        supersedesDecisionId,
        location,
        kind,
        reportedBy: payload?.reportedBy ?? 'builder',
        origin: 'board:--decision',
      });
      const dupNote = deduplicated ? ' (already recorded)' : '';
      console.log(`history: ${ref.label} decision proposed (${dec.decisionId}) — agent_suggestion${dupNote}`);
    } else {
      const targetId = hasApprove ? value('--approve') : value('--reject');
      if (!targetId || targetId.startsWith('--')) throw new BoardError(`Pass a decision ID for ${ref.label}.`);
      const status = hasApprove ? 'approved' : 'rejected';
      const { decision: dec } = resolveDecision(root, {
        boardRepo: ref.board.repo,
        cardNumber: ref.number,
        decisionId: targetId,
        status,
        reason,
        origin: 'board:--decision',
      });
      console.log(`history: ${ref.label} decision ${dec.status} (${dec.decisionId}) — workflow_recorded`);
    }
  } else if (argv.includes('--plan-show')) {
    const ref = cardRef(value('--plan-show'));
    const plan = readPlan(ref.board, run, ref.number);
    if (!plan) console.log(`board: no plan saved on ${ref.label}`);
    else console.log(plan.body);
  } else if (argv.includes('--touches')) {
    const ref = cardRef(value('--touches'));
    const paths = touchCard(ref.board, run, ref.number, String(argv[argv.indexOf('--touches') + 2] ?? '').split(/[\s,]+/).filter(Boolean));
    console.log(`board: ${ref.label} touches ${paths.join(', ')} now (its "Touches" line)`);
  } else if (argv.includes('--graph')) {
    // which card needs which, as a tree: what nothing waits on at the top, what depends on it below (lib/cardgraph.mjs)
    // only the cards on the board (the reports and Renovate's dashboard are issues, not work)
    const tree = renderTree(listCards(board, run).filter((c) => c.column));
    console.log(tree || 'board: no open cards');
  } else if (argv.includes('--depends') || argv.includes('--undepend')) {
    // prints the full list the card ends up with, so a dependency that is still there is never hidden
    const flag = argv.includes('--depends') ? '--depends' : '--undepend';
    const ref = cardRef(value(flag));
    const on = String(argv[argv.indexOf(flag) + 2] ?? '').split(/[\s,]+/).filter(Boolean).map((raw) => {
      const dep = cardRef(raw);
      return sameRepo(dep.repo, ref.repo) ? dep.number : `${dep.repo}#${dep.number}`;
    });
    const now = dependCard(ref.board, run, ref.number, on, { remove: flag === '--undepend' });
    console.log(`board: ${ref.label} ${now.length ? `now depends on ${now.join(', ')}` : 'depends on no card now'} (written in its text)`);
  } else if (argv.includes('--rate')) {
    const ref = cardRef(value('--rate'));
    const at = argv.indexOf('--rate');
    if (argv[at + 2] !== 'effort' || !sameRepo(ref.repo, board.repo)) console.log(`board: ${ref.label} is ${rateCard(ref.board, run, ref.number, argv[at + 2], argv[at + 3])} now`);
    else {
      // the effort as estimated, a size up (or down) when the card's area runs bigger (or smaller) than its label; the card says so
      const card = readCard(ref.board, run, ref.number);
      const sizing = sizedEffort(ref.board, `effort: ${argv[at + 3] ?? ''}`, card.labels);
      const set = rateCard(ref.board, run, ref.number, 'effort', sizing.sized ? sizing.sized.effort : argv[at + 3]);
      // the sizing line written, replaced, or taken off when the area no longer runs off its label
      if (withSized(card.body, sizing.sized) !== String(card.body ?? '').trimEnd()) changeBody(ref.board, run, ref.number, (text) => withSized(text, sizing.sized));
      console.log(`board: ${ref.label} is ${set} now${sizing.say}`);
    }
  } else if (argv.includes('--triage')) {
    // the view for /tidy: what needs a decision so nothing piles up, and the focus (lib/triage.mjs)
    // the picked goal's next card, as --next says it (withinFocus), so the two commands agree
    const all = listCards(board, run);
    console.log(renderTriage(triage(all, { ...triageOptions(), goal: goalOf(await withinFocus(config, all, rankedOf(board, all))) })));
  } else if (argv.includes('--move-to')) {
    // cards to another repo's board, for a part split off into its own repo (lib/cardmove.mjs): first what would move, then --go
    const to = value('--move-to');
    const numbers = String(argv[argv.indexOf('--move-to') + 2] ?? '').split(/[\s,]+/).filter(Boolean).map(cardNumber);
    if (!numbers.length) throw new BoardError('Name the cards: --move-to owner/name 12,14,15.');
    const go = argv.includes('--go');
    const r = moveCards(board, run, { to, numbers, project: value('--project'), go });
    for (const c of r.cards) console.log(`${go ? `moved: #${c.number} -> ${to}#${c.to}` : `to move: #${c.number}`} ${c.title} (${c.column}${c.was && c.was !== c.column ? `: that board has no ${c.was}` : ''})`);
    for (const s of r.skipped) console.log(`left: #${s.number}, ${s.why}`);
    if (!go) console.log(r.cards.length ? `board: ${r.cards.length} card${r.cards.length === 1 ? '' : 's'} to ${to}'s board ${r.board}, each in the column of the same name; the "Depends on" lines on both boards are rewritten, the old cards closed with where they went and taken off this board. On the owner's yes: the same command with --go` : 'board: nothing to move');
    // the stopping note names a card by its number: a moved one by where it is now
    const noteFile = commonFile(STOPPED_FILE);
    const note = readJson(noteFile);
    if (go && note?.text) {
      const text = r.cards.reduce((t, c) => t.replace(new RegExp(`(?<![\\w/.-])#${c.number}(?!\\d)`, 'g'), `${to}#${c.to}`), note.text);
      if (text !== note.text) writeFileSync(noteFile, JSON.stringify({ ...note, text }, null, 2) + '\n');
    }
    if (go) console.log(`board: ${r.cards.length} moved; links rewritten on ${r.relinked.length} card${r.relinked.length === 1 ? '' : 's'}${r.relinked.length ? ` (${r.relinked.join(', ')})` : ''}; their comments stay on the old cards`);
  } else if (argv.includes('--close')) {
    const ref = cardRef(value('--close'));
    closeCard(ref.board, run, ref.number, argv[argv.indexOf('--close') + 2]);
    console.log(`board: ${ref.label} closed, the reason added as a comment`);
  } else if (argv.includes('--inbox')) {
    const waiting = inbox(listCards(board, run), undefined, toolIssues);
    if (!waiting.length) console.log('board: every open issue is on the board');
    for (const c of waiting) console.log(`#${c.number} ${c.title}${c.labels.length ? ` [${c.labels.join(', ')}]` : ''}`);
    if (waiting.length) console.log(`Put one on the board: ${cmd('board --adopt <number> --label <type> [--label <name>]...')}; or close it with a reply.`);
  } else if (argv.includes('--adopt')) {
    const number = cardNumber(value('--adopt'));
    adoptCard(board, run, number, { labels: values('--label'), column: value('--column') ?? board.columns[0] });
    console.log(`board: #${number} put on the board in ${value('--column') ?? board.columns[0]}`);
  } else if (argv.includes('--tag') || argv.includes('--untag')) {
    const flag = argv.includes('--tag') ? '--tag' : '--untag';
    const ref = cardRef(value(flag));
    const label = String(argv[argv.indexOf(flag) + 2] ?? '').trim();
    if (!label || label.startsWith('--')) throw new BoardError(`${flag} needs a label: ${flag} <number> "<label>".`);
    // a card has one type: a new one takes the old one's place
    const types = board.types ?? [];
    const off = relabelCard(ref.board, run, ref.number, flag === '--tag' ? { add: [label], oneOf: types.includes(label) ? types : [] } : { remove: [label] });
    const old = flag === '--tag' ? off : [];
    console.log(`board: ${ref.label} ${flag === '--tag' ? 'has' : 'no longer has'} "${label}"${old.length ? ` in place of "${old.join('", "')}"` : ''}`);
  } else if (argv.includes('--comment')) {
    const ref = cardRef(value('--comment'));
    const file = value('--body-file'), said = argv[argv.indexOf('--comment') + 2];
    const text = file ? readFileSync(file, 'utf8') : said && !said.startsWith('--') ? said : '';
    if (!text.trim()) throw new BoardError('--comment needs its text: --comment <number> "<text>", or --body-file <file>.');
    commentCard(ref.board, run, ref.number, text);
    console.log(`board: comment added to ${ref.label}`);
  } else if (argv.includes('--list')) {
    // open cards, all or with one label; --json gives everything a window needs in one read
    const label = value('--list');
    const cards = listCards(board, run, { wholeText: argv.includes('--json') }).filter((c) => c.state === 'open' && (!label || label.startsWith('--') || c.labels.includes(label)));
    if (argv.includes('--json')) console.log(JSON.stringify({ use: board.use ?? 'github', cards: cards.map(({ number, title, body, labels, column }) => ({ number, title, body, labels, column })) }));
    else console.log(cards.map((c) => `#${c.number} ${c.title} | ${c.column ?? 'not on the board'}`).join('\n') || 'board: no open cards');
  } else if (argv.includes('--search')) {
    const found = searchCards(board, run, value('--search'));
    if (!found.length) console.log('board: no card matches those words');
    for (const c of found) console.log(`#${c.number} ${c.title} | ${c.column ?? 'not on the board'} | ${c.state}`);
  } else {
    throw new BoardError(usage);
  }
}

/** Where the cards are: --where, --copy-from github, --compare github, --use, --export and --restore (lib/board-copy.mjs). True when it was one of them. */
async function placesCommand(board) {
  const flag = ['--where', '--copy-from', '--compare', '--use', '--export', '--restore'].find((f) => argv.includes(f));
  if (!flag) return false;
  const { allRows, hasOwnBoard } = await import('./lib/board-own.mjs');
  const { chooseBoard } = await import('./lib/boarduse.mjs');
  const { copyFromGithub, counts, differences, exportBoard, fromGithub, restoreBoard } = await import('./lib/board-copy.mjs');
  const here = { ...board, use: 'cairvio', at: root };
  const what = value(flag);
  const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const say = (c) => `${many(c.cards, 'card')} (${c.open} open), ${many(c.comments, 'comment')}`;
  const sayDifferent = (list) => {
    if (!list.length) { console.log('board: both sides are the same, card by card'); return; }
    console.log(`board: ${many(list.length, 'card')} differ${list.length === 1 ? 's' : ''}:`);
    for (const d of list.slice(0, 20)) console.log(`  #${d.number}: ${d.what.join(', ')}`);
    if (list.length > 20) console.log(`  and ${list.length - 20} more`);
    process.exitCode = 3;
  };
  const github = () => {
    const repo = board.github ?? board.repo;
    if (!repo || repo.startsWith('local/')) throw new BoardError('This project names no repo on GitHub. Put "repo": "owner/name" in cairvio.json first.');
    return { ...board, use: 'github', repo, ...(board.owner === 'local' ? { owner: repo.split('/')[0] } : {}) };
  };
  if (flag === '--where') {
    const kept = hasOwnBoard(root) ? counts(allRows(here)) : null;
    if (argv.includes('--json')) console.log(JSON.stringify({ use: board.use ?? 'github', repo: board.repo ?? null, here: kept }));
    else console.log(`board: the cards of this project are ${board.use === 'cairvio' ? 'on this computer' : `on GitHub (${board.repo})`}${kept ? `; Cairvio's own board has ${say(kept)}` : ''}`);
  } else if (flag === '--copy-from') {
    if (what !== 'github') throw new BoardError('Cards can be copied from GitHub: --copy-from github.');
    const { there, different } = copyFromGithub({ ...github(), at: root }, run);
    const c = counts(there);
    console.log(`board: copied ${say(c)} from GitHub, with their own numbers; the next new card is #${there.last + 1}`);
    console.log(`board: the open ones: ${c.columns.map(([name, n]) => `${name} ${n}`).join(', ')}`);
    sayDifferent(different);
    if (board.use !== 'cairvio') console.log(`board: this project still uses GitHub. On the owner's yes: ${cmd('board --use cairvio')}`);
  } else if (flag === '--compare') {
    if (what !== 'github') throw new BoardError('Cards can be compared with GitHub: --compare github.');
    sayDifferent(differences(fromGithub(github(), run), allRows(here)));
  } else if (flag === '--use') {
    if (!['cairvio', 'github'].includes(what)) throw new BoardError('A project uses one of two boards: --use cairvio, or --use github.');
    if (what === 'github') github();
    else if (board.use !== 'cairvio' && !argv.includes('--anyway') && !(argv.includes('--empty') && !hasOwnBoard(root))) {
      // from GitHub: only with a copy that has everything, or the next cards would take numbers GitHub gave away already
      if (!hasOwnBoard(root)) throw new BoardError(`This project's cards are on GitHub: copy them first (${cmd('board --copy-from github')}), or start with an empty board (${cmd('board --use cairvio --empty')}).`);
      const different = differences(fromGithub(github(), run), allRows(here));
      if (different.length) {
        sayDifferent(different);
        throw new BoardError(`GitHub and the board on this computer are not the same, so nothing was switched. ${allRows(here).changed ? 'Cards were changed here too, so a new copy is refused' : `Copy them again: ${cmd('board --copy-from github')}`}; to switch as it is: ${cmd('board --use cairvio --anyway')}.`);
      }
    }
    chooseBoard(root, what, what === 'cairvio' ? board.repo : null);
    console.log(`board: this project uses ${what === 'cairvio' ? "Cairvio's own board on this computer" : 'its GitHub board'} now, in every session folder. Cards made on the other board stay there.`);
  } else if (flag === '--export') {
    if (!what || what.startsWith('--')) throw new BoardError('--export needs a file: --export <file>.');
    const out = exportBoard(here, what, { inUse: board.use === 'cairvio' });
    console.log(`board: ${say(out)} written to ${out.file}`);
  } else {
    if (!what || what.startsWith('--')) throw new BoardError('--restore needs a file: --restore <file>.');
    const back = restoreBoard(here, what, { force: argv.includes('--force'), using: board.use === 'cairvio' });
    console.log(`board: ${say(back)} put back on Cairvio's own board${back.inUse ? '' : `. This project still uses GitHub; to work on these cards: ${cmd('board --use cairvio')}`}`);
  }
  return true;
}

// the commands that only read: when GitHub cannot be reached they warn in one line and let the flow around them go on
const READS = ['--labels', '--check', '--map', '--gaps', '--show', '--search', '--next', '--triage', '--inbox', '--graph', '--focus', '--sweep', '--unsorted', '--room', '--together', '--today', '--plan', '--plan-show', '--list'];
try { await main(); } catch (e) {
  if (e instanceof BoardError && e.gh && READS.some((r) => argv.includes(r))) {
    console.log(`board (warning): ${e.message} Carrying on without the board.`);
    process.exit(0);
  }
  console.error(e instanceof BoardError ? e.message : `board: ${e?.message ?? e}`.split('\n')[0]);
  process.exit(1);
}
