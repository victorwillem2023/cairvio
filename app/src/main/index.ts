import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, statSync, writeFileSync, copyFileSync, cpSync } from 'node:fs';
import { cp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSessionMessages, query as askClaude } from '@anthropic-ai/claude-agent-sdk';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, Notification, shell, type IpcMainInvokeEvent } from 'electron';
import { askNeeded, inItsPlace } from './mac';
import { terminalPath, widerPath } from '../engine/mac';
import { acceptLoosened, holdsProposal } from '../engine/arch';
import { askAdvice } from '../engine/advice';
import { ask, askings, before, drawn, extras, who } from '../engine/asking';
import { lookAtExtra, switchExtra } from '../engine/extras';
import { advise, listInUse, presetsFor } from '../engine/presets';
import { giveSteps, hasOwnList, keepList, markReady, ownSetups, pickable, useSetup } from '../engine/roles';
import { AGENTS, isEffort, modelName, STEPS } from '../shared/agents';
import { alsoIn } from '../engine/also';
import { buttonSaid } from '../shared/plain';
import { addressOf, answers, listens, localAddress, serve } from '../engine/live';
import { codex, codexFull, codexHistory, codexModels, codexOnce, codexSignIn, findCodex } from '../engine/codex';
import { clashing } from '../engine/beside';
import { addToPath, fetchNeeded, keepOnPath, keepVersion, leave, missing, npmKit, onPath, ownNode, putCommand, putModels, putStopPoints, runNode, takenOff } from '../engine/computer';
import { wayTools } from '../engine/pulls';
import { handlePulls } from './pulls';
import { handlePlaces } from './places';
import { practicePulls } from '../engine/practice-pulls';
import { addCard, boardRepo, cardsHere, dropCard, listCards, offerCard } from '../engine/cards';
import { drawer, sizesOf } from '../engine/draw';
import { critic, improving } from '../engine/better';
import { Films } from '../engine/film';
import { fontFile, fontsOf, type Fonts } from '../engine/fonts';
import { writtenSince } from '../engine/since';
import { folderOf, git, mainOf, nameOf, namesIn, readChanges, readPatch, readWhole, topicAt, workFolders, readSince } from '../engine/changes';
import { listDocs, movedSince, readDoc } from '../engine/docs';
import { askHealth, rebuildCard, rebuildOf, STARTS, worse } from '../engine/health';
import { choices } from '../engine/intent';
import { handovers, isNewer, Locals, newerAgents, seeker } from './agents';
import { arrived, forApp } from '../engine/legs';
import { groupsOf, linkedRepos, newer } from '../engine/linked';
import { nearby, rootsHere, samePlace } from '../engine/nearby';
import { reopen, Shelf } from '../engine/made';
import { learnedOf } from '../engine/learned';
import { looksOf } from '../engine/taste';
import { noticeFor } from '../engine/notice';
import { moveTo, practiceWay } from '../engine/scandesk';
import { POINTED_FOLDER, withChoices, withDrawing, withMeasured, withSwap, withRemarks, withShelf } from '../engine/pointed';
import { practice, practiceAnswers, practiceApp, practiceBoard, practiceCard, practiceUncard, practiceDrawer, practiceEngineCards, practiceGuard, practiceHealth, practiceKit, practiceLocal, practiceNearby, practiceProject, practicePromiser, practiceReader, practiceSecond, practiceSignIn, practiceTeller, practiceTester, practiceWays, practiceSturdy } from '../engine/practice';
import { codeAt, ideaReader, IdeaShelf } from '../engine/ideas';
import { BrandShelf, designer } from '../engine/brand';
import { checker } from '../engine/names';
import { practiceBrand, practiceCheck } from '../engine/practice-brand';
import { dresser, wrote as wroteCast } from '../engine/cast';
import { heldNode } from '../engine/held';
import { Shots } from '../engine/ingame';
import { mover } from '../engine/moves';
import { practiceDresser, practiceMover } from '../engine/practice-cast';
import { practiceWriter } from '../engine/practice-tale';
import { writer } from '../engine/tale';
import { practiceSounds, soundMaker } from '../engine/sounds';
import { promiser, sturdy, specIn } from '../engine/promises';
import { practiceMinds } from '../engine/practice-ideas';
import { practiceConcepts, practiceMinds as practiceVoices } from '../engine/practice-storm';
import { concepts } from '../engine/concept';
import { finder as pictureFinder, practiceFinds } from '../engine/finds';
import { wantedOf } from '../engine/given';
import { dropVersion, startOther } from '../engine/otherway';
import { canCompare, madeWith, titleOf } from '../shared/ways';
import { addFirst, handleWays, madeOf } from './ways';
import { minds as voices } from '../engine/minds';
import { aboutApp, LooseBoards, StormShelf } from '../engine/storm';
import { isLoose } from '../shared/storm';
import { practiceMaker, practiceThinker } from '../engine/practice-start';
import { PRACTICE_NAME, practiceVersion } from '../engine/practice-first';
import { firstCardWords, judgeVersion } from '../engine/quick';
import { isSettled } from '../shared/quick';
import { findExpo } from '../engine/expo';
import { qrOf } from '../engine/qr';
import { reader, type ReadWork } from '../engine/reader';
import { Reviewers } from '../engine/reviewer';
import { toRest, Unwatched } from '../engine/rest';
import { handleTurns } from './turns';
import { handleGlance } from './glance';
import { inShort, thingsOf, YOU } from '../shared/glance';
import { practiceTurns } from '../engine/practice-turns';
import { handleWaiting } from './waiting';
import { allCommitted, asksFirst, finished, LEAVES, mustBeClean } from '../engine/shut';
import { Leftover } from '../engine/leftover';
import { calmStarts } from '../engine/unstarted';
import { HANDED, inUse, portIn, Served } from '../engine/served';
import { FIX_SMALL, second, type SecondLook } from '../engine/second';
import { Session, type Tools } from '../engine/session';
import { buildIt, dropSpike, headOf, isSpike, lookAtSpike, spikeIn, spikesOf, trySomething } from '../engine/spike';
import { practiceDrop } from '../engine/practice-spike';
import { better, byItself, onlyLooks, saysNothing, fromClean, startOf, tester } from '../engine/trying';
import { caser } from '../engine/behave';
import { guard, stopGuards } from '../engine/guards';
import { replay, sweep } from '../engine/replay';
import { practiceCaser } from '../engine/practice-behave';
import { keeper } from '../engine/reuse';
import { Clips } from '../engine/clips';
import { filmer } from '../engine/effects';
import { partsHint, systemsHint } from '../engine/parts';
import { practiceKeeper } from '../engine/practice-scripts';
import { screensOf } from '../engine/alike';
import { splitOf } from '../engine/split';
import { begunBy, practiceSuggested, toDraw } from '../engine/suggested';
import { AllowShelf } from '../engine/allow';
import { looseIn, reachOf } from '../engine/reach';
import { practiceAllow } from '../engine/practice-allow';
import { twinOf, weighed, type Asked } from '../engine/grow';
import { isForGame, isGame, MENU_TITLES, menusOf } from '../engine/menus';
import { lookOf as seenIn, startsQuietly } from '../engine/seen';
import { connected, listens as portListens, whose } from '../engine/whose';
import { playtester } from '../engine/playtest';
import { practiceGame, practicePlaytester } from '../engine/practice-game';
import { practiceMenus } from '../engine/practice-menus';
import { leftIn } from '../engine/shipout';
import { paceOf } from '../engine/pace';
import { around, momentsOf, tryRule, wholeOf } from '../engine/shape';
import { alwaysAllowed, takeBack as askAgain } from '../engine/always';
import { readSettings, saveRules } from '../engine/settings';
import { setPlace, type Ask } from '../engine/places';
import { maker, ownCairvio, ownPackages, Starts, thinker } from '../engine/starting';
import { closedBy, Closer, comesBack, mainWay, startHint } from '../engine/closing';
import { clearAway, isOver, letGoOf } from '../engine/finished';
import { forPhone, ownersHint } from '../engine/owners';
import { handleExported } from './exported';
import { isPicture, USE_PICTURE, workNow } from '../engine/use-picture';
import { choicesHint } from '../engine/choices';
import { handleDecisions } from './decisions';
import { NO_OTHERS } from '../shared/starting';
import { shortName } from '../shared/short';
import { shippedLately, takeBack } from '../engine/shipped';
import { onComputer, projectAt, Store } from '../engine/store';
import { Stills } from '../engine/stills';
import { barCard } from '../engine/barcards';
import { planner } from '../engine/atop';
import { stepAside } from './aside';
import { handleAtop } from './atop';
import { handlePrograms } from './programs';
import { godotEngine, godotIn, hasGodot } from '../engine/engine';
import { getNeed, nameGodot } from '../engine/getting';
import { Studio } from '../engine/studio';
import { Keep } from '../engine/keep';
import { Models, takenIn } from '../engine/models';
import { FROM, SOURCES, type From } from '../shared/found';
import { readScene, readView, STYLES, viewText, type Style } from '../shared/scene';
import { readSprite, sheetOf } from '../shared/sprite';
import { FRAMES, LONGEST, readReel } from '../shared/reel';
import makeSource from '../scene/make.ts?raw';
import sceneSource from '../shared/scene.ts?raw';
import foundSource from '../shared/found.ts?raw';
import { ways } from '../engine/ways';
import { besideOf, hasHistory, isCairvio, makeFolder, pageOn, standsStill, stopRuns, wayOf, Workshop } from '../engine/workshop';
import { teller } from '../engine/story';
import { lookAtFirst, makeFirst } from '../engine/first';
import { lookAtSwitch, switchOn } from '../engine/switchon';
import { repair, unlink } from '../engine/unlink';
import { CONCEPT, declareDrawings, DRAWING, film, photograph, serveDrawings, SHELF, shotsOf, stillOf, photographReel, isFilming, reelFrames } from './easel';
import { handleAllow } from './allow';
import { accept, approve } from './looser';
import { alone, cantStart, mayNotice } from './alone';
import { handleOpened } from './opened';
import { handleBackup } from './backup';
import { handleBin } from './bin';
import { handleBrand, photoOf } from './brand';
import { handleProjectPage, partFinder, practicePartFinder } from './projectpage';
import { CARDS_FILE } from '../engine/chatcards';
import { compassHint, compassOf, guesser, keepingLines, practiceGuesser } from '../engine/compass';
import { handleCast } from './cast';
import { handleMoves } from './moves';
import { handleTale } from './tale';
import { handleSounds } from './sounds';
import { handleBalance } from './balance';
import { gameRounds } from '../engine/balance';
import { practiceRounds } from '../engine/practice-balance';
import { handleGame } from './game';
import { handleStyle } from './style';
import { practiceStyles, styleMaker, StyleShelf } from '../engine/style-words';
import { handleChosen } from './chosen';
import { handleIdeas } from './ideas';
import { handleStorm } from './storm';
import { stormBoard } from './storm-board';
import { conceptPage, handleConcept, handleLoose } from './storm-loose';
import { handleWall } from './storm-wall';
import type { BuildJob, FreeTool, PluginWhere, Plans, Job, ReadyLists } from '../shared/types';
import { addFree, addPlugin, askPlugins, listFree, listPlugins, pluginsFor, removePlugin, stopPlugin, switchPlugin } from '../engine/plugins';
import { keepCopy } from '../engine/toolbox';
import { handlePackages, oneLine } from './packages';
import { ASIDE } from '../engine/packages';
import { handleParts } from './parts';
import { handlePanes, type Panes } from './panes';
import panePage from 'virtual:pane-page';
import { handleWorth, type Worth, WorthShelf } from './worth';
import { againTools } from './again';
import { matcher } from '../engine/again';
import { practiceScout } from '../engine/practice-scout';
import { scout } from '../engine/scout';
import { gameFinder, practiceGames } from '../engine/games';
import { learner } from '../engine/lessons';
import { practiceLearner } from '../engine/practice-lessons';
import { steamReviews } from '../engine/steam-reviews';
import { isGoal } from '../shared/scout';
import { saidFirst, handleBecomes } from './becomes';
import { becomesOf, orderOf } from '../shared/becomes';
import { handleHabits, type Habits, HabitsShelf } from './habits';
import { noticer, practiceNoticer } from '../engine/habits';
import { FittingShelf, handleFitting, type Fitting } from './fitting';
import { judge, practiceJudge, soundsLikeGame } from '../engine/fitting';
import { everyoneReads } from '../engine/open-repo';
import { Room } from '../engine/room';
import { finder } from '../engine/worth';
import { practiceFinder, practiceHave, practiceMatcher } from '../engine/practice-worth';
import { handleScripts, scriptTools, ScriptShelf } from './scripts';
import { broughtAlong, followUps } from './followup';
import { handleChatCards } from './chatcards';
import { pieces, stageKeys } from './pieces';
import { piecesWith } from '../engine/chatcards';
import { threeWays } from '../engine/three-ways';
import { handleWanted, WantedShelf, wantedTools } from './wanted';
import { kindOf as likeKind, LikesShelf } from '../engine/likes';
import { handleLikes, likesTools } from './likes';
import { handleBeside, UNNAMED } from './beside';
import { handleSeen } from './seen';
import { closeUnseen, soon, tryUnseen } from './shoot';
import { handleUsing } from './using';
import { Door } from './door';
import { LiveApp, type PointedAt } from './live';
import { handleScans } from './scan';
import { ScanWay } from '../engine/scanway';
import { peekAt } from './peek';
import { handleExamples } from './examples';
import type { MadeWith, Advice, Advised, Agent, Agents, Begin, Card, CardList, PartCards, Changes, CodePlace, Drawing, Learned, MadeBy, Nearby, NewCard, Opened, PageCheck, Place, Phase, Picks, Point, Promised, About, QuickVersion, QuickWay, Start, Rule, Rules, SessionInfo, SessionState, Shape, Story, Note, TryRun, TryTest, Version } from '../shared/types';
import { Proofs } from './proof';

import { Phone, routesOf } from './phone';
import { Gate, guardedBy } from '../engine/letin';
import { lanAddress } from '../engine/phone';
import { heldBy, Sharing } from '../engine/share';
import { forCmd } from '../engine/terminal';
import type { LetInTo } from '../shared/letin';
import { Apk, handleApk } from './apk';
import { handleShare } from './share';
import type { Play } from '../shared/played';

const here = dirname(fileURLToPath(import.meta.url));
const demo = process.argv.includes('--demo');
// a new folder each time: Windows gives an old process number out again, and an old practice project would come back with it
calmStarts();
if (!demo) app.setPath('userData', join(app.getPath('appData'), 'cairvio-app')); // the same place for the exe and for Cairvio.cmd
if (demo) app.setPath('userData', process.env.CAIRVIO_PRACTICE || mkdtempSync(join(app.getPath('temp'), 'cairvio-practice-')));

// `npm start` runs this program in production mode and puts its own tools in front in the path. The agents and the projects are not part of
// that: their tests would fail, and npm would leave out half of what a project needs.
for (const k of Object.keys(process.env)) if (/^(?:NODE_ENV|NODE_ENV_ELECTRON_VITE|INIT_CWD|npm_(?:lifecycle|package|command|execpath|node_execpath|config_local_prefix).*)$/i.test(k)) delete process.env[k];
process.env.PATH = (process.env.PATH ?? '').split(delimiter).filter((p) => !/[\\/]node_modules[\\/](?:\.bin|.*node-gyp-bin)[\\/]?$/.test(p)).join(delimiter);

declareDrawings();
// Without a usable graphics card Chromium draws 3D only with this. It is less safe for pages of strangers: a preview of a web page gets
// no 3D (peek.ts), the person's own app and what it shows does.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
/** In a live copy the page stands in another Cairvio (beside/run.mjs). Only practice has this door. */
const door = demo && process.connected ? new Door() : null;

let win: BrowserWindow | null = null;
let live: LiveApp | null = null;
const phone = new Phone((s) => win?.webContents.send('phone', s ? { ...s, qr: qrOf(s.url) } : null), undefined, () => apk.shut());
const apk: Apk = new Apk({ data: app.getPath('userData'), phone, tell: (s) => win?.webContents.send('apk', s), env: cleanEnv, demo });
/** This repo's own Cairvio. The exe has a copy of it beside it. */
const program = join(...(app.isPackaged ? [process.resourcesPath, 'cairvio'] : [app.getAppPath(), '..']), 'bin', 'cairvio.mjs');
// practice has plugins and a board of its own, in a folder that goes away with it
if (demo) process.env.CAIRVIO_HOME = join(app.getPath('userData'), 'home');
const leaving = process.argv.includes('--leave'); // asked by the uninstaller
const mac = process.platform === 'darwin' && app.isPackaged;
// an app from the Finder of a Mac doesn't get the path of the person's terminal, and so finds no Claude, Node.js or Homebrew
if (mac) process.env.PATH = widerPath(terminalPath(), process.env.PATH ?? '');
/** The exe brings the `cairvio` command itself. This stands above everything that keeps a copy of the path. */
const bin = app.isPackaged && !demo && !leaving && (!mac || app.isInApplicationsFolder()) ? (() => { try { return putCommand(program); } catch { return null; /* a folder that can't be written doesn't keep the window shut */ } })() : null;
if (bin) {
  // the review runs `claude` by its name: the person's own goes first, and this program's own stands in when there is none
  try { addToPath(process.env, [dirname(claudeProgram())]); } catch { /* a review then says that it isn't there */ }
  try { putModels(); } catch { /* the review says that no model is chosen */ }
}
/** The same Cairvio in a terminal. Without Node.js on the computer that is the command the exe put there. */
const inTerminal = () => (ownNode() ? ['node', program] : ['cairvio']);
/** What Cairvio keeps for this computer, like the plugins and parts. */
const home = process.env.CAIRVIO_HOME || join(homedir(), '.cairvio');
const notes = join(app.getPath('temp'), POINTED_FOLDER);
const pointed = new Map<string, PointedAt>();
let store: Store;
let starts: Starts;
const shelf = new Shelf(join(app.getPath('userData'), 'collection'));
/** The letters a project brings itself, read again after a while: a font is seldom added. */
const letters = new Map<string, { at: number; fonts: Promise<Fonts> }>();
function lettersOf(project: string): Promise<Fonts> {
  const known = letters.get(project);
  if (known && Date.now() - known.at < 60_000) return known.fonts;
  const fonts = fontsOf(project);
  letters.set(project, { at: Date.now(), fonts });
  return fonts;
}
/** Claude for everything in this window. In the exe the SDK looks for its program inside the archive, where it can't be started. */
const query: typeof askClaude = (p) => askClaude(app.isPackaged ? { ...p, options: { pathToClaudeCodeExecutable: claudeProgram(), ...p.options } } : p);
const godotScript = (name: string) => join(dirname(dirname(program)), 'templates', 'plugins', 'godot', 'skills', 'godot', name);
/** The shelf with ready-made models for 3D scenes. */
const models = new Models(join(app.getAppPath(), 'models'), join(app.getPath('userData'), 'models'), (url, how) => net.fetch(String(url), how), join(home, 'models'));
/** What the person kept from their scenes. */
const kept = new Keep(join(app.getPath('userData'), 'kept'));
/** What the person likes, over all their projects. */
const likes = new LikesShelf(join(app.getPath('userData'), 'likes.json'));
const studio = new Studio(join(app.getPath('userData'), 'studio'), demo ? practiceDrawer() : improving(drawer(query, cleanEnv(), models, kept), critic(query, app.getPath('temp'), cleanEnv())), shotsOf, (d) => win?.webContents.send('drawing', d), async (project) => (await lettersOf(project)).families, (d, words) => likes.forWork({ about: likeKind(d.shape), project: d.project, words }), async () => {
  const script = godotScript('play.mjs');
  // without Godot the looks of a game are drawn, like those of any app
  return !demo && await hasGodot(script) ? { make: godotEngine(script, (name, what) => models.placeOf(name, what)), jpeg: (png) => nativeImage.createFromBuffer(png).toJPEG(90) } : null;
}, undefined, (project) => examples.given(project));
const open = new Map<string, Session>();

