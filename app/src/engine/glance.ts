import { inShort } from '../shared/glance';
import type { Item, LastWords, SessionInfo } from '../shared/types';
import { markOf } from './offers';
import { withoutPointed } from './pointed';
import { applyLine, empty, type Line, type Running } from './timeline';

const YOU = 220, IT = 260;

const itemsOf = (lines: Line[]): Item[] => {
  let t = empty();
  const running: Running = new Map();
  for (const l of lines) t = applyLine(t, l, running);
  return t.items;
};

/**
 * What was said last, for the card beside a closed session. Nothing changes by reading it. `items`: the talk, when it is still open here;
 * `part`: one part of the saved talk, because each agent and each fresh session keeps its own. The newest part is read first, and an
 * older one only for what isn't found yet. A button can carry words the person never saw, so those never count as theirs.
 */
export async function lastWords(info: SessionInfo, items: Item[], part: (nth: number) => Promise<Line[]>): Promise<LastWords> {
  const theirs = (text: string) => info.typed?.includes(markOf(text));
  const unheard = info.unheard ? withoutPointed(info.unheard.text) : '';
  let you = unheard && theirs(unheard) ? unheard : undefined, it: string | undefined;
  const look = (all: Item[]) => {
    you ??= all.findLast((x): x is Extract<Item, { kind: 'you' }> => x.kind === 'you' && x.heard !== 'back' && Boolean(theirs(x.text)))?.text;
    it ??= all.findLast((x): x is Extract<Item, { kind: 'say' | 'plan' }> => (x.kind === 'say' || x.kind === 'plan') && inShort(x.text, IT) !== '')?.text;
  };
  look(items);
  if (!items.length) {
    for (let i = (info.earlier?.length ?? 0) - (info.agentId ? 0 : 1); i >= 0 && (!it || (!you && info.typed?.length)); i--) look(itemsOf(await part(i).catch(() => [])));
  }
  return { ...(you ? { you: inShort(you, YOU) } : {}), ...(it ? { it: inShort(it, IT) } : {}) };
}
