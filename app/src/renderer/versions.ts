import type { Made } from '../shared/types';

/** Names that say nothing about what is in it, so two of them are not the same thing twice. */
const ANY = /^(?:picture|image|screenshot|screen|shot|photo|plan|untitled)?\s*\d*$/i;

/** Things of one session with the same name are versions of each other, the first one first. "Before x" and "After x" are both x. */
export function versionsIn(things: Made[]): Made[][] {
  const found = new Map<string, Made[]>();
  for (const t of things) {
    const same = (t.kind === 'picture' || t.kind === 'plan') && !ANY.test(t.name.trim());
    const key = same ? `${t.kind} ${t.name.trim().toLowerCase().replace(/^(?:before|after)\s+(?=\S)/, '')}` : t.id;
    found.set(key, [...(found.get(key) ?? []), t]);
  }
  return [...found.values()];
}
