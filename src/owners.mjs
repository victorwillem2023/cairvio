// What is the owner's and not the agent's to touch: the things they typed in the app. It stands
// in the rules of every project (glue.mjs), and Cairvio's window says it itself where a project still has older rules.

export const OWNERS_RULES = [
  '- **The owner\'s data**: what the running app holds can be typed by the owner, also while you build. Never fill, change, reset or delete it to test or to take a picture, and never say that nothing in it is theirs. Test on a copy of the app with data of its own: `DATA_DIR` set to a new temporary folder, and another port. An app that keeps files reads its data folder from that setting; a database or browser storage gets a separate one for tests too. Throw away only that copy.',
];

/** Whether these rules stand in a text already. */
export const saysOwners = (text) => OWNERS_RULES.every((r) => text.includes(r));
