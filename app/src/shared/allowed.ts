/** A rule that Claude keeps, in words: `Bash(npm test *)` is a command, and whatever comes after it. */
export function ruleSays(rule: string): { say: string; code?: string } {
  const [, tool = rule, what = ''] = /^([^()]+)(?:\((.*)\))?$/s.exec(rule) ?? [];
  if (tool === 'Bash' || tool === 'PowerShell') return what && what !== '*' ? { say: 'Run', code: what.replace(/[ :]\*$/, ' …') } : { say: 'Run any command' };
  if (tool === 'WebFetch') return what ? { say: 'Open', code: what.replace(/^domain:/, '') } : { say: 'Open any page' };
  if (tool === 'WebSearch') return { say: 'Search the web' };
  if (tool === 'Read') return what ? { say: 'Read', code: what } : { say: 'Read any file' };
  if (tool === 'Edit' || tool === 'Write') return what ? { say: 'Change', code: what } : { say: 'Change any file' };
  if (tool === 'Skill') return { say: 'Use the skill', code: what };
  const [, server, call] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? [];
  return server ? { say: 'Use', code: `${call === '*' ? 'everything' : call!.replaceAll('_', ' ')} of ${server.replaceAll('_', ' ')}` } : { say: 'Use', code: rule };
}
