// Claude Code integration adapter: .claude/settings.json hooks (fail-closed) and thin skill pointer.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const META = {
  agent: 'claude',
  discoveryPaths: ['.claude/settings.json', '.claude/skills/<name>/SKILL.md'],
  commandFormat: 'cairvio stop-points --prompt|--tool|--edit || exit 2',
  hookSupport: 'full (UserPromptSubmit, PreToolUse Bash/PowerShell/Edit/Write)',
  userLevelViable: true,
  localExceptions: ['.claude/settings.json hooks are project-tracked so CI and teammates verify them'],
  limitations: 'Cooperating-agent hook only; cannot enforce OS-level filesystem permissions.',
};

export const HOOK_FILES = ['.claude/settings.json'];

export function expectedHooks(runtimeRoot) {
  const { hooks } = JSON.parse(readFileSync(join(runtimeRoot, 'starter/settings.local.json'), 'utf8'));
  for (const groups of Object.values(hooks)) {
    for (const group of groups) for (const entry of group.hooks) {
      const flag = /^node workflow\/scripts\/stop-points\.mjs (--(?:tool|edit|prompt))$/.exec(entry.command)?.[1];
      if (!flag) throw Error('Unsupported hook template: ' + entry.command);
      entry.command = 'cairvio stop-points ' + flag + ' || exit 2';
    }
  }
  return hooks;
}

function mergeHookEvents(existingHooks = {}, wantHooks) {
  const out = structuredClone(existingHooks);
  for (const [event, groups] of Object.entries(wantHooks)) {
    const cur = Array.isArray(out[event]) ? [...out[event]] : [];
    for (const wantGroup of groups) {
      const wantEntry = wantGroup.hooks[0];
      const already = cur.some(g => g.matcher === wantGroup.matcher &&
        g.hooks?.some(h => h.type === 'command' && h.command === wantEntry.command && !h.async && !h.if));
      if (!already) cur.push(structuredClone(wantGroup));
    }
    out[event] = cur;
  }
  return out;
}

export function planFiles(context) {
  const hooks = expectedHooks(context.runtimeRoot);
  const file = join(context.worktreeRoot, '.claude/settings.json');
  const existing = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const merged = { ...existing, hooks: mergeHookEvents(existing.hooks, hooks) };
  if (merged.disableAllHooks) delete merged.disableAllHooks;
  return [{
    kind: 'write',
    path: '.claude/settings.json',
    owner: 'integration',
    content: JSON.stringify(merged, null, 2) + '\n',
  }];
}

export function check(context) {
  const hooks = expectedHooks(context.runtimeRoot);
  const file = join(context.worktreeRoot, '.claude/settings.json');
  if (!existsSync(file)) throw Error('Missing .claude/settings.json. Run cairvio harness --sync --agent claude.');
  let actual;
  try { actual = JSON.parse(readFileSync(file, 'utf8')); }
  catch { throw Error('.claude/settings.json is not valid JSON: the stop points were overwritten. Run cairvio harness --sync --agent claude to put them back.'); }
  if (actual.disableAllHooks) throw Error('Claude hooks are disabled.');
  for (const [event, groups] of Object.entries(hooks)) {
    for (const group of groups) for (const entry of group.hooks) {
      const found = actual.hooks?.[event]?.some(g => g.matcher === group.matcher &&
        g.hooks?.some(h => h.type === 'command' && h.command === entry.command && !h.async && !h.if));
      if (!found) throw Error('Missing or changed ' + event + ' hook. Compare with cairvio harness --print.');
    }
  }
  return 'Claude hook declarations match.';
}
