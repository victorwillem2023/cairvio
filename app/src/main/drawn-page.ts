import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { saveFile } from '../engine/save';
import { DRAWINGS, pageOf, type Drawn, type DrawnPage } from '../shared/drawn';
import { bytes, fileNameOf, putBack, type Wrote } from './drawn-files';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  known: (project: string) => string; mayChange: (project: string) => string; /** Opens a file with the program the person has for it. Gives why it couldn't, or nothing. */ open: (file: string) => Promise<string>;
  one: (project: string, id: string) => Drawn; keep: (project: string, m: Drawn) => Drawn; /** Throws when the folder for drawings can't be used. */ folderFor: (project: string) => void;
}
export const sumOf = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** A page of something that was drawn: one file in the project that opens in any browser. It goes nowhere by itself. */
export function handleDrawnPage(handle: Handle, { known, mayChange, open, one, keep, folderFor }: Needs) {
  /** What the last page of each thing wrote, to take it back. */
  const paged = new Map<string, { files: Wrote[]; before: DrawnPage | undefined }>();
  const free = (project: string, name: string) => { const base = fileNameOf(name); for (let n = 1; ; n++) { const at = `${DRAWINGS}/${base}${n > 1 ? ` ${n}` : ''}.html`; if (!existsSync(join(project, at))) return at; } };
  handle('drawn-page', (project: string, id: string): Drawn => {
    const p = mayChange(project), m = one(p, id), is = Buffer.from(pageOf(m));
    folderFor(p);
    const had = m.page && bytes(join(p, m.page.file)), at = m.page && had && sumOf(had) === m.page.sum ? m.page.file : free(p, m.name), f = join(p, at), was = bytes(f);
    saveFile(f, is);
    paged.set(id, { files: [{ file: f, was, is }], before: m.page });
    return keep(p, { ...m, page: { file: at, step: m.now, sum: sumOf(is) } });
  });
  handle('drawn-unpage', (project: string, id: string) => {
    const p = mayChange(project), last = paged.get(id), { page: _, ...m } = one(p, id);
    if (!last) throw Error('That can’t be taken back anymore.');
    if (last.files.some((w) => !bytes(w.file)?.equals(w.is))) throw Error('The page was changed since, so it stays as it is.');
    putBack(last.files);
    paged.delete(id);
    keep(p, { ...m, ...(last.before ? { page: last.before } : {}) });
  });
  handle('drawn-show', async (project: string, id: string) => {
    const p = known(project), m = one(p, id), f = m.page && join(p, m.page.file);
    if (!f || !existsSync(f)) throw Error('That page isn’t there anymore. Make it again.');
    const why = await open(f);
    if (why) throw Error(`The page couldn’t be opened. It is ${m.page!.file} in your project.`);
  });
}
