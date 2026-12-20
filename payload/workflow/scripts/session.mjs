// One session, one copy of the project: a git worktree on its own branch in a folder next to this one, with
// its own dev-server port, so sessions never share uncommitted files and each result can be seen live.
//   node workflow/scripts/session.mjs <topic> [--card 42]  make ../<prefix>-<topic> on branch <topic> from the local main (finished features that are
//                                               not pushed yet included), print the port and the command; with --card the board card goes to
//                                               "In progress" with a comment naming the folder and port, and the number is kept with the branch
//                                               (--card 12,14: cards that belong together, built and committed as one);
//                                               --on <other topic>: start from that session's branch instead (its card is built and waits for
//                                               the owner's check); finishing the other one moves this one onto main by itself
//                                               --start "<prompt>": with an orchestrator, starts the current agent (or session.agent) in the new
//                                               folder with that prompt (like --start "/build hill-repeats"); without one the line to type is printed
//                                               It does not start when a running session changes files this one will (its spec's files, else its
//                                               cards' Touches lines; workflow/scripts/session-claims.mjs): it says which and the ways on; --anyway is the owner's
//   node workflow/scripts/session.mjs --beside [<topic>]  what the running sessions that change the same files decide there (their spec's rule):
//                                               /build reads it before the first line, /spec and /review use it
//   node workflow/scripts/session.mjs --chat "<prompt>"  a new chat in the main folder, started with that prompt (like --chat "/work 131", what /next
//                                               runs on the owner's answer): with an orchestrator, starts the current agent; without one the line to type
//   node workflow/scripts/session.mjs --adopt | --release | --connect orca   sessions in folders an orchestrator makes: workflow/scripts/session-adopt.mjs
//   node workflow/scripts/session.mjs --restack <topic>  move a session that was built on another one onto main, once that one is finished (what
//                                               --finish does by itself; by hand after uncommitted work or a conflict was in the way)
//   node workflow/scripts/session.mjs --finish <topic> [--subject "<s>"] [--body "<b>"] [--no-checks] [--keep-commits] [--partial "<what is left>"]
//                                               put the branch into the LOCAL main, not onto origin: squash the branch into ONE commit (with the
//                                               --subject the owner approved, else the first commit's message; --keep-commits for a big rework that is several), rebase it on main (a
//                                               conflict only in the file map is solved by making the map again), re-make the map into the same
//                                               commit, typecheck and test, move main forward, take the session away, move the card to
//                                               "Done" (the owner said done; with --no-checks the folder and branch stay until --clean --yes); with --partial the card is only partly done: it stays in "In progress"
//                                               (moved there if it was elsewhere) and the comment adds "Still open: <what is left>"
//   "flow": "pr" under "session" in workflow/config/sessions.json: --finish pushes the branch and opens a pull request instead (GitHub runs the
//                                               checks on it, the session folder stays for fixes), and
//   node workflow/scripts/session.mjs --merge <topic>    merges it when its checks are green, brings main up to date and removes the session
//   node workflow/scripts/session.mjs --push [--no-checks]  send every finished feature to origin/main in one go (fast-forward only; when someone pushed
//                                               meanwhile the unpushed commits are replayed on top of that and checked again first)
//   node workflow/scripts/session.mjs --remove <topic>   take it away again (refuses while it has uncommitted work or is not merged); first stops its
//                                               own dev server (the port in its .env, never the main folder's); a folder still open elsewhere is named and kept
//   node workflow/scripts/session.mjs --drop spike-<topic>  throw a spike away unmerged, once docs/decisions/spike-<topic>.md holds what it taught
//   node workflow/scripts/session.mjs --clean [--yes]    the sessions whose branch is on main and that have no uncommitted work: lists them; with --yes removes
//                                               them (through --remove's own checks). Other <prefix>-* folders are only named, never deleted, except
//                                               completely empty ones, which --yes removes
//   node workflow/scripts/session.mjs --check-main     is the main folder clean? fast-forwards it when it is only behind origin/main; fails (and says why) when it
//                                               has uncommitted files or has unpushed features while origin moved (ignored files such as waiting specs don't count)
//   node workflow/scripts/session.mjs --sync             bring the main folder level with origin when nothing is in the way (a fast-forward), then
//                                               its packages: what merged on GitHub (an update Renovate merged by itself) is here
//   node workflow/scripts/session.mjs --commit-notes "<subject>"  the docs and settings left in the main folder (any .md, workflow/config/,
//                                               renovate.json, .claude/, .opencode/) as one commit of their own, after the quick gate passes; refuses code
//   node workflow/scripts/session.mjs --serve <topic> [--lan] [--copy-data]  start the session's dev server in the background and wait until its link answers (for
//                                               the owner's check); it starts with the folder's .env deciding, never a PORT left set in the shell. --lan: also
//                                               on the Wi-Fi, for a phone (prints the address); --copy-data: on a copy of the real data. Both end when it is stopped
//   node workflow/scripts/session.mjs --catch-up <topic> bring main into a session mid-build (main's fixes come in). Work main also changed is saved first as a checkpoint
//                                               on the session's own branch; a clash is left open in the folder, named, and the same command goes on once it is settled
//   node workflow/scripts/session.mjs --handover <topic> before the owner tries it: main comes in (as --catch-up) and the cards wait for the check
//   node workflow/scripts/session.mjs --list             the sessions, their ports and cards, the files each one changes, and how many finished features are not pushed
// node_modules is linked to the main folder's; .env is copied and given its own PORT plus the lines of "session.env" in
// workflow/config/ ({main} in a value is the main folder: use it to share a big data folder instead of copying it).
// The board is reached through workflow/tools/lib/board.mjs; a board that cannot be reached is one warning line, never a stop.
// WORKFLOW_GH (tests): a node script that stands in for the gh command.
import { landed } from '../tools/pilot.mjs';
import { requireReview } from '../tools/lib/reviewstate.mjs';
import { captureSessionStart } from '../tools/lib/history-session.mjs';
import { archivePreCleanup, hasArchivedCandidate, recordSessionDelivery, reconcileLandedSession } from '../tools/lib/history-finish.mjs';
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import '../tools/lib/frommain.mjs'; // a session folder with an older kit than the main folder's: the main folder's copy runs instead (lib/frommain.mjs)
import { merge, openPullRequest } from './session-pr.mjs';
import { resume, sessions, strangers, strangerNote } from './session-list.mjs';
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { heldMessage, removeEmptyStrangers, removeFolder, unlinkModules } from './session-stop.mjs'; import { adopt, release, connect, prepare, orcaCreate, orcaNote, orcaCards, startAgent, spawnAgent, sessionNote, asTyped } from './session-adopt.mjs';
import { getSessionContext, git, gitQuiet, main, PREFIX, folderOf, sameDir, MAIN_PORT, FLOW, usedPorts, mainState, waiting, looseMessage, catchUp, cardOf, moveAndSay, sayPartial, isAncestor, looseWork, stageLoose, stopServer, ensurePackages, ensureShortcuts, rebaseOn, remakeMap, runChecks, finishChecks, dropSpecs, CHECKPOINT } from './session-core.mjs';
import { sync, checkMain, commitNotes, carryNotes, onOf, branchExists, stackedOn, restack, recordShip, linkRepo } from './session-extras.mjs'; import { serve, catchUpSession, handover } from './session-live.mjs'; import { beside, checkClaims, claimLines } from './session-claims.mjs'; import { MAIN, ORIGIN_MAIN } from '../tools/lib/branch.mjs'; import { markPushed, STOPPED_FILE } from '../tools/lib/stopped.mjs'; import { readConfig } from '../tools/lib/config.mjs'; import { linkedRepos, localLinkDeps, localLinkLock, resolveChatTargets } from '../tools/lib/workspace.mjs';

