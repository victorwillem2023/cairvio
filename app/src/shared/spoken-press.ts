import { buttonFor, isNameOf, type Button } from './pressing';
import { namedBy } from './sounds-like';
import type { Heard, Scene } from './spoken';

export const pressed = (b: Button): Heard => (b.off ? { is: 'cannot', why: `“${b.name}” can’t be pressed now.` }
  : b.care === 'hand' ? { is: 'cannot', why: `“${b.name}” keeps your work safe or gives something free, so a voice alone doesn’t press it. Please press it yourself.` }
  : { is: 'do', all: [{ do: 'press', on: b.id }] });
/** “Press Save”. `said`: the words as they were said, `read`: the same as they are read. */
export function asksPress(said: string[], read: string, all: Button[] = []): Heard | null {
  const m = all.length ? /^(?:press|click|tap|hit)(?: on)?(?: the)? (.+?)(?: (?:button|tab|switch))?$/.exec(read) : null;
  if (!m) return null;
  const name = m[1]!, { of, unsure } = buttonFor(name, all), from = read.slice(0, read.indexOf(name, 4)).trim().split(' ').length;
  if (of.length === 1 && !unsure) return pressed(of[0]!);
  return of.length ? { is: 'which', name, of, again: 'press …', ...(unsure ? { unsure } : {}) } : { is: 'none', name: said.slice(from, from + name.split(' ').length).join(' ').replace(/[.,!?]+$/, '') };
}
/** Only the name of a button, as it stands there. The name of a page means the page. */
export function namesButton(reads: string[], { buttons = [], places }: Scene): Heard | null {
  const by = reads.map((r) => isNameOf(r, buttons)).find((x) => x.length) ?? [], [one] = by;
  if (!one || reads.some((r) => namedBy(r, places).length)) return null;
  return by.length === 1 ? pressed(one) : { is: 'which', name: reads[0]!, of: by, again: 'press …' };
}
