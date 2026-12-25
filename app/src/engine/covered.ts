import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FirstCard, SessionInfo, Start } from '../shared/types';

// One piece of work can do another first card too. Only the agent knows, so it writes that behind that card in docs/PRODUCT.md, where the
// next agent reads it as well. The window then no longer offers that card as the one to start with.

/** For the agent that builds a first card. */
export const COVERS = 'When this work also does all that another one of those cards says, end the line of that card there with “Done with” and the title of this one, in the same commit.';

const flat = (t: string) => t.replace(/[\s|]+/g, ' ').trim();

/** The titles of the first cards that the page says are done with other work. */
export function coveredIn(page: string, cards: FirstCard[]): string[] {
  const part = /^## First cards\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(page.replace(/\r/g, ''))?.[1] ?? '';
  const lines = part.split(/\n(?=\d+\. )/).map(flat);
  /** What stands behind the name of a card, without quotes and bold. */
  const behind = (c: FirstCard) => lines.flatMap((l) => { const name = `**${flat(c.title)}**`, at = l.indexOf(name); return at < 0 ? [] : [l.slice(at + name.length).replace(/["“”'‘’*]/g, '')]; });
  const bare = (t: string) => flat(t).replace(/["“”'‘’*]/g, '');
  return cards.filter((c) => behind(c).some((l) => cards.some((o) => o !== c && l.toLowerCase().includes(`done with ${bare(o.title).toLowerCase()}`)))).map((c) => c.title);
}

export type Saved = Pick<SessionInfo, 'id' | 'stages' | 'state'>;
/** The first cards after a session was saved, with what it did of the others. Null when nothing changes. */
export function afterSave(s: Start, info: Saved): FirstCard[] | null {
  if (!s.path || !s.cards?.some((c) => c.session === info.id) || info.state === 'working' || !info.stages.includes('commit')) return null;
  let page: string;
  try { page = readFileSync(join(s.path, 'docs/PRODUCT.md'), 'utf8'); } catch { return null; }
  const done = coveredIn(page, s.cards);
  // a card with work of its own says itself how far it is
  const next = s.cards.map((c) => (!c.session && !c.covered && done.includes(c.title) ? { ...c, covered: info.id } : c));
  return next.some((c, i) => c !== s.cards![i]) ? next : null;
}

/** Keeps what `afterSave` finds. A list that can't be saved now never stops the work: the next change says it again. */
export function keepCovered(s: Start, info: Saved, set: (cards: FirstCard[]) => void) {
  const cards = afterSave(s, info);
  if (cards) try { set(cards); } catch { /* the next change */ }
}
