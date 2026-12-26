import { useSyncExternalStore } from 'react';

// What a sentence is about lights up on the page, so the person sees what Cairvio thinks they mean before they say yes.

export interface Lit { ids: ReadonlySet<string>; /** `goes`: it will be removed. */ how: 'goes' | /** It is what was just named. */ 'about' }
const NONE: Lit = { ids: new Set(), how: 'goes' }, tells = new Set<() => void>();
let now = NONE;
export const lightUp = (ids: string[], how: Lit['how']) => { if (!ids.length && now === NONE) return; now = ids.length ? { ids: new Set(ids), how } : NONE; for (const f of tells) f(); };
export const useLit = () => useSyncExternalStore((f) => { tells.add(f); return () => { tells.delete(f); }; }, () => now);