async function make(topic, card, on, start, anyway, approved = false, security = false) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(topic)) throw new Error('The topic is lower case words with dashes, like hill-repeats.');
  if (card !== undefined && !/^[1-9][0-9]*(,[1-9][0-9]*)*$/.test(card)) throw new Error('--card takes the number of a board card, like --card 42 (or --card 12,14 for cards built as one).');
  let dir = folderOf(topic);
  if (existsSync(dir)) throw new Error(`${dir} exists already.`);
  // the files it will change against the ones the running sessions change: a clash stops here, before anything is made (lib/claims.mjs)
  await checkClaims(topic, card, on, anyway);
  let from = MAIN;
  if (on !== undefined) {
    if (FLOW === 'pr') throw new Error('--on is for the direct flow; with pull requests, start from main once the other one is merged.');
    if (!branchExists(on)) throw new Error(`There is no session "${on}" to build on (node workflow/scripts/session.mjs --list).`);
    // builders do not commit while the owner tries it, so the built work is often loose, with no commit of its own yet: without one
    // the new session would not have it. It is saved here as a checkpoint on the base's own branch: nothing reaches main, so it is not the owner's stop
    // point (the agent never runs git commit for it), and --finish later squashes it under the subject the owner approves.
    if (existsSync(folderOf(on)) && looseWork(folderOf(on))) {
      // (the session's node_modules link stays out: the kit's .gitignore says "node_modules", which matches a link as well as a
      // folder; an older project's "node_modules/" matched only the folder, so on Linux and macOS the link went into this commit)
      git(folderOf(on), 'add', '-A');
      git(folderOf(on), 'commit', '-q', '-m', `${CHECKPOINT} ${on}: built, waiting for the owner's check`);
      console.log(`Saved "${on}"'s uncommitted work as a checkpoint on its own branch (not on main; --finish ${on} replaces its message with the approved one).`);
    }
    // (only now: a base whose work is all uncommitted would look as if it were on main already)
    if (isAncestor(main, on, MAIN)) console.log(`"${on}" is on main already, so this session starts from main.`);
    else from = on;
  }
  catchUp(mainState(false));
  ensurePackages('before the new session');
  // with an orchestrator the folder is its own (its place, its terminal, its sidebar); when it cannot, or there is none, the kit's
  const theirs = orcaCreate(topic, from);
  if (theirs) dir = theirs;
  else git(main, 'worktree', 'add', '-b', topic, dir, from);
  if (from !== MAIN) git(main, 'config', `branch.${topic}.kitOn`, from);
  const port = await prepare(dir, topic);
  if (card !== undefined) {
    git(main, 'config', `branch.${topic}.card`, card);
    await moveAndSay(card, 'In progress', `Session "${topic}" started: folder ${dir}`);
  }
  if (approved) git(main, 'config', `branch.${topic}.kitApproved`, new Date().toISOString().slice(0, 10));
  if (security) git(main, 'config', `branch.${topic}.kitSecurity`, '1');
  try {
    captureSessionStart(main, { mainDir: main, worktreeDir: dir, topic, cards: card ?? '', stackedOnTopic: from !== MAIN ? from : null, origin: 'session:make' });
  } catch (e) { console.log(`History warning: ${e.message}`); }
  const stacked = from !== MAIN ? `\n  on:     ${from} (built on top of it; when "${from}" is finished this one moves onto main by itself)` : '';
  // no link here: whether there is anything to open depends on the change (a screen, or rules with nothing to see yet)
  console.log(`Session "${topic}" is ready.\n  folder: ${dir}\n  branch: ${topic}${stacked}\n  port:   ${port} (only for a change with a screen: node workflow/scripts/session.mjs --serve ${topic} starts it)`);
  orcaNote(dir, 'in-progress', sessionNote(card, port));
  orcaCards(dir, card);
  if (start) startAgent(dir, topic, start);
}

