// What workflow/scripts/session.mjs gained after its first version: the main folder's own notes (--check-main, --commit-notes, --sync),
// and sessions built on another one (--on, --restack). Built on session-core.mjs. (--serve and --catch-up: session-live.mjs)
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { git, gitQuiet, main, folderOf, sameDir, mainState, waiting, looseMessage, catchUp, isAncestor, looseWork, stageLoose, mapScript, ensurePackages, npmRun, rebaseOn } from './session-core.mjs'; import { MAIN, ORIGIN_MAIN } from '../tools/lib/branch.mjs';
import { unlinkModules } from './session-stop.mjs';
import { readConfig } from '../tools/lib/config.mjs';
import { linkedRepos } from '../tools/lib/workspace.mjs';
import { appLines } from '../tools/lib/release.mjs';
import { rewriteJson } from '../tools/lib/jsonlayout.mjs';
import { cmd, standalone, inMode } from '../tools/lib/standalone.mjs';

/**
 * Docs and settings left in the main folder (by /docs, /lesson, /shape or the owner's own edits): any .md file, everything under
 * docs/ (the app map too), the workflow config, the Renovate policy and the agent's settings (notes.mjs). They are the owner's,
 * not a feature's, and go in as their own commit (--commit-notes).
 */
export { NOTE } from './notes.mjs';
import { NOTE } from './notes.mjs';

// untrimmed: a porcelain line can start with a space (" M file"), which git()'s trim would take off the first one
export const looseFiles = () => execFileSync('git', ['status', '--porcelain', '-uall'], { cwd: main, encoding: 'utf8' }).split('\n').filter(Boolean)
  .map((l) => l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, '')).filter((f) => !/^node_modules\/?$/.test(f));

export const notesMessage = (files) => `The main folder has docs and settings that are not committed yet (yours, not a feature's):\n${files.join('\n')}\n` +
  inMode`Commit them as their own commit first: node workflow/scripts/session.mjs --commit-notes "<Area: what changed>" (it runs the quick gate on them).`;

/**
 * Keeps what the feature took (workflow/tools/shipped.mjs --record: the size of the change against main, the days, the cards'
 * labels), while the session folder and its branch are still there. A record is never a reason to stop a finish: any failure is silent.
 */
