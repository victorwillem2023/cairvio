// The way in for the hooks `cairvio computer` puts on this computer. They run in any folder, before every step of an agent, and
// let everything through outside a Cairvio project, so this loads only what it needs.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { cdTo, joined } from '../payload/workflow/scripts/shell-words.mjs';
import { createdProjectIn, crossProjectMessage, hasFirstCommit } from '../payload/workflow/scripts/first-save.mjs';
import { needsWord } from '../payload/workflow/scripts/stop-shell.mjs';
import { createContext } from './project.mjs';

const tracks = (root, path) => {
  try { execFileSync('git', ['cat-file', '-e', `HEAD:${path}`], { cwd: root, windowsHide: true, stdio: 'ignore' }); return true; } catch { return false; }
};

/**
 * The Cairvio project a folder belongs to, or null. Found by looking for .git, not by asking git: git gives no answer inside
 * .git or in a repository of another user, and no answer may not mean "let it through". Only the repository's own cairvio.json
 * counts, so one put in a subfolder opens nothing.
 */
function projectOf(folder) {
  let root = resolve(folder);
  while (!existsSync(root) && dirname(root) !== root) root = dirname(root);
  root = realpathSync.native(root);
  while (!existsSync(join(root, '.git'))) { if (dirname(root) === root) return null; root = dirname(root); }
  if (existsSync(join(root, 'cairvio.json'))) return root;
  if (tracks(root, 'cairvio.json')) {
    throw Error(`cairvio.json was removed from ${root}, so its stop points can't be read, and agents wait here. The owner puts it back, or commits its removal themselves after cairvio eject.`);
  }
  return null;
}

/** Where git keeps the history of a folder: the same for a project and the folders of its sessions. */
const historyOf = (folder) => realpathSync(resolve(folder, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: folder, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim()));
/** The project the agent program says it was opened in. Git Bash can write C:\ as /c/. */
const opened = (from = process.env.CLAUDE_PROJECT_DIR) => {
  const folder = process.platform === 'win32' ? from?.replace(/^\/([a-z])(?=\/|$)/i, '$1:/') : from;
  return folder && existsSync(folder) ? projectOf(folder) : null;
};

