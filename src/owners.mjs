// What is the owner's and not the agent's to touch: the things they typed in the app, and their computer around the project. It stands
// in the rules of every project (glue.mjs), and Cairvio's window says it itself where a project still has older rules.

export const OWNERS_RULES = [
  '- **The owner\'s data**: what the running app holds can be typed by the owner, also while you build. Never fill, change, reset or delete it to test or to take a picture, and never say that nothing in it is theirs. Test on a copy of the app with data of its own: `DATA_DIR` set to a new temporary folder, and another port. An app that keeps files reads its data folder from that setting; a database or browser storage gets a separate one for tests too. Throw away only that copy.',
  '- **The owner\'s computer**: ask before you put or open anything outside the project: an icon on the desktop, something that starts by itself, a page in their own browser. Name the exact place first. "Something I can double-click" is no yes to a place: make it in the project folder, say where it is, and offer to put it on the desktop.',
];

/** Whether these rules stand in a text already. */
export const saysOwners = (text) => OWNERS_RULES.every((r) => text.includes(r));
