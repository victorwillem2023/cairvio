#!/usr/bin/env node
// The kit's stop points, held by agent hooks instead of by the skills' wording alone (.claude/settings.json, .agents/hooks.json):
// a commit waits for the owner's own "done" and a push for the owner's own "push".
//   node workflow/scripts/stop-points.mjs --prompt       (Claude Code UserPromptSubmit) note the owner's words
//   node workflow/scripts/stop-points.mjs --tool         (Claude Code PreToolUse, Bash) refuse commit/push without that word (exit 2)
//   node workflow/scripts/stop-points.mjs --edit         (Claude Code PreToolUse, Edit/Write) refuse code in main / owner files (exit 2)
//   node workflow/scripts/stop-points.mjs --agy-prompt   (Antigravity PreInvocation) note lastUserInput on invocationNum 0; stdout {}
//   node workflow/scripts/stop-points.mjs --agy-tool     (Antigravity PreToolUse, run_command) exit 0 with { decision: "allow" } or { decision: "deny", reason }
//   node workflow/scripts/stop-points.mjs --agy-edit     (Antigravity PreToolUse, edit/write tools) exit 0 with { decision: "allow" } or { decision: "deny", reason }
//   node workflow/scripts/stop-points.mjs --status       what is noted now
// Where the owner's words are read: in Claude Code, from the chat's own transcript (`transcript_path` in the hook's input: the
// person's messages as Claude Code recorded them, never a tool's output), so a file the agent writes cannot say "done" for the
// owner. The note in git's own folder (one entry per chat) is only for agents that give no transcript (OpenCode's plugin).
// What this is: a stop for an agent that would commit by mistake or take a shortcut, not a lock against one that sets out to
// get around it with the same shell; the lock for that is on GitHub (branch protection, a required review: workflow/tools/README.md).
// A refused command says why, so the agent stops and asks; the owner's own terminal is never held.
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { saidInPrompt, typedPrint, notedFromTranscript } from './owner-words.mjs';
import { GUARD_PATHS, homeGuards, finishes, needsWords, ownersOnly, pluginFolder, deniedShell, siblingShell } from './stop-shell.mjs';
export { saidInPrompt, typedPrint, notedFromTranscript, typedText } from './owner-words.mjs';
export { needsWord, ownersOnly, deniedShell, siblingShell } from './stop-shell.mjs';
import { cdTo, escapesRead, windowsDrive, withoutComments } from './shell-words.mjs';
import { existsSync, lstatSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOTE } from './notes.mjs';
import { pushesMain, whereOf } from './push-target.mjs';
import { otherProjectCommit } from './first-save.mjs';
import { verifySaveScope } from './save-scope.mjs';

/** How long the owner's word holds: a "done" said this morning does not commit tonight's next feature. */
export const HOLDS_MS = 3 * 60 * 60 * 1000;

/** The verdict on a command, given what the owner said and when: { ok, why }. */
export function verdict(asWritten, noted, now = Date.now(), ctx = {}) {
  const command = withoutComments(asWritten), inBash = escapesRead(command), first = looked(command, noted, now, ctx);
  return first.ok && inBash !== command ? looked(inBash, noted, now, ctx) : first;
}

