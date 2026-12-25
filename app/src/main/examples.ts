import { join } from 'node:path';
import { Examples } from '../engine/examples';
import type { ShownExample } from '../shared/examples';
import type { Start } from '../shared/types';
import { pageShot, webAddress } from './page-shot';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** The examples for the looks of new projects: a picture they give, or a page of the web. */
export function handleExamples(handle: Handle, { data, starts, tell }: { data: string; starts: () => Start[]; tell: (now: { start: string; all: ShownExample[] }) => void }) {
  const examples = new Examples(join(data, 'examples'), (start, all) => tell({ start, all }));
  const open = (id: string) => { const s = starts().find((x) => x.id === id); if (!s || s.taste) throw Error('The look is chosen already.'); return id; };
  /** Pages that are still being opened: looks that are asked for meanwhile wait for them. */
  const coming = new Map<string, Promise<void>>();
  handle('examples', (start: string) => examples.list(start));
  handle('examples-add', (start: string, x: { name: string; small: string; measured: string }, jpg: Uint8Array) => examples.add(open(start), { name: String(x.name), small: String(x.small), measured: String(x.measured) }, jpg));
  handle('examples-link', (start: string, text: string) => {
    open(start);
    if (coming.has(start)) throw Error('Another page is still being opened.');
    const link = webAddress(String(text));
    if (!link) throw Error('This isn’t an address on the web. Paste a link, or a picture.');
    const one = pageShot(link).then(({ jpg, ...page }) => examples.add(open(start), { ...page, link }, new Uint8Array(jpg))).finally(() => { coming.delete(start); });
    coming.set(start, one);
    return one;
  });
  handle('examples-take', (start: string, id: string, take: string[]) => examples.take(open(start), id, take));
  handle('examples-drop', (start: string, id: string) => examples.drop(start, id));
  return {
    /** For the looks of this project. */
    given: async (project: string) => { const s = starts().find((x) => x.path === project && !x.taste); if (!s) return []; await coming.get(s.id)?.catch(() => {}); return examples.given(s.id); },
    tidy: () => examples.tidy(starts().filter((s) => !s.taste).map((s) => s.id)),
  };
}
