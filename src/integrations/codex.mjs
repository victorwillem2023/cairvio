// OpenAI Codex integration adapter: .codex/hooks.json (UserPromptSubmit + PreToolUse, fail-closed).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const META = {
  agent: 'codex',
  discoveryPaths: ['AGENTS.md', '.codex/hooks.json'],
  commandFormat: 'cairvio stop-points --codex || exit 2',
  hookSupport: 'partial (UserPromptSubmit + PreToolUse Bash/apply_patch via --codex)',
  userLevelViable: true,
  localExceptions: ['.codex/hooks.json and AGENTS.md Cairvio block live in the repository'],
  limitations: 'Codex interactive approval prompts may pause before shell tool hooks run.',
};

export const HOOK_FILES = ['.codex/hooks.json'];
const CMD = 'cairvio stop-points --codex || exit 2';

export function expectedHooks() {
  return {
    hooks: {
      UserPromptSubmit: [
        { matcher: '*', hooks: [{ type: 'command', command: CMD }] },
      ],
      PreToolUse: [
        { matcher: 'Bash|apply_patch', hooks: [{ type: 'command', command: CMD }] },
      ],
    },
  };
}

function mergeHookEvents(existingHooks = {}, wantHooks) {
  const out = structuredClone(existingHooks);
  for (const [event, groups] of Object.entries(wantHooks)) {
    const cur = Array.isArray(out[event]) ? [...out[event]] : [];
    for (const wg of groups) {
      const already = cur.some(g => g.matcher === wg.matcher &&
        g.hooks?.some(h => h.type === 'command' && h.command === CMD && !h.async && !h.if));
      if (!already) cur.push(structuredClone(wg));
    }
    out[event] = cur;
  }
  return out;
}

export function planFiles(context) {
  const want = expectedHooks();
  const file = join(context.worktreeRoot, '.codex/hooks.json');
  const existing = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const merged = { ...existing, hooks: mergeHookEvents(existing.hooks, want.hooks) };
  return [{
    kind: 'write',
    path: '.codex/hooks.json',
    owner: 'integration',
    content: JSON.stringify(merged, null, 2) + '\n',
  }];
}

export function check(context) {
  const file = join(context.worktreeRoot, '.codex/hooks.json');
  if (!existsSync(file)) throw Error('Missing .codex/hooks.json. Run cairvio harness --sync --agent codex.');
  const actual = JSON.parse(readFileSync(file, 'utf8'));
  const want = expectedHooks().hooks;
  for (const [event, groups] of Object.entries(want)) {
    for (const wg of groups) {
      const found = actual.hooks?.[event]?.some(g => g.matcher === wg.matcher &&
        g.hooks?.some(h => h.type === 'command' && h.command === CMD && !h.async && !h.if));
      if (!found) throw Error(`Missing or changed Codex ${event} hook in .codex/hooks.json.`);
    }
  }
  return 'Codex hook declarations match.';
}
