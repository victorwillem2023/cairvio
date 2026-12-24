import type { FreeTool } from '../src/shared/types';

/** Stands in for the Story plugin until that one comes with Cairvio. Then this file goes, and its own words have to pass the same examples. */
export const STORY: FreeTool = {
  name: 'story', title: 'Story', use: 'Stories for games', does: 'Your agent writes the people, talks and quests of your game with you.', by: 'Cairvio', needs: [], added: 'no', print: 'b'.repeat(64), reach: ['Gives the agent instructions: story.'],
  when: { says: 'A game has a story, with people who talk, quests or choices.', words: ['story', 'stories', 'dialogue', 'dialog', 'quest', 'character*', 'npc', 'villager', 'plot', 'adventure', 'choices', 'verhaal', 'personage*', 'dialoog', 'avontuur*'], files: [], not: ['no story', 'without a story', 'zonder verhaal'], notFiles: [], game: true },
};
