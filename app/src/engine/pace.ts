import type { Pace, Proof } from '../shared/types';
import type { Asked } from './grow';

/**
 * How fast the pages open after a change, from Cairvio's own two checks: what a page downloads before it works, and how long it takes
 * on a slow phone. The gate says only that they pass. They build the app and open a browser, so they run beside the hand-over.
 */

const PAGE = /^page weight(?: \((.+?)\))?: ([\d.]+) KB\b(.*)$/;
const TIME = /^speed \((.+?)\): first screen (.+?), usable (.+?)(?:, a tap answered (.+?))? \(a slow phone on slow 4G\)(.*)$/;
const SLOWER = /^ {2}slower than before: (first screen|usable|a tap answered) (.+?) \(was (.+?), allowed up to (.+?)\)$/;
const STEP = /^ {2}(.+): (.+?) on slow 4G, (.+?) on fast 4G \(was (.+?), (.+?)\) SLOWER$/;
const SAID = { 'first screen': 'shows after', usable: 'usable after', 'a tap answered': 'answers a tap after' } as const;

/** What the two checks printed. Null when neither measured something. */
export function readPace(weight: string, speed: string): Pace | null {
  const worse: Pace['worse'] = [], pages: Pace['pages'] = [];
  const page = (name: string) => { const p = pages.find((x) => x.name === name) ?? { name }; if (!pages.includes(p)) pages.push(p); return p; };
  for (const line of weight.split(/\r?\n/)) {
    const m = PAGE.exec(line);
    if (!m) continue;
    const [, name = 'app', kb, rest = ''] = m;
    const most = /^(?:, the budget is| of) ([\d.]+) KB/.exec(rest)?.[1], grew = /^, heavier than the baseline allows \(([\d.]+) KB/.exec(rest)?.[1];
    Object.assign(page(name), { kb: Number(kb), ...(most ? { most: Number(most) } : {}) });
    if (grew) worse.push({ say: `Heavier to open: ${grew} KB to ${kb} KB`, where: [name] });
    else if (rest.startsWith(', the budget is')) worse.push({ say: `Too heavy to open: ${kb} KB, and the most is ${most} KB`, where: [name] });
  }
  let at = '';
  for (const line of speed.split(/\r?\n/)) {
    const t = TIME.exec(line);
    if (t) {
      at = t[1]!;
      // numbers of another computer, or without one to compare with, are shown and never judged
      Object.assign(page(at), { first: t[2]!, usable: t[3]!, ...(t[4] ? { tap: t[4] } : {}), ...(t[5]!.trim() ? {} : { compared: true }) });
    }
    const s = SLOWER.exec(line);
    if (s && at) worse.push({ say: `Slower on a slow phone: ${SAID[s[1] as keyof typeof SAID]} ${s[2]}, was ${s[3]}`, where: [at] });
    const w = STEP.exec(line);
    if (w) worse.push({ say: `A step got slower on a slow phone: ${w[2]}, was ${w[4]}`, where: [w[1]!] });
  }
  return pages.length || worse.length ? { worse, pages } : null;
}

/** Runs the checks that are due, in the session's own folder. `on`: the work still stands still. */
export async function paceOf(folder: string, due: Proof['timed'], ask: Asked, on: () => boolean): Promise<Pace | null> {
  const weight = due.includes('page weight') ? await ask(folder, ['perfbudget'], 180).catch(() => '') : '';
  // what the first one built is still there
  const speed = due.includes('speed') && on() ? await ask(folder, ['speed', ...(PAGE.test(weight.split(/\r?\n/)[0]!) ? ['--no-build'] : [])], 180).catch(() => '') : '';
  return readPace(weight, speed);
}