function remove(topic) {
  const dir = folderOf(topic);
  if (!existsSync(dir)) throw new Error(`${dir} is not there.`);
  // check everything first: a refusal must leave the session as it was
  if (looseWork(dir)) throw new Error(`${dir} has uncommitted work. Commit it (or ask the owner) first.`);
  try { git(main, 'merge-base', '--is-ancestor', topic, MAIN); }
  catch { throw new Error(`Branch "${topic}" is not merged into main yet. Finish it first: node workflow/scripts/session.mjs --finish ${topic}`); }
  stopServer(dir);
  const held = removeFolder(main, dir, { onRetry: () => stopServer(dir) }) === 'held';
  ensureShortcuts(); // a removal that went through the link anyway leaves main without tsc: put back here, not in the next gate
  // -D: "-d" asks whether it is merged into the branch the main folder has checked out, which may be another session's; main was checked above
  try { git(main, 'branch', '-D', topic); } catch (e) { if (!held) throw e; console.log(`Branch "${topic}" is kept: git still sees it in use.`); }
  console.log(held ? heldMessage(dir) : `Session "${topic}" is removed.`);
}

/**
 * A spike's code is thrown away, never merged: only a topic named spike-..., and only once its decision note
 * (docs/decisions/<topic>.md) is in the main folder, so what it taught is kept. Uncommitted work in the folder goes with it.
 */
