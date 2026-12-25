/** What a game can have a place for, offered on its project page. A plugin that brings another page for games gets a line here. */
export interface GamePage {
  id: string; name: string; says: string; icon: 'cast' | 'sound' | 'scales' | 'tale' | 'shape' | 'start' | 'goes' | 'collection';
  /** Cairvio's own plugin that brings it. Left out: it is there already. */
  plugin?: string;
  /** Its page opens, a talk begins with these words, or the game itself opens. */
  opens: { page: 'characters' | 'sounds' | 'balance' | 'story' } | { talk: string; title: string } | 'game';
}
export const GAME_PAGES: readonly GamePage[] = [
  { id: 'characters', name: 'Characters', says: 'How everyone looks and walks', icon: 'cast', plugin: 'characters', opens: { page: 'characters' } },
  { id: 'sounds', name: 'Sounds', says: 'Music and sounds, to hear and pick', icon: 'sound', plugin: 'music', opens: { page: 'sounds' } },
  { id: 'balance', name: 'Balance', says: 'How hard your Godot game is, tried by AI players', icon: 'scales', plugin: 'balance', opens: { page: 'balance' } },
  { id: 'story', name: 'Story', says: 'Scenes, choices and what people say', icon: 'tale', plugin: 'story', opens: { page: 'story' } },
  { id: 'levels', name: 'Levels', says: 'Your agent makes a map for a 2D game', icon: 'shape', plugin: 'levels', opens: { talk: 'I want to make a level for my game. Look first at the levels it has, and ask me what the player should do in this one.', title: 'Make a level' } },
  { id: 'playtest', name: 'Playtest', says: 'Play it, or let an AI play it and tell what it found', icon: 'start', opens: 'game' },
];