export function recordShip(topic, dir, card, subject) {
  try {
    const args = standalone?.cliBin
      ? [standalone.cliBin, '--project', main, 'shipped', '--record', topic, '--dir', dir, ...(card ? ['--card', card] : []), '--subject', subject]
      : [join(main, 'workflow', 'tools', 'shipped.mjs'), '--record', topic, '--dir', dir, ...(card ? ['--card', card] : []), '--subject', subject];
    const said = execFileSync(process.execPath, args,
      { cwd: main, encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (said) console.log(said);
  } catch { console.warn(`Shipment metrics unavailable. Check ${cmd('shipped')} before relying on pilot counts.`); }
}

/**
 * Brings the main folder level with origin when nothing is in the way (/next and /work run it first), so what merged on GitHub
 * (an update Renovate merged by itself, a feature from elsewhere) is here without a command; then the packages it brought. Only a
 * fast-forward: uncommitted files or unpushed features with new commits on origin leave it as it is, said in one line.
 */
export function sync() {
  const s = mainState(false);
  if (s.loose.length) console.log(`main is not brought up to date: the main folder has ${s.loose.length} uncommitted file${s.loose.length === 1 ? '' : 's'} (they stay as they are).`);
  else if (s.behind && s.ahead.length) console.log(inMode`main is not brought up to date: it has ${waiting(s.ahead.length)} not pushed and origin moved too (node workflow/scripts/session.mjs --push replays them on top).`);
  else if (s.behind) catchUp(s);
  ensurePackages('after bringing main up to date');
}

/** The check /ship runs first: a main that is only behind origin is fast-forwarded; finished features that are not pushed are fine. */
export function checkMain() {
  const s = mainState(true);
  if (s.behind && s.ahead.length) catchUp(s);
  if (s.loose.length) { const files = looseFiles(); throw new Error(files.length && files.every((f) => NOTE.test(f)) ? notesMessage(files) : looseMessage(s.loose)); }
  catchUp(s);
  if (s.ahead.length) console.log(inMode`main has ${waiting(s.ahead.length)} not pushed yet (node workflow/scripts/session.mjs --push sends them).`);
  else if (!s.online) console.log('main is clean. This project is on this computer only.');
  else if (!s.behind) console.log('main is clean and level with origin/main.');
}

/**
 * Commits the docs and settings left in the main folder as ONE commit of their own, after the quick gate passes on them (a hand edit
 * that breaks a check is caught here, not by the next feature). Refuses when code is among them: that belongs in a session.
 */
export function commitNotes(subject) {
  if (!subject) throw new Error(inMode`Say what the commit is: node workflow/scripts/session.mjs --commit-notes "Docs: what changed"`);
  if (git(main, 'branch', '--show-current') !== MAIN) throw new Error('The main folder is not on main.');
  const files = looseFiles();
  if (!files.length) { console.log('The main folder has nothing to commit.'); return; }
  const code = files.filter((f) => !NOTE.test(f));
  if (code.length) throw new Error(`Only docs and settings go in this way; these are not:\n${code.join('\n')}\nMove them to a session (or ask the owner).`);
  const scripts = JSON.parse(readFileSync(join(main, 'package.json'), 'utf8')).scripts ?? {};
  if (mapScript(main)) npmRun(main, 'map', true); // a new doc changes the docs index
  if (scripts.gate) { console.log('npm run gate …'); if (!npmRun(main, 'gate', false)) throw new Error('The quick gate fails on these files: fix them, then run --commit-notes again. Nothing was committed.'); }
  stageLoose(main);
  git(main, 'commit', '-q', '-m', subject);
  console.log(`Committed ${files.length} file${files.length === 1 ? '' : 's'} on main: ${subject} (not pushed: --push sends it with the next feature).`);
}

/**
 * Stacked sessions: a session made with --on <base> starts from the base session's branch, so a card can be built on one that is
 * built but not finished (waiting for the owner's check). The base is kept with the branch (branch.<topic>.kitOn); when the base
 * is finished, --finish moves every session on it onto main (git rebase --onto main <where it forked>), and only then is the
 * stacked one finished in its turn. The fork point is kept too (kitFork), so a move that could not happen yet can be done later.
 */
export const onOf = (topic) => gitQuiet(main, 'config', '--get', `branch.${topic}.kitOn`);

export const branchExists = (name) => Boolean(gitQuiet(main, 'rev-parse', '--verify', '--quiet', `refs/heads/${name}`));

export const stackedOn = (base) => gitQuiet(main, 'config', '--get-regexp', '^branch\\..*\\.kiton$').split('\n').filter(Boolean)
  .map((l) => /^branch\.(.+)\.kiton (.+)$/i.exec(l)).filter((m) => m && m[2] === base).map((m) => m[1]);

export const forget = (topic) => { gitQuiet(main, 'config', '--unset', `branch.${topic}.kitOn`); gitQuiet(main, 'config', '--unset', `branch.${topic}.kitFork`); };

/**
 * Moves a session that was built on another one onto main, once that other one is finished. `oldTip` is the base's last commit
 * before its finish squashed it (the fork point is worked out from it and kept); without it, the kept fork point is used.
 * Returns false when it could not move now (uncommitted work, or a conflict), with what to do said; it never loses work.
 */
export function restack(topic, oldTip) {
  const dir = folderOf(topic);
  const base = onOf(topic);
  const fork = oldTip ? git(main, 'merge-base', topic, oldTip) : gitQuiet(main, 'config', '--get', `branch.${topic}.kitFork`);
  if (!fork) throw new Error(`"${topic}" does not say where it left "${base}". Move it by hand: cd "${dir}" && git rebase --onto main <the last commit of ${base} it has>`);
  git(main, 'config', `branch.${topic}.kitFork`, fork);
  // moved already (by hand after a conflict, or an earlier run): nothing left to do
  if (existsSync(dir) && isAncestor(dir, MAIN, 'HEAD')) { forget(topic); return true; }
  if (!existsSync(dir) || looseWork(dir)) {
    console.log(inMode`"${topic}" was built on "${base}" and still sits on it: commit its work, then run node workflow/scripts/session.mjs --restack ${topic}`);
    return false;
  }
  try { rebaseOn(dir, MAIN, `Moving "${topic}" onto main`, { mapConflicts: true, from: fork }); }
  catch (e) { console.log(inMode`${e.message}\nWhen that is solved: node workflow/scripts/session.mjs --restack ${topic}`); return false; }
  forget(topic);
  console.log(`"${topic}" was built on "${base}" and now sits on main.`);
  return true;
}

/**
 * For a project whose notes go in with the feature (`commits.notes: "with-feature"` in workflow/config/project.json, a project that allows
 * no commit of docs alone): the docs and settings left in the main folder move into the session folder, at the same paths, and the
 * main folder is put back as it was, so they are part of the feature's one commit. Code among them is refused, and so is a file
 * the session changed itself (it would be overwritten).
 */
export function carryNotes(topic) {
  const dir = folderOf(topic);
  if (!existsSync(dir)) throw new Error(`${dir} is not there.`);
  if (git(main, 'branch', '--show-current') !== MAIN) throw new Error('The main folder is not on main.');
  const status = execFileSync('git', ['status', '--porcelain', '-uall'], { cwd: main, encoding: 'utf8' }).split('\n').filter(Boolean)
    .map((l) => ({ code: l.slice(0, 2), file: l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, '') })).filter((x) => !/^node_modules\/?$/.test(x.file));
  if (!status.length) { console.log('The main folder has no notes to carry.'); return; }
  const code = status.filter((x) => !NOTE.test(x.file)).map((x) => x.file);
  if (code.length) throw new Error(`Only docs and settings are carried; these are not:\n${code.join('\n')}\nMove them to a session (or ask the owner).`);
  const clash = status.filter((x) => git(dir, 'status', '--porcelain', '--', x.file)).map((x) => x.file);
  if (clash.length) throw new Error(`The session changed these too, so carrying the main folder's would overwrite them:\n${clash.join('\n')}\nMerge them by hand first.`);
  for (const { code: c, file } of status) {
    const from = join(main, file), to = join(dir, file);
    if (existsSync(from)) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); } else rmSync(to, { force: true });
    // the main folder as it was: a changed or deleted file back from git, a new one taken away
    if (c === '??') rmSync(from, { force: true }); else git(main, 'checkout', '--', file);
  }
  console.log(`Carried ${status.length} note${status.length === 1 ? '' : 's'} into ../${basename(dir)}: they go in with the feature's commit (commits.notes: with-feature).`);
}

