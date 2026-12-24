import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { piecePage, pieceRules } from '../engine/piece-page';
import { whyNot } from '../pane/make.mjs';
import makeText from '../pane/make.mjs?raw';
import tryText from '../pane/try.mjs?raw';
import type { PieceOpen } from '../shared/types';
import { packer, packNow } from './panes';

/** The address of the small working versions on cards. */
export const PIECES = 'piece';
/** Kept in memory: the window asks for a page just after it was made. */
const OPEN = 24, LARGE = 8_000_000;

/** `scheme`: where the pages stand. `folder`: a place of Cairvio's own for the command that tries one. */
export function pieces(scheme: string, folder: string) {
  const pages = new Map<string, { page: string; nonce: string }>();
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
      const made = await packNow({ look, root, piece, modules: [...new Set([join(root, 'node_modules'), join(project, 'node_modules')])] }).catch((e: unknown) => { throw Error(`This version can’t be shown. ${whyNot(e)}`); });
      if (made.code.length + made.styles.length > LARGE) throw Error('This version is too large to show here.');
      const id = randomBytes(9).toString('hex'), nonce = randomBytes(16).toString('base64');
      pages.set(id, { nonce, page: piecePage(made, nonce) });
      while (pages.size > OPEN) pages.delete(pages.keys().next().value!);
      return { page: `${scheme}://${PIECES}/${id}`, own: made.files.length > 0 };
    },
    answer: (path: string): Response => {
      const p = pages.get(path.slice(1));
      return p ? new Response(p.page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': pieceRules(p.nonce) } }) : new Response('', { status: 404 });
    },
  };
}
