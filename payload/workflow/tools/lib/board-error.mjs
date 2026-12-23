/** A failure said as one plain sentence, safe to print as is. In its own file: the boards (lib/board.mjs, lib/board-own.mjs) share it. */
export class BoardError extends Error {
  constructor(message) { super(message); this.name = 'BoardError'; }
}
