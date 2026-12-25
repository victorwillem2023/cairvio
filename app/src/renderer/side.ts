import type { PhoneOpened, PhoneState } from '../shared/phone';

/** What stands beside the app: nothing, what goes on inside it, the sliders of a game, styles to try on it, what its playtester found, what real players did, the app on the person's phone, or a page of it to share. There is room for one, so opening one closes the other. */
export type Side = null | { is: 'inside' } | { is: 'feel' } | { is: 'tester' } | /** What real people did in it. */ { is: 'real' } | /** Styles, tried on the app. */ { is: 'style' } | { is: 'phone'; /** Null while it is still opening. */ opened: PhoneOpened | null } | /** The app as a file for Android. */ { is: 'apk' } | /** The app as a page on claude.ai. */ { is: 'share' };

/** The answer to one press on "On your phone". By now something else can stand there, or news of the phone itself. */
export const answered = (side: Side, asked: Side, opened: PhoneOpened): Side => (side === asked ? { is: 'phone', opened } : side);

/** News of the phone never opens the panel. Null: the program shut the door itself; what is still opening, or was refused, stays. */
export function heard(side: Side, state: PhoneState | null): Side {
  if (side?.is !== 'phone') return side;
  if (state) return { is: 'phone', opened: { ok: true, state } };
  return side.opened?.ok ? null : side;
}
