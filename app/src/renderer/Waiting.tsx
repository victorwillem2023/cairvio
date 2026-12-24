import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { OpenQuestion, SessionInfo } from '../shared/types';
import { agentSaid } from '../shared/plain';
import { answerHere, askedHere, keepOrder, markOf, unanswered } from '../shared/waiting';
import { Ask } from './Ask';
import { Icon } from './Icon';
import { waitWords } from './sight';
import './waiting.css';

const holdsWords = (all: string[]) => (all.length === 1 ? `“${all[0]}” waits for this` : `${all.length} pieces of work wait for this`);

/** One line in the side list for everything that waits for the person, over all projects. Nothing is there for what already stands in the list below it. */
export function Waiting({ sessions, near, onOpen }: { sessions: SessionInfo[]; near: SessionInfo[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const waits = sessions.filter((s) => s.state === 'needs-you' && !s.closed);
  if (!open && waits.length < 2 && waits.every((s) => near.some((n) => n.id === s.id))) return null;
  return (
    <>
      <button className="row waiting" onClick={() => setOpen(true)}><span className="amber"><Icon name="alert" size={15} /></span><span className="name">{waits.length ? waitWords(waits.length) : 'Nothing waits for you'}<small>In all your projects</small></span></button>
      {open && <Questions news={waits.map((s) => `${s.id} ${s.updated}`).join('\n')} onClose={() => setOpen(false)} onOpen={(id) => { setOpen(false); onOpen(id); }} />}
    </>
  );
}

/** `news`: changes when something of what waits changed. */
function Questions({ news, onClose, onOpen }: { news: string; onClose: () => void; onOpen: (id: string) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [all, setAll] = useState<OpenQuestion[] | null>(null), [sent, setSent] = useState<string[]>([]), [why, setWhy] = useState('');
  useEffect(() => { box.current?.showModal(); void window.cairvio.app.cover(true); return () => { void window.cairvio.app.cover(false); }; }, []);
  useEffect(() => {
    let here = true;
    const soon = setTimeout(() => window.cairvio.openQuestions().then((now) => { if (here) setAll((before) => (before ? keepOrder(before, now) : now)); }, () => { if (here) setAll((before) => before ?? []); }), all ? 300 : 0);
    return () => { here = false; clearTimeout(soon); };
  }, [news]);
  const answer = async (q: OpenQuestion, keys: string[]) => {
    const mark = markOf(q);
    setSent((s) => [...s, mark]);
    setWhy('');
    try { await window.cairvio.answer(q.id, q.question!.id, keys); } catch { setSent((s) => s.filter((x) => x !== mark)); setWhy(`Your answer to “${q.title}” didn’t arrive. Open it and try again there.`); }
  };
  const left = all && unanswered(all, sent);
  // outside the side list, whose own look would reach into it
  return createPortal(
    <dialog className="trycard questions" ref={box} aria-label="What waits for you" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <h2>What waits for you<button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={14} /></button></h2>
      {why && <p className="amber" role="alert">{why}</p>}
      {!left ? <p className="thinking soft"><span className="spin" />Looking in all your projects</p> : !left.length ? <p className="soft">Nothing waits for you now.</p> : (
        <ul>{left.map((q) => (
          <li key={q.id}>
            <header><span className="name">{q.title}<small>{q.where}</small></span><button className="button small" onClick={() => onOpen(q.id)}>Open it</button></header>
            {q.holds.length > 0 && <p className="holds" title={q.holds.join('\n')}>{holdsWords(q.holds)}</p>}
            {q.question && answerHere(q.question) ? <Ask key={markOf(q)} q={askedHere(q.question)} session={q.id} onAnswer={(keys) => void answer(q, keys)} /> : <p className="soft">{q.question ? agentSaid(q.question.title) : 'Open it to see what it needs.'}</p>}
          </li>
        ))}</ul>
      )}
    </dialog>, document.body);
}
