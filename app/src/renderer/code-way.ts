import type { CodeAtlas } from '../shared/code-map';
import type { Idea } from '../shared/types';

/**
 * Where something the app does passes through, at the finest place that is on the map now. `line`: how the way gets here from the stop
 * before it. 'code': the code bears it out. 'told': it doesn't, or nobody could tell. 'person': somebody does something in between, so no line.
 */
export interface Stop { at: number; numbers: number[]; line: 'code' | 'told' | 'person' }

/** The steps of an idea on the map as it stands now. Steps in a row at one place are one stop. */
export function stopsOf(map: CodeAtlas, idea: Idea, home: number, shown: ReadonlySet<number>): Stop[] {
  const stops: Stop[] = [];
  let line: Stop['line'] = 'code';
  idea.steps.forEach((s, i) => {
    if (s.kind === 'you' || idea.steps[i - 1]?.kind === 'you') line = 'person';
    else if (i && !idea.sure?.[i - 1] && line === 'code') line = 'told';
    const id = map.find(home, s.where), at = id === undefined ? undefined : map.in(id, shown);
    if (at === undefined) return;
    const last = stops.at(-1);
    if (last?.at === at) last.numbers.push(i + 1); else stops.push({ at, numbers: [i + 1], line });
    line = 'code';
  });
  return stops;
}

/** Every number a place carries. A way that comes back to a place gives it more than one. */
export function numbersAt(stops: Stop[]): Map<number, number[]> {
  const all = new Map<number, number[]>();
  for (const s of stops) all.set(s.at, [...(all.get(s.at) ?? []), ...s.numbers]);
  return all;
}
