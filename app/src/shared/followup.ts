import type { CardWait, ChatCard, SessionInfo } from './types';

/** A long title, cut for inside another sentence. */
export const shortTitle = (title: string) => (title.length > 40 ? `${title.slice(0, 39).trimEnd()}…` : title);

/** When a card that starts by itself does so, for under its title in the talk. */
export const startsWhen = (w: CardWait, here: string): string =>
  w.for === 'plan' ? 'It starts by itself once your plan has room again.'
    : w.for === 'room' ? 'It starts by itself once there is room beside your other work.'
      : w.name === here ? 'It builds on this work, so it starts by itself once this is on main.' : `It starts by itself once “${shortTitle(w.name ?? 'the work before it')}” is on main.`;
/** The same, for in the list of sessions. */
export const waitsNote = (w: CardWait): string => (w.for === 'plan' ? 'Waits for your plan' : w.for === 'room' ? 'Waits for a free place' : `After “${shortTitle(w.name ?? 'other work')}”`);

/** The cards that start by themselves later, each with the talk it came from. */
export const comingUp = (sessions: SessionInfo[]): { from: SessionInfo; card: ChatCard & { waits: CardWait } }[] =>
  sessions.flatMap((from) => (from.cards ?? []).flatMap((c) => (c.waits && !c.into ? [{ from, card: { ...c, waits: c.waits } }] : [])));

/** What gets a talk of its own and what stays in the one that is open. Every place that decides this says it in these words. */
export const OWN_WORK = 'something that is work of its own: another feature, a change to most of the app or game (from 2D to 3D, one floor to a whole house), or something broken that this work doesn’t touch';
export const SAME_WORK = 'a change, a repair or a small addition to the work of this talk, or anything that takes only a few small steps';