function looked(command, noted, now, ctx) {
  const isStandalone = Boolean(ctx.standalone);
  const mine = ownersOnly(command, { standalone: isStandalone, cwd: ctx.cwd, roots: ctx.worktrees });
  if (mine) return { ok: false, why: `Refused: ${mine}. It is the owner's to write: tell them what it waits for, or what you would change and why (a sign-off: ${isStandalone ? 'cairvio skill guide SENSITIVE' : 'workflow/guides/SENSITIVE.md'}). (${isStandalone ? 'cairvio stop-points' : 'workflow/scripts/stop-points.mjs'})` };
  const denied = deniedShell(command, { standalone: isStandalone, pulls: ctx.pulls });
  if (denied) return { ok: false, why: `Refused: ${denied}. (${isStandalone ? 'cairvio stop-points' : 'workflow/scripts/stop-points.mjs'})` };
  const sib = siblingShell(command, ctx);
  const by = isStandalone ? 'cairvio stop-points' : 'workflow/scripts/stop-points.mjs';
  if (sib) return { ok: false, why: `Refused: ${sib}. (${by})` };
  const asked = needsWords(command);
  // where work goes through a pull request, a push onto main is the merge itself
  const ontoMain = ctx.pulls && asked.includes('push') && !asked.includes('merge') && pushesMain(command, ctx.where);
  const words = ontoMain ? ['merge', ...asked] : asked;
  if (!words.length) return { ok: true };
  // with pull requests a finish also puts the work on GitHub, so it waits for both words
  const word = [...words, ...(ctx.pulls && finishes(command) ? ['push'] : [])].find((w) => !(noted?.[w] && now - noted[w] <= HOLDS_MS));
  if (!(ctx.pulls && finishes(command) && word === 'push')) {
    const otherProj = otherProjectCommit(command, ctx);
    if (otherProj) return { ok: false, why: `${otherProj} (${by})` };
  }
  if (!word) {
    if (words.includes('commit') && noted?.scope) {
      const bad = verifySaveScope(command, noted.scope, ctx);
      if (bad) return { ok: false, why: `${bad} (${by})` };
    }
    return { ok: true };
  }
  const say = { push: '"push"', merge: '"merge it" (or "put it on main"; "done" and "push" only open the pull request)', commit: '"save it" (or "done", "commit")' }[word];
  return { ok: false, why: `Stop point: this ${word} waits for the owner. They have not said ${say} in this chat in the last ${HOLDS_MS / 3600000} hours.${ontoMain && word === 'merge' ? ' It reads as a push onto main. If it is about a branch, name it: git push origin <branch>.' : ''} Hand the change over as the skill says and ask; do not try another way to ${word}. (${by})` };
}

/**
 * The verdict on an agent's Edit or Write of `file` (absolute) in a project whose main folder is `main`: null when it may, else
 * why not. Owner-only files (SIGNOFFS.md, SIGNERS.md, workflow/levels.json, workflow/loosened-ok.json, .git/workflow-said.json)
 * are refused everywhere, even in a session folder or with mainEdits. Other code is written only in a session folder; the main
 * folder takes docs and settings (notes.mjs). A file outside the main folder, one git ignores, or `session.mainEdits: true` passes.
 */
export function editVerdict(main, file, { ignored = false, mainEdits = false, worktree = '', worktrees = [], standalone = false } = {}) {
  if (!file) return null;
  const norm = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '');
  const at = norm(file);
  const relIn = (dir) => {
    if (!dir) return null;
    const r = norm(dir);
    return at.toLowerCase().startsWith(`${r.toLowerCase()}/`) ? at.slice(r.length + 1) : null;
  };
  if (/(?:^|\/)\.git\/workflow-said\.json$/i.test(at)) {
    return `Refused: the stop points' note (.git/workflow-said.json) is written only by the hook, from what the owner types. (${standalone ? 'cairvio stop-points' : 'workflow/scripts/stop-points.mjs'})`;
  }
  if (homeGuards().some((g) => at.toLowerCase() === g || at.toLowerCase().startsWith(`${g}/`))) return `Refused: ${at} keeps Cairvio's stop-point hooks working on this computer and is protected. Ask the owner to change it.`;
  if (at.toLowerCase().startsWith(`${pluginFolder()}/`)) return `Refused: ${at} is Cairvio's copy of a plugin the owner may have switched on. Change the folder it was made from, and add that again.`;
  for (const dir of [...worktrees, worktree, main]) {
    const r = relIn(dir)?.toLowerCase();
    if (!r) continue;
    if (r === '.cairvio/levels.json' || r === '.cairvio/loosened-ok.json') return 'Refused: ' + r + ' is owner-controlled.';
    if (GUARD_PATHS.includes(r)) return `Refused: ${relIn(dir)} keeps Cairvio's stop-point hooks working and is protected. Ask the owner to change it or run cairvio sync.`;
    if (r === 'docs/company/signoffs.md' || r === 'docs/company/signers.md') return `Refused: ${relIn(dir)} is written only by \`${standalone ? 'cairvio signoff' : 'npm run signoff'}\`, in the owner's own terminal. (${standalone ? 'cairvio stop-points' : 'workflow/scripts/stop-points.mjs'})`;
    if (r === 'workflow/levels.json') return 'Refused: workflow/levels.json is the owner\'s (how strict the gate is). Propose the change and let the owner make it. (workflow/scripts/stop-points.mjs)';
    if (r === 'workflow/loosened-ok.json') return `Refused: workflow/loosened-ok.json is the owner's (the rule loosenings they accepted, written by \`${standalone ? 'cairvio gate --ok-loosened' : 'npm run gate -- --ok-loosened'}\` in their own terminal). (workflow/scripts/stop-points.mjs)`;
  }
  if (worktree && main && norm(worktree).toLowerCase() !== norm(main).toLowerCase()) {
    const cur = norm(worktree).toLowerCase(), m = norm(main).toLowerCase();
    for (const dir of worktrees) {
      const n = norm(dir).toLowerCase();
      if (!n || n === m || n === cur) continue;
      const sibRel = relIn(dir);
      if (sibRel) return `Refused: ${sibRel} is in another session folder (${basename(norm(dir))}). Stay in your own session folder; do not edit a sibling session's worktree. (${standalone ? 'cairvio stop-points' : 'workflow/scripts/stop-points.mjs'})`;
    }
  }
  if (!main || mainEdits) return null;
  const rel = relIn(main);
  if (!rel || NOTE.test(rel)) return null;
  if (typeof ignored === 'function' ? ignored() : ignored) return null; // asked of git only here, because starting it takes time
  // a Cairvio project starts sessions with its own command and has no mainEdits setting
  if (standalone) return `Refused: ${rel} is code in the main folder. Code is written only in a session folder (\`cairvio work <topic>\`, then every path under ../<prefix>-<topic>); the main folder takes docs and settings only. If you are building in this chat, write the same file under the session folder instead.`;
  return `Refused: ${rel} is code in the main folder. Code is written only in a session folder (\`node workflow/scripts/session.mjs <topic>\`, then every path under ../<prefix>-<topic>); the main folder takes docs and settings only. If you are building in this chat, write the same file under the session folder instead. (workflow/scripts/stop-points.mjs; a project that edits code here sets "session": { "mainEdits": true } in workflow/config/sessions.json)`;
}

