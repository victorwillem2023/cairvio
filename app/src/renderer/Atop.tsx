import { useEffect, useState } from 'react';
import type { AtopNow } from '../shared/types';
import { said } from './Notes';
import { Trouble } from './SignIn';

const { cairvio } = window;

export interface Atop { now: AtopNow | null; opening: boolean; runs: string[]; why: string; kept: boolean; open(sure?: string): Promise<void>; print: string; leave(): void; save(): Promise<void> }

/** The game of this session in the real Godot. `turn`: the agent handed something over, so there can be a game now; `busy`: it works, and can have made something for the level when it stops. */
export function useAtop(session: string, turn: number, busy: boolean): Atop {
  const [now, setNow] = useState<AtopNow | null>(null);
  const [asked, setAsked] = useState(false);
  const [runs, setRuns] = useState<string[]>([]);
  const [print, setPrint] = useState('');
  const [why, setWhy] = useState('');
  const [kept, setKept] = useState(0);
  useEffect(() => cairvio.atop.onNow((n) => { if (n.session !== session) return; setNow(n); if (n.kept) setKept((k) => k + 1); if (n.why) setWhy(n.why); if (n.ready || !n.open) setAsked(false); }), [session]);
  useEffect(() => { let here = true; setRuns([]); setWhy(''); setAsked(false); void cairvio.atop.now(session).then((n) => { if (here) setNow(n); }, () => undefined); return () => { here = false; }; }, [session, turn]);
  useEffect(() => { if (busy) return; let here = true; void cairvio.atop.now(session).then((n) => { if (here) setNow(n); }, () => undefined); return () => { here = false; }; }, [session, busy]);
  useEffect(() => { if (!kept) return; const t = setTimeout(() => setKept(0), 5000); return () => clearTimeout(t); }, [kept]);
  useEffect(() => setKept(0), [session]);
  const open = async (sure?: string) => {
    setAsked(true); setRuns([]); setWhy('');
    try {
      const o = await cairvio.atop.open(session, sure);
      if (!o.ok) { setAsked(false); setRuns(o.runs); setPrint(o.print); } else if (now?.ready) setAsked(false);
    } catch (e) { setAsked(false); setWhy(said(e)); }
  };
  const save = async () => { setWhy(''); try { await cairvio.atop.save(session); } catch (e) { setWhy(said(e)); } };
  return { now, opening: asked || Boolean(now?.open && !now.ready), runs, print, why, kept: kept > 0, open, leave: () => setRuns([]), save };
}

/** Under the top row: what the person has to know or choose about it. */
export function AtopHint({ now, opening, runs, print, why, kept, open, leave, save }: Atop) {
  return (
    <>
      {runs.length > 0 && (
        <div className="hint drawbar">
          <span className="grow">This game has parts that run by themselves as soon as Godot opens it: {runs.slice(0, 3).join(', ')}{runs.length > 3 && ` and ${runs.length - 3} more`}. Open it only if you or your agent made them, or you trust who did.</span>
          <button className="button small" onClick={leave}>Not now</button><button className="button small" onClick={() => void open(print)}>Open it</button>
        </div>
      )}
      {opening && <p className="hint">Godot is opening your game. The first time it can take a few minutes.</p>}
      {why && <Trouble className="hint amber" why={why} />}
      {now?.waits && !now.open && !opening && <div className="hint drawbar"><span className="grow">Your agent made something for your level. Open Godot, and it is put in.</span><button className="button small" onClick={() => void open()}>Open in Godot</button></div>}
      {now?.open && now.stays && !opening && (
        <div className="hint drawbar"><span className="grow">{now.stays.why}</span>{now.stays.beside && <button className="button small" onClick={() => void save()}>Keep what is open in Godot</button>}</div>
      )}
      {now?.open && kept && !now.stays && <p className="hint" role="status">Your level in Godot is saved. Ctrl+Z there still steps back.</p>}
    </>
  );
}