function drop(topic) {
  if (!/^spike-/.test(topic)) throw new Error(`Only a spike is dropped unmerged (its topic starts with "spike-"). For "${topic}": --finish or --remove.`);
  const dir = folderOf(topic);
  if (!existsSync(dir)) throw new Error(`${dir} is not there.`);
  const note = join(main, 'docs', 'decisions', `${topic}.md`);
  if (!existsSync(note)) throw new Error(`Write what the spike taught first: docs/decisions/${topic}.md in the main folder (the /spike skill says what goes in it).`);
  const dropHead = gitQuiet(dir, 'rev-parse', 'HEAD') || null;
  archivePreCleanup(main, { mainDir: main, worktreeDir: dir, topic, candidateCommit: dropHead, origin: 'session:drop' });
  recordSessionDelivery(main, { mainDir: main, topic, status: 'abandoned', candidateCommit: dropHead, note: 'spike dropped', origin: 'session:drop' });
  stopServer(dir);
  const held = removeFolder(main, dir, { force: true, onRetry: () => stopServer(dir) }) === 'held';
  ensureShortcuts();
  try { git(main, 'branch', '-D', topic); } catch { console.log(`Branch "${topic}" is kept: git still sees it in use.`); }
  if (held) console.log(`../${basename(dir)} is still open in another program (a terminal or an editor window in that folder). Close it, then run: node workflow/scripts/session.mjs --drop ${topic} (or remove the folder once closed).`);
  console.log(`Spike "${topic}" is dropped; what it taught is in docs/decisions/${topic}.md.`);
}

/**
 * A session's branch into the LOCAL main, whatever the main folder is doing; origin is not touched (--push does that).
 * The branch is squashed into one commit (a feature is one commit, whatever the number of rounds it took; the first commit's
 * message is kept, `--keep-commits` leaves a big rework's stages as they are), rebased on main (a conflict only in the file map
 * is solved by making the map again; any other stops it with nothing changed), the map is re-made into the same commit, checked
 * (the quick gate on what the rebase can have broken, unless --no-checks: /ship ran the whole suite) and main moves forward. The main folder is never switched to another branch and
 * another session's branch or files in it are never touched: when it is on another branch, only the main ref moves.
 */
/** The finished commit's message: the approved --subject (and --body), else the first commit's; never a checkpoint's. */
function finishMessage(dir, base, o) {
  if (o.subject !== undefined && !o.subject.trim()) throw new Error('--subject needs the approved subject, for example --subject "Plans: a rest week every fourth week".');
  if (o.subject) return [o.subject.trim(), o.body?.trim()].filter(Boolean).join('\n\n');
  const first = git(dir, 'rev-list', '--reverse', `${base}..HEAD`).split('\n')[0];
  const kept = git(dir, 'log', '-1', '--format=%B', first);
  if (kept.startsWith(CHECKPOINT) && !o.keepCommits) throw new Error(`The first commit is a checkpoint ("${kept.split('\n')[0]}"): finish with the subject the owner approved, --subject "<Area: what changed>".`);
  return kept;
}

