import { useEffect, useState } from 'react';
import type { Card, SessionInfo, SessionView } from '../shared/types';
import { layBoard } from './board';
import { said } from './Studio';
import './followup.css';

const { cairvio } = window;

/** The card Cairvio would take after this one. `done`: this one is finished, so it is looked up. */
export function useNext({ project, card, chatCards = [] }: Pick<SessionView, 'project' | 'card' | 'chatCards'>, sessions: SessionInfo[], done: boolean): Card | undefined {
  const [next, setNext] = useState<Card>();
  // what runs decides which card fits, so it is asked again when that changes
  const running = sessions.filter((s) => s.project === project && s.card !== undefined && !s.closed).map((s) => `${s.card} ${s.state}`).sort().join();
  // one with a Start button of its own in this talk is no other card
  const here = chatCards.flatMap((c) => (c.number !== undefined && !c.into ? [c.number] : [])).join();
  useEffect(() => {
    setNext(undefined);
    if (!done) return;
    let there = true; const skip = new Set(here.split(',').filter(Boolean).map(Number));
    void Promise.all([cairvio.cards(project), cairvio.advice(project)]).then(([list, advice]) => {
      if (there && list.ok && advice) setNext(layBoard(list.cards.filter((c) => c.number !== card && !skip.has(c.number)), advice, sessions.filter((s) => s.project === project)).next.find((s) => s.glow === 'start' && !s.session)?.card);
    }, () => undefined);
    return () => { there = false; };
  }, [project, card, running, done, here]);
  return next;
}

/** That card in one line, to go on with in the same place. It starts only after a press. */
export function NextCard({ project, card, onSession, onBoard }: { project: string; card: Card; onSession: (id: string) => void; onBoard: () => void }) {
  const [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const go = async () => { setBusy(true); setWhy(''); try { onSession(await cairvio.begin({ project, card })); } catch (e) { setWhy(said(e)); setBusy(false); } };
  return (
    <li className="next-line">
      <p><span className="soft">Next on your board:</span> <strong>{card.title}</strong>{why && <span className="red" role="alert"> {why}</span>}</p>
      <div><button className="button quiet" onClick={onBoard}>Show the board</button><button className="button" disabled={busy} title="It opens here, in a fresh chat" onClick={() => void go()}>{busy && <span className="spin" />}Start it</button></div>
    </li>
  );
}
