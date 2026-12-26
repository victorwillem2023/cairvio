import { likeness, namedBy, type Named } from './sounds-like';

/** A setting that can be said out loud. `options`: what it can be. */
export interface Setting extends Named { options: Named[]; /** Which one it is now. */ now: string; /** These make Cairvio less careful, so a voice alone never picks them. */ byHand?: string[]; /** What it does besides, so it is asked first. */ first?: string }
/** What a sentence wants to set. `to` is missing when only the setting was named. */
export type Wants = { what: Setting; to?: string };

const ON = { on: ['on', 'enable', 'show'], off: ['off', 'disable', 'hide'] };
const oneOf = <T extends Named>(said: string, all: T[]): T | undefined => { const by = namedBy(said.replace(/^(?:the|my) /, '').replace(/ settings?$/, ''), all); return by.length === 1 && likeness(said.replace(/^(?:the|my) /, '').replace(/ settings?$/, ''), by[0]!) > .8 ? by[0] : undefined; };
/** Reads a sentence in plain words. Nothing: it is about something else. */
export function wantsSet(t: string, all: Setting[]): Wants | null {
  const turns = (word: string, name: string): Wants | null => { const what = oneOf(name, all), to = ON.on.includes(word) ? 'on' : 'off'; return what?.options.some((o) => o.id === to) ? { what, to } : null; };
  let m = /^(?:turn|switch|put|set) (on|off) (.+)$/.exec(t) ?? /^(enable|disable|show|hide) (.+)$/.exec(t);
  if (m) { const w = turns(m[1]!, m[2]!); if (w) return w; }
  m = /^(?:turn|switch|put|set) (.+) (on|off)$/.exec(t);
  if (m) { const w = turns(m[2]!, m[1]!); if (w) return w; }
  m = /^(?:change|set|switch|put|turn|make) (.+?) (?:to|on|at) (.+)$/.exec(t);
  if (m) { const what = oneOf(m[1]!, all), to = what && oneOf(m[2]!, what.options); if (what) return { what, ...(to ? { to: to.id } : {}) }; }
  // “use Codex for new work”: only one setting knows that word
  m = /^(?:use|switch to|work with|talk with|listen (?:to|with)) (.+?)(?: (?:for|as) (.+))?$/.exec(t);
  if (m) { const fits = all.flatMap((what) => { const to = what.options.every((o) => o.id === 'on' || o.id === 'off') ? undefined : oneOf(m![1]!, what.options); return to && (!m![2] || likeness(m![2], what) > .6) ? [{ what, to: to.id }] : []; }); if (fits.length === 1) return fits[0]!; }
  m = /^(?:change|set) (.+)$/.exec(t);
  const what = m && oneOf(m[1]!, all);
  return what ? { what } : null;
}