/** Folders a shell command goes to: cd and pushd (by their PowerShell names too), git -C, --git-dir, --work-tree, --project, -WorkingDirectory, session.mjs and GIT_DIR/GIT_WORK_TREE. As far as they are written out. */
function foldersIn(command, cwd) {
  const out = [], joinedCmd = joined(command), vars = new Map();
  for (const m of joinedCmd.matchAll(/(?:^|[;\n&|]\s*)(?:(?:export|declare(?:\s+-[a-zA-Z]+)*|local)\s+)?(?:\$env:|\$)?([A-Za-z_]\w*)\s*=\s*("[^"]*"|'[^']*'|[^\s;&|]+)/g)) {
    const val = m[2].replace(/^["']|["']$/g, '');
    vars.set(m[1], val); vars.set(m[1].toLowerCase(), val);
  }
  const add = (raw) => {
    let to = raw.replace(/^(["'])(.*)\1$/, '$2').replace(/\$(?:env:|\{)?([A-Za-z_]\w*)\}?/gi, (m, k) => (/^(?:HOME|USERPROFILE)$/i.test(k) ? homedir() : vars.get(k) ?? vars.get(k.toLowerCase()) ?? m)).replace(/^~(?=[\\/]|$)/, () => homedir());
    if (process.platform === 'win32') to = to.replace(/^\/([a-z])(?=\/|$)/i, '$1:/'); // Git Bash writes C:\ as /c/
    to = to.replace(/[\\/]\.git[\\/]?$/, '');
    out.push(resolve(out.at(-1) ?? cwd, to), resolve(cwd, to));
  };
  for (const m of joinedCmd.matchAll(/(?:(?:^|[\s;&|({"'])(?:cd|chdir|pushd|sl|(?:Set|Push)-Location)(?:\s+(?:--|\/d|-StackName\s+\S+|-\w+(?![\w:])))*(?:\s+-\w+:\s*|\s+)|\s--(?:git-dir|work-tree|project)[=\s]\s*|\s-WorkingDirectory[:=\s]\s*|(?:^|[\s;&|({"'])GIT_(?:DIR|WORK_TREE)=|(?:^|[\s;&|({])(?:set-item|si)\s+(?:-Path\s+)?env:\\?GIT_(?:DIR|WORK_TREE)\s+(?:-Value\s+)?)("[^"]+"|'[^']+'|[^\s;&|)"']+)/gi)) add(m[1]);
  for (const m of joinedCmd.matchAll(/(?:\s-C(?:\s+|=)|[\s:=]["']-C(?:\s+|["']\s*,\s*))("[^"]+"|'[^']+'|[^\s;&|)"']+)/g)) add(m[1]);
  for (const m of joinedCmd.matchAll(/(?:^|[\s;&|({])("[^"]*[\\/]workflow[\\/]scripts[\\/]session\.mjs"|'[^']*[\\/]workflow[\\/]scripts[\\/]session\.mjs'|[^\s;&|)"']*[\\/]workflow[\\/]scripts[\\/]session\.mjs)(?=[\s;&|)]|$)/gi)) add(resolve(cwd, m[1].replace(/^["']|["']$/g, ''), '../../..'));
  return out;
}

const PATCH_PATH = /^([ \t]*\*\*\* (?:Add File|Update File|Delete File|Move to): )(.+)$/gm;

/** A hook event from the computer's own hooks: where to judge it and its text, or null when no Cairvio project is involved. */
export function everywhereEvent(start, text = readFileSync(0, 'utf8')) {
  const input = JSON.parse(text);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a hook event.');
  // Antigravity names its folders apart, and leaves cwd empty at times
  const cwd = [input.cwd, ...(Array.isArray(input.workspacePaths) ? input.workspacePaths : [])].find(f => typeof f === 'string' && f && existsSync(f)) ?? start;
  const agy = 'conversationId' in input || 'toolCall' in input;
  const tool = (agy ? input.toolCall?.args : input.tool_input) ?? {};
  const pathKey = (agy ? ['Path', 'TargetFile', 'file_path', 'path'] : ['file_path', 'notebook_path']).find(k => tool[k] != null);
  const target = tool[pathKey];
  const commandKey = agy ? ['CommandLine', 'command', 'Input'].find(k => tool[k] != null) : 'command';
  let command = typeof tool[commandKey] === 'string' ? tool[commandKey] : '';
  // where Antigravity runs it counts too, as if the agent had typed the cd itself
  if (agy && command && typeof tool.Cwd === 'string' && resolve(cwd, tool.Cwd) !== resolve(cwd)) command = cdTo(resolve(cwd, tool.Cwd)) + command;
  if (agy) text = JSON.stringify({ ...input, cwd, ...(command ? { toolCall: { ...input.toolCall, args: { ...tool, [commandKey]: command } } } : {}) });
  const patched = input.tool_name === 'apply_patch' ? [...command.matchAll(PATCH_PATH)].map(m => resolve(cwd, m[2].trim())) : [];
  const here = projectOf(cwd);
  if (here) {
    try { const context = createContext(cwd); if (context.projectRoot === here) return { start: cwd, text, context }; } catch { /* judged from the project's own folder below */ }
  }
  // an agent that stands outside, or in an odd corner of the project, may still write in it
  const reaches = patched.length ? patched.map(dirname) : typeof target === 'string' && target ? [dirname(resolve(cwd, target))] : foldersIn(command, cwd);
  let root = here;
  for (const folder of reaches) root ??= projectOf(folder);
  // the owner's words count for the project the agent program was opened in, also while its shell stands elsewhere
  if (!root && typeof input.prompt === 'string') root = opened();
  if (!root && !here && command && !patched.length && needsWord(command)) {
    const made = createdProjectIn(command, cwd);
    if (made) throw Error(crossProjectMessage(made, cwd, { unborn: true }));
  }
  if (!root) return null;
  if (!here && command && !patched.length && needsWord(command)) {
    throw Error(crossProjectMessage(root, cwd, { unborn: !hasFirstCommit(root) }));
  }
  const moved = { ...tool, ...(command ? { [commandKey]: command } : {}) };
  if (typeof target === 'string' && target) moved[agy ? pathKey : 'file_path'] = resolve(cwd, target);
  if (patched.length) moved.command = command.replace(PATCH_PATH, (_, head, path) => head + resolve(cwd, path.trim()));
  return { start: root, text: JSON.stringify({ ...input, cwd: root, ...(input.tool_input ? { tool_input: moved } : {}), ...(input.toolCall ? { toolCall: { ...input.toolCall, args: moved } } : {}) }) };
}

/**
 * A hook event of a project whose agent stands outside git for a moment, like in the folder Cairvio keeps for the session. Judged from the
 * project the agent program names (`from`), as if the agent had typed the cd itself, so what the owner says still arrives. Null when
 * that isn't so, and then the step is refused as before.
 */
export function outsideEvent(mode, start, from, text) {
  const input = JSON.parse(text);
  const cwd = resolve(typeof input?.cwd === 'string' && input.cwd ? input.cwd : start);
  const root = opened(from);
  if (!root || !['--prompt', '--tool', '--edit'].includes(mode) || !existsSync(cwd) || projectOf(cwd)) return null;
  const tool = input.tool_input ?? {}, moved = { ...tool };
  if (mode === '--tool') {
    if (typeof tool.command !== 'string') return null;
    if (needsWord(tool.command)) throw Error(`Stop point: a commit or push is made from the project's folder. Go there first: cd "${root}".`);
    moved.command = cdTo(cwd) + tool.command;
  }
  const key = ['file_path', 'notebook_path'].find(k => typeof tool[k] === 'string' && tool[k]);
  if (mode === '--edit' && !key) return null;
  if (key) moved[key] = resolve(cwd, tool[key]);
  // a file of another project stays refused; one in a session's folder of this project is judged from here
  const at = key ? projectOf(dirname(moved[key])) : null;
  if (at && at !== root && historyOf(at) !== historyOf(root)) return null;
  return { start: root, text: JSON.stringify({ ...input, cwd: root, ...(input.tool_input ? { tool_input: moved } : {}) }) };
}

/** Antigravity needs an answer in words, also outside a project: no answer counts as a hook that failed. True when one was given. */
export function agyAnswer(mode, refused) {
  const step = mode === '--agy-tool' || mode === '--agy-edit';
  if (!step && (refused || mode !== '--agy-prompt')) return false;
  console.log(JSON.stringify(!step ? {} : refused ? { decision: 'deny', reason: refused.message } : { decision: 'allow' }));
  return true;
}