/** The agent's own program. It comes with the SDK, so the person installs nothing extra, and it shares their sign-in. */
function claudeProgram(): string {
  const name = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const find = createRequire(createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk'));
  // in the exe all code is one archive, and a program can't be started from inside it
  return find.resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/${name}`).replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
}

/** The marks of a Claude Code session this program was started from would make the new one think it is a part of it. */
function cleanEnv() {
  const env = { ...process.env };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION']) delete env[k];
  return env;
}

const signIn = () => new Promise<boolean>((done) => {
  const p = spawn(claudeProgram(), ['auth', 'login'], { env: cleanEnv(), windowsHide: true, stdio: 'ignore' });
  p.on('error', () => done(false));
  p.on('exit', (code) => done(code === 0));
});

/** The reader is started from the same program, but shares nothing with the session it checks. */
const testsFor = demo ? practiceTester() : tester(query, cleanEnv());
const examplesFor = demo ? practiceCaser() : caser(query, cleanEnv());
const eyes = demo ? practiceReader() : reader(query, cleanEnv());
async function workOf(project: string, c: Changes, asked: string, promises: Promised[] = []): Promise<ReadWork> {
  const [folder, patch] = await Promise.all([folderOf(project, c.topic), readWhole(project, c)]);
  if (!folder) throw Error('The session has no folder anymore.');
  return { folder, patch, files: c.areas.flatMap((a) => a.files.map((f) => f.path)), asked, promises };
}
const compare: Tools['compare'] = async (project, c, asked, promises, known) => eyes.work(await workOf(project, c, asked, promises), known);
const promisesOf = demo ? practicePromiser() : promiser(query, cleanEnv());
const alsoOf = demo ? practiceSturdy() : sturdy(query, cleanEnv());
/** One command of Cairvio in a folder, with what it printed also when it ended with a fault: a page that got slower is one. */
const askCairvio: Asked = demo ? practiceAllow(practiceKit()) : (folder, args, seconds) => new Promise((done, fail) => {
  runNode([program, ...args], { cwd: folder, maxBuffer: 16 << 20, timeout: seconds * 1000 }, (e, out) => (e && (e.killed || !out) ? fail(Error('Cairvio couldn’t measure this.')) : done(out)));
});
const ownProgram: Ask = (cwd, args) => new Promise((done, fail) => runNode([program, ...args], { cwd, timeout: 120_000, maxBuffer: 4 << 20 }, (e, out, err) => (e ? fail(Object.assign(e, { stderr: err })) : done(out))));
/** Who looks at a change: the reviewer the person picked for the project, or the agent that didn't build it. */
const reviewers = new Reviewers({
  picked: async (project) => (demo ? practiceAnswers.who : await who(project, program)).find((w) => w.step === 'review'),
  here: () => agents().here,
  codexFull: async () => (demo ? null : codexFull(ownCodex, cleanEnv())),
  changed: () => { for (const s of open.values()) if (s.info.state !== 'working') tell(s); },
});
const lookers: Partial<Record<Agent, SecondLook>> = demo ? { claude: practiceSecond(), codex: practiceSecond() } : {
  claude: second(reviewers.watched('claude', query), cleanEnv()),
  codex: second(reviewers.watched('codex', codexOnce(() => ownCodex())), cleanEnv()),
};

const allowShelf = new AllowShelf(join(app.getPath('userData'), 'allow'));
const scriptShelf = new ScriptShelf(join(app.getPath('userData'), 'scripts'));
const sharing = new Sharing(join(app.getPath('userData'), 'shared'));
const worthShelf = new WorthShelf(join(app.getPath('userData'), 'worth.json'));
/** Set once the pages are answered; a session can only change after that. */
let worth: Worth | undefined;
let panes: Panes | undefined;
const again = againTools({ home, notes, worth: () => worth!, match: demo ? practiceMatcher : matcher(query, notes, cleanEnv()) });
/** Which plugin would help in a project, and what the person said about it. */
let fitting: Fitting | undefined;
/** What each session makes of the words it began with. */
let becomes: ReturnType<typeof handleBecomes> | undefined;
/** What the person corrects again and again, and the rules they made of it. */
let habits: Habits | undefined;
/** The session whose folder a file is in. */
const sessionIn = (file: string) => store.sessions.find((s) => s.id === basename(dirname(file)));
const room = new Room();
let chatCards: ReturnType<typeof handleChatCards> | undefined;
let follows: ReturnType<typeof followUps> | undefined;
const wantedShelf = new WantedShelf(join(app.getPath('userData'), 'kinds.json'));
const tools: Tools = {
  query: demo ? practice(undefined, (project, folder) => addPlugin(askPlugins(program), project, folder)) : query,
  history: demo ? async () => [] : async (id, dir) => (await getSessionMessages(id, { dir })).flatMap((m) => (m.type === 'system' ? [] : [{ ...m, type: m.type }])),
  signIn: demo ? practiceSignIn : signIn,
  pulls: demo ? practicePulls : wayTools(),
  env: cleanEnv(),
  asks: () => store.asks,
  held: (file) => atop.held(file),
  tookBack: (id) => [atop.tookBack(id), decisions.meanwhile(id)].filter(Boolean).join('\n\n') || null,
  decided: (info) => decisions.ready(info),
  heard: (id, m) => programs.heard(id, m),
  listed: () => demo || hasOwnList(rolesFile),
  who: (project) => (demo ? Promise.resolve(practiceAnswers.who) : who(project, program)),
  historyOf: (agent) => toolsFor(agent).history,
  models: { list: () => store.models('claude'), keep: (all) => store.keepModels('claude', all) },
  notes, talks: join(app.getPath('userData'), 'talks'),
  look: readChanges, since: writtenSince,
  spike: lookAtSpike,
  facts: async (project, c) => eyes.facts(await workOf(project, c, '')),
  compare,
  promises: {
    also: (project, plan, asked, list) => alsoOf(project, plan, asked, list),
    read: async (project, plan, asked, card) => {
      // the card says more than its title, and a plan can miss that too
      const about = card && !demo ? await listCards(project, program).then((all) => (all.ok ? all.cards.find((c) => c.number === card)?.summary : ''), () => '') : '';
      return promisesOf(project, plan, about ? `${asked}\n\nThe card says: ${about}` : asked);
    },
    spec: async (project, topic) => { const folder = await folderOf(project, topic); return folder ? specIn(folder, topic) : ''; },
  },
  watch: (s) => tryQuietly(s),
  tries: async (project, c, asked, promises) => testsFor(await workOf(project, c, asked, promises)),
  examples: {
    pick: async (project, c, asked, plan, promises) => { const w = await workOf(project, c, asked, promises); return examplesFor(w, [asked, plan, await specIn(w.folder, c.topic)].join('\n\n')); },
    run: async (project, c, list) => { const folder = await folderOf(project, c.topic); if (!folder) throw Error('The session has no folder anymore.'); return replay(project, c, folder, list); },
  },
  guard: demo ? practiceGuard() : async (project, c, list) => { const folder = await folderOf(project, c.topic); if (!folder) throw Error('The session has no folder anymore.'); return guard(project, c, folder, list); },
  scripts: scriptTools(scriptShelf, notes, demo ? practiceKeeper() : keeper(query, cleanEnv()), (project) => [ownersHint(project), choicesHint(project), systemsHint(project), partsHint(home), startHint(project)].filter(Boolean).join('\n\n'), (project, h, file) => worth?.script(project, h, file)),
  // where nobody said yet which board it uses, there is nothing to add to
  ideas: { game: (folder) => (demo ? Promise.resolve(true) : isForGame(folder)), refused: (project) => wantedShelf.unwantedIdeas(project) },
  cards: (project) => demo || ownBoard(project) || Boolean(boardRepo(project)),
  wanted: ((w) => ({ ...w, hint: (project, file) => [habits?.hint(project), sessionIn(file)?.spike ? '' : compassHint(compassOf(project), join(dirname(file), CARDS_FILE)), decisions.hint(file), becomes?.hint(file), w.hint(project, file)].filter(Boolean).join('\n\n') }) satisfies typeof w)(wantedTools(wantedShelf, home, (project, w) => worth?.suggested(project, w))),
  likes: ((l) => ({ ...l, heard: (info, typed, folder) => { l.heard(info, typed, folder); void habits?.heard(info, typed); } }) satisfies typeof l)(likesTools(likes)),
  second: { by: (project, built) => reviewers.of(project, built), look: async (project, c, asked, by, { promises, still, known, since, signal }) => {
    const work = { ...await workOf(project, c, asked, promises), still, known, signal };
    // an earlier change can be gone from git: then it is a first look again
    const after = since && await readSince(project, since.tree, c, since.base).catch(() => null);
    return lookers[by.agent]!(after ? { ...work, ...after, before: since.remarks } : work, by.id);
  } },
  spent: (agent, until) => reviewers.spent(agent, until),
  room: (r) => room.heard(r),
  beside: {
    others: (info) => store.sessions.filter((s) => s.id !== info.id && s.project === info.project),
    clash: clashing,
    // its earlier conversation is read back first: once new words are in, it can't be put above them anymore
    tell: (id, words) => { void (async () => { await shutting.get(id); const s = sessionOf(id); unshut(id); await s.load(); s.say(words); })().catch(() => undefined); },
  },
  weigh: async (project, c) => weighed(project, c, await folderOf(project, c.topic).catch(() => null), askCairvio),
  pace: async (project, c, due, on) => { const folder = await folderOf(project, c.topic); return folder ? paceOf(folder, due, askCairvio, on) : null; },
  // it stops by itself when the code changes, and with this window (ahead.mjs)
  ahead: async (project, c) => { const folder = demo ? null : await folderOf(project, c.topic); if (folder) await askCairvio(folder, ['ahead', '--with', String(process.pid)], 50 * 60); },
  reach: {
    of: async (project, c) => {
      const folder = await folderOf(project, c.topic).catch(() => null);
      const [reach, left] = await Promise.all([reachOf(project, c, folder, askCairvio), leftIn(project, c, folder).catch(() => undefined)]);
      return left ? { ...reach, left } : reach;
    },
    left: async (project, c) => leftIn(project, c, await folderOf(project, c.topic).catch(() => null)),
    loose: async (project, topic) => { const folder = await folderOf(project, topic); return folder ? looseIn(folder, askCairvio) : null; },
    // Cairvio takes a yes to looser rules only from the owner's click here, never from an agent
    type: async (project, topic) => { const folder = await folderOf(project, topic); if (!folder) return; if (demo) void askCairvio(folder, ['practice-yes'], 1); else await acceptLoosened(folder, askCairvio); },
    yes: (project, host) => allowShelf.keep(project, { yes: [...new Set([...(allowShelf.get(project).yes ?? []), host])] }),
  },
  shelve: (session, id, src) => shelf.keep(session, id, src),
  around,
  approveArch: async (project, n, topic) => {
    const own = topic && await folderOf(project, topic), yes = demo || await approve(win, own && holdsProposal(own, n) ? own : mayChange(project), n);
    measured.delete(project);
    return yes;
  },
  acceptLoosened: async (project, topic) => demo || accept(win, (topic && await folderOf(project, topic)) || mayChange(project), askCairvio),
  startCard: async (project, n) => {
    const list = await cardsOf(project), card = list.ok ? list.cards.find((c) => c.number === n) : undefined;
    begin(card ? { project, card } : { project, text: `/work ${n}`, title: `Card #${n}` });
    sendNews();
  },
  quiet: {
    has: (project, spot) => !worse(spot, store.aside(project, `card in ${spot.part}`)),
    keep: (project, spot) => store.setAside(project, `card in ${spot.part}`, spot),
  },
  worked: (info, from) => { beside.worked(info, from); atop.worked(); },
  see: { before: (info, about) => { wakeApp(info); seen.see.before(info, about); }, after: (info, about, stop) => seen.see.after(info, about, stop) },
  wrote: (id, live) => { writes.set(id, live); writeSoon ??= setTimeout(sendWrites, 50); },
  changed: (s) => { programs.works(s.info.id, s.info.state === 'working', s.atWork.asks); tell(s); finishing(s); worth?.after(s.info); if (worth) starts?.standing(worth.copying, s.info.id); panes?.after(s.info); fitting?.after(s.info); becomes?.after(s.info); void chatCards?.after(s.info); follows?.after(); if (s.busy) wakeApp(s.info); if (s.info.waiting && s.info.state !== 'working') legsSoon(); news.add(s); sendSoon ??= setTimeout(sendNews, 50); },
};

/** Looks whether an engine that some work waits for is ready: when its session stands still, and every minute, because a version can come from elsewhere. */
let looking: Promise<void> | null = null;
const legsSoon = () => { looking ??= lookAtLegs().catch(() => undefined).finally(() => { looking = null; }); };
async function lookAtLegs() {
  for (const app of store.sessions) {
    // a closed one goes on when it is opened
    if (app.closed) continue;
    const busy = (app.legs ?? []).filter((l) => l.state === 'busy');
    if (!busy.length) continue;
    const linked = await linkedRepos(app.project, store.projects.map((p) => p.path));
    for (const leg of busy) {
      const version = await arrived(leg, store.sessions.find((s) => s.id === leg.session), linked, demo ? async () => true : undefined);
      if (version === null) { store.save(); continue; }
      // it can have been closed while this looked
      if (app.closed) break;
      const s = sessionOf(app.id);
      await s.load();
      if (app.closed) break;
      s.legCame(leg.session, version);
    }
  }
}

/** Codex is the person's own: the one on this computer, with the sign-in it has. */
const ownCodex = () => { const p = findCodex(); if (!p) throw Error('Codex isn’t on this computer anymore.'); return p; };
const codexTools: Tools = {
  ...tools,
  models: { list: () => store.models('codex'), keep: (all) => store.keepModels('codex', all) },
  terminal: ({ project }) => terminalWith(project, ['codex']),
  ...(demo ? {} : {
    query: codex(ownCodex, (project) => projectAt(project).cairvio),
    history: codexHistory(ownCodex, cleanEnv()),
    signIn: codexSignIn(ownCodex, cleanEnv(), (url) => void shell.openExternal(url)),
  }),
};
/** The agents beside Claude and Codex, each with its own tools once it is asked for. Claude looks at what they built, and takes over from them. */
const others = newerAgents({ data: app.getPath('userData'), program, env: cleanEnv, terminal: terminalWith });
const madeTools = new Map<Agent, Tools>([['claude', tools], ['codex', codexTools]]);
function toolsFor(agent: Agent = 'claude'): Tools {
  const known = madeTools.get(agent);
  if (known || !isNewer(agent)) return known ?? tools;
  const made: Tools = {
    ...codexTools, ...(demo ? {} : others.of(agent)), ...hand(agent),
    models: { list: () => modelsOf(agent), keep: (all) => store.keepModels(agent, all) },
    hold: () => holdOn(agent),
  };
  madeTools.set(agent, made);
  return made;
}
/** Whether Cairvio's stop points for this agent stand on the computer after this. */
const holdOn = async (agent: Agent) => demo || (await putStopPoints(ownCairvio, [agent])).length > 0;
const seek = seeker();
const locals = new Locals(join(app.getPath('userData'), 'local'), cleanEnv);
const hand = (self: Agent) => handovers(self, () => agents().here, toolsFor, (a) => store.wants(a), (a) => store.effort(a));
Object.assign(tools, hand('claude')); Object.assign(codexTools, hand('codex'));
/** The two that every project gets its stop points for. The others only where the person says they use them. */
const always = () => agents().here.filter((a) => !isNewer(a));
/** What it offered in its last session, and the models on this computer it knows. */
const modelsOf = (a: Agent) => { const all = store.models(a); return [...all, ...(demo ? practiceLocal.of(a) : locals.of(a)).filter((m) => !all.some((x) => x.value === m.value))]; };
const agents = (): Agents => {
  const missing = demo ? [] : seek.missing(Boolean(findCodex()));
  const here = AGENTS.filter((a) => !missing.some((m) => m.agent === a));
  const of = <T>(read: (a: Agent) => T) => Object.fromEntries(here.map((a) => [a, read(a)])) as Partial<Record<Agent, NonNullable<T>>>;
  return { here, missing, pick: here.includes(store.agent) ? store.agent : 'claude', asks: store.asks, models: of(modelsOf), wants: of((a) => store.wants(a)), efforts: of((a) => store.effort(a)) };
};

/** A notice on the desktop when a session needs the person and they are looking at something else. A click opens that session. */
const states = new Map<string, SessionState>();
const notices = new Map<string, Notification>();
function tell(s: Session) {
  const { id, state } = s.info;
  const before = states.get(id);
  if (before === state) return;
  const where = store.projects.length > 1 ? starts.list().find((x) => x.path === s.info.project)?.name || basename(s.info.project) : undefined;
  const say = noticeFor(before, s.info, s.view().question, where);
  states.set(id, state);
  if (id !== shownNow || !win?.isFocused()) s.info.unread = true;
  notices.get(id)?.close();
  notices.delete(id);
  if (!say || !win || win.isFocused()) return;
  if (state === 'needs-you') win.flashFrame(true);
  if (!mayNotice(process.execPath, app.isPackaged) || !Notification.isSupported()) return;
  const n = new Notification(say);
  n.on('click', () => { if (win?.isMinimized()) win.restore(); win?.show(); win?.focus(); win?.webContents.send('show', id); });
  notices.set(id, n);
  n.show();
}

/** Text comes in a few letters at a time, so the window gets at most twenty updates a second. Only that text goes: a whole session can be long. */
const writes = new Map<string, string>();
let writeSoon: ReturnType<typeof setTimeout> | null = null;
function sendWrites() {
  writeSoon = null;
  for (const [id, live] of writes) win?.webContents.send('live-text', { id, live });
  writes.clear();
}

const news = new Set<Session>();
let sendSoon: ReturnType<typeof setTimeout> | null = null;
function sendNews() {
  sendSoon = null;
  for (const s of news) { const v = s.view(); writes.delete(v.id); // it is in there already
    win?.webContents.send('view', v); proofs.seen(v); }
  decisions.changed([...news]); news.clear();
  win?.webContents.send('sessions', store.sessions);
  store.save();
}

function sessionOf(id: string): Session {
  const known = open.get(id);
  if (known) return known;
  const info = store.sessions.find((s) => s.id === id);
  if (!info) throw Error('This session is not in the list anymore.');
  const s = new Session(info, toolsFor(info.agent));
  open.set(id, s);
  return s;
}

function begin(what: Begin, scans: string[] = []): string {
  const card = 'card' in what ? what.card : null;
  // pressed twice, or from two places: a card has one session at a time
  const has = card && store.sessions.find((s) => s.card === card.number && !s.closed && !s.spike && s.project === known(what.project));
  if (has) return has.id;
  const text = card ? `/work ${card.number}` : (what as { text: string }).text.trim();
  if ('ways' in what && what.ways && text) return start(what.project, threeWays(text), null, text.split('\n')[0]!.slice(0, 80), undefined, true, scans);
  const picked = 'becomes' in what ? becomesOf(what.becomes) : undefined;
  const first = card || !text || !projectAt(known(what.project)).cairvio ? null : picked ? { kind: picked.kind, words: text } : saidFirst(what.project, text);
  if (first) {
    const id = start(what.project, orderOf(first.kind, first.words), null, first.words.split('\n')[0]!.slice(0, 80), undefined, true, scans);
    becomes?.chose(id, first.kind);
    return id;
  }
  const idea = spikeIn(text);
  if (idea) return beginSpike(what.project, idea.question, idea.card, undefined, text, scans);
  // only a button gives a title or a card along
  const title = 'title' in what && what.title ? String(what.title).slice(0, 80) : undefined;
  return start(what.project, text, card, title, undefined, Boolean(card || title), scans, 'typed' in what && what.typed === true);
}

function start(project: string, text: string, card: Card | null, title = card?.title ?? shortName(buttonSaid(text.split('\n')[0]!), 80), send = (_id: string) => text, button = true, scans: string[] = [], typed = false): string {
  if (!text) throw Error('Say what you want to make first.');
  const id = randomUUID(), files = along(id, scans);
  const info = add(project, title, card, id);
  habits?.began(id, typed ? text : '');
  sessionOf(info.id).say(send(info.id), files, button, [], typed);
  return info.id;
}

/** Gives a folder the start of the other way of making. In practice the made-up agent writes all of it. */
const turnTo = (folder: string, made: MadeWith, project: string) => (demo ? Promise.resolve() : startOther(folder, made, basename(project), ownCairvio));

/** A talk that makes a first version of an app. Its folder is its own, with packages of its own: there is nothing in the project yet to share. */
async function makeVersion(s: Start, nth: number, asked?: string, made = madeWith(s)): Promise<QuickVersion> {
  const project = mayChange(s.path!), id = randomUUID(), at = await makeFolder(project, id, undefined, true);
  if (made !== madeWith(s)) await turnTo(at.folder, made, project).catch(async (e: unknown) => { await dropVersion(project, at); throw e; });
  // without what they have already it is a first version just the same
  const words = asked ? `${wantedOf(s)}\n\n${asked}` : wantedOf(s), have = await again.bring(s).then((bring) => bring?.(id) ?? null).catch(() => null);
  const info = add(project, titleOf(s, nth, made), null, id, at);
  info.first = { start: s.id, nth, made, ...(canCompare(s) ? { game: true as const } : {}) };
  sendNews();
  await say(id, have ? withShelf(words, have) : words, [], true);
  return { session: id, ...at, made };
}

function add(project: string, title: string, card: Card | null, id: string = randomUUID(), beside?: SessionInfo['beside']): SessionInfo {
  const { pick } = agents();
  const info: SessionInfo = {
    id, project: known(project), title,
    ...(pick === 'claude' ? {} : { agent: pick }), ...(card ? { card: card.number } : {}), ...(beside ? { beside } : {}), state: 'quiet', stages: [], updated: Date.now(),
  };
  const wants = store.wants(info.agent ?? 'claude'), effort = store.effort(info.agent ?? 'claude');
  if (wants) info.wants = wants; if (effort) info.effort = effort;
  store.addSession(info);
  return info;
}

/** An idea is tried in a session of its own, and says so from the start. */
function beginSpike(project: string, question: string, card?: number, title = card ? `Try card #${card} first` : '', typed?: string, scans: string[] = []): string {
  const asked = headOf(question) || title;
  if (!asked) throw Error('Say first what you want to find out.');
  const words = trySomething(question, card, typed);
  return start(project, words, null, asked.slice(0, 80), (id) => {
    sessionOf(id).info.spike = { question: asked, ...(card ? { card } : {}) };
    return words;
  }, true, scans);
}

/** What the person points at or scanned, to go along with their words: each once, in the folder that this agent may read. */
function along(id: string, ids: string[]): PointedAt[] {
  // first everything has to be there; only then it is gone from beside the words
  const asked = ids.flatMap((p) => pointed.get(p) ?? []);
  // all scans at once, so when one can't go they all stay beside the words
  const scanned = asked.flatMap((at) => (at.scan ? at.files : []));
  const moved = scanned.length ? moveTo(scanned, join(notes, id)) : [];
  const all = asked.map((at) => (at.scan ? { ...at, files: moved.splice(0, at.files.length) } : at));
  for (const at of all) { pointed.delete(at.id); if (at.scan) scans.sent(at.id); }
  return all;
}

