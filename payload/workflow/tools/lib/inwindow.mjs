// Cairvio's window draws a figure itself, from the same data the text figure is made of. The window names a folder of the session in
// CAIRVIO_SHOW; the tool leaves the data there and the agent gets one line instead of a drawing to copy. In a terminal, or when the
// folder can't be written, nothing is left and the caller prints the text.
import { randomUUID } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the agent reads instead of the figure. */
export const IN_WINDOW = 'figure: the window draws it under your answer when your turn ends; do not draw, repeat or describe it, and ask about it in your text, not in a picker';

/** Leaves a figure's data for the window, whole or not at all. kind: board | change | trouble. of: the card or topic it is about, so
 * two of a kind in one turn both stay. True when the window has it. */
export function toWindow(kind, data, of = '', folder = process.env.CAIRVIO_SHOW) {
  if (!folder) return false;
  const file = join(folder, `figure-${[kind, String(of ?? '').replace(/[^\w.-]+/g, '-').slice(0, 80)].filter(Boolean).join('-')}.json`), part = `${file}.${randomUUID()}`;
  try { writeFileSync(part, JSON.stringify(data)); renameSync(part, file); return true; } catch { rmSync(part, { force: true }); return false; }
}
