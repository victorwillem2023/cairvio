import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BrowserWindow } from 'electron';
import { piecePage } from '../engine/piece-page';
import makeText from '../pane/make.mjs?raw';
import tryText from '../pane/try.mjs?raw';
import type { PieceOpen } from '../shared/types';
import { packer, packNow, plainly } from './panes';

/** The address of the small working versions on cards. */
export const PIECES = 'piece';
/** Kept in memory: the window asks for a page just after it was made. */
const OPEN = 24, LARGE = 8_000_000;

/** `scheme`: where the pages stand. `folder`: a place of Cairvio's own for the command that tries one. */
export function pieces(scheme: string, folder: string) {
  const pages = new Map<string, { page: string; rules: string }>();
  return {
    /** The command for the agent. Its copy finds the packer where Cairvio has it. */
    command: (): string => {
      const file = join(folder, 'try-piece.mjs');
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, `${makeText.replace("import('esbuild')", `import(${JSON.stringify(pathToFileURL(packer).href)})`)}${tryText}`);
      return `node ${JSON.stringify(file)} FILE .`;
    },
    /** `root`: the project as it is in this work. `project`: where its packages are, when the work has none of its own. */
    open: async (look: string, piece: string, root: string, project: string): Promise<PieceOpen> => {
      const made = await packNow({ look, root, piece, modules: [...new Set([join(root, 'node_modules'), join(project, 'node_modules')])] }).catch((e: unknown) => { throw Error(`This version can’t be shown. ${plainly(e)}`); });
      if (made.code.length + made.styles.length > LARGE) throw Error('This version is too large to show here.');
      // the same version keeps its address, so one that stands on a card already doesn't lose its page to the next
      const page = piecePage(made), id = createHash('sha256').update(page.page).digest('hex').slice(0, 18);
      pages.delete(id);
      pages.set(id, page);
      while (pages.size > OPEN) pages.delete(pages.keys().next().value!);
      return { page: `${scheme}://${PIECES}/${id}`, own: made.files.length > 0 };
    },
    answer: (path: string): Response => {
      const p = pages.get(path.slice(1));
      return p ? new Response(p.page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': p.rules } }) : new Response('', { status: 404 });
    },
  };
}

/**
 * A version on a card has the keys while it is played, and nothing comes back out of it: so the window hears the keys of the stage itself.
 * By their place, because a digit asks for Shift on some keyboards.
 */
export function stageKeys(win: BrowserWindow, scheme: string) {
  win.webContents.on('before-input-event', (e, i) => {
    const key = i.key === 'Escape' ? i.key : /^(?:Digit|Numpad)([1-3])$/.exec(i.code)?.[1];
    if (!key || i.type !== 'keyDown' || i.isAutoRepeat || i.control || i.alt || i.meta || !win.webContents.focusedFrame?.url.startsWith(`${scheme}://${PIECES}/`)) return;
    e.preventDefault();
    win.webContents.send('piece-key', key);
  });
}
