// One hook event, judged by the stop points. It runs before every step of an agent, so it loads only what it needs.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { discover } from './project.mjs';
import { runHook } from '../payload/workflow/scripts/stop-points.mjs';

const sameFolder = (path, real) => { try { return realpathSync.native(path) === real; } catch { return false; } };

/** Antigravity lets a step through when a hook fails, so there a failure is an answer: no. */
export function hookEvent(mode, context, text) {
  if (mode !== '--agy-tool' && mode !== '--agy-edit') return judge(mode, context, text);
  try { judge(mode, context, text); } catch (e) {
    process.stdout.write(`${JSON.stringify({ decision: 'deny', reason: `Cairvio could not check this step, so it is refused: ${e.message}` })}\n`);
  }
}

function judge(mode, context, text) {
  if (!['--prompt', '--edit', '--tool', '--codex', '--agy-prompt', '--agy-tool', '--agy-edit', '--status'].includes(mode)) throw Error('Unsupported hook mode.');
  const input = mode === '--status' ? {} : JSON.parse(text ?? readFileSync(0, 'utf8'));
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a hook event.');
  if (['--tool', '--prompt', '--codex'].includes(mode) &&
      (typeof input.session_id !== 'string' || !input.session_id.trim())) throw Error('Missing hook session id.');
  // Antigravity leaves its folder empty at times, and names the project's apart
  if (mode.startsWith('--agy-') && !(typeof input.cwd === 'string' && input.cwd && existsSync(input.cwd))) {
    input.cwd = [input.workspacePaths].flat().find(f => typeof f === 'string' && f && existsSync(f)) ?? context.startDir;
  }
  // the folder this command was already read from belongs to the project; any other one is looked up
  if (input.cwd !== undefined && !sameFolder(input.cwd, context.startDir) && discover(input.cwd).projectRoot !== context.projectRoot) throw Error('Hook cwd does not match the selected project.');
  if (mode === '--prompt' && typeof input.prompt !== 'string') throw Error('Missing prompt.');
  if (mode === '--tool' && typeof input.tool_input?.command !== 'string') throw Error('Missing command.');
  if (mode === '--edit' && !(input.tool_input?.file_path ?? input.tool_input?.notebook_path)) throw Error('Missing file path.');
  if (mode === '--agy-tool' && input.toolCall?.name !== 'manage_task' && typeof (input.toolCall?.args?.CommandLine ?? input.toolCall?.args?.command) !== 'string') throw Error('Missing Antigravity command.');
  if (mode === '--agy-edit' && !(input.toolCall?.args?.Path ?? input.toolCall?.args?.TargetFile ?? input.toolCall?.args?.file_path ?? input.toolCall?.args?.path)) throw Error('Missing Antigravity file path.');
  runHook(mode, input, true, { folder: context.startDir, ...context.asked });
}
