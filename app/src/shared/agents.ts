import type { Agent } from './types';

/** How each agent is called: the short name in a sentence, and the program's full one. */
export const NAMES: Record<Agent, { short: string; full: string }> = {
  claude: { short: 'Claude', full: 'Claude Code' },
  codex: { short: 'Codex', full: 'Codex' },
};