const noteFile = (cwd) => {
  try { return join(resolve(cwd, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()), 'workflow-said.json'); } catch { return null; }
};
const readNote = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };

/** Whose word it is: the chat (its session id), else the folder; one chat's "done" never commits another chat's work. */
export function noteKey(input, cwd) {
  if (input?.session_id) return `session:${input.session_id}`;
  try {
    return `folder:${execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()}`;
  } catch { return `folder:${resolve(cwd)}`; }
}

/** The note after the owner's message: their words set, a "wait" clears, and notes older than the hold are dropped. */
export function nextNote(all, key, said, now = Date.now(), print = null) {
  const fresh = (v) => Math.max(v.commit ?? 0, v.push ?? 0, v.merge ?? 0, ...(v.typed ?? []).map((t) => t.at ?? 0)) > now - HOLDS_MS;
  const kept = Object.fromEntries(Object.entries(all ?? {}).filter(([, v]) => v && typeof v === 'object' && fresh(v)));
  // what the person typed, by its fingerprint, for the tool hook to check the transcript against (the last few hours, at most 200)
  const typed = [...(kept[key]?.typed ?? []).filter((t) => t.at > now - HOLDS_MS), ...(print ? [{ h: print, at: now }] : [])].slice(-200);
  const scope = said.clear ? undefined : said.commit ? said.scope : kept[key]?.scope;
  const words = said.clear ? {} : { commit: kept[key]?.commit, push: kept[key]?.push, merge: said.noMerge ? undefined : kept[key]?.merge, ...(said.commit ? { commit: now } : {}), ...(said.push ? { push: now } : {}), ...(said.merge ? { merge: now } : {}), ...(scope ? { scope } : {}) };
  const mine = Object.fromEntries(Object.entries({ ...words, ...(typed.length ? { typed } : {}) }).filter(([, v]) => v != null));
  if (Object.keys(mine).length) kept[key] = mine; else delete kept[key];
  return kept;
}

function worktreesOf(dirs) {
  for (const d of dirs) {
    if (!d || !existsSync(d)) continue;
    try {
      const out = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const list = out.split(/\r?\n/).filter((l) => l.startsWith('worktree ')).map((l) => l.slice('worktree '.length).trim()).filter(Boolean);
      if (list.length) return list;
    } catch { /* try next candidate directory */ }
  }
  return [];
}

