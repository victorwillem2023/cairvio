import type { Agent } from './types';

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
  antigravity: 'Less protected than Claude and Codex, and new here. If a check takes too long, Antigravity lets the step through, tools from its plugins aren’t checked, and “Ask before each step” follows Antigravity’s own settings.',
  pi: 'Less protected than Claude and Codex. Pi has no safety check of its own, so Cairvio asks you about each command it doesn’t know. Outside this window, that only counts if you set it up there too.',
};

/** What is missing when it can't be picked. */
export const LACKS: Partial<Record<Agent, { gone: string; old?: string }>> = {
  codex: { gone: 'Not on this computer. Install Codex and sign in once.' },
  opencode: { gone: 'Not on this computer. Install OpenCode 2.', old: 'Your OpenCode is too old: Cairvio needs version 2 or newer.' },
  antigravity: { gone: 'Its command “agy” isn’t on this computer. The Antigravity app alone doesn’t bring it.' },
  pi: { gone: 'Not on this computer. Install Pi.' },
};
