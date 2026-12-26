import { useEffect, useRef, useState } from 'react';
import type { Heard } from '../shared/types';
import { gameOf, KIND } from '../shared/starting';

/** The person stops typing for so long before the idea is read, and so often it is read again on one page: each time uses a little of their plan. */
const PAUSE = 1200, MOST = 6;
const tidy = (words: string) => words.trim();
const terms = (words: string) => words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export type Kind = 'game' | 'app';
/** Whether it is still the idea they said something about: at least half of its words are there. */
export const sameIdea = (was: string, now: string) => { const all = terms(was), here = new Set(terms(now)); return all.length > 0 && all.filter((w) => here.has(w)).length * 2 >= all.length; };
/** What is read in the idea while it is written. `null`: it couldn't be read. Left out: not yet. */
export function useHeard(words: string, off: boolean) {
  const [all, setAll] = useState<{ of: string; heard: Heard | null } | null>(null), [busy, setBusy] = useState(false), times = useRef(0), last = useRef(''), text = tidy(words);
  const read = async (what: string) => { last.current = what; setBusy(true); const heard = await window.cairvio.starting.understand(what).catch(() => null); if (last.current === what) { setAll({ of: what, heard }); setBusy(false); } return heard; };
  useEffect(() => {
    if (off || text.split(/\s+/).length < 2 || text === all?.of || times.current >= MOST) return;
    const t = setTimeout(() => { times.current++; void read(text); }, PAUSE);
    return () => clearTimeout(t);
  }, [text, off]);
  // while they write on, what was read of the first part still stands; another idea starts anew
  const fits = text && all && text.startsWith(all.of) ? all : null;
  return { heard: fits ? fits.heard : undefined, now: fits?.of === text, busy, read: () => (all?.of === text && all.heard ? Promise.resolve(all.heard) : read(text)) };
}

/** What Cairvio takes the idea for, and the press that corrects it. A guess says that it is one. */
export function Understood({ words, heard, busy, kind, needs, onKind }: { words: string; heard: Heard | null | undefined; busy: boolean; kind: Kind | undefined; /** They pressed already, so this is asked first. */ needs: boolean; onKind: (k: Kind) => void }) {
  const box = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (needs) box.current?.focus(); }, [needs]);
  if (tidy(words).split(/\s+/).length < 2 && !heard && !needs) return null;
  if (!heard && busy && !kind) return <section className="understood" role="status"><p className="thinking soft"><span className="spin" />Reading your idea</p></section>;
  if (heard === undefined && !kind && !needs) return null;
  if (!kind && (heard?.kind === 'unsure' || (needs && !heard))) return (
    <section className="understood asks" aria-label="What it is"><p><strong>{KIND.ask}</strong></p><div className="choices">{(['game', 'app'] as const).map((k, i) => <button key={k} ref={i ? undefined : box} className="button" onClick={() => onKind(k)}>{KIND.choices.find(([key]) => key === k)![1]}</button>)}</div></section>
  );
  const game = gameOf({ words, ...(heard ? { heard } : {}), answers: kind ? { kind } : {} });
  const what = game ? 'a game' : heard?.mixed && !kind ? 'an app with parts of a game in it' : 'an app, not a game';
  return (
    <section className="understood" aria-label="What it is" role="status">
      <p>{kind ? <>You said this is <strong>{what}</strong>.</> : heard ? <>Cairvio understood: <strong>{heard.says || 'your idea'}</strong><span className="soft">, {what}.</span></> : <>This looks like <strong>{what}</strong>. <span className="soft">That is a guess from a few words, because your idea couldn’t be read just now.</span></>}</p>
      <button className="link" onClick={() => onKind(game ? 'app' : 'game')}>{game ? 'No, it isn’t a game' : 'No, it’s a game'}</button>
    </section>
  );
}
