import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';

const OLD = 'tests/old-routes';

/** The practice agent wants to clear out 40 old test routes. They stand in the practice project for real, and it goes past the same question as every agent. */
export async function* clearsOut(options: Options, msg: (content: unknown[]) => SDKMessage, base: object): AsyncGenerator<SDKMessage, boolean> {
  const cwd = options.cwd ?? '', at = join(cwd, OLD), excluded = join(cwd, '.git/info/exclude');
  if (!existsSync(join(cwd, '.git/info'))) return false;
  // git leaves them alone, so the example changes nothing of the practice project
  appendFileSync(excluded, `\n/${OLD}/\n`);
  mkdirSync(at, { recursive: true });
  for (let i = 1; i <= 40; i++) writeFileSync(join(at, `route-${String(i).padStart(2, '0')}.json`), '{}\n');
  const id = randomUUID(), input = { command: `rm -r ${OLD}`, description: 'This is a practice example — these 40 files were only made for practice, not in your own project. No test reads these old routes.' }, signal = new AbortController().signal;
  yield msg([{ type: 'tool_use', id, name: 'Bash', input }]);
  let no = '';
  for (const m of options.hooks?.PreToolUse ?? []) if (!m.matcher || m.matcher.split('|').includes('Bash')) for (const hook of m.hooks) {
    const out = await hook({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: input, tool_use_id: id, cwd, session_id: '', transcript_path: '' }, id, { signal });
    if ('hookSpecificOutput' in out && out.hookSpecificOutput?.hookEventName === 'PreToolUse' && out.hookSpecificOutput.permissionDecision === 'deny') no = out.hookSpecificOutput.permissionDecisionReason ?? 'The person said no.';
  }
  if (!no) rmSync(at, { recursive: true, force: true });
  yield { type: 'user', uuid: randomUUID(), ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: no, is_error: Boolean(no) }] } } as unknown as SDKMessage;
  return true;
}
