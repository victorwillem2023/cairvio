import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { discover } from './project.mjs';
import { runHook } from '../payload/workflow/scripts/stop-points.mjs';

// Keep the event names and matchers in sync with the installer. Print only the hook fragment.
export function harness(mode, context) {
  const { hooks } = JSON.parse(readFileSync(join(context.runtimeRoot, 'starter/settings.local.json'), 'utf8'));
  for (const groups of Object.values(hooks)) {
    for (const group of groups) for (const entry of group.hooks) {
      const flag = /^node workflow\/scripts\/stop-points\.mjs (--(?:tool|edit|prompt))$/.exec(entry.command)?.[1];
      if (!flag) throw Error('Unsupported hook template: ' + entry.command);
      entry.command = 'cairvio stop-points ' + flag + ' || exit 2';
    }
  }
  if (mode === '--print') return console.log(JSON.stringify({ hooks }, null, 2));
  const file = join(context.worktreeRoot, '.claude/settings.json');
  const actual = JSON.parse(readFileSync(file, 'utf8'));
  if (actual.disableAllHooks) throw Error('Claude hooks are disabled.');
  for (const [event, groups] of Object.entries(hooks)) {
    for (const group of groups) for (const entry of group.hooks) {
      const found = actual.hooks?.[event]?.some(g => g.matcher === group.matcher &&
        g.hooks?.some(h => h.type === 'command' && h.command === entry.command && !h.async && !h.if));
      if (!found) throw Error('Missing or changed ' + event + ' hook. Compare with cairvio harness --print.');
    }
  }
  console.log('Claude hook declarations match.');
}

export function hookEvent(mode, context) {
  if (!['--prompt', '--edit', '--tool', '--codex', '--agy-prompt', '--agy-tool', '--agy-edit', '--status'].includes(mode)) throw Error('Unsupported hook mode.');
  const input = mode === '--status' ? {} : JSON.parse(readFileSync(0, 'utf8'));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a hook event.');
  if (['--tool', '--prompt', '--codex'].includes(mode) &&
      (typeof input.session_id !== 'string' || !input.session_id.trim())) throw Error('Missing hook session id.');
  if (input.cwd !== undefined && discover(input.cwd).projectRoot !== context.projectRoot) throw Error('Hook cwd does not match the selected project.');
  if (mode === '--prompt' && typeof input.prompt !== 'string') throw Error('Missing prompt.');
  if (mode === '--tool' && typeof input.tool_input?.command !== 'string') throw Error('Missing command.');
  if (mode === '--edit' && !(input.tool_input?.file_path ?? input.tool_input?.notebook_path)) throw Error('Missing file path.');
  runHook(mode, input, true);
}