/** Work starts only in a folder the person added themselves. */
function known(path: string): string {
  if (!store.projects.some((p) => p.path === path)) throw Error('Add this project first.');
  return path;
}

async function openTerminal(id: string) {
  const s = sessionOf(id);
  const agent = s.info.agentId;
  if (!agent || !/^[\w-]+$/.test(agent)) return;
  // the person goes on with it there, so it doesn't start by itself here as well
  if (s.info.wakeAt) await s.stop();
  s.close();
  s.elsewhere();
  const by = s.info.agent ?? 'claude';
  terminalWith(s.cwd, isNewer(by) ? others.resume(by, agent) : by === 'codex' ? ['codex', 'resume', agent] : ['claude', '--resume', agent]);
}

/** A terminal of the person's own, in the project, with a command running in it. */
function terminalWith(cwd: string, command: string[]) {
  // Windows would take a program of that name in the project before the person's own
  const at = { cwd, env: { ...cleanEnv(), NoDefaultCurrentDirectoryInExePath: '1' }, detached: true, stdio: 'ignore' as const };
  // "start" needs its title in quotes
  if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '"Cairvio session"', 'cmd', '/k', ...forCmd(command)], { ...at, windowsVerbatimArguments: true }).unref();
  else if (process.platform === 'darwin') spawn('osascript', ['-e', `tell app "Terminal" to do script "cd ${sh(cwd)} && ${command.map(sh).join(' ')}"`], at).unref();
  else spawn('x-terminal-emulator', ['-e', ...command], at).on('error', () => undefined).unref();
}
/** One word of a shell command, inside a text of AppleScript. */
const sh = (word: string) => `'${word.replaceAll("'", "'\\''")}'`.replace(/["\\]/g, '\\$&');

/** What a start again would cut off, as a sentence for the person. */
const underWay = (): string | null => ([...open.values()].some((s) => s.info.state === 'working') ? 'An agent is still working.'
  : apk.working ? 'An app for Android is still being made.' : studio.working ? 'Something is still being drawn in the Studio.' : isFilming() ? 'A video is still being made.' : game.playing() ? 'Cairvio is still playing your game.' : null);
const backup = handleBackup(handle, { store: () => store, win: () => win, busy: underWay, demo,
  cairvio: (cwd, args) => new Promise((done, fail) => runNode([program, ...args], { cwd, timeout: 120_000, maxBuffer: 4 << 20 }, (e, out) => (e ? fail(e) : done(out)))) });

/** Practice may look at a real project, and changes only what practice made itself. */
function mayChange(project: string): string { return fromPractice(known(project)); }
/** Also for one in the bin, that isn't in the list. */
function fromPractice(project: string): string {
  const inside = relative(app.getPath('userData'), project);
  if (demo && (!inside || inside.startsWith('..') || isAbsolute(inside))) throw Error('This is a real project, and practice changes nothing in it. Open it without practice.');
  return project;
}

/** Only our own window may ask for anything. The program opens no port an agent could press a button through. */
function handle<A extends unknown[], R>(name: string, run: (...args: A) => R) {
  door?.on(name, run as (...args: never[]) => unknown);
  ipcMain.handle(name, (e: IpcMainInvokeEvent, ...args) => {
    if (e.sender !== win?.webContents || e.senderFrame !== win.webContents.mainFrame) throw Error('Not allowed.');
    return run(...(args as A));
  });
}

handle('projects', () => store.projects);
const turns = handleTurns(handle, { projects: () => store.projects, tell: (all) => win?.webContents.send('turns', all) });
const thrownAway = handleBin(handle, {
  store: () => store, known, mayChange, tell: (all) => win?.webContents.send('bin', all),
  made: (project) => { const s = starts.list().find((x) => x.path === project); return s && (s.name || basename(project)); },
  never: () => [homedir(), app.getAppPath(), process.execPath, app.getPath('userData'), home],
  // the Cairvio of this window, so it also works where the command isn't installed
  unlink: (project) => unlink((cwd, args) => new Promise((done, fail) => runNode([program, ...args], { cwd, timeout: 120_000, maxBuffer: 4 << 20 }, (e, out, err) => (e ? fail(Object.assign(e, { stderr: err })) : done(out)))), fromPractice(project)),
  // practice may open a real project, and leaves that as it is
  repair: async (project) => { try { fromPractice(project); } catch { return false; } return repair(project); },
  // practice throws away only what it made, and leaves the person's own bin alone
  trash: async (folder) => { if (!demo) return shell.trashItem(folder); await rm(fromPractice(folder), { recursive: true }); },
  busy: (project) => (atop.openIn(project) ? 'A game of this project is open in Godot, maybe with something that isn’t saved. Save it and close Godot first.' : store.sessions.some((s) => s.project === project && s.state === 'working') ? 'An agent is still working in this project. Stop it first, or let it finish.'
    : studio.list(project).some((d) => d.state === 'drawing') ? 'Something is still being drawn in its Studio. Stop it first, or let it finish.'
    : starts.list().some((s) => s.path === project && s.doing) ? 'Cairvio is still busy starting this project. Try it again in a moment.' : apk.working ? 'An app for Android is still being made. Let it finish first.' : game.playing() ? 'Cairvio is still playing your game. Let it finish first.' : null),
  quiet: async (project, sessions) => {
    if (wanted !== null && (wanted === project || sessions.some((s) => s.id === wanted))) { wanted = null; game.closed(); live?.close(); await phone.close(); }
    stopScripts(project);
    for (const s of sessions) { shop.stop(s.id); const was = open.get(s.id); open.delete(s.id); was?.leave(); notices.get(s.id)?.close(); notices.delete(s.id); }
    sendNews();
  },
  woke: (sessions) => { for (const s of sessions) if (s.wakeAt) sessionOf(s.id); sendNews(); },
  forget: async (project, sessions) => {
    for (const d of studio.list(project)) studio.drop(d.id);
    starts.forget(project);
    try { habits?.forget(project); } catch { /* the same */ }
    try { fitting?.forget(project); } catch { /* the same */ }
    try { projectPage.forget(project); } catch { /* the same */ }
    try { panes?.forget(project); } catch { /* it says nothing without its project */ }
    try { sharing.forget(project); } catch { /* a file is held now; the page itself stays on claude.ai */ }
    try { worthShelf.forget(project); } catch { /* the list can't be written now; it says nothing without its project */ }
    // the keys of its Android apps stay: without them an app that people have can never get a new version
    const data = app.getPath('userData');
    await Promise.all([...['ideas', 'brand', 'storm', 'allow', 'scripts'].map((f) => join(data, f, `${markOf(project)}.json`)), ...sessions.filter((id) => /^[\w-]+$/.test(id)).flatMap((id) => [join(data, 'collection', id), join(data, 'talks', id)])].map((f) => rm(f, { recursive: true, force: true }).catch(() => undefined)));
    sendNews();
  },
});
/** What the last search found. Only a folder from here opens by its name; any other one the person picks in the list of the system. */
let near: string[] = [];
let searching: Promise<{ found: Nearby[]; all: boolean }> | null = null;
handle('nearby', async () => {
  const look = async () => {
    const from = demo ? { roots: [{ path: practiceNearby(join(app.getPath('userData'), 'Found')) }], all: true } : await rootsHere(store.projects.map((p) => p.path));
    const { found, all } = await nearby(from.roots);
    return { found, all: all && from.all };
  };
  searching ??= look().finally(() => { searching = null; });
  const { found, all } = await searching;
  near = found.map((f) => f.path);
  const here = new Set(store.projects.map((p) => samePlace(p.path)));
  return { found: found.filter((f) => !here.has(samePlace(f.path))), all };
});
handle('add-project', async (path?: string) => {
  if (path !== undefined) {
    if (!near.includes(path) || !existsSync(path)) throw Error('This folder is not there any more.');
    return thrownAway.open(path);
  }
  const picked = win && await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Open a project' });
  return picked && picked.filePaths[0] ? thrownAway.open(picked.filePaths[0]) : null;
});
/** Codex tells its models without a session, and without costing anything. */
let learning: Promise<unknown> | undefined;
const learnCodex = async () => {
  if (demo || store.models('codex').length || !agents().here.includes('codex')) return;
  learning ??= codexModels(ownCodex, cleanEnv()).then((m) => store.keepModels('codex', m)).catch(() => undefined).finally(() => { learning = undefined; });
  // a Codex that says nothing may not hold up the settings
  await Promise.race([learning, new Promise((r) => { setTimeout(r, 8000).unref(); })]);
};
const agentsNow = async () => { if (!demo) await Promise.all([seek.look(), locals.look()]).catch(() => undefined); void learnCodex(); return agents(); };
handle('agents', agentsNow);
handle('pick-agent', (agent: Agent) => { store.agent = agents().here.find((a) => a === agent) ?? 'claude'; return agents(); });
handle('hold-agent', async (which: Agent) => {
  const agent = AGENTS.find((a) => a === which);
  if (!agent || !await holdOn(agent)) throw Error('Cairvio couldn’t put its stop points there. “Is everything set up right?” under How it goes says why.');
  return agents();
});
handle('use-model', async (id: string, model: string | null) => { const s = sessionOf(id); await s.useModel(model === null ? undefined : String(model)); store.save(); });
handle('use-effort', async (id: string, effort: string | null) => { const s = sessionOf(id); await s.useEffort(isEffort(effort) ? effort : undefined); store.save(); });
handle('use-part', (id: string, job: BuildJob, model: string | null) => { sessionOf(id).usePart(job, model === null ? undefined : String(model)); store.save(); });
handle('hand-over', (id: string, agent?: Agent) => sessionOf(id).giveOver(agent));
handle('local', () => (demo ? practiceLocal.list() : locals.list()));
handle('local-start', (url: string, start: string) => (demo ? practiceLocal.start() : locals.start(url, start)));
handle('local-stop', (url: string) => (demo ? practiceLocal.stop() : locals.stop(url)));
handle('want-effort', (which: Agent, effort: string | null) => { const agent = AGENTS.find((a) => a === which) ?? 'claude'; store.wantEffort(agent, isEffort(effort) ? effort : undefined); return agents(); });
handle('want-model', (which: Agent, model: string | null) => {
  const agent = AGENTS.find((a) => a === which) ?? 'claude';
  const value = modelsOf(agent).find((m) => m.value === model)?.value;
  store.want(agent, value);
  store.save();
  return agents();
});
const cardsOf = async (project: string): Promise<CardList> => (demo && !starts.list().some((s) => s.path === project) ? { ok: true, cards: basename(project) === 'loop-engine' ? practiceEngineCards : practiceBoard(store.sessions).cards } : listCards(project, program));
handle('cards', (project: string) => cardsOf(known(project)));
handleWaiting(handle, { sessions: () => store.sessions, sessionOf, cardsOf, nameOf: (project) => starts.list().find((x) => x.path === project)?.name || basename(project) });
handle('add-card', async (project: string, card: NewCard) => {
  const title = String(card.title);
  if (demo) practiceCard({ title, body: '' }); else await addCard(mayChange(project), program, { title, kind: card.kind });
  advising.clear();
  void fitting?.look(project, 'card', title);
  return cardsOf(project);
});
/** Cairvio takes a while to rank a big board, so asking twice shares one answer. */
/** A choice of board that can't be read is no reason to stop: the list of cards says so. */
const ownBoard = (project: string) => { try { return cardsHere(project); } catch { return false; } };
const advising = new Map<string, Promise<Advice | null>>();
const adviceOf = async (project: string): Promise<Advice | null> => {
  if (starts.list().some((s) => s.path === project) && !boardRepo(project) && (demo || !ownBoard(project))) return null;
  if (demo) return practiceBoard(store.sessions).advice;
  const asked = advising.get(project) ?? askAdvice(known(project), program);
  advising.set(project, asked);
  // a card that was added meanwhile starts a question of its own
  return asked.finally(() => { if (advising.get(project) === asked) advising.delete(project); });
};
handle('advice', (project: string) => adviceOf(project).catch(() => null));
/** Measuring a big project takes some seconds, and it only changes with the code, so one commit is measured once. An answer to a proposal is written in its file before it is committed. */
const measured = new Map<string, { head: string; found: Promise<Advised[]> }>();
async function reviews(project: string): Promise<Advised[]> {
  const proposals = join(known(project), 'docs', 'architecture', 'proposals');
  const written = await readdir(proposals).then((l) => Promise.all(l.map(async (f) => `${f} ${(await stat(join(proposals, f))).mtimeMs}`))).catch(() => []);
  const head = [await git(project, ['rev-parse', 'HEAD']).catch(() => ''), ...written].join('\n');
  const last = measured.get(project);
  if (last?.head === head) return last.found;
  const found = demo ? (starts.list().some((s) => s.path === project) ? Promise.resolve([]) : practiceHealth().then((all) => [...all, ...practiceSuggested(), ...practiceMenus])) : Promise.all([
    askHealth(project, program), twinOf(project).catch(() => []),
    splitOf(project, store.projects.filter((p) => p.path !== project)).catch(() => []),
    screensOf(project).catch(() => []), menusOf(project).catch(() => []),
  ]).then((all) => all.flat());
  measured.set(project, { head, found });
  found.catch(() => measured.delete(project));
  return found;
}
const linesOf = (project: string, path: string) => git(project, ['show', `HEAD:${path}`]).then((t) => t.split('\n').filter((l) => l.trim()).length, () => 0);
/** One at a time, and never one that was set aside and isn't clearly worse since. */
async function nextReview(project: string): Promise<Advised | null> {
  const a = (await reviews(project)).find((r) => worse(r, store.aside(project, r.id)));
  if (!a) return null;
  if (a.do === 'decide') {
    const page = (await git(project, ['ls-files', 'docs/architecture/proposals'])).split('\n').find((f) => Number(/\/(\d+)-[^/]+\.md$/.exec(f)?.[1]) === a.proposal);
    return { ...a, ...(page ? { page } : {}) };
  }
  if (a.do !== 'review-part') return a;
  const near = await around(project, a.id).catch(() => null);
  const name = near?.name ?? (a.id.includes('/') ? nameOf(a.id, await namesIn(project)) : a.id);
  const rebuild = rebuildOf(a, near ? await linesOf(project, a.id) : 0, (near?.usedBy ?? []).reduce((n, u) => n + u.files.length, 0));
  return { ...a, title: a.kind === 'busy' ? `${name} is outgrowing its design` : `${name} keeps causing extra work`, ...(near ? { around: near } : {}), ...(rebuild ? { rebuild } : {}) };
}
handle('review-next', nextReview);
handle('review-later', async (project: string, id: string) => {
  const a = (await reviews(project)).find((r) => r.id === id);
  if (a) store.setAside(project, id, a);
  return nextReview(project);
});
handle('review-card', async (project: string, id: string) => {
  const a = await nextReview(project);
  if (a?.id !== id || !a.rebuild) throw Error('This is not up to date anymore. Open “What’s next” again.');
  const card = rebuildCard(a.around?.name ?? a.id, a);
  // on GitHub others see it, so an agent adds it where the person can follow that
  if (boardRepo(project) || !ownBoard(project)) {
    const session = start(project, `/idea ${card.body}`, null, `Add a card: ${card.title}`);
    store.setAside(project, id, a);
    return { session };
  }
  await addCard(mayChange(project), program, { ...card, kind: 'feature' });
  advising.clear();
  store.setAside(project, id, a);
  return { next: await nextReview(project), cards: await listCards(project, program) };
});
handle('review-draw', async (project: string, id: string) => {
  const words = toDraw((await reviews(project)).find((r) => r.id === id) ?? ({} as Advised));
  if (!words) throw Error('This is not up to date anymore. Open “What’s next” again.');
  return studio.make(known(project), 'screen', words);
});
handle('review-start', async (project: string, id: string, other?: boolean): Promise<string | null> => {
  const a = (await reviews(project)).find((r) => r.id === id);
  if (!a) throw Error('This is not up to date anymore. Open “What’s next” again.');
  // Only the person can change the map, by clicking here; never an agent.
  if (a.do === 'decide') { if (!demo && a.proposal !== undefined) await approve(win, mayChange(project), a.proposal); measured.delete(project); return null; }
  const own = begunBy(a, other === true);
  const words = own?.words ?? STARTS[a.do as keyof typeof STARTS];
  const name = a.do === 'review-part' && a.id.includes('/') ? nameOf(a.id, await namesIn(project)) : a.id;
  const started = start(project, words, null, own ? own.title : MENU_TITLES[a.do] ?? (a.do === 'review-part' ? `Review the design: ${name}` : a.do === 'review-map' ? 'Review the architecture' : a.do === 'first-map' ? 'Agree on the shape of the app' : a.do === 'one-home' ? 'Make two pieces one' : 'Bring the map back'), (session) => {
    if (!own && a.do !== 'review-part' && a.do !== 'one-home' && !a.spots) return words;
    const folder = join(notes, session);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `measured-${Date.now()}.json`);
    writeFileSync(file, JSON.stringify(a.spots ? { places: a.spots, measured: a.facts } : { part: a.id, measured: a.facts }, null, 2));
    return withMeasured(words, file);
  });
  store.setAside(project, id, a);
  return started;
});
const family = (project: string, under?: string) => linkedRepos(known(project), store.projects.map((p) => p.path), under);
const oneOf = async (project: string, repo: string, under?: string) => {
  const all = await family(project, under);
  const one = all.find((l) => l.repo === repo);
  if (!one) throw Error('This repo isn’t linked to the project anymore.');
  return { all, one };
};
handle('linked', (project: string, under?: string) => family(project, under));
handle('linked-groups', () => groupsOf(store.projects.map((p) => p.path)));
/** One board for a project and its parts: each part keeps its cards where they are, and here they stand together. */
handle('linked-cards', async (project: string, under?: string): Promise<PartCards[]> => {
  const parts = (await family(project, under)).flatMap((l) => (l.path ? [{ ...l, path: l.path }] : []));
  return Promise.all(parts.map(async (part) => ({ part, list: await cardsOf(part.path) })));
});
handle('linked-open', async (project: string, repo: string, under?: string) => {
  const { one } = await oneOf(project, repo, under);
  if (!one.path) throw Error('This repo isn’t on this computer.');
  return store.projects.find((p) => p.path === one.path) ?? thrownAway.open(one.path, true);
});
handle('linked-update', async (project: string, repo: string) => {
  const { all, one } = await oneOf(project, repo);
  const root = all.find((l) => l.root)?.path;
  if (!one.latest || !root) throw Error('It already uses the newest version.');
  if (!store.projects.some((p) => p.path === root)) throw Error('Open the project that uses it first.');
  return start(root, `/work Move ${one.name} from ${one.at} to ${one.latest}, and check what changed in it for this app.`, null, `Use ${one.name} ${one.latest}`);
});
handle('whole', async (project: string, moment?: string, before?: string) => (moment ? wholeOf(known(project), [], { commit: moment, before }) : wholeOf(known(project), (await family(project)).filter((l) => !l.root).map((l) => l.name))));
handle('moments', (project: string) => momentsOf(known(project)));
handle('try-rule', (project: string, name: string, kind: Rule['kind']) => tryRule(known(project), name, kind));
handle('first-look', (project: string) => lookAtFirst(known(project)));
handle('first-make', (project: string) => makeFirst(mayChange(project)));
handle('switch-look', (project: string, picks?: Picks) => lookAtSwitch(ownCairvio, known(project), always(), picks));
handle('switch-on', (project: string, phase: Phase, picks?: Picks) => switchOn(ownCairvio, mayChange(project), always(), (['pilot', 'production'] as const).find((p) => p === phase) ?? 'prototype', picks));
handle('shipped', (project: string) => shippedLately(known(project)));
handle('shipped-back', async (project: string, id: string, later: boolean) => {
  const one = (await shippedLately(known(project))).find((s) => s.id === id);
  if (!one) throw Error('This change isn’t in the list anymore.');
  return start(project, takeBack(one.id, later === true && one.onTop.length > 0), null, `Take back: ${one.name}`);
});
const ideaShelf = new IdeaShelf(join(app.getPath('userData'), 'ideas'));
const minds = demo ? practiceMinds() : ideaReader(query, cleanEnv());
handleIdeas(handle, ideaShelf, minds, known, (project, words, title, about) => start(project, words, null, title, (id) => {
  const folder = join(notes, id);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `instead-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify(about, null, 2));
  return withSwap(words, file);
}));
/** A page of a plugin puts its work on the board. */
const onBoard = async (project: string, card: { title: string; body: string }) => { const n = demo ? practiceCard(card) : await offerCard(project, program, { ...card, kind: 'feature' }); advising.clear(); return n; };
const shots = new Shots(join(app.getPath('userData'), 'in-game'), (args, stop) => heldNode([godotScript('ingame.mjs'), ...args], { cwd: app.getPath('temp'), env: process.env, limit: 15 * 60_000, stop }));
wroteCast.in(join(app.getPath('userData'), 'characters-written.json'));
handleCast(handle, { dresser: demo ? practiceDresser() : dresser(query, cleanEnv()), known, mayChange, put: onBoard, seen: (project, key, scene, make) => shots.of(project, key, scene, make), left: (project) => shots.stop(project) });
handleMoves(handle, {
  mover: demo ? practiceMover() : mover(query, cleanEnv()), known, mayChange, put: onBoard, film: (project, key, scene, make, move) => shots.of(project, key, scene, make, move), sprite: (project, name, text) => studio.take(project, name, text),
  run: (args) => new Promise((done, fail) => { runNode([godotScript('../../../characters/skills/characters/put.mjs'), ...args], { cwd: app.getPath('temp'), maxBuffer: 8 << 20, timeout: 6 * 60_000 }, (e, out, err) => (e ? fail(Error(err.trim() || 'Blender couldn’t put this in the model.')) : done(out))); }),
});
const sounds = handleSounds(handle, { folder: join(dirname(dirname(program)), 'templates', 'plugins', 'music', 'skills', 'music'), maker: (rules) => (demo ? practiceSounds() : soundMaker(query, rules, cleanEnv())), known, mayChange });
handleTale(handle, { sounds: sounds.leave, writer: demo ? practiceWriter() : writer(query, cleanEnv()), known, mayChange, put: onBoard });
const stopRounds = handleBalance(handle, { rounds: demo ? practiceRounds() : gameRounds(godotScript('play.mjs'), cleanEnv), known, mayChange, start: (project, words, title) => start(project, words, null, title), tell: (now) => win?.webContents.send('balance-round', now) });
const brandMaker = demo ? practiceBrand() : designer(query, cleanEnv(), photoOf);
handleBrand(handle, {
  shelf: new BrandShelf(join(app.getPath('userData'), 'brand')), designer: brandMaker, known, letters: fontFile,
  check: demo ? practiceCheck() : checker((url, how) => net.fetch(url, { ...how, credentials: 'omit' }), brandMaker.web),
  start: (project, words, title, about) => start(project, words, null, title, (id) => {
    const folder = join(notes, id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `brand-${Date.now()}.json`);
    writeFileSync(file, JSON.stringify(about, null, 2));
    return withChoices(words, file);
  }),
});
const projectPage = handleProjectPage(handle, {
  data: app.getPath('userData'), known, mayChange, game: isForGame, show: (file) => shell.showItemInFolder(file), start: (project) => starts.list().find((s) => s.path === project), family: async (project) => { const all = await family(project); return all.length ? all : [{ name: basename(known(project)), path: known(project), root: true }]; }, think: demo ? practicePartFinder : partFinder(query, cleanEnv()),
  plugins: (project) => listPlugins(askQuick, project), about: (project) => ({ cairvio: projectAt(project).cairvio, ideas: stormShelf.get(project).thoughts.length, sessions: store.sessions, drawings: studio.list(project) }), guess: demo ? practiceGuesser : guesser(query, cleanEnv()) });
const stormFolder = join(app.getPath('userData'), 'storm'), stormShelf = new StormShelf(stormFolder), looseBoards = new LooseBoards(stormFolder, stormShelf);
const board = stormBoard({
  shelf: stormShelf, known: (project) => { if (!isLoose(project)) return known(project); if (!looseBoards.has(project)) throw Error('This board isn’t there anymore.'); return project; },
  changed: (now) => { win?.webContents.send('storm', now); if (isLoose(now.project)) looseWall.settle(); }, page: (project, at) => `${DRAWING}://${CONCEPT}/${encodeURIComponent(Buffer.from(project).toString('base64url'))}?at=${at}`,
});
const conceptAt = (path: string) => { const project = Buffer.from(decodeURIComponent(path.slice(1)), 'base64url').toString(); return conceptPage(stormShelf.get(project).concept?.html); };
const appNow = async (project: string) => {
  const [about, cards] = await Promise.all([aboutApp(project), demo ? [] : listCards(project, program).then((l) => (l.ok ? l.cards.slice(0, 40).map((c) => c.title) : []), () => [])]);
  return { about, does: (ideaShelf.get(project)?.ideas ?? []).map(({ name, idea }) => ({ name, idea })), cards };
};
handleStorm(handle, board, (project, words) => studio.sketch(known(project), words));
handleWall(handle, board, { think: demo ? practiceVoices() : voices(query, cleanEnv()), finds: demo ? practiceFinds() : pictureFinder(query, cleanEnv()), app: appNow, games: demo ? practiceGames() : gameFinder(query, notes, cleanEnv()), learn: demo ? practiceLearner() : learner(query, notes, steamReviews(), cleanEnv()), live: (now) => win?.webContents.send('storm-live', now) });
handleConcept(handle, board, demo ? practiceConcepts() : concepts(query, cleanEnv()), appNow);
const looseWall = handleLoose(handle, board, looseBoards, () => starts?.list() ?? []), fromBoard = looseWall.from;
/** Starts work from a button. What it is about goes along as a file. */
const startAbout = (project: string, words: string, title: string, about: unknown) => start(project, words, null, title, (id) => {
  const folder = join(notes, id);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `measured-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify(about, null, 2));
  return withMeasured(words, file);
});
handleAllow(handle, { shelf: allowShelf, ask: askCairvio, known, mayChange, sessions: () => store.sessions, start: startAbout });
handlePackages(handle, {
  store: () => store, demo, bare: (project) => starts.list().some((s) => s.path === project && (demo || Date.now() - s.at < 3 * 864e5)) && !store.sessions.some((s) => s.project === project && s.stages.includes('commit')), known, start: startAbout,
  here: async (project) => Object.fromEntries((await family(project)).flatMap((l) => (l.latest ? [[l.repo, l.latest]] : []))),
});
const working = pieces(DRAWING, join(app.getPath('userData'), 'pieces'));
// without it the cards still work, with pictures
try { piecesWith(working.command()); } catch { /* the folder can't be written */ }
const onMain = async (project: string, at: string) => at === 'main' || (demo && at === '?') || git(project, ['merge-base', '--is-ancestor', at, await mainOf(project)]).then(() => true, () => false);
/** The bar's own files stand in an open game, and go again with it. */
const settled = async (project: string, game: string) => (!existsSync(game) ? 'gone' as const : !(await git(game, ['status', '--porcelain', '--', '.', ':(exclude)addons/cairvio_bar', ':(exclude).godot'])).trim() && await onMain(project, (await git(game, ['rev-parse', 'HEAD'])).trim()));
const putCard = async (project: string, card: NewCard & { body: string }) => { const n = demo ? practiceCard(card) : await offerCard(project, program, card); advising.clear(); void fitting?.look(project, 'card', card.title); return n; };
/** The work on a card that came up in a talk, with what was said there. */
const startFrom = async (project: string, card: Card, from: string) => {
  const along = await broughtAlong(notes, sessionOf(from), card.title), has = store.sessions.find((s) => s.card === card.number && !s.closed && !s.spike && s.project === known(project)), words = `/work ${card.number}`;
  return has?.id ?? start(project, words, card, undefined, (id) => along(words, id));
};
follows = followUps({ sessions: () => store.sessions, sessionOf, mayChange, list: cardsOf, put: putCard, start: startFrom, onMain, settled, advice: adviceOf, tight: () => room.tight, room: { get until() { return room.until; }, get limit() { return room.limit; }, knows: (limit) => room.knows(limit) }, shut: (id) => shutNow(id) });
handleChosen(handle, sessionOf, minds.challenge);
chatCards = handleChatCards(handle, {
  piece: async (s, folder, file) => { const topic = s.info.changes?.at(-1)?.topic; return working.open(folder, file, demo ? folder : (topic && await folderOf(s.info.project, topic).catch(() => undefined)) || s.cwd, s.info.project); },
  notes, sessionOf, mayChange, list: cardsOf, start: startFrom, shut: (id) => shutNow(id), drop: async (project, n, why) => { if (demo) practiceUncard(n); else await dropCard(project, program, n, why); advising.clear(); },
  refuse: (project, name) => wantedShelf.withoutIdea(project, name), spike: (project, question, title) => beginSpike(project, question, undefined, title),
  plugin: (project, w) => wantedMaker.begin(project, w), sessions: () => store.sessions,
  meant: (project, w) => worth!.meant(project, w), onMain, put: putCard,
});
const wantedMaker = handleWanted(handle, { shelf: wantedShelf, notes, mayChange, sessionOf, start: (project, words, title, send) => start(project, words, null, title, send) });
worth = handleWorth(handle, { alone: { get on() { return store.looksAlone; }, set on(on) { store.looksAlone = on; } }, tight: () => room.tight, shelf: worthShelf, home, notes, find: demo ? practiceFinder() : finder(query, cleanEnv()), known, mayChange, projects: () => store.projects, sessions: () => store.sessions, start: (project, words, title, send) => start(project, words, null, title, send), tell: (now) => win?.webContents.send('finds', now), along: (project, name) => panes?.along(project, name) ?? '', ...(demo ? { soon: 1500 } : {}) });
panes = handlePanes(handle, {
  data: join(app.getPath('userData'), 'windows'), trees: join(app.getPath('temp'), 'cairvio-versions'), home, notes, demo, scheme: DRAWING, script: panePage, known, mayChange,
  sessions: () => store.sessions, finds: (project) => worthShelf.of(project).finds,
  start: (project, words, title, send) => start(project, words, null, title, send), tell: (project) => win?.webContents.send('panes', project),
});
handleParts(handle, { making: () => worth!.making(), settled: (session, kept, name) => { const of = worth!.copyOf(session), needed = of !== undefined && starts.copied(`find:${of}`, kept ? name : null); worth!.settled(session, kept, needed); }, home, notes, demo, known, mayChange, films: { ...filmer(godotScript('film.mjs')), clips: new Clips(join(app.getPath('userData'), 'clips')), script: godotScript('film.mjs') }, projects: () => store.projects, sessions: () => store.sessions, start: (project, words, title, send) => start(project, words, null, title, send) });
handle('docs', (project: string) => listDocs(known(project)));
const markOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
handle('doc', async (project: string, path: string) => {
  const text = await readDoc(known(project), path);
  const check = store.page(project, path, markOf(text));
  return { text, ...(check ? { check: { ...check, old: await movedSince(project, check.points, check.at) } } : {}) };
});
const comparing = new Map<string, Promise<PageCheck>>();
handle('doc-compare', async (project: string, path: string) => {
  const text = await readDoc(known(project), path);
  // a page that changed meanwhile is another question
  const key = `${project}\n${path}\n${markOf(text)}`;
  const asked = comparing.get(key) ?? eyes.page(project, path, text).then(async (points) => {
    const check = { at: Date.now(), points };
    if (await readDoc(project, path).catch(() => '') === text) store.keepPage(project, path, markOf(text), check);
    return check;
  }).finally(() => comparing.delete(key));
  comparing.set(key, asked);
  return asked;
});
handle('doc-settle', async (project: string, path: string, points: Point[]) => {
  const text = await readDoc(known(project), path);
  // The answers belong to the points this program found itself; the window only says which side is right.
  const found = store.page(project, path, markOf(text))?.points ?? [];
  const chosen = found.map((p, i): Point => { const right = points[i]?.right; return right === 'asked' || right === 'code' ? { ...p, right } : p; });
  if (!chosen.some((p) => p.right)) throw Error('Choose first which side is right.');
  // Correcting a page is small; changing the app needs a plan first.
  const code = chosen.some((p) => p.right === 'asked');
  const words = `${code ? '/work' : '/docs'} Make ${path} and the code say the same. Do what I chose for each point.`;
  return start(project, words, null, `${code ? 'Match the app to its page' : 'Correct the page'}: ${path.split('/').at(-1)!.replace(/\.md$/, '')}`, (id) => {
    const folder = join(notes, id);
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `choices-${Date.now()}.json`);
    writeFileSync(file, choices(chosen, path));
    return withChoices(words, file);
  });
});
/** What the sessions of a project made, the latest session first. */
handle('made', (project: string): MadeBy[] => store.sessions.filter((s) => s.project === known(project)).flatMap((s) => {
  const things = thingsOf(s);
  return things.length ? [{ session: s.id, title: s.title, at: s.updated, things }] : [];
}).sort((a, b) => b.at - a.at));
/** The saved session is read once for all the things on the page that come from it. */
const saved = new Map<string, ReturnType<Tools['history']>>();
handle('made-open', async (id: string, thing: string) => {
  const info = store.sessions.find((s) => s.id === id);
  if (!info) return '';
  const live = open.get(id)?.thing(thing);
  const kept = live || await shelf.get(id, thing);
  if (kept || !info.agentId) return kept;
  const lines = saved.get(id) ?? toolsFor(info.agent).history(info.agentId, info.beside?.folder ?? info.project);
  saved.delete(id);
  saved.set(id, lines);
  lines.catch(() => saved.delete(id));
  if (saved.size > 6) saved.delete(saved.keys().next().value!);
  return reopen(await lines.catch(() => []), thing);
});
handleExported(handle, known);
handle('studio', (project: string) => studio.list(known(project)));
handle('studio-game', async (project: string) => {
  const parts = [known(project), ...(await family(project).catch(() => [])).flatMap((l) => l.path ?? [])];
  return (await Promise.all([...new Set(parts)].map((p) => isForGame(p).catch(() => false)))).includes(true);
});
handle('studio-make', (project: string, shape: Shape, words: string, style?: Style, own?: string) => (shape === 'own' ? studio.make(known(project), 'own', String(words), undefined, undefined, undefined, wantedShelf.kinds.find((k) => k.id === own))
  : studio.make(known(project), (['post', 'story', 'banner', 'scene', 'sprite', 'video', 'music'] as const).find((s) => s === shape) ?? 'screen', String(words), undefined, undefined, STYLES.find((s) => s === style))));
handle('studio-models', (words: string, from?: From, what?: string) => models.find(String(words), what === 'surface' ? 'surface' : 'model', FROM.find((f) => f === from)));
handle('studio-show', (id: string, jpg: Uint8Array) => {
  studio.get(id);
  if (!(jpg instanceof Uint8Array) || jpg[0] !== 0xff || jpg[1] !== 0xd8 || jpg.length > 12 << 20) throw Error('This picture can’t be shown here.');
  return studio.keep(id, Buffer.from(jpg), 'jpg');
});
handle('studio-kept', () => kept.list());
handle('studio-keep', (scene: string, what: string, key: string) => { kept.add(readScene(String(scene)), what === 'material' ? 'material' : 'thing', String(key)); return kept.list(); });
handle('studio-unkeep', (id: string) => { kept.drop(String(id)); return kept.list(); });
handle('studio-again', (id: string, version: string, words: string, three: boolean) => studio.again(id, version, String(words), three === true));
handle('studio-others', async (id: string, why: string) => {
  const d = studio.get(id), wrong = String(why ?? '').trim().slice(0, 1000);
  await studio.none(id, wrong);
  likes.turnedDown(d, wrong);
});
handle('studio-stop', (id: string) => studio.stop(id));
handle('studio-drop', (id: string) => studio.drop(id));
handle('studio-note', (id: string, note: Omit<Note, 'id'>) => studio.note(id, note));
handle('studio-unnote', (id: string, note: string) => studio.unnote(id, note));
handle('studio-read', (id: string, version: string) => studio.html(id, version));
handle('studio-edit', (id: string, version: string, html: string, stamp?: number) => studio.edit(id, version, html, stamp));
handle('studio-undo', (id: string, version: string) => studio.undo(id, version));
handle('studio-save', async (id: string, version: string, how: { phone: boolean; dark: boolean; view?: string }) => {
  const d = studio.get(id), { name, shape } = d;
  const view = shape === 'scene' ? readView(how.view) : null;
  const to = win && await dialog.showSaveDialog(win, { title: 'Save as a picture', defaultPath: `${fileName(name)}.png`, filters: [{ name: 'Picture', extensions: ['png'] }] });
  if (!to || to.canceled || !to.filePath) return null;
  const saved = `${basename(to.filePath)}, in ${basename(dirname(to.filePath)) || dirname(to.filePath)}`;
  if (shape === 'sprite') { writeFileSync(to.filePath, sheetPng(await studio.html(id, version))); return saved; }
  writeFileSync(to.filePath, (await photograph(id, version, shape, [sizesOf(d).find((s) => how.phone && s.phone) ?? sizesOf(d)[0]!], how.dark === true, view ? viewText(view) : ''))[0]!.toPNG());
  // a picture to share is never built: saving it is the choice
  if (likeKind(shape) === 'picture') took(d, version);
  return saved;
});
const fileName = (name: string) => name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'Drawing';
handle('studio-copy', (project: string) => {
  const from = known(project);
  if (!live || !wanted || (wanted !== from && store.sessions.find((s) => s.id === wanted)?.project !== from)) throw Error('Open your app first.');
  return studio.copy(from, (keep) => live!.still(keep));
});
handle('studio-photo', async (id: string) => {
  studio.get(id);
  const picked = win && await dialog.showOpenDialog(win, { title: 'Choose a picture', properties: ['openFile'], filters: [{ name: 'Picture', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] }] });
  const file = picked && !picked.canceled ? picked.filePaths[0] : undefined;
  if (!file) return null;
  if ((await stat(file)).size > 12 << 20) throw Error('This picture is too big. Take one under 12 MB.');
  return studio.keep(id, await readFile(file), extname(file).slice(1).toLowerCase().replace('jpeg', 'jpg'));
});
handle('studio-film', (id: string, version: string, how: { phone: boolean; dark: boolean }) => {
  const sizes = sizesOf(studio.get(id));
  studio.version(id, version);
  return film(id, version, sizes.find((s) => how.phone && s.phone) ?? sizes[0]!, how.dark === true, (done) => win?.webContents.send('film', done));
});
handle('studio-film-keep', async (id: string, bytes: Uint8Array, kind: 'mp4' | 'webm' | 'wav', version?: string) => {
  const ext = (['mp4', 'wav'] as const).find((x) => x === kind) ?? 'webm', sound = ext === 'wav';
  const to = win && await dialog.showSaveDialog(win, { title: sound ? 'Save as a sound' : 'Save as a film', defaultPath: `${fileName(studio.get(id).name)}.${ext}`, filters: [{ name: sound ? 'Sound' : 'Film', extensions: [ext] }] });
  if (!to || to.canceled || !to.filePath) return false;
  await writeFile(to.filePath, bytes);
  const d = studio.get(id);
  if (version && (d.shape === 'video' || d.shape === 'music')) took(d, String(version));
  return true;
});
handle('studio-frames', async (id: string, version: string, from: number, to: number, perSecond: number) => {
  const { frame } = readReel(await studio.html(id, version)), many = Number(perSecond) === 60 ? 60 : 30;
  if (!frame) throw Error('This is only music.');
  const at = Math.max(0, Math.floor(Number(from)) || 0);
  return reelFrames(id, version, FRAMES[frame], at, Math.min(Math.floor(Number(to)) || 0, at + 120, LONGEST * many), many);
});
handle('studio-bring', (id: string, bytes: Uint8Array, name: string) => {
  studio.get(id);
  if (bytes.byteLength > 300 << 20) throw Error('This file is too big. Take one under 300 MB.');
  return studio.keep(id, Buffer.from(bytes), extname(String(name)).slice(1).toLowerCase().replace('jpeg', 'jpg'));
});
/** A drawing as files the agent of a session can read. */
async function filesOf(id: string, version: string, made: ReelFile[] = []) {
  const d = studio.get(id);
  const v = studio.version(id, version);
  if (d.shape === 'scene') return sceneFilesOf(d, v);
  if (d.shape === 'sprite') return spriteFilesOf(d, v);
  if (d.shape === 'video' || d.shape === 'music') return reelFilesOf(d, v, made);
  const [html, [browser, phone]] = await Promise.all([studio.html(id, version), photograph(id, version, d.shape, sizesOf(d))]);
  const beside = await Promise.all([...new Set([...html.matchAll(/\ba\/([\da-f]{16}\.\w+)/g)].map((m) => m[1]!))].map(async (name) => ({ name, bytes: await studio.kept(id, name).then((k) => k.bytes, () => null) })));
  return (session: string): string[] => {
    const folder = join(notes, session);
    mkdirSync(folder, { recursive: true });
    const at = join(folder, `drawing-${Date.now()}`);
    writeFileSync(`${at}.html`, html);
    writeFileSync(`${at}-about.json`, JSON.stringify({ name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea } }, null, 2));
    // its pictures and letters, where the page looks for them
    for (const { name, bytes } of beside) if (bytes) { mkdirSync(join(folder, 'a'), { recursive: true }); writeFileSync(join(folder, 'a', name), bytes); }
    const files = [`${at}.html`, `${at}-about.json`];
    for (const [name, picture] of [['browser', browser], ['phone', phone]] as const) if (picture && !picture.isEmpty()) { writeFileSync(`${at}-${name}.png`, picture.toPNG()); files.push(`${at}-${name}.png`); }
    return files;
  };
}
/** A 3D scene as files: its data, how it looked, and the code that drew it here, so the app can show the very same thing. */
async function sceneFilesOf(d: Drawing, v: Version) {
  const [scene, [day], [evening]] = await Promise.all([studio.html(d.id, v.id), photograph(d.id, v.id, 'scene'), photograph(d.id, v.id, 'scene', undefined, true)]);
  const from = takenIn(readScene(scene));
  const beside = await Promise.all(from.map(async (x) => ({ ...x, at: await models.fetched(x.from, x.name, x.what) })));
  return (session: string): string[] => {
    const folder = join(notes, session, `scene-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const about = { name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea }, how: 'scene.json is the scene. make.ts makes the things in it with three.js (makeScene) and the light they stand in (lightsFor), as in the pictures; the camera and the clicks are yours to make. The soft dark where things meet comes from the package n8ao on top of that (N8AOPass: aoRadius 0.6, distanceFalloff 0.6, intensity 2.4, gammaCorrection false), then OutputPass and SMAAPass of three.js. scene.ts reads scene.json and says what may be in it. Take both into the app as they are, or as far as they fit. "does" on a blueprint is what that thing has to do in the app, and "on" of a thing is how it stands at first. The models and surfaces it uses are in m/, at <maker>/<name>/<file>: copy them into the app, and give take() the address they get there.', madeBy: beside.map((x) => (x.from === 'own' ? `${x.name}: the person’s own model` : `${x.name}: ${SOURCES[x.from].name}, free to use and change (CC0), ${SOURCES[x.from].web}`)) };
    for (const x of beside) {
      const to = join(folder, 'm', x.from, x.name);
      mkdirSync(to, { recursive: true });
      if (x.from === 'polyhaven') cpSync(x.at, to, { recursive: true }); else copyFileSync(join(x.at, `${x.name}.glb`), join(to, 'model.glb'));
    }
    const all: [string, string | Buffer][] = [['scene.json', scene], ['about.json', JSON.stringify(about, null, 2)], ['make.ts', makeSource.replace('../shared/scene', './scene').replace('../shared/found', './found')], ['found.ts', foundSource], ['scene.ts', sceneSource], ['day.png', day!.toPNG()], ['evening.png', evening!.toPNG()]];
    return all.map(([name, what]) => { writeFileSync(join(folder, name), what); return join(folder, name); });
  };
}
/** All pictures of a sprite in one, at their real size and see-through, as a game reads them. */
function sheetPng(text: string): Buffer {
  const { width, height, pixels } = sheetOf(readSprite(text));
  return nativeImage.createFromBitmap(Buffer.from(pixels), { width, height }).toPNG();
}
/** A sprite as files a game can use at once, and as the data it was drawn in. */
async function spriteFilesOf(d: Drawing, v: Version) {
  const [text, [look]] = await Promise.all([studio.html(d.id, v.id), photograph(d.id, v.id, 'sprite')]);
  return (session: string): string[] => {
    const folder = join(notes, session, `sprite-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const about = { name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea }, how: 'sheet.png holds every picture at its real size, a row for each movement, see-through where nothing is drawn. sheet.json says where each picture is, how long it stays and which ones make a movement, the way Aseprite writes it, so many engines read the two together. Put both in the game as they are; never draw them again, smooth them or save them as another kind of picture. Show them with hard pixels (nearest neighbour) and only in whole steps of size. sprite.json is the same sprite as Cairvio keeps it, and look.png a large picture of it: those two are only to look at.' };
    const all: [string, string | Buffer][] = [['sheet.png', sheetPng(text)], ['sheet.json', JSON.stringify(sheetOf(readSprite(text)).list, null, 2)], ['about.json', JSON.stringify(about, null, 2)], ['sprite.json', text], ['look.png', look!.toPNG()]];
    return all.map(([name, what]) => { writeFileSync(join(folder, name), what); return join(folder, name); });
  };
}
/** What the window made of a video or music, under the names it may have. */
type ReelFile = { name: string; bytes: Uint8Array };
/** A video or music as files: the ones that play, each track by itself, and the tracks as data. */
async function reelFilesOf(d: Drawing, v: Version, made: ReelFile[]) {
  const [reel, sheet] = await Promise.all([studio.html(d.id, v.id), d.shape === 'video' ? photographReel(d.id, v.id, { sheet: 9 }, { width: 1280, height: 744 }) : null]);
  return (session: string): string[] => {
    const folder = join(notes, session, `${d.shape}-${Date.now()}`);
    mkdirSync(folder, { recursive: true });
    const about = { name: d.name, asked: d.rounds.map((r) => r.asked), picked: { name: v.name, idea: v.idea }, how: 'The .mp4 or .webm is the video with its sound, sound.wav all sound together, and each track-….wav one track by itself, as loud as it is in the whole. tracks.json says what is on each track and when, in seconds.' };
    const all: [string, string | Buffer][] = [['tracks.json', reel], ['about.json', JSON.stringify(about, null, 2)], ...(sheet ? [['moments.png', sheet.toPNG()] as [string, Buffer]] : []), ...made.filter((m) => /^[\w-]{1,60}\.(mp4|webm|wav)$/.test(m.name)).map((m): [string, Buffer] => [m.name, Buffer.from(m.bytes)])];
    return all.map(([name, what]) => { writeFileSync(join(folder, name), what); return join(folder, name); });
  };
}
handle('studio-build', async (id: string, version: string, made?: ReelFile[]) => {
  await studio.enough(id, version);
  const d = studio.get(id);
  const files = await filesOf(id, version, Array.isArray(made) ? made : []);
  took(d, version);
  if (d.shape === 'video' || d.shape === 'music') {
    const words = `/work Put the ${d.shape} I made in the studio and picked in my project, where it belongs. Use the files as they are.`;
    return start(d.project, words, null, `Use: ${d.name}`, (session) => withDrawing(words, files(session)));
  }
  if (isPicture(d.shape)) {
    const busy = workNow(store.sessions, d.project), given = (to: string) => withDrawing(USE_PICTURE, files(to));
    if (!busy) return start(d.project, `/work ${USE_PICTURE}`, null, `Use: ${d.name}`, (to) => `/work ${given(to)}`);
    await shutting.get(busy.id); unshut(busy.id); await sessionOf(busy.id).load(); sessionOf(busy.id).say(given(busy.id), [], true);
    return busy.id;
  }
  // its name can come from a page, so it stands in the file and not in the person's words
  const words = d.shape === 'sprite' ? `/work Put the sprite I made in the studio and picked in my game, with its movements. It is the design to follow, ${NO_OTHERS}`
    : `/work Build the ${d.shape === 'scene' ? '3D scene I made' : d.shape === 'own' ? 'drawing I made' : 'screen I drew'} in the studio and picked. It is the design to follow, ${NO_OTHERS}`;
  return start(d.project, words, null, `Build: ${d.name}`, (session) => withDrawing(words, files(session)));
});
handle('studio-taste', async (id: string, version: string) => {
  const d = studio.get(id);
  const files = await filesOf(id, version);
  took(d, version);
  const words = '/work Make the look of the drawing I picked my style. Take its colours, letters, sizes and corners into my style sheet and docs/STYLE.md, with a taste line. Show me first which screens it changes.';
  return start(d.project, words, null, `My style: ${d.name}`, (session) => withDrawing(words, files(session)));
});
/** They go on with this version: it stands for the drawing from now on, and says what they like. */
const took = (d: Drawing, version: string) => { studio.pick(d.id, version); likes.picked(d, version); };
handleLikes(handle, likes);
handle('decided-change', (id: string, choice: string, to: string) => sessionOf(id).otherwise(String(choice), String(to)));
handle('brief-correct', (id: string, brief: unknown) => sessionOf(id).correct(brief));
handle('concepts-draw', (id: string) => {
  const s = sessionOf(id);
  if (!s.plan) throw Error('There is no plan to draw yet.');
  if (s.info.concepts?.by && !s.info.concepts.picked && tools.toolbox?.waits?.(s.info.concepts.drawing)) throw Error('Pick the drawing below first. Then this can be drawn.');
  s.info.concepts = { plan: s.plan, drawing: studio.make(s.info.project, 'screen', `The screen this plan changes most, as it will look once the plan is built.\n\n${s.info.title}\n\n${s.plan}`, undefined, { session: id, name: s.info.title }) };
  s.show();
});
handle('concepts-again', (id: string) => {
  const s = sessionOf(id), c = s.info.concepts;
  if (!c?.by || c.picked || s.view().stages.includes('commit')) throw Error('This work doesn’t wait for a drawing anymore.');
  const d = studio.get(c.drawing);
  if (d.state === 'drawing' || d.rounds.some((r) => r.versions.length)) throw Error('There is something to pick already, or soon.');
  studio.others(d.id, c.asked ?? d.name);
  s.show();
});
handle('concepts-pick', async (id: string, version: string, made?: ReelFile[]) => {
  const s = sessionOf(id);
  if (!s.info.concepts) return;
  await studio.enough(s.info.concepts.drawing, version);
  const { drawing } = s.info.concepts, { shape } = studio.get(drawing);
  s.drawn(version, (await filesOf(drawing, version, Array.isArray(made) ? made : []))(id), shape === 'video' || shape === 'music');
  if (s.info.concepts?.picked === version) took(studio.get(drawing), version);
});
handle('also', (id: string, tree: string) => {
  const s = sessionOf(id);
  const c = s.changesAt(tree);
  return c ? alsoIn(s.info.project, c) : [];
});
const tellIt = demo ? practiceTeller() : teller(query, cleanEnv());
/** Asked twice for one change, it is told once. */
const telling = new Map<string, Promise<Story>>();
handle('story', (id: string, tree: string, ask: boolean): Promise<Story | null> | Story | null => {
  const s = sessionOf(id);
  const c = s.changesAt(tree);
  if (!c) return null;
  const key = `${c.topic} ${c.code || c.tree}`;
  const known = s.info.stories?.[key] ?? telling.get(`${id} ${key}`);
  if (known || ask !== true) return known ?? null;
  const story = workOf(s.info.project, c, s.request).then(tellIt).then((t) => { s.told(key, t); return t; }).finally(() => telling.delete(`${id} ${key}`));
  telling.set(`${id} ${key}`, story);
  return story;
});
const otherWays = demo ? practiceWays() : ways(query, cleanEnv());
handle('ways', async (id: string, point: string) => {
  const s = sessionOf(id);
  return otherWays((s.topic && await folderOf(s.info.project, s.topic)) || s.info.project, s.plan, String(point));
});
handle('instead', (id: string, point: string, to: string) => sessionOf(id).instead(String(point), String(to)));
handle('promise-code', async (id: string, where: string) => {
  const s = sessionOf(id);
  // new files count too, and once the work is on main its folder can be gone
  return codeAt((s.topic && await folderOf(s.info.project, s.topic).catch(() => null)) || s.info.project, String(where), ['--cached', '--others', '--exclude-standard']);
});
handle('promise-missed', (id: string, promise: string) => sessionOf(id).missed(String(promise)));
handle('promise-mine', (id: string, promise: unknown) => sessionOf(id).looked(String(promise)));
const decisions = handleDecisions(handle, { sessions: () => store.sessions, known, notes, start: (project, words, title) => start(project, words, null, title), startAbout });
handle('starting', () => starts.list());
const examples = handleExamples(handle, { data: app.getPath('userData'), starts: () => starts?.list() ?? [], tell: (now) => win?.webContents.send('examples', now) });
handle('starting-begin', (words: string, board?: string, made?: unknown) => fromBoard(board, (given) => starts.begin(words, given, madeOf(made))));
handle('starting-board', (id: string, words: string) => { const key = starts.get(id).board?.key; if (key) fromBoard(key, (given) => { starts.board(id, words, given!); return id; }); });
handle('starting-choose', (id: string, choice: string, answer: string | null) => starts.choose(id, String(choice), answer));
handle('starting-again', (id: string, keys: unknown) => starts.again(id, Array.isArray(keys) ? keys.map(String) : null));
handle('starting-look-back', (id: string) => starts.lookBack(id));
handle('starting-scout', (id: string, goal: unknown, anew?: boolean) => { if (!isGoal(goal)) throw Error('Say first why you make it.'); starts.scout(id, goal, anew === true); });
handle('starting-scout-stop', (id: string) => starts.scoutStop(id));
handle('starting-players', (id: string) => starts.players.read(id));
handle('starting-players-stop', (id: string) => starts.players.stop(id));
handle('starting-lesson', (id: string, lesson: string, on: unknown) => starts.players.take(id, String(lesson), on === true));
handle('starting-twist', (id: string, n: unknown) => starts.twist(id, typeof n === 'number' ? n : null));
handle('starting-unweighed', (id: string) => starts.unweighed(id));
handle('starting-quick', (words: string, board?: string, made?: unknown) => fromBoard(board, (given) => starts.quick(words, newIn(), given, madeOf(made))));
const both = handleWays(handle, {
  other: (id, session, made) => starts.other(id, session, made), known, temp: app.getPath('temp'), here: () => freeHere(app.getPath('temp')), get: (at, tool, need) => getProgram(at, tool, need), picked: (project) => starts.list().find((s) => s.path === project)?.made?.with, isForGame, plugins: (project) => listPlugins(askQuick, project), win: () => win,
  start: async (id) => {
    const s = sessionOf(id), folder = await folderOfApp(s), way = s.info.beside ? wayOf(folder) : null;
    if (!way) return { why: 'This version has nothing to play yet.' };
    mayChange(s.info.project);
    await served.ending(id);
    napping.delete(id);
    return shop.revive(id, folder, way);
  },
  folder: (id) => folderOfApp(sessionOf(id)),
});
handle('starting-quick-on', (id: string) => starts.quickOn(id));
handle('starting-another', (id: string, asked: string, from?: string) => starts.another(id, asked, from));
handle('starting-build-on', (id: string, session: string) => starts.buildOn(id, session));
handle('starting-unlooked', (id: string) => starts.unlooked(id));
handle('starting-play-on', (id: string) => starts.playOn(id));
handle('starting-settle', (id: string, item: string, choice: unknown) => starts.settle(id, String(item), choice));
handle('starting-way', (id: string, way: QuickWay) => starts.way(id, way));
handle('starting-go-on', async (id: string) => {
  await starts.goOn(id);
  const s = starts.get(id);
  if (s.path && s.quick?.end) void fitting?.look(s.path, 'start', s.words);
});
handle('starting-answer', (id: string, q: About, answer: string | null) => starts.answer(id, q, answer));
/** Beside the project the person worked on last, unless they choose another folder. */
const newIn = () => store.newIn ?? (store.projects[0] ? dirname(store.projects[0].path) : app.getPath('documents'));
handle('starting-where', async (pick: boolean) => {
  const picked = pick && win && await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: 'Where do new projects go?', defaultPath: newIn() });
  if (picked && picked.filePaths[0]) store.newIn = picked.filePaths[0];
  return newIn();
});
handle('starting-make', async (id: string, name: string, place: CodePlace) => {
  const was = starts.get(id).path;
  await starts.make(id, name, newIn(), place);
  const s = starts.get(id);
  // the project is there either way
  if (s.path && !was) try { starts.copying(id, again.copies(s)); } catch { /* then its files come as they are */ }
  if (s.path && !was) void fitting?.look(s.path, 'start', [s.words, s.brief?.for, s.brief?.good].filter(Boolean).join('. '));
});
handlePlaces(handle, { ask: ownProgram, data: app.getPath('userData'), demo, known, mayChange, saved: () => advising.clear() });
handle('starting-say', (id: string, text: string) => starts.say(id, text));
handle('starting-looks', (id: string, why?: string) => starts.looks(id, String(why ?? '')));
handle('starting-brief', (id: string, brief: unknown) => starts.brief(id, brief));
handle('starting-pick', (id: string, version: string) => starts.pick(id, version));
handle('starting-agree', (id: string) => starts.agree(id));
handle('starting-build', async (id: string, card: number) => {
  const s = starts.get(id);
  const c = s.cards?.[card];
  if (!s.path || !isSettled(s) || !c) throw Error('This card isn’t there anymore.');
  if (c.session && store.sessions.some((x) => x.id === c.session)) return c.session;
  // a version that was kept has in it what it used of their other projects
  const bring = s.quick?.end?.way === 'repair' ? null : await again.bring(s);
  // it could be pressed twice while that was laid ready
  const twice = starts.get(id).cards?.[card]?.session;
  if (twice && store.sessions.some((x) => x.id === twice)) return twice;
  const { end, versions = [] } = s.quick ?? {}, example = versions.find((v) => v.session === end?.session);
  const words = end && example ? firstCardWords(c.title, end.way, example) : `/work Build “${c.title.replace(/[“”\s]+/g, ' ').trim()}”, one of the “First cards” in docs/PRODUCT.md of this new project. It has no number on the board. The screen I picked is docs/design/first-screen.html, ${NO_OTHERS} The project isn’t on GitHub yet, so show me the plan here.`;
  const session = start(s.path, words, null, c.title, bring ? (of) => withShelf(words, bring(of)) : undefined);
  starts.started(id, card, session);
  return session;
});
handle('starting-drop', (id: string) => { starts.drop(id); examples.tidy(); });
handle('settings', (project: string) => readSettings(known(project)));
handle('settings-save', async (project: string, rules: Rules, stamp: string) => {
  await saveRules(mayChange(project), rules, stamp);
  return readSettings(project);
});
handle('learned', async (project: string): Promise<Learned> => {
  const [found, names] = await Promise.all([learnedOf(known(project)), namesIn(project)]);
  const title = (id: string) => (id === ASIDE ? 'Newer versions of your packages' : id === 'map' ? 'The map of your app' : /^proposal \d+$/.test(id) ? `Proposal ${id.slice(9)} for the map` : nameOf(id.replace(/^card in /, ''), names));
  return { ...found, later: oneLine(store.asides(project)).map((a) => ({ ...a, name: title(a.id) })).sort((a, b) => b.at - a.at).slice(0, 8) };
});
handle('look-now', (project: string, id: string) => { for (const part of id === ASIDE ? store.asides(known(project)).map((a) => a.id).filter((a) => a.startsWith(ASIDE)) : [String(id)]) store.lookNow(known(project), part); });
handle('looks', (project: string) => looksOf(known(project)));
handle('settings-before', (project: string, phase: Phase) => (demo ? practiceAnswers.before(phase) : before(known(project), program, phase === 'production' ? phase : 'pilot')));
const rolesFile = join(home, 'config.json');
const canPick = () => { const { here } = agents(); return pickable(rolesFile, here, modelsOf); };
handle('settings-pickable', async () => { await learnCodex(); return canPick(); });
const isLocal = (m: { agent: Agent; id: string }) => (demo ? practiceLocal.of(m.agent) : locals.of(m.agent)).some((l) => l.value === m.id);
const target = ({ agent, id }: { agent: Agent; id: string }) => ({ agent, id, local: isLocal({ agent, id }) });
/** What new work uses now. */
const sessionModel = () => {
  const { pick, wants, models: all } = agents();
  const own = all[pick]?.find((m) => m.value === (wants[pick] ?? 'default'));
  const id = (own?.full ?? (own && own.value !== 'default' ? own.value : canPick().find((m) => m.agent === pick)?.id ?? '')).replace(/\[[^\]]*\]$/, '');
  return id ? target({ agent: pick, id }) : null;
};
const PAID = ['claude', 'codex', 'antigravity'] as const;
const plansIn = (said: unknown): Plans => Object.fromEntries([...PAID, 'local' as const].flatMap((s) => { const v = (said as Plans | null)?.[s]; return v === 'normal' || v === 'large' ? [[s, v]] : []; }));
async function presets(project: string, said?: Plans, phase?: Phase): Promise<ReadyLists> {
  known(project);
  await learnCodex();
  const { here } = agents(), can = canPick(), own = can.some(isLocal);
  const has = [...PAID.filter((s) => here.includes(s)), ...(own ? ['local' as const] : [])];
  // until the person says it, what is on the computer is the best guess
  const plans = said ? plansIn(said) : store.plans ?? Object.fromEntries(has.map((s) => [s, 'normal' as const]));
  const list = presetsFor(plans, can, isLocal);
  // no advice that leaves out what the person pays for, only because its models aren't known yet
  const unknown = PAID.filter((s) => plans[s] && here.includes(s) && !can.some((m) => m.agent === s && !isLocal(m)));
  const [who_, rules, files] = await Promise.all([demo ? practiceAnswers.who : who(project, program), readSettings(project).catch(() => null), git(project, ['ls-files']).then((o) => o.split('\n').length, () => 0)]);
  const now = listInUse(list, who_);
  return { plans, asked: Boolean(store.plans), chosen: demo || hasOwnList(rolesFile), here: has, list: [...list, ...(demo ? [] : ownSetups(rolesFile))], unknown, advised: unknown.length ? null : advise(list, plans, phase ?? rules?.rules.phase ?? 'prototype', files), ...(now ? { now } : {}) };
}
handle('settings-presets', presets);
/** Work that is open goes on with the new list from its next helper on. */
const relist = () => { for (const s of open.values()) void s.relist(); };
handle('settings-preset', async (project: string, id: string, said?: Plans) => {
  const { list, plans } = await presets(project, said);
  const one = list.find((p) => p.id === id);
  if (!one) throw Error('This list doesn’t fit what you have anymore. Pick another one.');
  if (demo) practiceAnswers.who = one.steps.map((s) => ({ step: s.step, model: modelName(s.id), id: s.id, agent: s.agent }));
  // what the person made or changed is their own work, so it stays to go back to
  else { keepList(rolesFile, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }));
    if (one.own) useSetup(rolesFile, one.id); else { giveSteps(rolesFile, Object.fromEntries(one.steps.map((s) => [s.step, target(s)])), null, true); markReady(rolesFile); } }
  if (said) store.plans = plans;
  reviewers.forget();
  relist();
  return demo ? practiceAnswers.who : who(project, program);
});
handle('settings-give', (project: string, step: Job, to: { agent: Agent; id: string; effort?: string | null } | null) => {
  known(project);
  if (!STEPS.some(([s]) => s === step)) throw Error('Cairvio doesn’t know this step.');
  const picked = to && canPick().find((m) => m.agent === to.agent && m.id === to.id);
  if (to && !picked) throw Error('Cairvio doesn’t know this model.');
  const effort = to?.effort === null ? 'providerDefault' : isEffort(to?.effort) ? to.effort : undefined;
  if (demo) {
    const rest = practiceAnswers.who.filter((w) => w.step !== step);
    return practiceAnswers.who = picked ? [...rest, { step, model: modelName(picked.id), id: picked.id, agent: picked.agent, ...(effort && effort !== 'providerDefault' ? { effort } : {}) }] : rest;
  }
  giveSteps(rolesFile, { [step]: picked ? { ...target(picked), ...(effort ? { effort } : {}) } : null }, sessionModel());
  reviewers.forget();
  relist();
  return who(project, program);
});
handle('settings-who', (project: string) => (demo ? practiceAnswers.who : who(known(project), program)));
handle('askings', askings);
handle('ask', (project: string, id: string) => (demo ? drawn(id, practiceAnswers.raw[id] ?? 'The practice project has no answer to this.') : ask(known(project), program, id)));
handle('extras', (project: string) => (demo ? practiceAnswers.extras : extras(known(project), program)));
handle('extra-look', (project: string, id: string, on: boolean) => (demo ? { files: ['cairvio.json', 'package.json'] } : lookAtExtra(ownCairvio, known(project), String(id), on === true)));
handle('extra-switch', async (project: string, id: string, on: boolean) => {
  if (demo) return practiceAnswers.extras = practiceAnswers.extras.map((x) => (x.id === id ? { ...x, on: on === true } : x));
  const x = (await extras(mayChange(project), program)).find((e) => e.id === id);
  if (!x) throw Error('Cairvio doesn’t know this extra.');
  await switchExtra(ownCairvio, project, x.id, x.name, on === true);
  return extras(project, program);
});
handle('sessions', () => store.sessions);
handleGlance(handle, { sessions: () => store.sessions, open: (id) => open.get(id), toolsFor, talks: join(app.getPath('userData'), 'talks') });
handle('open', async (id: string) => { shownNow = id; await shutting.get(id); const s = sessionOf(id); unshut(id); delete s.info.unread; await s.load(); return s.view(); });
handle('left', (id: string) => { if (shownNow === id) shownNow = null; });
handle('unshut', async (id: string) => { await shutting.get(id); unshut(id); });
handle('shut', (id: string, sure?: boolean) => {
  const info = store.sessions.find((s) => s.id === id);
  if (info && sure !== true && asksFirst(info, Boolean(open.get(id)?.busy || open.get(id)?.unsure))) return false;
  void shutNow(id, true).catch(() => undefined);
  return true;
});
/** The sessions that are being closed. Opening one waits for that, so two programs never write in one talk. */
const shutting = new Map<string, Promise<void>>();
/** The folder each closed one worked in: its talk, that says so, is only read back when it opens. */
const topics = new Map<string, string>();
/** Out of the list. Its agent and its app stop; its talk, its folder and its work stay as they are. */
function shutNow(id: string, pressed = false) {
  const now = shutting.get(id) ?? shutIt(id, pressed).finally(() => shutting.delete(id));
  shutting.set(id, now);
  return now;
}
async function shutIt(id: string, pressed: boolean) {
  const s = open.get(id), info = store.sessions.find((x) => x.id === id);
  if (!info) return;
  info.closed = Date.now();
  // it leaves the list right away; its agent can need a moment
  sendNews();
  if (s?.topic) topics.set(id, s.topic);
  // practice keeps its talks only here
  if (demo) { if (s?.busy) await s.stop(); s?.close(); if (info.state === 'working') info.state = 'quiet'; }
  else if (s || info.wakeAt || info.alarm || info.state === 'working') {
    const gone = sessionOf(id).letGo();
    // how it stands now is kept, also when Cairvio closes before the agent is gone
    store.save();
    await gone;
    open.delete(id);
    sessionOf(id);
  }
  info.closed = Date.now();
  delete info.unread;
  if (info.beside && shop.has(id)) shop.rest(id);
  dropCopy(id);
  if (testing?.hidden && testing.id === id) { testing.stop.abort('This session was closed.'); await testing.ended; }
  seen.letGo(id);
  using.letGo(id);
  programs.letGo(id);
  notices.get(id)?.close();
  notices.delete(id);
  // One that left by itself can still be open in the person's own browser, so that app waits for its hours. After a press its page closes a moment later, but its line to the app can stay for some seconds, and on Windows in the list for two minutes, where it counts as someone using the app
  if (pressed && !demo) for (const after of [2000, 10_000, 180_000]) setTimeout(() => void served.end(id, (other) => !store.sessions.find((x) => x.id === other)?.closed).catch(() => undefined), after).unref();
  sendNews();
}
function unshut(id: string) {
  const info = store.sessions.find((s) => s.id === id);
  if (!info?.closed) return;
  delete info.closed;
  sendNews();
  // an engine it waits for can be ready by now
  legsSoon();
}
/** The last thing a press started. A double click on a button that stays there asks for the same work twice. */
let justBegun = { what: '', at: 0, id: '' };
handle('begin', (what: Begin, scans: string[]) => {
  const same = JSON.stringify([what, scans]);
  if (same === justBegun.what && Date.now() - justBegun.at < 1500 && store.sessions.some((s) => s.id === justBegun.id && !s.closed)) return justBegun.id;
  const id = begin(what, scans);
  justBegun = { what: same, at: Date.now(), id };
  return id;
});
/** What a Cairvio that was cut off left running. */
const leftover = new Leftover(join(app.getPath('userData'), 'running.json'));
const shop = new Workshop(cleanEnv, undefined, (url) => phone.ended(url), leftover);
/** The Cairvio from before the last one that was made here. */
const EARLIER = join(app.getPath('userData'), 'earlier');
const beside = handleBeside(handle, {
  shop, notes, known, mayChange, env: cleanEnv, sessions: () => store.sessions, info: (id) => sessionOf(id).info,
  add: (project, title, id, at) => { add(project, title, null, id, at); sendNews(); },
  folder: (project) => (!demo && projectAt(project).cairvio ? (topic) => askCairvio(project, ['session', topic], 120) : null),
  others: ({ first, id }) => (first ? starts.get(first.start).quick?.versions.flatMap((v) => (v.session === id ? [] : [v.folder])) ?? [] : []),
  live: (id) => (wanted === id ? live : null), waking: (id) => waking.get(id), sure: () => surely,
  address: (id) => { const s = sessionOf(id); return seen.address(s.info, s.topic, s.liveUrl); },
  said: (id) => seen.said(id),
  source: async () => {
    const here = [...store.projects.map((p) => p.path), ...(app.isPackaged ? [] : [dirname(app.getAppPath())])].find((f) => isCairvio(f) && hasHistory(f));
    const picked = here ?? (win && (await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Where is Cairvio’s own code?' })).filePaths[0]);
    if (!picked) return null;
    if (!isCairvio(picked)) throw Error('This folder doesn’t hold Cairvio’s code, or an older one that can’t be changed live yet.');
      if (!hasHistory(picked)) throw Error('This copy of Cairvio came out of a zip, without its history, so it can’t be changed live. Choose the folder you got with git.');
    if (!store.projects.some((p) => p.path === picked)) await thrownAway.open(picked, true);
    return picked;
  },
  self: async () => (win ? soon(win.webContents.capturePage()) : null),
  forWindow: (p) => forWindow(p)!,
  install: async (file) => {
    // the way back, when the new one doesn't start
    if (app.isPackaged) {
      await rm(EARLIER, { recursive: true, force: true });
      // the archive with the program's own code goes along as one file, not as the folder it looks like
      process.noAsar = true;
      try { await cp(dirname(process.execPath), EARLIER, { recursive: true }); } finally { process.noAsar = false; }
      if (process.platform === 'win32') shell.writeShortcutLink(join(app.getPath('desktop'), 'Cairvio (earlier).lnk'), { target: join(EARLIER, basename(process.execPath)), description: 'The Cairvio from before the last one you made' });
    }
    const why = await shell.openPath(file);
    if (why) throw Error(why);
    setTimeout(() => win?.close(), 800);
  },
});
const using = handleUsing(handle, {
  info: (id) => sessionOf(id).info, live: (id) => (wanted === id ? live : null), sure: () => surely, address: beside.address, said: (id) => seen.said(id),
  folder: (id) => folderOfApp(sessionOf(id)), isGame, looked: (id, way) => { const s = sessionOf(id); seen.looked(s.info, s.topic, way); },
  busy: () => game.playing() || (testing !== null && !testing.hidden), keep: join(app.getPath('userData'), 'used'), door: join(app.getPath('userData'), 'door'),
});
tools.extra = using.extra;
const seen = handleSeen({
  shop, demo, keep: join(app.getPath('userData'), 'seen'), notes, live: (id) => (wanted === id ? live : null), handed: (id) => open.get(id)?.liveUrl, settled: beside.settled, waking: (id) => waking.get(id),
  isGame, mayChange,
});
// looking at its pictures doesn't open a session
handle('seen', (id: string, look: string) => (store.sessions.some((s) => s.id === id) ? seen.pictures(id, String(look)) : []));
const askPlugin = askPlugins(program);
// a session never waits long for them
tools.plugins = codexTools.plugins = (folder) => pluginsFor(askPlugins(program, 8000), folder);
const askQuick = askPlugins(program, 8000);
tools.toolbox = {
  ready: async (project) => { const [plugins, free] = await Promise.all([listPlugins(askQuick, project), listFree(askQuick, project)]); return { plugins, free, have: demo ? practiceHave.list : worth!.have(project) }; },
  terms: async (id, project) => {
    const [licence, open] = await Promise.all([demo ? '' : worth!.terms(id).then((name) => name ?? (name === null ? null : ''), () => undefined), demo ? false : everyoneReads(project)]);
    return { ...(licence === undefined ? {} : { licence }), ...(open ? { open: true } : {}) };
  },
  lend: (id, session) => (demo ? practiceHave.lend(join(notes, session)) : worth!.lend(id, session)),
  waits: (drawing) => { try { const d = studio.get(drawing); return d.state === 'drawing' || d.rounds.some((r) => r.versions.length > 0); } catch { return false; } },
  draw: (project, session, kind, words) => studio.make(known(project), kind, words, undefined, { session, name: shortName(words.split(/[\n.:]/)[0]!, 70) || 'Drawing' }),
  lay: (project, name) => addFree(askPlugin, mayChange(project), name),
  away: async (project, name) => { const p = (await listPlugins(askPlugin, project)).find((x) => x.name === name); if (p?.state === 'off' && !p.everywhere && !p.elsewhere) await removePlugin(askPlugin, mayChange(project), name); },
  on: async (project, name, print, session) => {
    await switchPlugin(askPlugin, mayChange(project), name, print, 'here');
    // the talk it was asked in gets it at once, the others with their next words
    for (const s of open.values()) if (s.info.project === project && s.info.id !== session) s.renew();
  },
  refused: (project) => wantedShelf.unwanted(project),
  refuse: (project, name) => wantedShelf.without(project, name),
};
habits = handleHabits(handle, { shelf: new HabitsShelf(join(app.getPath('userData'), 'habits.json')), notice: demo ? practiceNoticer : noticer(query, cleanEnv()), tight: () => room.tight, tell: () => win?.webContents.send('habits'),
  renew: (project) => { for (const s of open.values()) if (!project || s.info.project === project) s.renew(); } });
becomes = handleBecomes(handle, { file: join(app.getPath('userData'), 'becomes.json'), notes, awake: async (id) => { await shutting.get(id); unshut(id); return sessionOf(id); }, infoOf: (id) => store.sessions.find((s) => s.id === id),
  ours: (project) => projectAt(project).cairvio, tell: (id) => win?.webContents.send('becomes', id) });
fitting = handleFitting(handle, {
  shelf: new FittingShelf(join(app.getPath('userData'), 'fitting.json')), judge: demo ? practiceJudge : judge(query, cleanEnv()), known, mayChange,
  plugins: (project) => listPlugins(askPlugin, project), free: (project) => listFree(askPlugin, project),
  lay: (project, name) => { keepCopy(name); return addFree(askPlugin, project, name); },
  on: async (project, name, print) => { await switchPlugin(askPlugin, project, name, print, 'here'); await renewed(project, true); },
  about: async (project) => {
    const words = starts.list().find((s) => s.path === project)?.words ?? '';
    const [files, game] = await Promise.all([git(project, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).then((l) => l.split('\0'), () => []), isForGame(project).catch(() => false)]);
    return { about: [basename(project), words].filter(Boolean).join(': '), files, game: game || soundsLikeGame(words) };
  },
  tight: () => room.tight, quiet: (project) => wantedShelf.resting(project), tell: (project) => win?.webContents.send('fits', project),
});
handle('plugins', (project: string) => listPlugins(askPlugin, known(project)));
/** What is on now also counts in talks that are open already. */
const renewed = (project: string, only = false) => { for (const s of open.values()) if (!only || s.info.project === project) s.renew(); win?.webContents.send('pages'); return listPlugins(askPlugin, project); };
handle('plugin-add', async (project: string) => {
  const picked = win && await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose the folder of the plugin' });
  if (!picked || !picked.filePaths[0]) return null;
  await addPlugin(askPlugin, mayChange(project), picked.filePaths[0]);
  return listPlugins(askPlugin, project);
});
/** Only Windows has the installer that gets them. */
const freeHere = async (project: string) => (await listFree(askPlugin, project)).map((t): FreeTool => (process.platform === 'win32' ? t : { ...t, needs: t.needs.map(({ winget: _, ...n }) => n) }));
const getProgram = (at: string, tool: string, need: string) => getNeed(tool, need, {
  list: () => freeHere(at),
  parts: () => new Promise<void>((done) => { runNode([godotScript('windows.mjs'), 'parts', 'web'], { cwd: app.getPath('temp'), timeout: 10 * 60_000, maxBuffer: 1 << 20 }, () => done()); }),
});
handle('plugin-get', (project: string, tool: string, need: string) => getProgram(known(project), String(tool), String(need)));
handle('plugin-engine', async (session: string) => {
  const s = sessionOf(session), { project } = s.info;
  if (demo || !godotIn(await folderOfApp(s))) return null;
  const need = (await freeHere(project)).find((t) => t.name === 'godot')?.needs.find((n) => n.name === 'Godot');
  return need?.winget && !need.here ? { project, tool: 'godot', need: need.name, web: need.web } : null;
});
handle('plugins-free', async (project: string) => ({ tools: await freeHere(known(project)), game: await isForGame(project).catch(() => false) }));
handle('plugin-free', async (project: string, name: string) => { keepCopy(name); await addFree(askPlugin, mayChange(project), name); return listPlugins(askPlugin, project); });
handle('plugin-on', async (project: string, name: string, print: string, where: PluginWhere) => { await switchPlugin(askPlugin, mayChange(project), name, String(print), where); fitting?.gone(project, name); return renewed(project, where === 'here'); });
handle('plugin-off', async (project: string, name: string) => { await stopPlugin(askPlugin, mayChange(project), name); return renewed(project); });
handle('plugin-remove', async (project: string, name: string) => { await removePlugin(askPlugin, mayChange(project), name); return renewed(project); });
handle('spikes', (project: string) => spikesOf(known(project), store.sessions.filter((s) => s.project === project)));
handle('spike-begin', (project: string, question: string, card?: Card) => beginSpike(project, String(question), card?.number, card?.title));
/** The session of a spike that is written down. */
async function learnedIn(id: string) {
  const s = sessionOf(id);
  await s.load();
  const { spike } = s.info;
  if (!spike?.note || !isSpike(s.topic) || (spike.topic ?? s.topic) !== s.topic) throw Error('It isn’t written down yet what this taught.');
  return { s, spike, topic: s.topic };
}
handle('spike-build', async (id: string) => {
  const { s, spike, topic } = await learnedIn(id);
  if (spike.into && store.sessions.some((x) => x.id === spike.into)) return spike.into;
  const words = buildIt(topic, spike.card);
  const session = start(s.info.project, words, null, `Build: ${spike.question.slice(0, 73)}`, (at) => { if (spike.card) sessionOf(at).info.card = spike.card; return words; });
  s.builds(session);
  return session;
});
handle('spike-drop', async (id: string) => {
  const { s, spike, topic } = await learnedIn(id);
  if (s.info.state === 'working') return 'It is still working. Wait until it stops.';
  // the page of the try-out is served from the folder that goes
  if (wanted === id) { wanted = null; game.closed(); live?.close(); await phone.close(); }
  const why = await (demo ? practiceDrop : (project: string, x: string) => dropSpike(program, project, x, spike.place))(mayChange(s.info.project), topic);
  if (why === null) s.cleared();
  return why;
});
/** What the person says or presses, with what goes along while an app is open beside the talk. */
async function say(id: string, text: string, found: PointedAt[], typed = false) {
  await shutting.get(id);
  unshut(id);
  const s = sessionOf(id);
  const files = [...(s.info.beside ? await beside.filesFor(id).catch(() => []) : []), ...atop.filesFor(id), ...decisions.filesFor(id, text)];
  if (s.info.title === UNNAMED && text.trim()) s.info.title = shortName(text.trim().split('\n')[0]!, 80);
  // a command is theirs too; a draft that Cairvio wrote is not, and neither is what they said before it still the last
  s.info.said = typed ? inShort(text, YOU) : '';
  const first = projectAt(s.info.project).cairvio ? saidFirst(s.info.project, text) : null;
  if (first) {
    s.say(orderOf(first.kind, first.words), found, true, files);
    if (!s.info.stages.includes('commit')) becomes?.chose(id, first.kind);
    return;
  }
  s.say(text, found, false, files, typed);
}
/** What is said to a version while it is being saved would be lost: it ends when that is done. */
function notSaving(id: string) { const { first } = sessionOf(id).info; if (first && !first.over && starts.saving(first.start)) throw Error('Your yes is being carried out. When it is done, you say it in the project.'); }
handle('say', async (id: string, text: string, ids: string[], typed: boolean) => {
  sessionOf(id); // one that is gone takes no scans with it
  notSaving(id);
  await say(id, text, along(id, ids), typed === true);
});
handle('answer', (id: string, q: string, keys: string[]) => {
  notSaving(id);
  const s = sessionOf(id), asked = s.view().question;
  if (asked?.id === q && asked.kind === 'tool' && asked.ask.what === 'use' && asked.ask.plugin && keys.includes('no')) fitting?.refused(s.info.project, asked.ask.plugin);
  return s.answer(q, keys);
});
handle('stop', (id: string) => sessionOf(id).stop());
handle('asks', (on: boolean) => { store.asks = on === true; for (const s of open.values()) s.asksChanged(); return agents(); });
handle('always', (id: string) => ((sessionOf(id).info.agent ?? 'claude') === 'claude' ? alwaysAllowed(sessionOf(id).info.project) : []));
handle('always-off', (id: string, rule: string) => askAgain(sessionOf(id).info.project, String(rule)));
handle('leg', async (id: string, repo: string, words: string) => {
  const app = sessionOf(id).info;
  const one = (await family(app.project)).find((l) => l.repo === repo && !l.root);
  if (!one?.path) throw Error('This repo isn’t on this computer.');
  if (!store.projects.some((p) => p.path === one.path)) await thrownAway.open(one.path, true);
  if (!String(words).trim()) throw Error('Say first what should change there.');
  // a project that takes a branch or a commit gets no versions, so it waits for main
  const at = one.latest ?? one.at;
  const before = newer(at, '0.0.0') ? at : undefined;
  const session = start(one.path, forApp(String(words), basename(app.project), Boolean(before)), null, shortName(String(words).trim().split('\n')[0]!, 80));
  sessionOf(session).info.waiting = id;
  app.legs = [...(app.legs ?? []), { session, repo, name: one.name, ...(before ? { before } : {}), state: 'busy' }];
  sessionOf(id).show();
  return session;
});
handle('leg-go', (id: string, session: string) => sessionOf(id).legGo(String(session)));
handle('second', (id: string) => sessionOf(id).secondLook());
const picks = (all: unknown) => (Array.isArray(all) ? all.map(Number).filter(Number.isInteger) : []);
handle('fix-later', (id: string, picked: number[]) => {
  const s = sessionOf(id), chosen = s.laterAt(picks(picked));
  if (!s.over) { s.fixLater(picks(picked)); return null; }
  if (!chosen.length) return null;
  const to = start(s.info.project, FIX_SMALL, null, `Repair ${chosen.length === 1 ? 'a small thing' : `${chosen.length} small things`}`, (mine) => {
    const folder = join(notes, mine), file = join(folder, `remarks-${Date.now()}.json`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, JSON.stringify(chosen, null, 2));
    return withRemarks(FIX_SMALL, file);
  });
  s.dropLater(picks(picked));
  return to;
});
handle('drop-later', (id: string, picked: number[]) => sessionOf(id).dropLater(picks(picked)));
handle('fix', (id: string, remarks: number[]) => sessionOf(id).fix(remarks));
handle('picture', (id: string, picture: string) => sessionOf(id).picture(picture));
handle('patch', (id: string, tree: string, path: string) => {
  const s = sessionOf(id);
  const c = s.changesAt(tree);
  return c ? readPatch(s.info.project, c, path) : '';
});
handle('terminal', (id: string) => openTerminal(id));

/** The session whose app the window shows, or is about to. */
let wanted: string | null = null;
/** How often a page was asked for: only the last one opens. */
let asks = 0;

/** Whether the app that is open is the session's own for sure. */
let surely = true;
/** Copies that "Open the app" started, and when each goes after its page was closed. */
const copies = new Map<string, ReturnType<typeof setTimeout> | null>();
const dropCopy = (id: string) => { clearTimeout(copies.get(id) ?? undefined); if (copies.delete(id)) shop.stop(id); };
/** Those nobody looks at go after a while: until then they open again right away, with what the person did in them. */
const leaveCopies = () => { for (const [id, timer] of copies) if (!timer && id !== wanted) { const gone = setTimeout(() => dropCopy(id), 90_000); gone.unref(); copies.set(id, gone); } };
/** The session that is on the screen, or was last. */
let shownNow: string | null = null;
const unwatched = new Unwatched();
const waking = new Map<string, Promise<unknown>>();
const leaves = new Unwatched(LEAVES);
const pulls = handlePulls(handle, { demo, sessions: () => store.sessions, session: (id) => sessionOf(id), here: () => Boolean(win?.isFocused()), seen: (id) => id === shownNow && Boolean(win?.isFocused()) });
/** Finished sessions leave the list by themselves. */
async function letLeave() {
  const needed = (id: string) => { const s = open.get(id); return id === shownNow || id === wanted || onScreen(id) || beside.makes(id) || Boolean(s?.busy || s?.unsure || s?.serving.length); };
  const runs = store.sessions.filter((s) => !s.closed && finished(s)).map(({ id }) => ({ id, needed: needed(id) }));
  // one that can't be read stays, and keeps no other one here
  for (const id of leaves.look(runs, Date.now())) await leaveNow(id, needed).catch(() => undefined);
}
async function leaveNow(id: string, needed: (id: string) => boolean) {
  const s = sessionOf(id), { info } = s;
  // its talk says what it did, also from before this was kept
  await s.load();
  if (s.unknown && !demo) return;
  s.placesNow();
  // the code of a try-out that ended is thrown away
  const thrown = (branch: string) => isSpike(branch) && Boolean(info.spike?.end);
  const topics = [...new Set([...s.topics, ...(info.changes ?? []).map((c) => c.topic)])].filter((t) => !thrown(t));
  const own = await workFolders(info.project, topics), copy = info.beside?.folder;
  if (!own) return;
  for (const folder of mustBeClean(info, [...own, ...(copy ? [copy] : [])], topics.length > 0)) {
    // a folder that is gone was finished
    if (!existsSync(folder) || thrown((await git(folder, ['branch', '--show-current']).catch(() => '')).trim())) continue;
    if (!await allCommitted(folder)) return;
  }
  if (finished(info) && !info.closed && !needed(id)) await shutNow(id);
}
/** The page can also show the app of a talk for the Studio, or for the whole project. */
const onScreen = (id: string) => { const at = live?.at, app = shop.url(id); return Boolean(at && app && new URL(at).port === new URL(app).port); };
/** What still runs for a session that nothing happens in goes to sleep. Practice has no real agents, and theirs remember nothing. */
function letRest() {
  const now = Date.now();
  if (!demo) void restServed().catch(() => undefined);
  if (!demo) for (const id of toRest([...open.values()].flatMap((s) => (s.info.id !== shownNow && !s.serving.length && s.idleSince !== null ? [{ id: s.info.id, since: s.idleSince }] : [])), now)) open.get(id)!.sleep();
  const runs = store.sessions.filter((s) => s.beside && shop.has(s.id)).map(({ id }) => ({ id, needed: id === wanted || onScreen(id) || both.shows(id) || beside.makes(id) || Boolean(open.get(id)?.busy) }));
  for (const id of unwatched.look(runs, now)) shop.rest(id);
}
/** The sessions whose own app was put to sleep: opening it starts it again. */
const napping = new Set<string>();
const shownAt = (port: number) => { const at = live?.at; return Boolean(at && Number(new URL(at).port) === port); };
const served = new Served({
  works: () => store.sessions.flatMap((s) => { const topic = open.get(s.id)?.topic ?? topics.get(s.id) ?? s.changes?.at(-1)?.topic; return s.beside || !topic ? [] : [{ id: s.id, project: s.project, topic }]; }),
  needed: (id, port) => id === wanted || shownAt(port) || Boolean(open.get(id)?.busy),
  connected, listens: portListens, gone: (id) => napping.add(id),
  rest: (project, topic) => { mayChange(project); return askCairvio(project, ['session', '--rest', topic], 60); },
});
const ownApps = new Unwatched(HANDED);
/** The localhost apps of work that nobody looks at: those Cairvio started for the agent, and those that Claude keeps running itself. */
async function restServed() {
  await served.look(Date.now);
  const all = new Map<string, { s: Session; at: string; folder: string; port: number; topic: boolean }>(), runs: { id: string; needed: boolean }[] = [];
  for (const s of open.values()) {
    const id = s.info.id, at = s.liveUrl ?? s.appUrl, { serving } = s;
    // without an address nobody can say whether it is in use
    if (s.info.beside || !serving.length || !at) continue;
    const port = Number(new URL(at).port), folder = await folderOfApp(s);
    // only what comes back as it was: the same app, from the same folder, in the same place
    if (wayOf(folder)?.command !== 'npm run dev' || serving.some((to) => to !== undefined && samePlace(resolve(s.info.project, to)) !== samePlace(resolve(folder))) || (s.topic && portIn(folder) !== port)) continue;
    runs.push({ id, needed: s.idleSince === null || id === wanted || shownAt(port) || await inUse(port, connected) });
    all.set(id, { s, at, folder, port, topic: Boolean(s.topic) });
  }
  for (const id of ownApps.look(runs, Date.now())) {
    const { s, at, folder, port, topic } = all.get(id)!;
    // asked only now: on Windows it takes a while
    if (await whose(at, folder) !== 'mine' || await inUse(port, connected)) continue;
    if (id === wanted || shownAt(port) || s.idleSince === null) continue;
    s.sleep();
    if (!topic) shop.placed(id, port);
    napping.add(id);
  }
}
/** The agent goes on in a talk whose app sleeps, and looks at that app while it works. */
function wakeApp({ id, beside: at }: SessionInfo) {
  if (!at || !unwatched.wakes(id)) return;
  const way = wayOf(at.folder);
  if (way) { const on = shop.start(id, at.folder, way).catch(() => undefined).finally(() => waking.delete(id)); waking.set(id, on); }
}
const closing = new Set<string>();
/** A folder that something runs in can't go away on Windows, so what Cairvio started there stops when the work is being finished. */
function finishing(s: Session) {
  const { id, stages } = s.info;
  void untilGone(id);
  if (s.info.beside && isOver(s.info.beside.folder)) letGoFolder(id, s.info.beside.folder);
  if (!stages.includes('commit')) { closing.delete(id); return; }
  if (closing.has(id)) return;
  closing.add(id);
  dropCopy(id);
  seen.letGo(id);
  using.letGo(id);
  programs.letGo(id);
}
const emptying = new Set<string>();
/** The work of a talk beside the app is finished: its app stops at once, and the agent lets go of the folder once it is done. */
function letGoFolder(id: string, folder: string) {
  shop.stopIn(id, folder);
  if (!existsSync(folder) || emptying.has(id)) return;
  emptying.add(id);
  void letGoOf(folder, () => open.get(id)).finally(() => emptying.delete(id));
}
const endApps = () => shop.quit(() => { for (const s of open.values()) s.close(); });
let watching = '';
/** Words that aren't sent yet stand in a panel beside the app. */
const writesBeside = () => win?.webContents.executeJavaScript("[...document.querySelectorAll('section.live textarea, section.live input:not([type]), section.live input[type=text]')].some((e) => e.value !== '')").then(Boolean, () => false) ?? Promise.resolve(false);
/** The folder the app on the screen runs in. */
let openedIn = '';
/**
 * A page without its app does nothing anymore. When the app was closed on purpose, by the agent or because the work is finished, the talk
 * gets the whole screen back. When it stopped by itself, its place stays and says so.
 */
async function untilGone(id: string) {
  const url = wanted === id ? live?.opened : null;
  if (!url || watching === `${id} ${url}`) return;
  const mine = watching = `${id} ${url}`;
  const still = () => watching === mine && wanted === id && live?.opened === url;
  const closer = new Closer();
  /** Since when nothing listens there. */
  let since = 0;
  while (still()) {
    await new Promise((r) => { setTimeout(r, since ? 500 : 1000).unref(); });
    // on Windows it takes two seconds to hear that nothing is there
    if (!still()) break;
    const over = openedIn !== sessionOf(id).info.project && isOver(openedIn);
    if (over && sessionOf(id).info.beside) letGoFolder(id, openedIn);
    const asked = Date.now(), on = await listens(url);
    if (!still()) break;
    const s = sessionOf(id), by = closedBy(s.view().items);
    if (on) { closer.up(by, Date.now(), since > 0); since = 0; continue; }
    since ||= asked;
    const how = closer.gone(by, s.info.state === 'working');
    // finishing work ends the app of its own folder, never the one of the project
    const meant = (how === 'stopped' && s.info.state !== 'working') || (openedIn !== s.info.project && (how === 'ended' || over));
    if (comesBack({ down: Date.now() - since, meant, watched: shop.url(id) !== null, committed: s.info.stages.includes('commit'), working: s.busy, starting: Boolean(s.info.beside) && (waking.has(id) || shop.comes(id)) })) continue;
    // what the person does there comes first, and it can have come up while the answer was on its way
    if (live!.marked || live!.typing || game.going() || await writesBeside() || await listens(url) || !still()) continue;
    live!.close();
    win?.webContents.send('app-gone', { session: id, meant });
  }
  if (watching === mine) watching = '';
}

/** The session's own folder. Finishing takes that one away, and then its work is in the project itself. */
const folderOfApp = async (s: Session) => { const topic = await topicOf(s); return [s.info.beside?.folder, topic ? await folderOf(s.info.project, topic).catch(() => null) : null].find((f) => f && !isOver(f)) ?? s.info.project; };
/** Its name in Cairvio, as its folder has it. */
const topicOf = async (s: Session) => (await topicAt(s.info.project, s.topics).catch(() => undefined)) ?? s.topic;
/**
 * Opens the session's app when it answers. The agent's own link counts first, then where it was just started, or its folder's port.
 * What answers there can be another project's app: then this one gets a copy of its own. `pressed`: the person asked to start it.
 */
async function openApp(id: string, nth: number, page: string | null, started?: string, pressed = false): Promise<Opened> {
  const s = sessionOf(id);
  await Promise.all([served.ending(id), napping.has(id) && s.ending]);
  const { project } = s.info, folder = await folderOfApp(s), topic = await topicOf(s), way = folder === project && !s.info.beside ? mainWay(folder) : wayOf(folder);
  // a first version has nothing to open until the agent made its first screen
  if (s.info.first && !s.info.first.over && !way) return { ok: false, start: false };
  if (copies.has(id)) { clearTimeout(copies.get(id) ?? undefined); copies.set(id, null); }
  // a copy that reads its code only once would go on showing the old code
  if (!s.info.beside && way && shop.since(id) && standsStill(folder, way)) {
    const { served } = await seenIn(project, folder, () => isGame(folder)).catch(() => ({ served: 0 }));
    if (served && shop.olderThan(id, served)) await shop.again(id, folder, way);
  }
  const found = await shop.find(id, folder, [page, shop.url(id), s.appUrl, started ?? (topic ? await addressOf(project, topic) : null)], { inside: demo, handed: [page, s.liveUrl] });
  let { url: at, sure } = found, why: string | undefined;
  // an answer can take a while, and the person may have gone to another session by then
  const still = () => Boolean(live) && wanted === id && nth === asks;
  // the finished app runs in the person's own folder, so only a press starts it
  const finished = folder === project && (Boolean(topic) || !wayOf(folder));
  if (!at && way && still() && (pressed || (found.other && !finished && startsQuietly(folder, way)))) {
    mayChange(project);
    const got = await shop.start(id, folder, way);
    if ('url' in got) { at = got.url; sure = true; if (!s.info.beside && shop.has(id)) { copies.set(id, null); leaveCopies(); } } else ({ why } = got);
  }
  if (at && still()) {
    if (page && at !== page && (found.other || found.unknown)) at = pageOn(at, page);
    const kept = live!.shows(at, join(notes, id)) && openedIn === folder && await live!.page!.takesIn();
    if (!still()) return { ok: false, start: false };
    surely = sure;
    phone.follow(at);
    openedIn = folder;
    // a page that takes in changes by itself is up to date: a model that was turned, or a form that was half filled in, stays as it is
    if (!kept || !live!.shows(at, join(notes, id))) void live!.open(at, project, join(notes, id));
    beside.opened(id);
    void untilGone(id);
    // the app of the project itself stays: nothing has to let go of that folder
    if (folder !== project) finishing(s); else if (s.info.stages.includes('commit')) closing.add(id);
    return { ok: true, ...(forPhone(folder) ? { phone: true as const } : {}) };
  }
  if (wanted === id && nth === asks) phone.follow(null);
  return { ok: false, ...(napping.has(id) ? { asleep: true } as const : {}), start: napping.has(id) || folder !== project || way !== null, ...(why === undefined ? {} : { why }) };
}
const pageAt = (at: unknown) => (typeof at === 'string' ? localAddress(at) : null);
/** The page the window asked for last. A turn that ends asks for the same one again. */
let asked: string | undefined;
handle('app-open', (id: string, at?: string) => {
  // a turn of the agent that ends takes no page away from the playtester, or from who draws on it; the new one opens when that is done
  if (wanted === id && (!at || at === asked) && (game.going() || live?.marked)) { turned = { at }; return { ok: true } as const; }
  asked = at; turned = null;
  if (wanted !== id) { game.closed(); void phone.close(); }
  wanted = id;
  return openApp(id, ++asks, pageAt(at));
});
handle('app-show', async (project: string, at?: string): Promise<Opened> => {
  const from = known(project);
  if (wanted !== from) void phone.close();
  wanted = from;
  const nth = ++asks;
  const env = await readFile(join(from, '.env'), 'utf8').catch(() => '');
  const port = /^PORT=(\d+)\s*$/m.exec(env)?.[1];
  const sessions = store.sessions.filter((s) => s.project === from).sort((a, b) => b.updated - a.updated).slice(0, 12).flatMap((s) => open.get(s.id) ?? []);
  const typed = typeof at === 'string' && at.trim() ? localAddress(/^\w+:\/\//.test(at.trim()) ? at.trim() : `http://${at.trim()}`) : undefined;
  // an address that the person types is their own choice; any other has to be of this project
  for (const [url, of] of typed !== undefined ? [[typed, null] as const] : [[port ? `http://127.0.0.1:${port}/` : null, from] as const, ...sessions.map((s) => [s.appUrl, s] as const)]) {
    if (!url || !(await answers(url))) continue;
    const is = of ? await whose(url, typeof of === 'string' ? of : await folderOfApp(of), { inside: demo }) : 'mine';
    if (is === 'other' || (is === 'unknown' && (typeof of === 'string' || of?.liveUrl !== url))) continue;
    if (!live || wanted !== from || nth !== asks) break;
    void live.open(url, from, join(notes, 'studio'));
    return { ok: true, ...(forPhone(from) ? { phone: true as const } : {}) };
  }
  return { ok: false, start: false };
});
handle('app-start', async (id: string, at?: string): Promise<Opened> => {
  const s = sessionOf(id);
  const topic = await topicOf(s);
  if (s.info.first ? !wayOf(await folderOfApp(s)) : !topic && !mainWay(s.info.project)) return { ok: false, start: false };
  mayChange(s.info.project);
  await Promise.all([served.ending(id), napping.has(id) && s.ending]);
  napping.delete(id);
  const nth = ++asks;
  const { project } = s.info, folder = await folderOfApp(s), own = folder !== project;
  const way = own && s.info.beside ? wayOf(folder) : null;
  const started = way ? await shop.revive(id, folder, way) : own && topic ? await serve(project, topic, program) : null;
  // finishing took the folder away meanwhile, so the work is in the project itself
  if (started && !('url' in started) && own && !existsSync(folder)) return openApp(id, nth, pageAt(at), undefined, true);
  return !started || 'url' in started ? openApp(id, nth, pageAt(at), started?.url, true) : { ok: false, start: true, why: started.why };
});
const stopScripts = handleScripts(handle, { shelf: scriptShelf, known, mayChange, env: cleanEnv, tell: (now) => win?.webContents.send('script', now), sessionOf });
handle('peek', (link: string) => peekAt(link, async (own) => (await live?.pictureOf(own)) ?? null));
/** The session whose tests run, and what stops them; null when none do. */
let testing: { id: string; stop: AbortController; /** Out of the person's sight: it makes room for anything they start. */ hidden: boolean; ended: Promise<void> } | null = null;
const MAKES_ROOM = 'Something else goes first.', STOPPED = 'You stopped it.';
const films = (id: string) => new Films(join(notes, id));
const filmOf = (key: string, n: number) => `film-${createHash('sha256').update(key).digest('hex').slice(0, 12)}-${n}`;
type Doer = (test: TryTest, how: Pick<Parameters<typeof tryUnseen>[4], 'shot' | 'at' | 'signal'>) => Promise<TryRun>;
/** Does these tests one after the other and keeps their films. `ways`: how each is done, how it is done once more when that says nothing, and which of the two counts then. */
async function tryAll(s: Session, tests: number[], hidden: boolean, ways: (test: TryTest, signal: AbortSignal) => Promise<{ first: Doer; again?: (run: TryRun, go: (how: Doer) => Promise<Took>) => Promise<Took | null>; counts?: (first: Took, again: Took) => Took; /** Whether it is left as it was: not tried. */ skip?: (run: TryRun) => boolean }>) {
  const { id } = s.info, stop = new AbortController();
  let end = () => undefined as void;
  const ended = new Promise<void>((done) => { end = done; });
  testing = { id, stop, hidden, ended };
  try {
    for (const n of tests) {
      const now = s.test(n);
      if (!now || stop.signal.aborted) break;
      const quiet = hidden ? { hidden } : {};
      s.tryingAt({ test: n, step: 0, ...quiet });
      const go = async (how: Doer): Promise<Took> => {
        const film = await films(id).start(filmOf(now.key, n));
        return { film, run: film.seen(stop.signal.aborted ? { state: 'stuck', steps: 0, why: String(stop.signal.reason) } : await how(now.test, {
          signal: stop.signal,
          // the work went on, so what the app shows from here on is no answer about this code
          at: (step) => { if (s.test(n)?.key === now.key) s.tryingAt({ test: n, step, ...quiet }); else stop.abort('The agent went on working.'); },
          shot: (step, picture) => film.shot(step, (picture.getSize().width > 1200 ? picture.resize({ width: 1200 }) : picture).toJPEG(84)),
        })) };
      };
      const way = await ways(now.test, stop.signal);
      const took = await go(way.first), again = await way.again?.(took.run, go) ?? null;
      const { film, run } = again ? (way.counts ?? better)(took, again) : took;
      if (again) await (film === again.film ? took : again).film.end(false);
      // nobody saw it stop, so it says nothing and is done another time
      if (hidden && stop.signal.aborted) { await film.end(false); break; }
      // an app that didn't answer says nothing about the test, so out of sight it is done another time
      if (hidden && run.silent) { await film.end(false); continue; }
      if (way.skip?.(run)) { await film.end(false); s.leaves(now.key, [n]); continue; }
      // the new film takes the place of the old one only when it has something to say
      const keep = s.keeps(now.key, n, run);
      s.tried(now.key, n, run);
      await film.end(keep);
    }
  } finally { testing = null; s.tryingAt(null); end(); }
  return String(stop.signal.reason ?? '');
}
type Took = { film: Awaited<ReturnType<Films['start']>>; run: TryRun };

handle('app-try', async (id: string, tests: number[]): Promise<string | null> => {
  const s = sessionOf(id);
  if (game.playing()) return 'Cairvio is playing your game. Stop that first.';
  while (testing?.hidden) { testing.stop.abort(MAKES_ROOM); await testing.ended; }
  if (testing) return testing.id === id ? 'The last one is still stopping. Try it again in a moment.' : `Cairvio is still trying something in “${sessionOf(testing.id).info.title}”.`;
  await tryAll(s, tests, false, async (_test, signal) => {
    // the window is making room for the app
    for (let i = 0; i < 100 && !signal.aborted && !(wanted === id && live?.shown); i++) await new Promise((r) => setTimeout(r, 100));
    const at = wanted === id && live?.shown ? live.opened : null, app = live;
    const first: Doer = async (test, how) => (at && app ? app.try(test, { ...how, start: startOf(at, test.page) }) : { state: 'stuck', steps: 0, why: 'Your app isn’t running.' });
    return { first, again: async (run, go) => {
      const clean = fromClean(run) && app ? await app.clean(s.info.project, signal, () => go(first)) : null;
      return clean && { ...clean, run: { ...clean.run, clean: true } };
    } };
  });
  return null;
});
/** Work that was just handed over is tried out of sight, one session after the other. An app that can't be opened without the person noticing waits for their press. */
let trials: Promise<unknown> = Promise.resolve();
function tryQuietly(s: Session) {
  trials = trials.then(async () => {
    const tests = () => s.view().trying?.tests.flatMap((t, n) => (t.run || t.waits || !byItself(t) ? [] : [n])) ?? [];
    // an app that was still starting when the session closed goes again as soon as it is there
    const running = async () => { const url = await seen.fresh(s.info, s.topic, s.appUrl); if (!s.info.closed) return url; seen.letGo(s.info.id); using.letGo(s.info.id); if (s.info.beside && shop.has(s.info.id)) shop.rest(s.info.id); return null; };
    const off = () => s.info.closed || s.info.halted || !tests().length;
    if (off() || !await running()) return;
    // what the person watches goes first
    while (testing) await testing.ended;
    if (off()) return;
    const key = s.test(tests()[0]!)?.key;
    const why = await tryAll(s, tests(), true, async (asked, signal) => {
      // asked for each test, because an app that was started for this stops by itself after a while
      const stopped = new Promise<null>((r) => { if (signal.aborted) r(null); signal.addEventListener('abort', () => r(null), { once: true }); });
      const fresh = () => Promise.race([running(), stopped]);
      const url = await fresh();
      const how = (clean: boolean): Doer => async (test, h) => (url ? tryUnseen(s.info.project, url, test, clean, { ...h, start: startOf(url, test.page) }) : { state: 'stuck', steps: 0, why: 'Your app didn’t answer.', silent: true });
      // Clean first, so it goes the same each time and leaves nothing behind in the person's own app. One that asks who you are stops at its first step: a test that only
      // looks is then done as the person, and any other waits for their press.
      return { first: how(true), again: async (run, go) => (run.state !== 'good' && onlyLooks(asked) && await fresh() ? go(how(false)) : null), counts: (_clean, own) => own, skip: (run) => saysNothing(asked, run) };
    });
    if (why === MAKES_ROOM) tryQuietly(s);
    // the person wants none of it now, and not again after the next answer either
    if (why === STOPPED && key) s.leaves(key, tests());
  }).catch(() => undefined);
}
/** The agent finished something while its game was played. */
let turned: { at: string | undefined } | null = null;
const game = handleGame(handle, {
  live: (id) => (wanted === id ? live : null),
  folder: async (id) => { const s = sessionOf(id); const own = s.info.beside?.folder; return own && !isOver(own) ? own : (s.topic ? await folderOf(s.info.project, s.topic) : null); },
  mayChange: (id) => { mayChange(sessionOf(id).info.project); },
  project: (id) => sessionOf(id).info.project, notes: (id) => join(notes, id), isGame,
  reopen: async (id, page) => { const to = pageAt(turned ? turned.at : page); turned = null; return (await openApp(id, ++asks, to)).ok; },
  tester: demo ? practicePlaytester() : playtester(query, cleanEnv()),
  busy: () => testing !== null && !testing.hidden, tell: (now) => win?.webContents.send('game', now), forWindow: (p) => forWindow(p)!,
});
const programs = handlePrograms(handle, {
  keeps: join(app.getPath('userData'), 'programs'), aside: (where) => stepAside(win, where), tell: (now) => win?.webContents.send('program', now),
  folders: async (id) => { const s = sessionOf(id); return [...new Set([await folderOfApp(s).catch(() => s.cwd), s.cwd, s.info.project])]; },
});
const atop = handleAtop(handle, {
  from: join(dirname(dirname(program)), 'templates', 'bars', 'godot'), keeps: join(app.getPath('userData'), 'atop'),
  folder: (id) => folderOfApp(sessionOf(id)), mayChange: (id) => { if (demo) throw Error('Practice opens no real programs.'); mayChange(sessionOf(id).info.project); },
  godot: () => new Promise((done, fail) => { runNode([godotScript('play.mjs'), 'where'], { cwd: app.getPath('temp'), maxBuffer: 1 << 20, timeout: 20_000 }, (e, out) => (e ? fail(Error('Godot isn’t on this computer yet. Get it under Settings, Plugins.')) : done(out.trim()))); }),
  env: cleanEnv, plan: planner(query, app.getPath('temp'), cleanEnv()), notes: (id) => join(notes, id),
  typed: (id) => { sessionOf(id).info.said = ''; store.save(); },
  heard: (id, words, reply, note) => { const { files: _files, ...shown } = note ?? { files: [], id: '', label: '' }; void (async () => { const s = sessionOf(id); await s.load(); s.doneElsewhere(words, reply, note ? shown : undefined); })().catch(() => undefined); },
  told: (id, text) => { void (async () => { const s = sessionOf(id); await s.load(); s.doneElsewhere('', text); })().catch(() => undefined); },
  pass: async (id, how, words, note) => {
    await shutting.get(id);
    const s = sessionOf(id);
    await s.load();
    const { files: _files, ...shown } = note ?? { files: [], id: '', label: '' };
    if (!s.fromBar(how, words, note?.picture ? shown : undefined)) return false;
    unshut(id);
    return true;
  },
  work: (id) => sessionOf(id).atWork, halt: (id) => { void sessionOf(id).stop(); }, arrived: (id, say, pictures) => sessionOf(id).arrived(say, pictures),
  cardIn: (id, away) => barCard(sessionOf(id).info, store.sessions, (s) => sessionOf(s).question?.kind === 'plan', away), ask: (id, card) => sessionOf(id).askCard(card), title: (id) => sessionOf(id).info.title,
  aside: (where) => stepAside(win, where),
  back: (id) => {
    if (win?.isMinimized()) win.restore();
    win?.show(); win?.focus(); win?.webContents.send('show', id);
  },
  tell: (now) => win?.webContents.send('atop', now),
});
handleStyle(handle, {
  live: (id) => (wanted === id ? live : null), project: (id) => sessionOf(id).info.project, forWindow: (p) => forWindow(p)!,
  shelf: new StyleShelf(join(app.getPath('userData'), 'styles.json')), maker: demo ? practiceStyles() : styleMaker(query, cleanEnv()),
});
handle('app-try-stop', () => testing?.stop.abort(STOPPED));
const asPicture = (p: Buffer | null) => (p ? `data:image/jpeg;base64,${p.toString('base64')}` : '');
async function filmed(id: string, n: number): Promise<string[]> {
  const now = sessionOf(id).filmed(n);
  if (!now?.test.run) return [];
  const pictures = await films(id).read(filmOf(now.key, n), now.test.run);
  const gone = !pictures.at(-1) && await films(id).gone(filmOf(now.key, n), now.test.run);
  // the end of it is gone, so it shows nothing anymore; unless a newer one just took its place
  if (gone && sessionOf(id).filmed(n)?.test.run === now.test.run) sessionOf(id).unfilmed(n);
  return pictures.map(asPicture);
}
handle('app-film', filmed);
const proofs = new Proofs((id) => open.get(id)?.view() ?? null, async (id, n) => {
  // only looks: a page that is made by itself changes nothing in the session
  const now = sessionOf(id).filmed(n);
  return now?.test.run ? (await films(id).read(filmOf(now.key, n), now.test.run)).map(asPicture) : [];
});
handle('proof', async (id: string): Promise<string | null> => {
  const s = sessionOf(id), page = await proofs.page(id, s.info);
  return page ? (await shell.openPath(page)) || null : s.view().verdict ? 'Cairvio is still making it. Try it again in a moment.' : 'There is no proof page of this work.';
});
handle('app-try-fix', (id: string, n: number) => sessionOf(id).fixTry(n));
handle('app-stronger', (id: string, promise: unknown) => sessionOf(id).stronger(String(promise)));
handle('app-example', (id: string, n: number, choice: unknown) => { if (choice === 'keep' || choice === 'undo' || choice === 'fix') sessionOf(id).decide(Number(n), choice); });
const closeApp = () => {
  wanted = null;
  leaveCopies();
  game.closed();
  if (!testing?.hidden) testing?.stop.abort('Your app was closed halfway.');
  live?.close();
  return phone.close();
};
handle('app-close', closeApp);
handle('app-put', (place: Place | null) => live?.put(place));
handle('app-cover', (on: boolean) => { live?.cover(on); both.cover(on); });
handle('app-back', () => live?.back());
handle('app-reload', () => live?.reload());
const forWindow = (p: PointedAt | null | undefined) => {
  if (!p) return null;
  pointed.set(p.id, p);
  const { files: _files, ...shown } = p;
  return shown;
};
const thenOpen = (p: PointedAt | null | undefined) => {
  if (turned && wanted && !live?.marked && !game.going()) { const { at } = turned, id = wanted; turned = null; void openApp(id, ++asks, pageAt(at)).catch(() => undefined); }
  return forWindow(p);
};
handle('app-point', async () => thenOpen(await live?.point()));
handle('app-draw', async () => thenOpen(await live?.draw()));
handle('app-drawn', (how: 'done' | 'undo' | 'stop' | 'turn') => live?.drawn(how));
handle('app-faults', async () => forWindow(await live?.faults()));
handle('app-inside', () => live?.inside() ?? null);
handle('app-press', (nth: number, id: string) => live?.press(nth, id) ?? null);
handle('app-moment', async () => forWindow(await live?.moment()));
async function expoOf(id: string) {
  const s = sessionOf(id), root = s.info.beside?.folder || (s.topic && await folderOf(s.info.project, s.topic).catch(() => null)) || s.info.project;
  const found = await findExpo(root);
  return found && { ...found, root };
}
handle('phone-expo', async (id: string) => Boolean(await expoOf(id)));
handle('phone-open', async (id: string) => {
  // the page of a live copy can be reached without its window, and nothing but a press there may open a port
  if (door) return { ok: false, why: 'failed', detail: 'This is a live copy of Cairvio, and it stays on this computer.' };
  const s = sessionOf(id), address = demo ? process.env.CAIRVIO_PHONE_ADDRESS : undefined;
  const { turn } = phone, expo = await expoOf(id);
  if (turn !== phone.turn) return { ok: false, why: 'failed' };
  // a project can have a site and an Expo app side by side: then what is open here goes to the phone
  const at = wanted === id ? live?.at ?? null : null;
  const opened = expo && (expo.whole || !at) ? await phone.openExpo(expo.folder, address) : await phone.open(at, s.info.project, s.topic ?? null, address);
  return opened.ok ? { ...opened, state: { ...opened.state, qr: qrOf(opened.state.url) } } : opened;
});
// Practice looks at nothing real and changes nothing. A live copy opens no door, so it has nothing to let in.
const gate = demo || door ? null : new Gate({ folder: join(app.getPath('userData'), 'letin'), program: process.execPath, address: lanAddress });
if (gate) guardedBy(gate);
handle('letin-look', (to: LetInTo) => gate?.look(to === 'expo' ? onPath('node') : undefined) ?? { why: 'unsure' });
handle('letin-open', () => { if (!gate) throw Error('Practice changes nothing on your computer.'); return gate.open(); });
handle('letin-keep', (on: boolean) => { if (!gate) throw Error('Practice changes nothing on your computer.'); return gate.keep(on === true); });
handle('letin-settings', (which: 'network' | 'firewall') => shell.openExternal(which === 'network' ? 'ms-settings:network-status' : 'windowsdefender://network/'));
handle('phone-stop', () => phone.close());
handle('phone-clear', () => phone.clear());
handle('phone-play', (id: string, what: Play) => phone.play(what, sessionOf(id).info.project));
handle('phone-routes', (id: string) => routesOf(sessionOf(id).info.project));
handle('phone-solve', async (id: string, event: string) => {
  return solve(id, await phone.note(String(event), join(notes, id)), 'Something went wrong in the app on my phone. Find out why, and fix it.');
});
async function solve(id: string, found: PointedAt | null, words: string) {
  const s = sessionOf(id);
  if (!found) throw Error('That is gone from the list.');
  // a question that waits for an answer, or work under way, is not swept aside for this
  if (s.info.state !== 'quiet') return forWindow(found);
  await say(id, words, [found]);
  return null;
}
handleShare(handle, {
  demo, sharing, window: () => win, notes: (id) => join(notes, id), mayChange, claude: claudeProgram, terminal: terminalWith,
  of: (id) => { const s = sessionOf(id); return { project: s.info.project, held: heldBy(s.info.state, s.view().question?.kind) }; },
  say: (id, words) => say(id, words, []),
});
handleApk(handle, apk, {
  copy: Boolean(door), notes: (id) => join(notes, id), hand: solve,
  where: async (id) => { const found = await expoOf(id); return found && { project: sessionOf(id).info.project, root: found.root, part: relative(found.root, found.folder) }; },
  pickFolder: async (now) => (win && (await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Where are the Android tools?', defaultPath: now })).filePaths[0]) || null,
  node: async () => demo || fetchNeeded(missing().find((n) => n.program === 'node')!),
});
/** Tried out with a phone in practice: its address on this computer's network. A live copy never opens a port. */
const tryAt = demo && !door ? process.env.CAIRVIO_PHONE_ADDRESS : undefined;
const scanWay = new ScanWay((shut) => win?.webContents.send('scan', shut ? 'shut' : null), tryAt ? () => tryAt : undefined);
const scans = handleScans(handle, {
  folder: join(app.getPath('userData'), 'scans'), forWindow: (p) => forWindow(p)!, tell: () => win?.webContents.send('scan', null), 
  left: () => void scanWay.leave(),
  way: demo && !tryAt ? practiceWay() : (desk) => scanWay.open(desk),
  session: (id) => sessionOf(id).info.title, project: (path) => store.projects.find((p) => p.path === known(path))!.name,
});

const opensAgain = handleOpened(handle, { left: () => { const was = shownNow; shownNow = null; return was; }, damaged: () => store.damaged, lets: () => { void closeApp(); void scanWay.close(); } });
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 820, minHeight: 560, backgroundColor: '#0e0e10', title: 'Cairvio', show: false,
    ...(app.isPackaged ? {} : { icon: join(app.getAppPath(), 'build', 'icon.png') }),
    // no bar of the system above it: the window's own buttons lie in the top row, one pixel short of the line under it
    ...(process.platform === 'darwin' ? {} : { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: '#00000000', symbolColor: '#b0b0b8', height: 51 } }),
    webPreferences: { preload: join(here, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  live = new LiveApp(win, (s) => win?.webContents.send('app', s), join(here, '../preload/beside.cjs'), () => { const to = wanted; return (text, note) => { if (to && to === wanted) win?.webContents.send('app-said', { session: to, text, ...(note ? { pointed: forWindow(note)! } : {}) }); }; });
  win.once('ready-to-show', () => win?.show());
  win.on('focus', () => { win?.flashFrame(false); atop.home(); const at = shownNow && open.get(shownNow); if (at) delete at.info.unread; });
  win.on('closed', () => { win = null; live = null; atop.close(); programs.close(); using.closeAll(); closeUnseen(); void phone.close(); void scanWay.close(); apk.stopNow(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // a window that starts again knows nothing of a phone, and nobody could press Stop
  win.webContents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { void phone.close(); void scanWay.close(); } });
  opensAgain(win);
  stageKeys(win, DRAWING);
  // a drawing stays where it is, also when a link in it would lead away
  win.webContents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && !e.url.startsWith(`${DRAWING}://`)) e.preventDefault(); });
  win.webContents.session.setPermissionRequestHandler((_w, _p, allow) => allow(false));
  if (door) { door.join(win); return; }
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(here, '../renderer/index.html'));
}

/** The exe is all a person installs: it asks for Git and Node.js when they are missing, and keeps the stop points on the computer. */
async function settleIn() {
  if (process.platform === 'win32') try { nameGodot(); } catch { /* then it is offered again */ }
  if (bin) void keepOnPath(bin, true);
  const kit = dirname(dirname(program)), npm = npmKit();
  void keepVersion(kit, String(statSync(process.execPath).mtimeMs)).then(() => (npm ? keepVersion(npm) : undefined)).catch(() => undefined);
  if (mac && win) await askNeeded(win, store.without, (names) => store.goWithout(names));
  const without = missing().filter((n) => !store.without.includes(n.name));
  if (without.length && process.platform === 'win32' && win) {
    const names = without.map((n) => n.name).join(' and ');
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: 'Cairvio', message: `Shall I install ${names} too?`, buttons: [`Install ${names}`, 'Not now'], defaultId: 0, cancelId: 1, noLink: true,
      detail: `${without.map((n) => `${n.name} ${n.why}.`).join(' ')} ${without.length > 1 ? 'Both are' : 'It is'} free. Windows can ask for your permission.`,
    });
    if (response) store.goWithout(without.filter((n) => n.program !== 'git').map((n) => n.name));
    else {
      win?.setProgressBar(2);
      const failed: typeof without = [];
      for (const n of without) if (!await fetchNeeded(n)) failed.push(n);
      win?.setProgressBar(-1);
      for (const n of failed) {
        const { response: no } = await dialog.showMessageBox({ type: 'warning', title: 'Cairvio', message: `${n.name} didn’t install.`, detail: 'You can get it from its own page. Start Cairvio again after that.', buttons: ['Open the page', 'Close'], defaultId: 0, cancelId: 1, noLink: true });
        if (!no) void shell.openExternal(n.page);
      }
      // what is running already doesn't see the new ones
      if (failed.length < without.length && !underWay()) { app.relaunch(); app.quit(); return; }
    }
  }
  const off = takenOff(), counting = [...new Set(store.projects.flatMap((p) => onComputer(p.path)))].filter((a) => !off.includes(a));
  if (counting.length) await putStopPoints(ownCairvio, counting);
}