async function finish(topic, o) {
  if (o.partial !== undefined && !o.partial.trim()) throw new Error('--partial needs the words for what is left, for example --partial "the map part".');
  const dir = folderOf(topic);
  if (!existsSync(dir)) throw new Error(`${dir} is not there.`);
  if (git(dir, 'branch', '--show-current') !== topic) throw new Error(`${dir} is not on branch "${topic}".`);
  const again = { again: `--finish ${topic}` }; // a clash an earlier --finish left open, settled since: its merge is concluded first
  if (gitQuiet(dir, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD')) catchUpSession(topic, again);
  const foundLinks = [];
  if (existsSync(join(dir, 'package.json'))) {
    try { foundLinks.push(...localLinkDeps(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))).map((l) => `package.json ${l.dep} (${l.spec})`)); } catch { /* handled by checks */ }
  }
  if (existsSync(join(dir, 'package-lock.json'))) {
    try { foundLinks.push(...localLinkLock(JSON.parse(readFileSync(join(dir, 'package-lock.json'), 'utf8'))).map((l) => `package-lock.json ${l.dep} (${l.spec})`)); } catch { /* handled by checks */ }
  }
  if (foundLinks.length) throw new Error(`${dir} still has local link(s): ${foundLinks.join(', ')}. Unlink first (node workflow/scripts/session.mjs --unlink ${topic} <alias>), run npm install, and bump to a released version.`);
  if (looseWork(dir) && !o.subject) throw new Error(`${dir} has uncommitted work. Finish with --subject "<the approved subject>" (it goes into the feature's one commit), or ask the owner.`);
  if (looseWork(dir)) { stageLoose(dir); git(dir, 'commit', '-q', '-m', 'the work left at --finish'); } // squashed under the subject below
  const on = onOf(topic);
  // built on another session: that one is finished first (its check comes first), which moves this one onto main
  if (on && branchExists(on) && !isAncestor(main, on, MAIN)) throw new Error(`"${topic}" is built on top of "${on}", which is not finished yet. Finish "${on}" first (that moves "${topic}" onto main by itself), then this one.`);
  if (on && !restack(topic)) throw new Error(`"${topic}" could not move onto main yet (see above). Nothing was finished.`);
  // main moved meanwhile: it comes in as one merge (squashed below); a clash stops here once, open in the folder, and --finish goes on
  const sat = git(dir, 'merge-base', MAIN, 'HEAD'); // where it sat before: the quick gate checks what came in under it
  if (!o.keepCommits && Number(git(dir, 'rev-list', '--count', `HEAD..${MAIN}`)) > 0) catchUpSession(topic, again);
  catchUp(mainState(false));
  const base = git(dir, 'merge-base', MAIN, 'HEAD');
  const own = Number(git(dir, 'rev-list', '--count', 'main..HEAD'));
  if (own === 0) {
    const headNow = git(dir, 'rev-parse', 'HEAD');
    if (isAncestor(main, headNow, MAIN) && hasArchivedCandidate(main, { mainDir: main, topic, candidateCommit: headNow })) {
      reconcileLandedSession(main, { mainDir: main, worktreeDir: dir, topic, candidateCommit: headNow, landedCommit: headNow, partialNote: o.partial?.trim() ?? null, origin: 'session:finish-recover' });
      dropSpecs(topic, [main, dir]);
      if (!o.noChecks) { try { remove(topic); } catch (e) { console.log(`${e.message} The feature is already on main; remove the folder later with: node workflow/scripts/session.mjs --remove ${topic}`); } }
      console.log(`"${topic}" was already on ${MAIN}; reconciled local history without merging again.`);
      return;
    }
    throw new Error(`Nothing to finish: "${topic}" has no commits of its own on top of main.`);
  }
  const original = git(dir, 'rev-parse', 'HEAD');
  const message = finishMessage(dir, base, o);
  try {
    if (!o.keepCommits && (own > 1 || o.subject)) {
      // one commit, under the message the owner approved (/ship step 6: --subject, --body); without one, the first commit's,
      // unless that is a checkpoint (a stacked base saved by --on), which is never a feature's subject
      const msgFile = join(dir, '.git-squash-message');
      writeFileSync(msgFile, `${message}\n`);
      try { git(dir, 'reset', '--soft', base); git(dir, 'commit', '-q', '-F', msgFile); } finally { rmSync(msgFile, { force: true }); }
      console.log(own > 1 ? `Squashed ${own} commits into one: ${git(dir, 'log', '-1', '--format=%s')}` : `Committed as: ${git(dir, 'log', '-1', '--format=%s')}`);
    }
    // a clash in the feature's own files is not settled in a rebase by hand: --catch-up brings main in as one merge, settled once
    rebaseOn(dir, MAIN, `Rebasing "${topic}" on main`, { mapConflicts: !o.keepCommits, hint: `Bring main into the session first: node workflow/scripts/session.mjs --catch-up ${topic} (it leaves the clash open in ${dir} to settle where the work is), then run --finish again.` });
    remakeMap(dir);
  } catch (e) {
    if (git(dir, 'rev-parse', 'HEAD') !== original) git(dir, 'reset', '--hard', original);
    throw e;
  }
  if (!o.noChecks) finishChecks(dir, sat);
  requireReview(dir, sat ? { extraBases: [sat] } : undefined);
  const card = cardOf(topic);
  const subject = git(dir, 'log', '-1', '--format=%s');
  const candidateHead = git(dir, 'rev-parse', 'HEAD');
  archivePreCleanup(main, { mainDir: main, worktreeDir: dir, topic, candidateCommit: candidateHead, origin: 'session:finish' });
  recordShip(topic, dir, card, subject); // what it took, kept for the retro and the ranking (workflow/tools/shipped.mjs)
  if (FLOW === 'pr') return openPullRequest(topic, dir, card, subject, o);
  if (git(main, 'branch', '--show-current') === MAIN) git(main, 'merge', '--ff-only', topic);
  else git(main, 'fetch', '.', `${topic}:main`); // only the ref moves: the branch checked out in the main folder is left alone
  const landedCommit = git(main, 'rev-parse', MAIN);
  recordSessionDelivery(main, {
    mainDir: main,
    topic,
    status: o.partial !== undefined ? 'partial' : 'landed',
    candidateCommit: candidateHead,
    landedCommit,
    note: o.partial?.trim() ?? null,
    verifyMainAdvanced: true,
    origin: 'session:finish',
  });
  landed(main, topic, o.partial !== undefined);
  dropSpecs(topic, [main, dir]); // on main now: the commit says what was built
  // the sessions built on this one leave its old commits behind and sit on main now (or say what is in the way)
  for (const s of stackedOn(topic)) restack(s, original);
  // the change may have added a package: the main folder (and every session through its link) gets it now
  ensurePackages('now that it is on main');
  // the feature is on main now: a folder that cannot go is said, and the card is still told
  if (!o.noChecks) { try { remove(topic); } catch (e) { console.log(`${e.message} The feature is on main; remove the folder later with: node workflow/scripts/session.mjs --remove ${topic}`); } }
  else {
    stopServer(dir);
    console.log(`The checks were skipped (--no-checks), so ../${basename(dir)} is kept. After npm run gate:ship passes on main, remove it with: node workflow/scripts/session.mjs --clean --yes`);
  }
  if (card && o.partial !== undefined) await sayPartial(card, `Finished on the local main: ${subject}. Still open: ${o.partial.trim()}`);
  // the owner said done before /ship, so the card is done: it is not offered to try again
  else if (card) await moveAndSay(card, 'Done', `Finished on the local main: ${subject}`);
  const n = Number(git(main, 'rev-list', '--count', 'origin/main..main'));
  console.log(`On local main, not pushed (${n} feature${n === 1 ? '' : 's'} waiting). Push with: node workflow/scripts/session.mjs --push`);
}

