import { useEffect, useState } from 'react';
import type { AtopNow } from '../shared/types';
import { said } from './Notes';

const { cairvio } = window;

export interface Atop { now: AtopNow | null; opening: boolean; runs: string[]; why: string; open(sure?: string): Promise<void>; print: string; leave(): void; save(): Promise<void> }

/** The game of this session in the real Godot. `turn`: the agent handed something over, so there can be a game now; `busy`: it works, and can have made something for the level when it stops. */
export function useAtop(session: string, turn: number, busy: boolean): Atop {
  const [now, setNow] = useState<AtopNow | null>(null);
  const [asked, setAsked] = useState(false);
  const [runs, setRuns] = useState<string[]>([]);
  const [print, setPrint] = useState('');
  const [why, setWhy] = useState('');
  useEffect(() => cairvio.atop.onNow((n) => { if (n.session !== session) return; setNow(n); if (n.why) setWhy(n.why); if (n.ready || !n.open) setAsked(false); }), [session]);
  useEffect(() => { let here = true; setRuns([]); setWhy(''); setAsked(false); void cairvio.atop.now(session).then((n) => { if (here) setNow(n); }, () => undefined); return () => { here = false; }; }, [session, turn]);
  useEffect(() => { if (busy) return; let here = true; void cairvio.atop.now(session).then((n) => { if (here) setNow(n); }, () => undefined); return () => { here = false; }; }, [session, busy]);
  const open = async (sure?: string) => {
    setAsked(true); setRuns([]); setWhy('');
    try {
      const o = await cairvio.atop.open(session, sure);
      if (!o.ok) { setAsked(false); setRuns(o.runs); setPrint(o.print); } else if (now?.ready) setAsked(false);
    } catch (e) { setAsked(false); setWhy(said(e)); }
  };
  const save = async () => { setWhy(''); try { await cairvio.atop.save(session); } catch (e) { setWhy(said(e)); } };
  return { now, opening: asked || Boolean(now?.open && !now.ready), runs, print, why, open, leave: () => setRuns([]), save };
}

/** Under the top row: what the person has to know or choose about it. */
export function AtopHint({ now, opening, runs, print, why, open, leave, save }: Atop) {
  return (
    <>
      {runs.length > 0 && (
        <div className="hint drawbar">
          <span className="grow">This game has parts that run by themselves as soon as Godot opens it: {runs.slice(0, 3).join(', ')}{runs.length > 3 && ` and ${runs.length - 3} more`}. Open it only if you or your agent made them, or you trust who did.</span>
          <button className="button small" onClick={leave}>Not now</button><button className="button small" onClick={() => void open(print)}>Open it</button>
        </div>
      )}
      {opening && <p className="hint">Godot is opening your game. The first time it can take a few minutes.</p>}
      {why && <p className="hint amber" role="alert">{why}</p>}
      {now?.waits && !now.open && !opening && <div className="hint drawbar"><span className="grow">Your agent made something for your level. Open Godot, and it is put in.</span><button className="button small" onClick={() => void open()}>Open in Godot</button></div>}
      {now?.open && now.unsaved !== false && !opening && (
        <div className="hint drawbar"><span className="grow">{now.unsaved ? 'Your last changes in Godot aren’t saved yet, so the game here doesn’t have them.' : 'What you changed in Godot comes in the game here once it is saved.'}</span><button className="button small" onClick={() => void save()}>Save them</button></div>
      )}
    </>
  );
}
