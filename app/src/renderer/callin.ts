import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { TalkTo } from '../shared/phone-talk';

// Where the next words go, for whoever talks and whoever types: the board does them, the prompt keeps them until it is sent.

let to: TalkTo = 'board';
const tells = new Set<() => void>(), calls = new Set<(role: string) => void>();
export const setTo = (next: TalkTo) => { if (next === to) return; to = next; for (const f of tells) f(); };
export const toNow = () => to;
export const useTo = () => useSyncExternalStore((f) => { tells.add(f); return () => { tells.delete(f); }; }, toNow);

/** Somebody was pressed: their name comes to stand in the bar, and the person says or types the rest. */
export const callInBar = (role: string) => { for (const f of calls) f(role); };
export function useCalled(run: (role: string) => void) {
  const now = useRef(run);
  now.current = run;
  useEffect(() => { const f = (role: string) => now.current(role); calls.add(f); return () => { calls.delete(f); }; }, []);
}

const BOX = '.composer textarea';
/** The box of the prompt: the one they are in, or else the one at the bottom of the page. */
export const theBox = () => { const at = document.activeElement; return at instanceof HTMLTextAreaElement && at.closest('.composer') ? at : document.querySelector<HTMLTextAreaElement>(`.dock ${BOX}`) ?? document.querySelector<HTMLTextAreaElement>(BOX); };
/** Who goes into a message box talks to that box, until they press somewhere else. The bar itself changes nothing. */
export function useWhere() {
  useEffect(() => {
    const at = (e: Event) => (e.target instanceof Element ? e.target : null);
    const down = (e: Event) => { const t = at(e); if (!t || t.closest('.voice, .talkbar, .voicesays, dialog, .menu')) return; setTo(t.closest('.composer, .parked') ? 'prompt' : 'board'); };
    const into = (e: Event) => { if (at(e)?.matches(BOX)) setTo('prompt'); };
    window.addEventListener('pointerdown', down, true); window.addEventListener('focusin', into);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('focusin', into); };
  }, []);
}
