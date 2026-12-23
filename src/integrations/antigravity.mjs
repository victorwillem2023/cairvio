// Gemini / Antigravity integration adapter: .agents/hooks.json (PreInvocation + PreToolUse).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const META = {
  agent: 'antigravity',
  discoveryPaths: ['.agents/hooks.json', '.agents/skills.json', 'GEMINI.md'],
  commandFormat: 'cairvio stop-points --agy-prompt|--agy-tool|--agy-edit',
  hookSupport: 'full (PreInvocation, PreToolUse commands, input to running commands, edit tools)',
  userLevelViable: true,
  localExceptions: ['.agents/hooks.json in the project, or ~/.gemini/config/hooks.json for the whole computer (cairvio computer)'],
  limitations: 'Antigravity lets a step through when a hook crashes or times out, so the command itself answers "deny" when cairvio is missing or fails. A hook that takes over 30 seconds, or a computer without Node.js, still lets the step through.',
};

export const HOOK_FILES = ['.agents/hooks.json'];

// Since 1.5.25 Antigravity ignores a hook that fails, so a failure has to say "deny" itself. sh and cmd.exe both read this line.
const OR_DENY = ` || node -e "console.log(JSON.stringify({decision:'deny',reason:'Cairvio could not check this step, so it is refused. Ask the owner to run: cairvio doctor'}))"`;
/** The tools that run something or write a file. The last three are the names before Antigravity renamed them: it compares names as they are. */
const COMMANDS = 'run_command|manage_task';
const EDITS = 'edit_file|write_file|write_to_file|replace_file_content|multi_replace_file_content';

export function expectedHooks() {
  return {
    'stop-points': {
      PreInvocation: [{ command: 'cairvio stop-points --agy-prompt' }],
      PreToolUse: [
        { matcher: COMMANDS, hooks: [{ type: 'command', command: `cairvio stop-points --agy-tool${OR_DENY}` }] },
        { matcher: EDITS, hooks: [{ type: 'command', command: `cairvio stop-points --agy-edit${OR_DENY}` }] },
      ],
    },
  };
}

export function planFiles(context) {
  const want = expectedHooks();
  const file = join(context.worktreeRoot, '.agents/hooks.json');
  const existing = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const merged = { ...existing, ...want };
  return [{
    kind: 'write',
    path: '.agents/hooks.json',
    owner: 'integration',
    content: JSON.stringify(merged, null, 2) + '\n',
  }];
}

export function check(context) {
  const file = join(context.worktreeRoot, '.agents/hooks.json');
  if (!existsSync(file)) throw Error('Missing .agents/hooks.json. Run cairvio harness --sync --agent antigravity.');
  const actual = JSON.parse(readFileSync(file, 'utf8'));
  const sp = actual['stop-points'];
  const want = expectedHooks()['stop-points'];
  const hasPrompt = sp?.PreInvocation?.some(h => h.command === want.PreInvocation[0].command && !h.async && !h.if);
  const [hasTool, hasEdit] = want.PreToolUse.map(w => sp?.PreToolUse?.some(g => g.matcher === w.matcher &&
    g.hooks?.some(h => h.type === 'command' && h.command === w.hooks[0].command && !h.async && !h.if)));
  if (sp?.enabled === false || !hasPrompt || !hasTool || !hasEdit) {
    throw Error('Missing or changed Antigravity stop-points hooks in .agents/hooks.json.');
  }
  return 'Antigravity hook declarations match.';
}
