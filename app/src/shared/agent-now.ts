import { isWaiting, type MapInk, type MapMark } from './mapink';
import type { Looked } from './partmap';
import { helperName, here, type Helper, type Team } from './roles';

// What an agent does this moment, from what is really underway. The Team page and the map say the same.

export const listed = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ').replace(/, ([^,]*)$/, ' and $1'));

export interface AgentNow { is: 'busy' | 'next' | 'asks' | 'offers'; says: string; /** Where. Missing: it looks over the whole map. */ mark?: MapMark }
/** Nothing: nobody called it, and nothing of it waits for the person. */
export function agentNow(ink: MapInk, id: Helper, nameOf: (key: string) => string | undefined): AgentNow | undefined {
  const at = (m: MapMark) => { const names = m.on.flatMap((k) => nameOf(k) ?? []); return m.whole ? 'the map' : names.length ? listed(names) : 'an empty spot'; };
  // what stood on parts that are gone doesn't show on the map either
  const marks = ink.marks.filter((m) => !m.on.length || m.on.some(nameOf));
  const runs = marks.find((m) => ink.busy[m.id]?.by === id && ink.busy[m.id]!.runs);
  if (runs) return { is: 'busy', says: `Answers on ${at(runs)}`, mark: runs };
  if (ink.looking && id === 'maker') return { is: 'busy', says: 'Looks at your map' };
  const next = marks.find((m) => ink.busy[m.id]?.by === id);
  if (next) return { is: 'next', says: 'Comes to your mark next', mark: next };
  // the newest first: that is what they were talking about
  const free = marks.filter((m) => !ink.busy[m.id] && !isWaiting(m, ink.busy)), asks = free.findLast((m) => m.said.at(-1)?.by === id && m.said.at(-1)!.ask?.length);
  if (asks) return { is: 'asks', says: `Asks you something on ${at(asks)}`, mark: asks };
  const offers = free.findLast((m) => m.offer?.by === id);
  return offers && { is: 'offers', says: `Suggests “${offers.offer!.name}”`, mark: offers };
}
/** The layer where a mark lies, to go there before it opens. */
export const layerOf = (m: MapMark, looked: Looked) => { const part = m.on.find((k) => looked.of.has(k)); return part ? looked.up(part).at(-1) ?? '' : m.layer; };
/** Who is at work this moment, in one line. Empty: nobody. */
export function busyLine(ink: MapInk, game: boolean, team: Team, nameOf: (key: string) => string | undefined): string {
  const all = here(team).flatMap((m) => { const now = agentNow(ink, m.id, nameOf); return now?.is === 'busy' ? [`${helperName(m.id, game, team)} ${now.says[0]!.toLowerCase()}${now.says.slice(1)}`] : []; });
  return all.length > 2 ? `${all[0]!}, and ${all.length - 1} others are at work too` : all.join(', and ').replace(/, and The /, ', and the ');
}