/**
 * Every finished feature to origin/main. Level or ahead: a plain push. When someone pushed meanwhile, the unpushed commits are
 * replayed on top of origin/main in a throwaway work folder, checked again, pushed, and only then does the local main move to them;
 * a conflict stops it with nothing changed and names the commit. The push is fast-forward only, never forced.
 */
function push(o) {
  if (FLOW === 'pr') throw new Error('This project works with pull requests: node workflow/scripts/session.mjs --merge <topic> lands one.');
  const s = mainState(true);
  if (!s.ahead.length) { catchUp(s); console.log('Nothing to push: no finished feature is waiting.'); return; }
  if (s.loose.length) throw new Error(looseMessage(s.loose));
  const refused = (e) => new Error(`${ORIGIN_MAIN} did not take it (${(e.stderr?.toString() ?? '').split('\n').find((l) => /rejected|denied|fatal|error/i.test(l))?.trim() ?? 'refused'}). Someone may have pushed first: run --push again.`);
  if (!s.behind) {
    try { git(main, 'push', 'origin', 'main:main'); } catch (e) { throw refused(e); }
    console.log(`Pushed ${waiting(s.ahead.length)} to origin/main.`);
    notePushed();
    return;
  }
  const tmp = join(dirname(main), `${PREFIX}-pushing`);
  if (existsSync(tmp)) throw new Error(`${tmp} is left from a push that was interrupted. Remove it (git worktree remove --force "${tmp}") and run --push again.`);
  const old = git(main, 'rev-parse', MAIN);
  const met = git(main, 'merge-base', MAIN, ORIGIN_MAIN); // where the local features left origin: the quick gate looks from there
  git(main, 'worktree', 'add', '--detach', tmp, MAIN);
  try {
    symlinkSync(join(main, 'node_modules'), join(tmp, 'node_modules'), 'junction');
    console.log(`${ORIGIN_MAIN} has ${s.behind} new commit${s.behind === 1 ? '' : 's'}: replaying ${waiting(s.ahead.length)} on top.`);
    rebaseOn(tmp, ORIGIN_MAIN, 'Replaying the finished features on origin/main', { mapConflicts: true });
    remakeMap(tmp);
    if (!o.noChecks) runChecks(tmp, '--push', met);
    const now = git(tmp, 'rev-parse', 'HEAD');
    try { git(tmp, 'push', 'origin', 'HEAD:main'); } catch (e) { throw refused(e); }
    if (git(main, 'branch', '--show-current') === MAIN) git(main, 'reset', '--keep', now);
    else git(main, 'update-ref', 'refs/heads/main', now, old);
    console.log(`Pushed ${waiting(s.ahead.length)} to origin/main.`);
    notePushed();
  } finally {
    unlinkModules(tmp);
    gitQuiet(main, 'worktree', 'remove', '--force', tmp);
    rmSync(tmp, { recursive: true, force: true });
    gitQuiet(main, 'worktree', 'prune');
    ensureShortcuts();
  }
}

