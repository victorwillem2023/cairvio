import { cliLangOf, madeAsOf, recommendStack } from '../shared/stack-advice';
import { madeWith } from '../shared/ways';
import type { MadeHow, Start, StartTool } from '../shared/types';

export { madeAsOf };

/** Extra CLI flags for `cairvio new` based on the chosen stack or starter plugin. */
export function newArgsOf(s: Start): string[] {
  const { start } = s.made ?? {}, lang = cliLangOf(s);
  if (madeWith(s) === 'plugin' && start) return ['--with', start.plugin, '--as', start.print];
  return lang && lang !== 'typescript' ? ['--lang', lang] : [];
}

/** Validates and applies a stack change on a start before the project is created. */
export function withStack(s: Start, made: MadeHow | null): Start {
  if (s.path || s.doing) throw Error('The project is made already. Say in a session what should be different.');
  const { made: _old, ...rest } = s;
  return made ? { ...rest, made } : rest;
}

const cell = (t: string) => t.replace(/\s+/g, ' ').replaceAll('|', '/').trim();

/** Generates docs/STACK.md for a new project so gate.mjs (deps) and health.mjs (prices) work from day one. */
export function stackPage(s: Start, date = new Date().toISOString().slice(0, 10), starts: StartTool[] = []): string {
  const a = recommendStack(s, starts);
  const by = a.overridden ? `the owner at the start, ${date}` : `Cairvio at the start, ${date}`;
  const packagesLine = a.packages.length
    ? `\n## Included packages\nAgreed as part of this starting stack: ${a.packages.join(', ')}.\n`
    : '';
  const checkSection = a.checkNote
    ? `\n## Automatic checks note\n${cell(a.checkNote)}\n`
    : '';
  const leftSection = a.left.length
    ? `\n## Left out on purpose\n${a.left.map((l) => `- **${cell(l.what)}:** ${cell(l.when)}`).join('\n')}\n`
    : '';
  const altSection = a.alternatives.length
    ? `\n## Why not the other options\n${a.alternatives.map((o) => `- **${cell(o.name)}:** ${cell(o.whyNot)} When instead: ${cell(o.whenInstead)}`).join('\n')}\n`
    : '';
  const title = cell(s.name || 'This project');
  return `# ${title}: stack

What this project is built with, and why. Every new package added later belongs on this page with the owner's decision.

## Summary
- **Picked for you:** ${cell(a.title)}
- **Why:** ${cell(a.why)}
- **Decided by:** ${by}

## Choices
| Part | Choice | Why | When this would change |
|---|---|---|---|
${a.rows.map((r) => `| ${cell(r.part)} | ${cell(r.choice)} | ${cell(r.why)} | ${cell(r.whenItChanges)} |`).join('\n')}
${altSection}${leftSection}${checkSection}${packagesLine}
## Cost to start
Prices checked: ${date} — runs locally on this computer (no paid host, database, or AI service chosen yet).
`;
}

/** Concise stack instruction included in the first-card build prompt so the agent follows docs/STACK.md. */
export function firstCardStackHint(s: Start): string {
  const a = recommendStack(s);
  return `Follow docs/STACK.md: ${a.agentHint}`;
}
