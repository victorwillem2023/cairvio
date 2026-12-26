import type { Field } from '../shared/spoken';
import type { Done } from './hands';
import { idOf, inSight, nameOf, seenIn } from './on-screen';

// Every field in sight can be written in out loud, and every slider can be set. They are read from the page itself, so a new page needs nothing for it.

type At = HTMLInputElement | HTMLTextAreaElement;
/** Never a password or a file. The box of the prompt and the bar have their own words. */
const FIELD = 'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="number"], input[type="range"], input[type="url"]', NOT = '.composer, .talkbar, [data-by-hand]';
const titled = (at: At) => nameOf(at) || at.placeholder.trim();
const all = () => seenIn<At>(FIELD).filter((at) => !at.closest(NOT) && !at.disabled && !at.readOnly && titled(at));
const isSlider = (at: At) => at instanceof HTMLInputElement && (at.type === 'range' || at.type === 'number');
const short = (v: string) => (v.length > 60 ? `${v.slice(0, 57)}…` : v);
export const fieldsNow = (): Field[] => all().map((at) => ({ id: idOf(at), name: titled(at), now: short(at.value), ...(isSlider(at) ? { between: [(at as HTMLInputElement).min || '0', (at as HTMLInputElement).max || (at.getAttribute('type') === 'range' ? '100' : '')].join(' to ') } : {}) }));

const put = (at: At, v: string) => {
  Object.getOwnPropertyDescriptor(at instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(at, v);
  at.dispatchEvent(new Event('input', { bubbles: true })); at.dispatchEvent(new Event('change', { bubbles: true }));
};
/** Writes it there, and looks whether it stands there. */
export async function fill(id: string, text: string): Promise<Done> {
  const at = all().find((x) => idOf(x) === id);
  if (!at) throw Error('That field isn’t there any more.');
  const name = titled(at), was = at.value, slider = isSlider(at), to = slider ? /-?\d+(?:[.,]\d+)?/.exec(text)?.[0].replace(',', '.') : text;
  if (to === undefined) throw Error(`“${name}” needs a number.`);
  at.focus(); put(at, to);
  await new Promise((d) => setTimeout(d, 60));
  const now = all().find((x) => idOf(x) === id)?.value ?? '';
  if (now === was && was !== to) throw Error(`“${name}” didn’t change.`);
  return { say: `“${name}” is ${now ? `“${short(now)}”` : 'empty'} now`, undo: () => { if (!at.isConnected || !inSight(at)) throw Error(`“${name}” isn’t there any more.`); put(at, was); } };
}
