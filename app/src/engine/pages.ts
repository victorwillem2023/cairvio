import { isUtf8 } from 'node:buffer';
import { lstatSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { saveFile } from './save';

// Files that a person, an agent and Cairvio all write in, such as the page of a character

/** The whole path of a file that Cairvio keeps in the project. One that a link leads out of it is not Cairvio's to read, write or throw away. */
export function at(project: string, path: string): string {
  const file = join(project, path);
  let near = file;
  while (near !== project && !lstatSync(near, { throwIfNoEntry: false })) near = dirname(near);
  const home = realpathSync.native(project);
  let real = '';
  try { real = realpathSync.native(near); } catch { /* a link to something that isn't there: writing would make it, wherever that is */ }
  if (real !== home && !real.startsWith(home.endsWith(sep) ? home : home + sep)) throw Error(`“${path.split('/')[0]!}” leads to a place outside this project, so Cairvio leaves it alone. Put the folder itself in the project.`);
  return file;
}
export const read = (project: string, path: string) => {
  const file = at(project, path);
  let is: Buffer;
  try { is = readFileSync(file); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
  // in another encoding the accents would be broken for good at the next save
  if (/\.(?:ink|md)$/.test(path) && !isUtf8(is)) throw Error(`${path} isn’t saved as UTF-8, so its accents would break here. Save it as UTF-8 in your editor, or ask your agent.`);
  return is.toString('utf8');
};
export const lf = (t: string | null) => (t ?? '').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
/** Saving goes by way of this file. A link that lies there would send it to another place. */
export const unlink = (project: string, path: string) => { const file = join(project, path); if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(file); };
/** Writes only what is different, with the line ends the file had. */
export function write(project: string, path: string, text: string) {
  const was = read(project, path);
  if (was !== null && lf(was) === text) return;
  unlink(project, `${path}.next`);
  saveFile(at(project, path), was?.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text);
}

/** A page in parts, by its headings. What Cairvio doesn't know stays where it is. */
export interface Part { head: string; body: string }
export const partsOf = (page: string): Part[] => {
  const parts: Part[] = [{ head: '', body: '' }];
  let code = false;
  for (const l of page.split('\n')) {
    if (/^\s*```/.test(l)) code = !code;
    const head = code ? null : /^##\s+(.+?)\s*$/.exec(l);
    if (head) parts.push({ head: head[1]!, body: '' }); else parts.at(-1)!.body += `${l}\n`;
  }
  return parts.map((p) => ({ head: p.head, body: p.body.trim() }));
};
export const pageOf = (parts: Part[]) => `${parts.map((p) => [p.head && `## ${p.head}`, p.body].filter(Boolean).join('\n\n')).filter(Boolean).join('\n\n')}\n`;
export const part = (parts: Part[], head: string) => parts.find((p) => p.head.toLowerCase() === head.toLowerCase())?.body ?? '';
export const put = (parts: Part[], head: string, body: string) => {
  const p = parts.find((x) => x.head.toLowerCase() === head.toLowerCase());
  if (p) p.body = body; else if (body) { const looks = parts.findIndex((x) => x.head === 'Looks'); parts.splice(looks < 0 ? parts.length : looks, 0, { head, body }); }
};
/** Words of the person inside a page: a heading in them would cut the page in two. */
export const calm = (t: string) => t.trim().replace(/^(\s*)(#{1,6}\s|```)/gm, '$1\\$2');
export const loud = (t: string) => t.replace(/^(\s*)\\(#{1,6}\s|```)/gm, '$1$2');