/** The stopping note, written before this push, is stamped as pushed, so nothing reads it as still waiting (lib/stopped.mjs). */
function notePushed() {
  try { markPushed(join(resolve(main, git(main, 'rev-parse', '--git-common-dir')), STOPPED_FILE)); } catch { /* a note is never a reason to fail a push */ }
}

/** Without --yes: says which sessions it would remove. With --yes: removes them, one by one, through remove() and its checks. */
function clean(yes) {
  const all = sessions();
  const todo = all.filter((s) => !s.isMain && s.state === 'merged');
  if (!todo.length) console.log('No finished session to remove (a session is removed when its branch is on main and it has no uncommitted work).');
  else if (!yes) {
    console.log(`Would remove ${todo.length} finished session${todo.length === 1 ? '' : 's'}:\n${todo.map((s) => `  ${s.branch}  (${s.dir})`).join('\n')}\nRemoves nothing yet. Run: node workflow/scripts/session.mjs --clean --yes`);
  } else {
    for (const s of todo) {
      try { remove(s.branch); } catch (e) { console.log(`Kept "${s.branch}": ${(e.stderr?.toString().trim() || e.message).split('\n')[0]}`); }
    }
  }
  let odd = strangers(all);
  if (yes) {
    const { removed, kept } = removeEmptyStrangers(odd);
    for (const d of removed) console.log(`Removed the empty leftover folder ${d}.`);
    odd = kept;
  }
  if (!yes && odd.length) console.log('With --yes, empty leftover folders below are removed. Folders with files or links stay.');
  console.log(strangerNote(odd).trimStart());
}

function list() {
  const ports = usedPorts();
  const all = sessions();
  const claimed = claimLines();
  for (const s of all) {
    const env = join(s.dir, '.env');
    const port = s.isMain || !existsSync(env) ? undefined : /^PORT=(\d+)\s*$/m.exec(readFileSync(env, 'utf8'))?.[1];
    const cards = s.cards;
    const on = s.branch && port ? onOf(s.branch) : '';
    const mark = s.isMain ? '' : s.state === 'locked' ? '  locked' : s.state === 'spec saved' ? '  merged with a local spec' : s.state === 'merged' ? '  finished (merged)' : s.state === 'uncommitted' ? '  uncommitted work' : '';
    const shown = cards.length ? `  card${cards.length > 1 ? 's' : ''} ${cards.map((c) => `#${c}`).join(', ')}` : '';
    console.log(`${s.row}${port ? `  port ${port}` : ''}${shown}${on ? `  on ${on}` : ''}${mark}${claimed.get(s.branch) ? `\n${claimed.get(s.branch)}` : ''}`);
  }
  const odd = strangers(all);
  if (odd.length) console.log(strangerNote(odd));
  if (all.some((s) => !s.isMain && s.state === 'merged')) console.log('\nFinished sessions can be taken away: node workflow/scripts/session.mjs --clean');
  console.log(`\nPorts in use by sessions: ${[...ports].sort().join(', ') || 'none'} (main uses ${MAIN_PORT}, see ${basename(main)}/.env)`);
  const s = mainState(false);
  if (FLOW === 'pr') { console.log('Pull request flow: review and merge each PR separately.'); return; }
  console.log(s.ahead.length ? `${waiting(s.ahead.length)} not pushed yet: node workflow/scripts/session.mjs --push` : 'No finished feature is waiting to be pushed.');
}

/** --beside with no topic: the session this folder is. */
function besideTopic() {
  const t = gitQuiet(process.cwd(), 'branch', '--show-current');
  if (!t || t === MAIN) throw new Error('Name the topic: node workflow/scripts/session.mjs --beside <topic> (this folder is the main folder).');
  return t;
}

