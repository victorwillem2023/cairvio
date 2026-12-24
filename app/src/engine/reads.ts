/**
 * Cairvio's own commands that only look. They never ask the person, also when they want to be asked before each step: looking at
 * files doesn't either. A command stands here with everything that may come after it, so one that can write with another option
 * (`arch --propose`, `phase --next`, `board --close`) has only the forms that can't. Claude reads the rules itself, and asks
 * about whatever else stands in the same line.
 */
const LOOKS = [
  'updates', 'updates --short', 'arch', 'arch --proposals', 'arch --fit', 'verify --plan *', 'status', 'status --commands', 'doctor', 'phase', 'levels',
  'models *', 'board --next', 'board --labels', 'session --list', 'skill list', 'skill guides', 'skill show *', 'skill guide *', 'config show *', 'config explain *', 'config get *', 'plugin list', 'plugin look *', 'plugin free',
];
export const ownLooks = () => ['Bash', 'PowerShell'].flatMap((shell) => LOOKS.map((c) => `${shell}(cairvio ${c})`));
