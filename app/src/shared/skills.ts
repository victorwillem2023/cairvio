/** The skills of the agent in everyday words, for every place that offers one. */
export interface Skill {
  name: string;
  about: string;
  /** What to add to it. Without it the skill starts by itself. */
  needs?: string;
  /** What it is called in the menu of a card. */
  card?: string;
  /** What it is called beside the box under the board, and what the box asks for then. */
  box?: string;
}
export const SKILLS: Skill[] = [
  { name: 'next', about: 'What to do now' },
  { name: 'work', about: 'Work on a card, from plan to push', needs: 'A card number, or what you want' },
  { name: 'idea', about: 'Put an idea or a bug on the board', needs: 'The idea', box: 'Put it on the board' },
  { name: 'spec', about: 'Write a plan without building it', needs: 'A card number', card: 'Plan it without building' },
  { name: 'estimate', about: 'What would this really take?', needs: 'A card number or an idea', card: 'What would it really take?' },
  { name: 'shape', about: 'Is this idea worth building?', needs: 'The idea', card: 'Is it worth building?' },
  { name: 'spike', about: 'Try something out and throw it away', needs: 'What do you want to find out?', card: 'Try it out first', box: 'Try it out first' },
  { name: 'ui', about: 'Design a screen, or look for a style', needs: 'A card number, or “look”' },
  { name: 'debug', about: 'Find out why something goes wrong', needs: 'What you saw', box: 'Find out why it goes wrong' },
  { name: 'check', about: 'Run the checks and say what failed' },
  { name: 'review', about: 'Look at finished work with fresh eyes', needs: 'The session' },
  { name: 'arch', about: 'Choose how your app is built', needs: '“design”, or one question' },
  { name: 'anatomy', about: 'How one part is built, and how to tidy it', needs: 'The part' },
  { name: 'advise', about: 'Ask an advisory board a big question', needs: 'The question', box: 'Ask the advisors' },
  { name: 'docs', about: 'Bring the pages up to date', needs: 'What to change, or “catch-up”' },
  { name: 'tidy', about: 'Clean up the board' },
  { name: 'lesson', about: 'Remember a correction for good', needs: 'The rule' },
  { name: 'retro', about: 'Look back at the week' },
  { name: 'secops', about: 'Go through the security report' },
  { name: 'launch', about: 'Decide where your app runs' },
  { name: 'market', about: 'Find your first users' },
  { name: 'models', about: 'Choose which model does what' },
  { name: 'setup', about: 'A tour of Cairvio in this project' },
];

const cut = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
/** What starts a skill: the words for the agent, and what the session is called in the list. */
export function ask(name: string, words = '', title?: string): { text: string; title: string } {
  const skill = SKILLS.find((s) => s.name === name);
  if (!skill) throw Error(`No skill is called ${name}.`);
  const more = words.trim();
  return { text: `/${name}${more ? ` ${more}` : ''}`, title: title ?? (more ? cut(more.split('\n')[0]!) : skill.about) };
}
/** Switching an extra of Cairvio on or off is work for the agent, with the person's yes on the commit. */
export const extraAsk = (id: string, name: string, on: boolean) => ({
  text: `Switch the Cairvio extra "${id}" ${on ? 'on' : 'off'} in this project with \`cairvio module ${on ? 'add' : 'remove'} ${id}\`. Tell me in plain words what it changed, and wait for my yes before you commit.`,
  title: `Switch “${name}” ${on ? 'on' : 'off'}`,
});