/** Temporarily links a sibling repo (project.repos) into a session worktree's package.json for local testing; refused at --finish. */
export function linkRepo(topic, alias, unlink = false) {
  if (!topic || !alias) throw new Error(inMode`usage: node workflow/scripts/session.mjs --${unlink ? 'unlink' : 'link'} <topic> <alias>`);
  const dir = folderOf(topic);
  if (!existsSync(dir) || sameDir(dir, main)) throw new Error(`Session "${topic}" not found (linking is only allowed in a session worktree, never in main).`);
  const pkgPath = join(dir, 'package.json');
  if (!existsSync(pkgPath)) throw new Error(`${dir} has no package.json.`);
  const rawPkg = readFileSync(pkgPath, 'utf8');
  const eol = rawPkg.includes('\r\n') ? '\r\n' : '\n';
  const pkg = JSON.parse(rawPkg);
  // Stored as JSON under branch.<topic>.kitLinks so git branch -D cleans it up and any alias/semver range is preserved intact
  const key = `branch.${topic}.kitLinks`;
  const readLinks = () => { try { return JSON.parse(gitQuiet(main, 'config', '--get', key) || '{}'); } catch { return {}; } };
  const saveLinks = (map) => {
    if (Object.keys(map).length) git(main, 'config', key, JSON.stringify(map));
    else try { git(main, 'config', '--unset', key); } catch { /* already unset */ }
  };
  const writePkg = (next) => {
    const formatted = rewriteJson(rawPkg.replace(/\r\n/g, '\n'), next);
    writeFileSync(pkgPath, eol === '\r\n' ? formatted.replace(/\n/g, '\r\n') : formatted);
  };
  const aliasKey = alias.toLowerCase();
  if (unlink) {
    const links = readLinks();
    const saved = links[aliasKey];
    if (!saved) throw new Error(`No saved link for "${alias}" on session "${topic}".`);
    if (pkg[saved.field]?.[saved.dep] !== undefined) pkg[saved.field][saved.dep] = saved.orig;
    writePkg(pkg);
    delete links[aliasKey];
    saveLinks(links);
    console.log(`Unlinked "${alias}" in ${topic}: restored "${saved.dep}": "${saved.orig}" in package.json.\n  Run "npm install" in ${dir} (or restore package-lock.json) before --finish.`);
    return;
  }
  const repos = linkedRepos(readConfig(main), main);
  const entry = repos.find((r) => r.alias.toLowerCase() === aliasKey);
  if (!entry) throw new Error(`Unknown linked repo "${alias}" (project.repos has: ${repos.map((r) => r.alias).join(', ') || 'none'}).`);
  if (!existsSync(entry.absPath)) throw new Error(`Linked repo "${alias}" not found at ${entry.absPath}.`);
  const matches = appLines(pkg, { name: entry.pkgName, repo: entry.repo, to: '0.0.0' });
  if (!matches.length) throw new Error(`${dir}/package.json does not depend on "${entry.pkgName ?? entry.repo ?? alias}".`);
  const { dep, from } = matches[0];
  const field = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].find((f) => pkg[f]?.[dep] === from);
  if (!field) throw new Error(`Could not locate "${dep}" in ${dir}/package.json.`);
  const links = readLinks();
  if (!links[aliasKey]) { links[aliasKey] = { field, dep, orig: from }; saveLinks(links); }
  // Unlink node_modules junction first so npm install in the worktree never mutates main's node_modules
  unlinkModules(dir);
  pkg[field][dep] = `file:${entry.absPath.replace(/\\/g, '/')}`;
  writePkg(pkg);
  console.log(`Linked "${alias}" locally in ${topic}: "${dep}" -> file:${entry.absPath.replace(/\\/g, '/')}\n  Run "npm install" in ${dir} to test locally. Remember to unlink (--unlink ${topic} ${alias}) and refresh package-lock.json before --finish.`);
}
