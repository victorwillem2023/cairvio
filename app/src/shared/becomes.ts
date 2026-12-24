/** What the words of a person turn into. The agent says it, and the person can change it or say it first. */
export type Becomes = 'app' | 'card' | 'script' | 'skill' | 'plugin';
/** `by`: who chose it. `why`: the agent's reason, in one sentence. */
export interface BecomesNow { kind: Becomes; by: 'agent' | 'you'; why?: string }

/** `name` in a list, `as` behind "Making this:", `word` what a person can start their words with. */
export const BECOMES: { kind: Becomes; name: string; as: string; word: string; icon: 'app' | 'board' | 'terminal' | 'docs' | 'plus'; needs: string }[] = [
  { kind: 'app', name: 'Something in this app', as: 'something in this app', word: '/app', icon: 'app', needs: 'Say what you want to make' },
  { kind: 'card', name: 'A card on the board', as: 'a card on the board', word: '/card', icon: 'board', needs: 'The idea' },
  { kind: 'script', name: 'A script', as: 'a script', word: '/script', icon: 'terminal', needs: 'What it should do when you press it' },
  { kind: 'skill', name: 'A skill', as: 'a skill', word: '/skill', icon: 'docs', needs: 'What your agents should know how to do' },
  { kind: 'plugin', name: 'A plugin', as: 'a plugin', word: '/plugin', icon: 'plus', needs: 'What your agents should be able to do' },
];
export const becomesOf = (kind: unknown) => BECOMES.find((b) => b.kind === kind);

/** "/script count my recipes": what they chose, and the rest of their words. */
export function chosenFirst(text: string): { kind: Becomes; words: string } | null {
  const m = /^\/(\w+)\s+(\S[\s\S]*)$/.exec(text.trim()), b = m && BECOMES.find((x) => x.word === `/${m[1]!.toLowerCase()}`);
  return b ? { kind: b.kind, words: m[2]!.trim() } : null;
}

/** The words for the agent when the person chose first. Each starts with a command: then "push it to GitHub" in what they want made is never a yes to a push. */
const ORDER: Record<Becomes, string> = {
  app: '/work For this app: ',
  card: '/idea ',
  script: '/work A script that I can run again with one press, beside the other scripts of this project: ',
  skill: '/plugin A skill, so instructions for my agents without a tool of its own: ',
  plugin: '/plugin ',
};
export const orderOf = (kind: Becomes, words: string): string => `${ORDER[kind]}${words}`;
/** With "don't" in it a press on the label is never taken for a yes to the plan that was open. */
const KEEP = 'Don’t go on with a plan from before this. Keep what still fits, and take back only what you made here for the other way.';
/** What a press on the label says to the agent that works on it. */
export const INSTEAD: Record<Becomes, string> = {
  app: `Make this a part of this app instead. ${KEEP}`,
  card: `Put this on the board as a card instead of making it now, the way the idea skill does. ${KEEP}`,
  script: `Make this a script instead, that I can run again with one press, beside the other scripts of this project. ${KEEP}`,
  skill: `Make this a skill instead, the way the plugin skill does: instructions for my agents, without a tool of its own. ${KEEP}`,
  plugin: `Make this a plugin instead, the way the plugin skill does. ${KEEP}`,
};
