import { useEffect, useState } from 'react';
import { ASKS, GOES, KEEPS, KEEPS_NOT, lasted, WHYS, type AskId, type StopWhy } from '../shared/players';
import { Icon } from './Icon';
import { said } from './Notes';
import './players-real.css';

const { cairvio } = window;

/** What the window is for somebody else who plays: first what is kept, then the game, then a few questions. Null: the maker has it. */
export type Stage = null | 'hello' | 'opening' | 'plays' | 'asks' | 'thanks';
export interface Seat { stage: Stage; why: string; kept: { ms: number; pictures: number } | null; hello(): void; leave(): void; start(): Promise<void>; stop(): Promise<void>; give(why: StopWhy | null, says: Partial<Record<AskId, string>>, keep: boolean): Promise<void> }

/** `onDone`: somebody gave the maker what they did. */
export function useSeat(session: string, open: boolean, onDone: () => void): Seat {
  const [stage, setStage] = useState<Stage>(null);
  const [why, setWhy] = useState('');
  const [kept, setKept] = useState<Seat['kept']>(null);
  useEffect(() => { setStage(null); setWhy(''); }, [session]);
  // the game was closed or fell over, and what they wrote by then still counts
  useEffect(() => { if (!open && (stage === 'hello' || stage === 'opening')) setStage(null); else if (!open && stage === 'plays') void stop(); }, [open]);
  const stop = async () => { const k = await cairvio.players.stop().catch(() => null); setKept(k); setStage(k ? 'asks' : null); };
  return {
    stage, why, kept, stop,
    hello: () => { setWhy(''); setStage('hello'); }, leave: () => setStage(null),
    start: async () => {
      setWhy(''); setStage('opening');
      const no = await cairvio.players.start(session).catch(said);
      if (no) { setWhy(no); setStage('hello'); } else setStage((s) => (s === 'opening' ? 'plays' : s));
    },
    give: async (w, says, keep) => {
      setWhy('');
      try { await cairvio.players.give(keep ? { ...(w ? { why: w } : {}), says } : null); } catch (e) { setWhy(said(e)); return; }
      if (keep) onDone();
      setStage(keep ? 'thanks' : null);
    },
  };
}

/** Over the place of the game, before and after they play. */
export function SeatCover({ seat }: { seat: Seat }) {
  if (seat.stage === 'hello') {
    return (
      <div className="seat"><section>
        <h2>You try this game first</h2>
        <p>There is no wrong way to play. If something is unclear, that is the game’s fault. Stop whenever you like.</p>
        <h3>What is kept for the maker</h3>
        <ul>{KEEPS.map((k) => <li key={k}><Icon name="ok" size={14} />{k}</li>)}</ul>
        <p className="soft">{KEEPS_NOT} At the end you choose whether the maker gets it. {GOES}</p>
        {seat.why && <p className="red" role="alert">{seat.why}</p>}
        <div className="does"><button className="button main" onClick={() => void seat.start()}>That’s fine, start</button><button className="button" onClick={seat.leave}>No, thanks</button></div>
      </section></div>
    );
  }
  if (seat.stage === 'asks') return <Asks seat={seat} />;
  return <div className="seat"><section><h2>Thank you</h2><p>That helps to make the game better. The maker can take over now.</p><div className="does"><button className="button main" onClick={seat.leave}>Back to the maker</button></div></section></div>;
}

function Asks({ seat }: { seat: Seat }) {
  const [why, setWhy] = useState<StopWhy | null>(null);
  const [says, setSays] = useState<Partial<Record<AskId, string>>>({});
  const [busy, setBusy] = useState(false);
  const give = async (keep: boolean) => { setBusy(true); await seat.give(why, says, keep); setBusy(false); };
  const { kept } = seat;
  return (
    <div className="seat"><section>
      <h2>Why did you stop?</h2>
      <div className="whys" role="group" aria-label="Why did you stop?">{(Object.keys(WHYS) as StopWhy[]).map((k) => <button key={k} className={why === k ? 'button on' : 'button'} aria-pressed={why === k} onClick={() => setWhy(why === k ? null : k)}>{WHYS[k]}</button>)}</div>
      <p className="soft">Be honest: that helps most. Leave empty what you don’t know.</p>
      {(Object.keys(ASKS) as AskId[]).map((k) => <label key={k}>{ASKS[k]}<textarea rows={2} maxLength={1000} value={says[k] ?? ''} onChange={(e) => setSays({ ...says, [k]: e.target.value })} /></label>)}
      {kept && <p className="soft">The maker gets your answers, your notes and {kept.pictures === 1 ? 'one picture' : `${kept.pictures} pictures`} of the {lasted(kept.ms)} you played.</p>}
      {seat.why && <p className="red" role="alert">{seat.why}</p>}
      <div className="does"><button className="button main" disabled={busy} onClick={() => void give(true)}>Give it to the maker</button><button className="button" disabled={busy} onClick={() => void give(false)}>Throw it all away</button></div>
    </section></div>
  );
}

/** Under the game while they play. */
export function SeatBar({ seat }: { seat: Seat }) {
  const [text, setText] = useState<string | null>(null);
  if (seat.stage === 'opening') return <div className="gamebar"><div className="line"><span className="spin" /><span className="name" role="status">Opening the game as new</span><button className="button" onClick={() => void seat.stop()}>Stop</button></div></div>;
  const note = (words: string) => { setText(null); void cairvio.players.note(words); };
  if (text !== null) {
    return (
      <form className="gamebar" onSubmit={(e) => { e.preventDefault(); note(text); }}>
        <div className="line"><input autoFocus value={text} maxLength={600} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') note(''); }} placeholder="What do you think now? The game doesn’t wait" aria-label="What do you think now?" />
          <button type="submit" className="button main" disabled={!text.trim()}>Keep it</button><button type="button" className="button" onClick={() => note('')}>Cancel</button></div>
      </form>
    );
  }
  return (
    <div className="gamebar"><div className="line"><span className="name dim">Pictures and your notes are kept for the maker</span>
      <button className="button" onClick={() => { void cairvio.players.hold(); setText(''); }}><Icon name="pen" size={14} />Write something down</button>
      <button className="button main" onClick={() => void seat.stop()}><Icon name="stop" size={14} />I stop here</button></div></div>
  );
}
