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
  { name: 'idea', about: 'Put an idea or a bug on the board', needs: 'The idea' },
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
  { name: 'plugin', about: 'Make a skill or tool of your own', needs: 'What it should do' },
  { name: 'retro', about: 'Look back at the week' },
  { name: 'secops', about: 'Go through the security report' },
  { name: 'launch', about: 'Decide where your app runs' },
  { name: 'market', about: 'Find your first users' },
  { name: 'models', about: 'Choose which model does what' },
  { name: 'setup', about: 'A tour of Cairvio in this project' },
];

/** One rare Cairvio job offered in Search. `needsOrchestrator`: only shown when the project uses that orchestrator. */
export interface Errand {
  about: string;
  text: string;
  needsOrchestrator?: string;
}
/** What Cairvio can do that hardly ever comes up, so it has no button of its own: only Search finds it. Nothing changes before the person's yes. */
const errand = (about: string, what: string, first = 'Tell me in plain words what will change, and wait for my yes before you change anything.', needsOrchestrator?: string): Errand => ({
  about, text: `${what} ${first}`, ...(needsOrchestrator ? { needsOrchestrator } : {}),
});
export const ERRANDS: Errand[] = [
  errand('Make a new version of the app', 'Make a new version of this project with `cairvio release`.'),
  errand('Tell my users what is new', 'Write what is new for the people who use my app with `cairvio changelog`.', 'Show me the text first, and wait for my yes before you put it anywhere.'),
  errand('Prove that a backup can be put back', 'Put a backup back in a place of its own with `cairvio drill`, to prove that it works. Never touch the real data.'),
  errand('Try it with many visitors at once', 'Find out how many visitors at once my app can take with `cairvio load`. Never do that to the app people use now.'),
  errand('Let something run by itself on set days', 'Look with me at the jobs that run by themselves with `cairvio schedule`, and ask me what should run and when.', undefined, 'orca'),
  errand('Move this project to a newer Cairvio', 'Move this project to a newer version of Cairvio with `cairvio update`.'),
  errand('Bring back files from a Cairvio backup', 'Bring back what Cairvio replaced from its backup with `cairvio restore`.'),
  errand('Take Cairvio out of this project', 'Take Cairvio out of this project with `cairvio eject`.'),
];

/** The rare jobs Search offers for a project, leaving out any that need an orchestrator the project doesn't use. */
export function errandsFor(project?: { orchestrator?: string }): Errand[] {
  const orch = project?.orchestrator?.toLowerCase();
  return ERRANDS.filter((e) => !e.needsOrchestrator || orch === e.needsOrchestrator.toLowerCase());
}

const cut = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
/** What starts a skill: the words for the agent, and what the session is called in the list. */
export function ask(name: string, words = '', title?: string): { text: string; title: string } {
  const skill = SKILLS.find((s) => s.name === name);
  if (!skill) throw Error(`No skill is called ${name}.`);
  const more = words.trim();
  return { text: `/${name}${more ? ` ${more}` : ''}`, title: title ?? (more ? cut(more.split('\n')[0]!) : skill.about) };
}
