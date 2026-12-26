// The checks that can't read the code of a game made in an engine (Godot, Unity, Unreal). They look at the scripts beside the game,
// so a problem there still counts, but a pass says nothing about the game itself: that is said as "not checked", never as "ok".

/** Each check, and whether the project's own settings give it something to read. */
const READS = {
  layers: (c) => c.boundaries?.length,
  size: (c) => c.size?.include?.length,
  functions: (c) => c.functions?.include?.length,
  nesting: (c) => c.functions?.include?.length,
  width: (c) => (c.width?.include ?? c.size?.include)?.length,
  naming: (c) => c.naming?.files?.length || c.naming?.exports?.length,
  untested: (c) => c.untested?.include?.length,
  modules: () => false,
  errors: () => false,
  circles: () => false,
  reuse: () => false,
  copies: (c) => (c.copies?.include ?? c.functions?.include ?? c.size?.include)?.length,
};

/** Why a passed check says nothing about this game, or null when it does. `engine`: its name, none for a project without one. `noGame`: it is something else, made in a language of that name. */
export const unreadIn = (name, config, engine, noGame = false) => (engine && READS[name] && !READS[name](config) ? `(not checked) - Cairvio can't read the code of ${noGame ? `this ${engine} project` : `a ${engine} game`} for this` : null);