const SEP_RE = process.platform === 'win32' ? /[\\/]+/ : /\/+/;
const realExisting = (p) => { try { return (realpathSync.native ?? realpathSync)(p); } catch { return resolve(p); } };

function followPath(base, target, budget = { left: 40 }, followLast = true, baseReady = false) {
  // Win32 collapses '..' lexically before expanding junctions/symlinks; POSIX expands symlinks before '..'
  const src = process.platform === 'win32' ? resolve(base, target) : target;
  const root = isAbsolute(src) ? parse(src).root : '';
  let cur = root ? realExisting(root) : (baseReady ? resolve(base) : followPath(parse(resolve(base)).root, resolve(base), budget, true, true));
  const parts = (root ? src.slice(root.length) : src).split(SEP_RE).filter((s) => s && s !== '.');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === '..') { cur = dirname(cur); continue; }
    const next = join(cur, part);
    const last = i === parts.length - 1;
    try {
      if (lstatSync(next).isSymbolicLink() && budget.left > 0 && (followLast || !last)) {
        budget.left -= 1;
        cur = followPath(cur, readlinkSync(next), budget, followLast || !last, true);
        continue;
      }
      cur = last && !followLast ? next : realExisting(next);
    } catch { cur = next; }
  }
  return cur;
}

function checkEdit(cwd, target, standalone = false, listed = null) {
  if (!target) return null;
  const entryFile = followPath(cwd, target, { left: 40 }, false);
  const file = followPath(cwd, target, { left: 40 }, true);
  // try cwd, the hook's own repo root (in case input.cwd is a multi-repo parent folder), and the target file's existing ancestor
  const hookRoot = basename(process.cwd()) === '.agents' ? resolve(process.cwd(), '..') : process.cwd();
  let ancestor = resolve(file, '..');
  while (ancestor && !existsSync(ancestor)) { const p = resolve(ancestor, '..'); if (p === ancestor) break; ancestor = p; }
  const worktrees = (listed ?? worktreesOf([cwd, hookRoot, ancestor])).map(realExisting);
  const main = worktrees[0] ?? null;
  const cwdReal = realExisting(cwd).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const worktree = worktrees.find((w) => { const n = w.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); return cwdReal === n || cwdReal.startsWith(`${n}/`); }) ?? '';
  if (!main) return editVerdict('', entryFile) ?? (file !== entryFile ? editVerdict('', file) : null); // still catches .git/workflow-said.json outside any discovered repo
  const hasSessions = existsSync(join(main, 'workflow', 'scripts', 'session.mjs'));
  let mainEdits = !standalone && !hasSessions;
  if (!standalone && hasSessions) {
    // read here, not through lib/config.mjs: the hook loads nothing it can do without, since a hook that cannot start lets
    // everything through (mainEdits has no kit default, so the project's own file is the whole answer)
    for (const at of ['workflow/config/sessions.json', 'workflow/config.json']) {
      try { mainEdits = JSON.parse(readFileSync(join(main, at), 'utf8')).session?.mainEdits === true; break; } catch { /* the next, else the default */ }
    }
  }
  const isIgnored = (p) => { try { execFileSync('git', ['check-ignore', '-q', p], { cwd: main, stdio: 'ignore' }); return true; } catch { return false; } };
  return editVerdict(main, entryFile, { ignored: () => isIgnored(entryFile), mainEdits, worktree, worktrees, standalone })
    ?? (file !== entryFile ? editVerdict(main, file, { ignored: () => isIgnored(file), mainEdits, worktree, worktrees, standalone }) : null);
}

/** Whether the project sends its work through pull requests, read here for the same reason as mainEdits above. */
function worksWithPulls(root) {
  for (const at of ['cairvio.json', 'workflow/config/sessions.json', 'workflow/config.json']) {
    try { return JSON.parse(readFileSync(join(root, at), 'utf8')).session?.flow === 'pr'; } catch { /* the next, else straight to main */ }
  }
  return false;
}

