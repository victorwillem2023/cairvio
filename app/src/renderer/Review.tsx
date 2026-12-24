import { useEffect, useState } from 'react';
import type { Advised, CardList, Project } from '../shared/types';
import { Icon } from './Icon';
import './choices.css';
import { MenuPicture } from './Inside';
import { said } from './Studio';
import { Facts, Web } from './Shape';
import { Picture, wordsOf } from './Suggested';

const { cairvio } = window;

/** The one review that Cairvio's own numbers ask for now. `why`: it couldn't be measured. */
export function useReview(project: Project) {
  const [a, setA] = useState<Advised | null>(null);
  const [why, setWhy] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    setA(null); setWhy('');
    if (project.cairvio) cairvio.review.next(project.path).then((r) => { if (here) setA(r); }, (e) => { if (here) { setA(null); setWhy(said(e)); } });
    return () => { here = false; };
  }, [project.path, project.cairvio, tries]);
  return { a, setA, why, again: () => setTries(tries + 1) };
}

export interface ReviewWays { onOpen: (id: string) => void; onPage: (path: string) => void; onDrawing: (id: string) => void; onCards: (cards: CardList) => void }
/** One review at a time, quiet once you said "not now". `first`: it stands open at once. */
export function ReviewAdvice({ project, a, setA, first = false, onOpen, onPage, onDrawing, onCards }: { project: Project; a: Advised; setA: (a: Advised | null) => void; first?: boolean } & ReviewWays) {
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(first);
  const [why, setWhy] = useState('');
  const { page, around } = a, own = wordsOf(a);
  const begin = (other = false) => act(async () => { const id = await cairvio.review.start(project.path, a.id, other); if (id) onOpen(id); });
  const act = async (run: () => Promise<void>) => { setBusy(true); setWhy(''); try { await run(); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };
  return (
    <section className={open ? 'advised' : 'advised folded'} aria-label="A review Cairvio recommends">
      <button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="shape" /><h2>{a.title}</h2>{!open && <span className="soft cut">{a.facts.join(' · ')}</span>}<span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
      {open && <><div className="words">
        <Facts facts={a.facts} />
        <p className="soft">{a.why}</p>
        {a.rebuild && <dl className="again-or-not"><div><dt>Leave it</dt><dd>{a.rebuild.leave}</dd></div><div><dt>Build it again</dt><dd>{a.rebuild.takes}. What it does stays the same, and that is checked.</dd></div></dl>}
        <div className="choices">
          <button className="button main" disabled={busy} onClick={() => begin()}>{own?.go ?? { 'find-map': 'Bring it back', 'review-map': 'Review the architecture', 'first-map': 'Choose a shape with me', 'review-part': 'Review its design', 'one-home': 'Make them one', decide: 'Decide in a terminal', split: '', product: '', screens: '', 'debug-menu': 'Show me a plan', 'agent-menu': 'Show me a plan' }[a.do]}</button>
          {own?.also && <button className="button" disabled={busy} onClick={() => (own.draws ? act(async () => onDrawing(await cairvio.review.draw(project.path, a.id))) : begin(true))}>{own.also}</button>}
          {a.rebuild && <button className="button" disabled={busy} title="A normal card. Nothing is built before you start it" onClick={() => act(async () => { const r = await cairvio.review.card(project.path, a.id); if ('session' in r) { onOpen(r.session); return; } onCards(r.cards); setA(r.next); setOpen(false); })}>Make rebuilding it a card</button>}
          {page && <button className="button" onClick={() => onPage(page)}>Read it first</button>}
          <button className="button quiet" disabled={busy} title={a.do === 'decide' ? 'It comes back tomorrow' : a.kind === 'menu' ? 'It stays away' : 'It comes back when it gets clearly worse'} onClick={() => act(async () => { setA(await cairvio.review.later(project.path, a.id)); setOpen(false); })}>Not now</button>
        </div>
        {why && <p className="notice" role="status">{why}</p>}
      </div>
      <Picture a={a} />
      {around && around.usedBy.length > 0 && <Web left={around.usedBy} middle={[around.name]} labels={['Uses it', 'This part', '']} />}
      {a.kind === 'menu' && <MenuPicture talk={a.do === 'agent-menu'} />}
      </>}
    </section>
  );
}
