import { useEffect, useRef } from 'react';
import { exactly } from '../shared/exact';
import { promptOf, type Turn } from '../shared/meaning';
import { plainWords } from '../shared/sounds-like';
import type { Scene } from '../shared/spoken';
import { surely } from '../shared/sure';
import { isFiller, isNothing, type Asks } from '../shared/talking';
import { theBox, toNow } from './callin';
import { lightUp } from './lights';
import { namedIn } from './settled';

const { hear } = window.cairvio;
interface Now { busy: () => boolean; waits: () => Asks | null; reads: () => boolean; scene: (said?: string) => Scene; turns: () => Turn[] }
/** Most likely all of a sentence comes in a moment before it is sure. What is plain is done then, and Claude begins to read the rest. Gives the answer that is on its way already, for the same question. */
export function useAhead(now: Now) {
  const ahead = useRef<{ prompt: string; answer: Promise<string> } | null>(null), latest = useRef(now);
  latest.current = now;
  useEffect(() => hear.onEarly(({ text, n }) => {
    const { busy, waits, reads, scene, turns } = latest.current;
    if (busy() || isNothing(text) || (toNow() === 'prompt' && theBox())) return;
    const open = waits(), exact = exactly(text, open), s = scene(text);
    // what can't be taken back waits for the whole silence
    if (exact ? exact.is !== 'yes' || !(open?.ask === 'sure' && open.hard) : !open && surely(text, s)) { void hear.take(n); return; }
    if (exact || !reads() || plainWords(text).length < 2 || (!open && isFiller(text))) return;
    const prompt = promptOf(text, s, turns());
    if (ahead.current?.prompt === prompt) return;
    const answer = hear.mean(prompt);
    answer.catch(() => undefined);
    ahead.current = { prompt, answer };
    lightUp(namedIn(text, s), 'about');
  }), []);
  return (prompt: string) => { const known = ahead.current?.prompt === prompt ? ahead.current.answer : null; ahead.current = null; return known; };
}
