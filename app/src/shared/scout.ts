import { givenText } from './storm';
import type { Goal, Start } from './types';

export const GOALS: { id: Goal; label: string; about: string }[] = [
  { id: 'fun', label: 'For fun or to learn', about: 'What others make hardly matters.' },
  { id: 'known', label: 'To get it known', about: 'Open source or free, with people who use it.' },
  { id: 'earn', label: 'To earn money', about: 'Then what exists matters a lot.' },
];
export const isGoal = (g: unknown): g is Goal => GOALS.some((x) => x.id === g);
/** The twist they took, when there is one. */
export const twistOf = (s: Start) => (s.scout?.twist === undefined ? undefined : s.scout.found?.twists[s.scout.twist]);
/** The idea in their words, with what came from their ideas board and the twist they took. */
export const ideaOf = (s: Start) => { const t = twistOf(s); return [s.words, s.board && `\n${givenText(s.board, s.words)}`, t && `The twist I picked: ${t.idea}`].filter(Boolean).join('\n'); };
/** The lessons of players they took along. */
export const tookOf = (s: Start) => s.scout?.players?.found?.lessons.filter((l) => s.scout!.players!.took?.includes(l.id)) ?? [];
/** The idea grew since it was looked at. */
export const isOlder = (s: Start) => Boolean(s.scout?.found && s.scout.found.words !== s.words);
/** So many days ago it was looked at. */
export const daysOld = (at: number, now = Date.now()) => Math.max(0, Math.floor((now - at) / 86_400_000));
