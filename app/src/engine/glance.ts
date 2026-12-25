import { inShort, YOU } from '../shared/glance';
import type { Item, LastWords, SessionInfo } from '../shared/types';
import { markOf } from './offers';
import { applyLine, empty, type Line, type Running } from './timeline';

const IT = 260;

const itemsOf = (lines: Line[]): Item[] => {
  let t = empty();
  const running: Running = new Map();
  for (const l of lines) t = applyLine(t, l, running);
  return t.items;
};

/**
 * What was said last, for the card beside a closed session. Nothing changes by reading it. `items`: the talk, when it is still open here;
 * `part`: one part of the saved talk, because each agent and each fresh session keeps its own. The newest part is read first, and an
 * older one only when the newer one could be read and doesn't have it: what is older is not what was said last.
 */
export async function lastWords(info: SessionInfo, items: Item[], part: (nth: number) => Promise<Line[]>): Promise<LastWords> {
  let you = info.said, it: string | undefined;
  const look = (all: Item[]) => {
    const mine = all.findLast((x) => x.kind === 'you'), its = all.findLast((x) => (x.kind === 'say' || x.kind === 'plan') && x.text.trim());
    // From before their last words were kept. The talk also holds what buttons sent, and misses what they typed while the agent worked: only quoted when it is surely theirs and the last.
    if (mine?.kind === 'you') you ??= !info.midway?.length && markOf(mine.text) === info.typed?.at(-1) ? inShort(mine.text, YOU) : '';
    if (its?.kind === 'say' || its?.kind === 'plan') it ??= inShort(its.text, IT);
  };
  look(items);
  if (!items.length) {
    for (let i = (info.earlier?.length ?? 0) - (info.agentId ? 0 : 1); i >= 0 && (it === undefined || (you === undefined && info.typed?.length)); i--) {
      const lines = await part(i).catch(() => []);
      if (!lines.length) break;
      look(itemsOf(lines));
    }
  }
  return { ...(you ? { you } : {}), ...(it ? { it } : {}) };
}
