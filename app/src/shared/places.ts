import type { CodePlace } from './types';

export const HERE = 'here';
/** What is picked. `at`: a service, `here` for only this computer, or `other` for any other address. */
export interface Picked { at: string; address: string; cards: CodePlace['cards'] }
export const START: Picked = { at: HERE, address: '', cards: 'cairvio' };
export const placeFrom = (p: Picked): CodePlace => (p.at === HERE ? { cards: p.cards } : { address: p.address.trim(), cards: p.cards });
export const complete = (p: Picked) => p.at === HERE || !!p.address.trim();
