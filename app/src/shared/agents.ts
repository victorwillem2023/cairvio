import type { Agent, BuildJob, Effort, Job } from './types';

/** The list of who does what, in the order of the work. */
export const STEPS: [step: Job, name: string, about?: string][] = [
  ['plan', 'Plan'], ['build', 'Code', 'Logic, data and repairs'], ['design', 'Creative', 'Screens, pictures, music and stories'], ['hard', 'Harder work', 'Takes over after two failed tries. Your agent can also start with it for big or sensitive changes.'], ['review', 'Review'], ['small', 'Small jobs', 'Ideas on the board, docs, cleaning up'],
];
/** The steps that are all building, each for its own kind of work. */
export const BUILDS: readonly BuildJob[] = ['build', 'design', 'hard'];
export const isBuild = (step: Job): step is BuildJob => (BUILDS as readonly Job[]).includes(step);

/** How each agent is called: the short name in a sentence, and the program's full one. */
export const NAMES: Record<Agent, { short: string; full: string }> = {
  claude: { short: 'Claude', full: 'Claude Code' },
  codex: { short: 'Codex', full: 'Codex' },
  opencode: { short: 'OpenCode', full: 'OpenCode' },
  antigravity: { short: 'Antigravity', full: 'Antigravity' },
  pi: { short: 'Pi', full: 'Pi' },
};
export const AGENTS = Object.keys(NAMES) as Agent[];

/** What the person has to know before they pick it: where it is held less well than Claude and Codex. */
export const LESS: Partial<Record<Agent, string>> = {
  opencode: 'Less protected than Claude and Codex. A commit and a push wait for your yes, but nothing else checks its commands unless you turn on “Ask before each step”.',
  antigravity: 'Less protected than Claude and Codex, and new here. If a check takes too long, Antigravity lets the step through, and tools from its plugins aren’t checked.',
  pi: 'Less protected than Claude and Codex. Pi has no safety check of its own, so Cairvio asks you about each command it doesn’t know. Outside this window, that only counts if you set it up there too.',
};

/** What is missing when it can't be picked. */
export const LACKS: Partial<Record<Agent, { gone: string; old?: string }>> = {
  codex: { gone: 'Not on this computer. Install Codex and sign in once.' },
  opencode: { gone: 'Not on this computer. Install OpenCode 2.', old: 'Your OpenCode is too old: Cairvio needs version 2 or newer.' },
  antigravity: { gone: 'Its command “agy” isn’t on this computer. The Antigravity app alone doesn’t bring it.' },
  pi: { gone: 'Not on this computer. Install Pi.' },
};

/** Thinking levels a person can pick, from light to heaviest. */
export const EFFORTS: [Effort, string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra'], ['max', 'Max']];
export const isEffort = (v: unknown): v is Effort => EFFORTS.some(([k]) => k === v);
export const effortName = (e?: string) => EFFORTS.find(([k]) => k === e)?.[1];
/** Levels offered for an agent before a session reports the exact list of its models. */
export const AGENT_EFFORTS: Partial<Record<Agent, Effort[]>> = {
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['low', 'medium', 'high', 'xhigh', 'max'],
  antigravity: ['low', 'medium', 'high', 'xhigh'],
};

/** "claude-opus-5-6" as people say it. */
export function modelName(id: string): string {
  const name = id.split('/').at(-1)!.replace(/\[[^\]]*\]$/, '').replace(/-\d{8}$/, '').replace(/(\d)-(?=\d)/g, '$1.');
  return name.split('-').map((w) => (/^gpt$/i.test(w) ? 'GPT' : w[0] ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
}