if (leaving) void leave(program).finally(() => app.exit());
else void (demo ? Promise.resolve(true) : mac ? inItsPlace().then((stays) => stays && alone()) : alone()).then((mine) => (mine ? run() : app.quit())).catch(cantStart);

function run(): Promise<void> {
  app.on('second-instance', () => { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
  // what runs for this window ends with it, whichever way the program closes
  app.on('will-quit', () => { store?.saveNow(); gate?.shut(); stopScripts(); endApps(); stopRuns(); stopRounds(); shots.stop(); stopGuards(); apk.stopNow(); });
  app.on('window-all-closed', () => { stopScripts(); endApps(); if (sendSoon) { clearTimeout(sendSoon); sendNews(); } app.quit(); });
  void leftover.clear();
  return app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
    void sweep();
    if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'dev.cairvio.window' : process.execPath); // notices need a name
    mkdirSync(notes, { recursive: true });
    scans.clear();
    gate?.clear();
    store = new Store(join(app.getPath('userData'), 'cairvio.json'), (file) => win?.webContents.send('unsaved', file));
    starts = new Starts(join(app.getPath('userData'), 'starts.json'), {
      again,
      scout: demo ? practiceScout() : scout(query, notes, cleanEnv()),
      learn: demo ? practiceLearner() : learner(query, notes, steamReviews(), cleanEnv()),
      think: demo ? practiceThinker() : thinker(query, notes, cleanEnv()),
      maker: keepingLines(demo ? practiceMaker() : maker(ownCairvio, always, ownPackages)),
      draw: { make: (project, words) => studio.make(project, 'screen', words, 'The first screen'), others: (id, words) => studio.others(id, words), change: (id, version, words) => studio.again(id, version, words, false), halt: (id) => studio.halt(id), better: (id, version, words) => studio.better(id, version, words), rest: (id) => studio.rest(id), get: (id) => studio.get(id), html: (id, version) => studio.html(id, version), beside: async (id, name) => ({ bytes: (await studio.kept(id, name)).bytes, scene: studio.sceneOf(id, name) }) },
      likes: { picked: took, turnedDown: (d, why) => likes.turnedDown(d, why) },
      place: (path, place) => setPlace(ownProgram, path, demo ? { ...place, cards: 'cairvio' } : place),
      made: async (path) => { await thrownAway.open(path); },
      add: (path, all) => addFirst(askPlugin, path, all),
      first: {
        make: makeVersion, turn: (path, made) => turnTo(path, made, path), judge: demo ? practiceVersion() : judgeVersion(query, cleanEnv()),
        talked: async (id) => { const s = sessionOf(id); await s.load(); return s.talked; },
        // also one that waits for a yes on the way, or until the plan opens again
        busy: (id) => store.sessions.some((s) => s.id === id && (s.state === 'working' || Boolean(s.wakeAt))) || Boolean(open.get(id)?.busy),
        over: (all) => { for (const s of store.sessions) if (all.includes(s.id)) { if (s.first) s.first.over = true; void shutNow(s.id).catch(() => undefined); } store.save(); },
        packages: async (path) => { if (!demo && existsSync(join(path, 'package.json'))) await ownPackages(path); }, ...(demo ? { by: PRACTICE_NAME } : {}),
      },
      changed: (all) => { win?.webContents.send('starting', all); looseWall.settle(); },
    });
    if (demo) void practiceApp(store.addProject(practiceProject(join(app.getPath('userData'), 'Practice'), true)).path);
    if (demo) store.addProject(practiceGame(join(app.getPath('userData'), 'Moon hopper')), true);
    for (const s of store.sessions) states.set(s.id, s.state);
    // what a finished folder left, when an agent still held it
    for (const s of store.sessions) if (s.beside) clearAway(s.beside.folder);
    // packages that were being fetched when the program closed
    for (const s of store.sessions) if (s.beside && existsSync(besideOf(s.beside.folder))) void rm(besideOf(s.beside.folder), { recursive: true, force: true }).catch(() => undefined);
    // a session can have stopped or gone while the program was closed
    starts.standing(worth!.copying);
    examples.tidy();
    // Sessions that wait for the plan to open again keep their alarm, and a session cut off by closing the program says so.
    for (const s of store.sessions) if (s.wakeAt || s.state === 'working') sessionOf(s.id);
    const stills = new Stills((id, version) => studio.file(id, version), stillOf, (scene) => models.has(readScene(scene)));
    serveDrawings({ piece: (path) => working.answer(path), pane: (path) => panes!.answer(path), concept: conceptAt, still: (id, version, dark) => stills.of(id, version, dark), shape: (id) => (id === SHELF ? 'scene' : studio.get(id).shape), model: (from, name, path) => models.file(from, name, path), html: async (id, version) => (id === SHELF ? kept.text(version) : studio.html(id, version)), kept: (id, name) => studio.kept(id, name), fonts: (id) => lettersOf(studio.get(id).project) });
    createWindow();
    if (bin) win!.once('show', () => void settleIn().catch(() => undefined));
    if (demo) practiceTurns();
    turns.watch();
    follows?.after();
    setInterval(legsSoon, 60_000).unref();
    setInterval(letRest, 60_000).unref();
    pulls.start();
    setInterval(() => void letLeave().catch(() => undefined), 60_000).unref();
    setTimeout(backup.daily, 60_000).unref();
    setInterval(backup.daily, 3600_000).unref();
    void thrownAway.mend();
    setTimeout(() => void thrownAway.daily(), 90_000).unref();
    setInterval(() => void thrownAway.daily(), 3600_000).unref();
  });
}

