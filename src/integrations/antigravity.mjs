// Gemini / Antigravity integration adapter: .agents/hooks.json (PreInvocation + PreToolUse).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const META = {
  agent: 'antigravity',
  discoveryPaths: ['.agents/hooks.json', '.agents/skills.json', 'GEMINI.md'],
  commandFormat: 'cairvio stop-points --agy-prompt|--agy-tool|--agy-edit',
  hookSupport: 'full (PreInvocation, PreToolUse run_command / edit tools)',
  userLevelViable: true,
  localExceptions: ['.agents/hooks.json is project-scoped so workspace hooks activate automatically'],
  limitations: 'Requires Antigravity/Gemini CLI hook support; fails closed if cairvio launcher is missing.',
};

export const HOOK_FILES = ['.agents/hooks.json'];

export function expectedHooks() {
  return {
    'stop-points': {
      PreInvocation: [{ command: 'cairvio stop-points --agy-prompt' }],
      PreToolUse: [
        { matcher: 'run_command', hooks: [{ type: 'command', command: 'cairvio stop-points --agy-tool' }] },
        { matcher: 'edit_file|write_file', hooks: [{ type: 'command', command: 'cairvio stop-points --agy-edit' }] },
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
  const hasPrompt = sp?.PreInvocation?.some(h => h.command === 'cairvio stop-points --agy-prompt' && !h.async && !h.if);
  const hasTool = sp?.PreToolUse?.some(g => g.matcher === 'run_command' &&
    g.hooks?.some(h => h.type === 'command' && h.command === 'cairvio stop-points --agy-tool' && !h.async && !h.if));
  const hasEdit = sp?.PreToolUse?.some(g => g.matcher === 'edit_file|write_file' &&
    g.hooks?.some(h => h.type === 'command' && h.command === 'cairvio stop-points --agy-edit' && !h.async && !h.if));
  if (!hasPrompt || !hasTool || !hasEdit) {
    throw Error('Missing or changed Antigravity stop-points hooks in .agents/hooks.json.');
  }
  return 'Antigravity hook declarations match.';
}
