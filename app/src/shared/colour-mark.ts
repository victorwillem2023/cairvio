import { onDark, recoloured } from './colours';
import type { MapMark } from './mapink';

const big = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
/** A mark with another colour, and what is said about it. `name`: how the mark is called. */
export function colouredMark(m: MapMark, d: { hue: string; name: string; part?: string }, name: string): { mark: MapMark; says: string } {
  if (!m.line && !m.ring && m.on.length !== 2) throw Error(`${big(name)} has no line that can have a colour.`);
  const hue = onDark(d.hue), to = recoloured(m, hue, d.part), { hue: _hue, parts: _parts, ...bare } = m;
  if (!to) throw Error(m.parts ? `I don’t know which part of ${name} is the ${d.part}. Its parts are ${[...new Set(m.parts.map((p) => p.name))].join(', ')}.` : `${big(name)} has no parts with a name, so it can only have one colour.`);
  return { mark: { ...bare, ...to }, says: `${d.part ? `The ${d.part} of ${name}` : big(name)} is ${d.name} now${hue.toLowerCase() === d.hue.toLowerCase() ? '' : ', a bit lighter so you can see it here'}` };
}