const argv = process.argv.slice(2);
const [a, b] = argv;
const has = (flag) => argv.includes(flag);
const valueOf = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] ?? '' : undefined);
// a flag's text: empty when it is missing or the next word is another flag
const textOf = (flag) => { const v = valueOf(flag); return v === undefined ? undefined : v.startsWith('--') ? '' : v; };
// a prompt as typed, even when Git Bash made its leading / into a path (asTyped in session-adopt.mjs)
const promptOf = (flag) => asTyped(textOf(flag));
try {
  getSessionContext();
  if (a === '--list') list();
  else if (a === '--resume') resume(textOf('--resume'), textOf('--card'));
  else if (a === '--clean') clean(has('--yes'));
  else if (a === '--check-main') checkMain();
  else if (a === '--sync') sync();
  else if (a === '--commit-notes') commitNotes(textOf('--commit-notes'));
  else if (a === '--carry-notes' && b) carryNotes(b);
  else if (a === '--adopt') await adopt(valueOf('--card'), has('--approved'));
  else if (a === '--release') release();
  else if (a === '--chat' && textOf('--chat')) {
    const repos = linkedRepos(readConfig(main), main);
    const targets = resolveChatTargets(promptOf('--chat'), main, repos, textOf('--repo'));
    for (const t of targets) {
      if (!existsSync(t.dir)) throw new Error(`Linked repo "${t.alias}" folder not found: ${t.dir}`);
    }
    for (const t of targets) startAgent(t.dir, t.prompt, t.prompt, { repo: t.alias ?? '' });
  }
  else if (a === '--spawn') {
    const topic = b && !b.startsWith('--') ? b : undefined;
    const dir = topic ? folderOf(topic) : main;
    if (topic && !existsSync(dir)) throw new Error(`There is no session folder for "${topic}" (${dir}).`);
    spawnAgent(dir, topic ?? 'main', { task: textOf('--task'), stage: textOf('--stage'), builder: textOf('--builder'), profile: textOf('--profile'), agent: textOf('--agent'), model: textOf('--model'), effort: textOf('--effort'), prompt: promptOf('--prompt'), promptFile: textOf('--prompt-file') });
  }
  else if (a === '--connect') connect(b);
  else if (a === '--serve' && b) await serve(b, { lan: has('--lan'), copyData: has('--copy-data'), phone: has('--phone'), noUiLoop: has('--no-ui-loop') });
  else if (a === '--catch-up' && b) catchUpSession(b);
  else if (a === '--handover' && b) await handover(b);
  else if (a === '--push') push({ noChecks: has('--no-checks') });
  else if (a === '--merge' && b) await merge(b);
  else if (a === '--remove' && b) remove(b);
  else if (a === '--drop' && b) drop(b);
  else if (a === '--finish' && b) await finish(b, { noChecks: has('--no-checks'), keepCommits: has('--keep-commits'), partial: textOf('--partial'), subject: textOf('--subject'), body: textOf('--body') });
  else if (a === '--beside') await beside(b && !b.startsWith('--') ? b : besideTopic());
  else if (a === '--link') linkRepo(b, argv[2], false);
  else if (a === '--unlink') linkRepo(b, argv[2], true);
  else if (a === '--restack' && b) { if (!onOf(b)) console.log(`"${b}" is not built on another session.`); else if (!restack(b)) process.exit(1); }
  else if (a && !a.startsWith('--')) await make(a, valueOf('--card'), valueOf('--on'), promptOf('--start'), has('--anyway'), has('--approved'), has('--security'));
  else console.log('usage: node workflow/scripts/session.mjs <topic> [--card <n>[,<m>]] [--on <topic>] [--approved] [--start "<prompt>"] [--anyway] | --beside [<topic>] | --chat "<prompt>" [--repo <alias>] | --adopt [--card <n>] [--approved] | --release | --connect orca | --check-main | --sync | --commit-notes "<subject>" | --carry-notes <topic> | --serve <topic> [--lan] [--copy-data] [--phone] | --catch-up <topic> | --handover <topic> | --restack <topic> | --finish <topic> [--subject "<approved subject>"] [--body "<why>"] [--no-checks] [--keep-commits] [--partial "<what is left>"] | --push [--no-checks] | --merge <topic> | --remove <topic> | --drop spike-<topic> | --clean [--yes] | --list | --resume [<topic> | --card <n>]');
} catch (e) {
  console.error(e.stderr?.toString().trim() || e.message);
  process.exit(1);
}
