import type { Advised } from '../shared/types';
import { drawIt, TIDY } from './alike';
import { DOOR, PRODUCT, SPLIT } from './split';

/** What a press on a suggestion about a part or a screen starts. Null for every other kind of review. `other`: the second thing the card offers. */
export function begunBy(a: Advised, other = false): { words: string; title: string } | null {
  if (a.apart && (a.do === 'split' || a.do === 'product')) {
    if ((a.do === 'product') !== other) return { words: PRODUCT, title: `Its own product? ${a.apart.name}` };
    return a.apart.door ? { words: DOOR, title: `One front door: ${a.apart.name}` } : { words: SPLIT, title: `Split off: ${a.apart.name}` };
  }
  if (a.do === 'screens') return a.kind === 'full' ? { words: TIDY.full, title: 'Make a screen calmer' } : { words: TIDY.alike, title: a.title.replace(/^\d+ nearly equal/, 'Make one of the') };
  return null;
}
export const toDraw = (a: Advised): string | null => (a.do === 'screens' ? drawIt(a) : null);

/** One of each kind, for practice. */
export const practiceSuggested = (): Advised[] => [
  {
    id: 'split src/routes', do: 'split', kind: 'part', weight: 18, title: 'The route planner could be one part that both apps use',
    facts: ['City walks holds 4 pieces of it too', '14 of its 19 changes touched nothing else', 'Has tests of its own', 'Uses nothing of your app'],
    why: 'Now every improvement has to be made twice. You get a plan in cards first, and nothing moves before you pick one.', apart: { name: 'The route planner', files: 6, other: 'City walks' }, spots: ['src/routes'],
  },
  {
    id: 'alike button', do: 'screens', kind: 'alike', weight: 4, title: '4 nearly equal buttons', facts: ['On 4 screens', 'Different corners, space inside and colour'],
    why: 'One of each keeps your screens calm, and a change to it reaches them all. Making them one shows you a plan first.',
    looks: [
      { kind: 'button', on: 'The route list', draw: { back: '#2f7d4f', ink: '#ffffff', round: '8px' } }, { kind: 'button', on: 'The map', draw: { back: '#2f7d4f', ink: '#ffffff', round: '14px' } },
      { kind: 'button', on: 'Races', draw: { back: '#35895a', ink: '#ffffff', round: '4px' } }, { kind: 'button', on: 'Your account', draw: { back: '#2c7a55', ink: '#ffffff', round: '20px' } },
    ], spots: ['save-button in src/web/list.tsx'],
  },
  {
    id: 'full src/web/account.tsx', do: 'screens', kind: 'full', weight: 31, title: 'Your account is fuller than your other screens', facts: ['31 things to press or fill in', 'Your other screens have about 6'],
    why: 'Counted in its code, so what waits behind a press already counts too. The most used can stay in sight, and you see a plan before anything changes.', full: { all: 31, fill: 12, usual: 6, usualFill: 2 }, spots: ['src/web/account.tsx'],
  },
];
