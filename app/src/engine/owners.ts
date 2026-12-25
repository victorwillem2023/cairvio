import type { HookCallbackMatcher } from '@anthropic-ai/claude-agent-sdk';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { OWNERS_RULES, saysOwners } from '../../../src/owners.mjs';
import { onlyLooks } from './steps';

const read = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
/** What is the owner's, for an agent whose project has rules from before this was in them. */
export const ownersHint = (project: string): string => (existsSync(project) && !['CLAUDE.md', 'AGENTS.md'].some((f) => saysOwners(read(join(project, f)))) ? `What is the owner's:\n${OWNERS_RULES.join('\n')}` : '');

/** Whether the app is most used on a phone, as the person said when the project began. */
export const forPhone = (project: string): boolean => /^- \*\*Where do you use it most\?\*\* On a phone\s*$/m.test(read(join(project, 'docs', 'PRODUCT.md')));

const DESKTOP = /(?:^|[\\/"'\s=({,])Desktop(?=[\\/"'\s;)},]|$)|\bCreateShortcut\b|\.lnk\b/i;
const STARTS = /\bStart Menu[\\/]|[\\/]Startup(?=[\\/"'\s]|$)|CurrentVersion\\+Run\b|\bschtasks\b[^\n]*\/create\b|\bRegister-ScheduledTask\b|\bcrontab\s+(?!-l)|\bLaunchAgents\b|\bautostart\b/i;
const BROWSER = /(?:^|[;&|("'\n]|\bcmd(?:\.exe)?\s+\/{1,2}c)\s*(?:start|xdg-open|open|explorer(?:\.exe)?|Start-Process|Invoke-Item|ii)\s+(?:(?:""|''|-\w+)\s+)*["']?https?:\/\//i;

/** What a command puts or opens outside the project, on the person's own computer. Null when nothing shows that it does. */
export function outside(command: string, project: string): string | null {
  // the project can stand on the desktop itself, and its sessions beside it
  const names = [project, `${dirname(project)}/${basename(project)}`].flatMap((p) => { const s = p.replaceAll('\\', '/'); return [s, s.replaceAll('/', '\\'), s.replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`)]; });
  const rest = names.reduce((c, n) => c.replaceAll(n, 'project'), command);
  if (BROWSER.test(rest)) return 'It opens a page in your own browser.';
  if (onlyLooks(command)) return null;
  if (STARTS.test(rest)) return 'It makes something start by itself on your computer.';
  return DESKTOP.test(rest) ? 'It works on your desktop, outside your project. Some computers copy the desktop online.' : null;
}

/** Asks the person first, also when the agent may go on by itself: "something I can double-click" is no yes to a place on their computer. */
export const asksFirst = (project: () => string, more: (command: string) => string | null = () => null): HookCallbackMatcher => ({ matcher: 'Bash|PowerShell', hooks: [async (h) => {
  const command = h.hook_event_name === 'PreToolUse' ? String((h.tool_input as { command?: unknown } | null)?.command ?? '') : '', why = command && (outside(command, project()) ?? more(command));
  return why ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: why } } : {};
}] });