/** The main folders of the other projects a command goes to first (cd, --project). */
const elsewhere = (command, cwd) => [...`${command}\n${escapesRead(command)}`.matchAll(/(?:\b(?:cd|chdir|pushd|set-location|sl)(?:\s+(?:\/d|-(?:Literal)?Path))?\s+|--project[\s=]+)("[^"]+"|'[^']+'|[^\s;&|]+)/gi)]
  .flatMap(([, to]) => { const at = followPath(cwd, windowsDrive(to.replace(/^["']|["']$/g, ''))); return existsSync(at) ? [worktreesOf([at])[0] ?? at] : []; });

/** Where a command stands: the project's folders, the session's own one, and whether its work goes through pull requests. */
function standsAt(command, cwd, worktrees, standalone) {
  const plainly = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const wts = worktrees.map(realExisting), here = realExisting(cwd), hereN = plainly(here), root = wts[0] ?? cwd;
  // the session's own folder: the one the agent was opened in, else the one its shell stands in, which it may have walked to
  const from = process.env.CLAUDE_PROJECT_DIR ? plainly(realExisting(process.env.CLAUDE_PROJECT_DIR)) : '';
  const opened = wts.slice(1).find((w) => plainly(w) === from);
  const worktree = opened ?? wts.find((w) => hereN === plainly(w) || hereN.startsWith(`${plainly(w)}/`)) ?? '';
  const c = command ?? '', publishes = finishes(c) || /\bpush\b|git\/refs\//i.test(c) || /\bcode\b/.test(c);
  return {
    main: wts[0] ?? '', worktree, worktrees: wts, cwd: here, sure: Boolean(opened), real: (p) => followPath(cwd, p), standalone,
    where: whereOf(cwd, root, followPath), pulls: publishes && [root, ...elsewhere(c, cwd)].some(worksWithPulls),
  };
}

// Antigravity's PreToolUse must answer with a decision: {} is taken as a refusal. "allow" still leaves its own approval rules in force
const AGY_ALLOW = { decision: 'allow' };
const agyReply = (obj) => { process.stdout.write(`${JSON.stringify(obj)}\n`); process.exit(0); };

// started through a link to its folder it has another name, and it has to hold there too
const realOf = (path) => { try { return realpathSync(path); } catch { return resolve(path); } };
if (process.argv[1] && [resolve(process.argv[1]), realOf(process.argv[1])].includes(fileURLToPath(import.meta.url))) {
  const mode = process.argv[2];
  let input = {};
  try { input = mode === '--status' ? {} : JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { /* no input: nothing to hold */ }
  runHook(mode, input);
}

/** `asked`: what git already said about one folder ({ folder, gitDir, worktrees }), so it isn't started again for the same question. */
export function runHook(mode, input, strict = false, asked = null) {
  const agy = mode === '--agy-prompt' || mode === '--agy-tool' || mode === '--agy-edit';
  // the folder the agent says the command runs in, else the hook's own (Antigravity runs hooks from .agents/, so step up when cwd is omitted)
  const cwd = input.cwd && existsSync(input.cwd) ? input.cwd : agy && basename(process.cwd()) === '.agents' ? resolve(process.cwd(), '..') : process.cwd();
  const known = asked?.worktrees?.length && realExisting(cwd) === asked.folder ? asked : null;
  if (mode === '--codex') {
    const refuse = (why) => { process.stderr.write(why + '\n'); process.exit(2); };
    if (!input.session_id) refuse('Missing Codex session id.');
    if (input.hook_event_name === 'UserPromptSubmit') {
      mode = '--prompt';
      // Skill arguments are topics, never approval. Store only the session note.
      if (/^\s*\$/.test(input.prompt)) input.prompt = '/skill';
    } else if (input.tool_name === 'apply_patch') {
      const paths = [...String(input.tool_input?.command).matchAll(/^[ \t]*\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)];
      if (!paths.length) refuse('Unable to verify Codex patch paths.');
      for (const [, path] of paths) {
        const why = checkEdit(cwd, path.trim(), strict, known?.worktrees);
        if (why) refuse(why);
      }
      process.exit(0);
    } else if (input.tool_name === 'Bash' && typeof input.tool_input?.command === 'string') {
      mode = '--tool';
      // Codex rollouts differ from Claude transcripts. Use the UserPromptSubmit note for this session.
      delete input.transcript_path;
    } else refuse('Unsupported Codex hook input.');
  }
  if (mode === '--edit' || mode === '--agy-edit') {
    const args = agy ? (input.toolCall?.args ?? {}) : (input.tool_input ?? {});
    const target = agy ? (args.Path ?? args.TargetFile ?? args.file_path ?? args.path) : (args.file_path ?? args.notebook_path);
    const why = checkEdit(cwd, target, strict, known?.worktrees);
    if (agy) agyReply(why ? { decision: 'deny', reason: why } : AGY_ALLOW);
    if (why) { process.stderr.write(`${why}\n`); process.exit(2); }
    process.exit(0);
  }
  // Antigravity PreInvocation fires on every model call in a turn; only invocation 0 carries a new user turn
  if (mode === '--agy-prompt' && input.invocationNum != null && input.invocationNum !== 0) agyReply({});
  // a helper has a chat of its own under the person's: its "user" is the agent that started it, so nothing said there is the person's word
  const helper = agy && Boolean(input.rootConversationId) && input.rootConversationId !== input.conversationId;
  if (mode === '--agy-prompt' && helper) agyReply({});
  const file = (known ? join(known.gitDir, 'workflow-said.json') : noteFile(cwd)) ?? noteFile(process.cwd());
  if (strict && !file) throw Error('Cannot locate Git approval records.');
  if (!file) { if (agy) agyReply(mode === '--agy-tool' ? AGY_ALLOW : {}); process.exit(0); } // not in a git repository: nothing to hold
  const all = existsSync(file) ? readNote(file) : {};
  const key = noteKey(agy ? { session_id: input.rootConversationId || input.conversationId } : input, cwd);
  if (mode === '--prompt' || mode === '--agy-prompt') {
    const prompt = agy ? input.lastUserInput : input.prompt;
    if (!agy || (typeof prompt === 'string' && prompt.trim())) {
      // every message is noted by its fingerprint (the tool hook counts only those in the transcript); its words, when it has some
      writeFileSync(file, `${JSON.stringify(nextNote(all, key, saidInPrompt(prompt), Date.now(), typedPrint(prompt)))}\n`);
    }
    if (agy) agyReply({});
    process.exit(0);
  }
  if (mode === '--tool' || mode === '--agy-tool') {
    // Claude Code & Antigravity: the owner's words from the chat's transcript; another agent (no transcript): the note its hook/plugin wrote
    const tpath = helper ? null : agy ? input.transcriptPath : input.transcript_path;
    const transcript = tpath && existsSync(tpath) ? readFileSync(tpath, 'utf8') : null;
    const typed = new Set((all[key]?.typed ?? []).map((t) => t.h));
    // manage_task types into a command that runs already, such as a shell
    const args = input.toolCall?.args ?? {};
    let command = agy ? (args.CommandLine ?? args.command ?? args.Input ?? '') : input.tool_input?.command;
    // where Antigravity runs it counts too, as if the agent had typed the cd itself
    if (agy && command && typeof args.Cwd === 'string' && resolve(cwd, args.Cwd) !== resolve(cwd)) {
      const cd = cdTo(resolve(cwd, args.Cwd));
      if (!command.startsWith(cd)) command = cd + command;
    }
    const v = verdict(command, transcript != null ? notedFromTranscript(transcript, typed) : all[key], Date.now(), standsAt(command, cwd, known?.worktrees ?? worktreesOf([cwd]), strict));
    if (agy) agyReply(v.ok ? AGY_ALLOW : { decision: 'deny', reason: v.why });
    if (!v.ok) { process.stderr.write(`${v.why}\n`); process.exit(2); }
    process.exit(0);
  }
  if (mode === '--status') {
    const age = (t) => (t ? `${Math.round((Date.now() - t) / 60000)} minutes ago` : 'not said');
    const rows = Object.entries(all).map(([k, v]) => `${k}: commit ${age(v?.commit)}; push ${age(v?.push)}; merge ${age(v?.merge)}`);
    console.log(`${rows.length ? rows.join('\n') : 'nothing noted'}\n(each holds ${HOLDS_MS / 3600000} hours, for its own chat only; in Claude Code and Antigravity the hook reads the chat's transcript instead)`);
    process.exit(0);
  }
  console.error('usage: node workflow/scripts/stop-points.mjs --prompt | --tool | --edit | --agy-prompt | --agy-tool | --agy-edit | --status');
  process.exit(1);
}
