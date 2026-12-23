import { useEffect, useState } from 'react';
import type { Advised, Project } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Studio';
import { Facts, Web } from './Shape';

const { cairvio } = window;

/** One review at a time, on top of the board: only when Cairvio's own numbers ask for it, and quiet once you said "not now". */
export function ReviewAdvice({ project, onOpen, onPage }: { project: Project; onOpen: (id: string) => void; onPage: (path: string) => void }) {
  const [a, setA] = useState<Advised | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let here = true;
    setWhy('');
    if (project.cairvio) cairvio.review.next(project.path).then((r) => { if (here) setA(r); }, (e) => { if (here) { setA(null); setWhy(said(e)); } });
    return () => { here = false; };
  }, [project.path, project.cairvio, tries]);
  if (!a) return why ? <p className="soft unmeasured" role="status">{why} <button className="link" onClick={() => setTries(tries + 1)}>Try again</button></p> : null;
  const { page, around } = a;
  const act = async (run: () => Promise<void>) => { setBusy(true); setWhy(''); try { await run(); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };
  return (
    <section className="advised" aria-label="A review Cairvio recommends">
      <div className="words">
        <h2><Icon name="shape" />{a.title}</h2>
        <Facts facts={a.facts} />
        <p className="soft">{a.why}</p>
        <div className="choices">
          <button className="button main" disabled={busy} onClick={() => act(async () => { const id = await cairvio.review.start(project.path, a.id); if (id) onOpen(id); })}>{{ 'find-map': 'Bring it back', 'review-map': 'Review the architecture', 'review-part': 'Review its design', 'one-home': 'Make them one', decide: 'Decide in a terminal' }[a.do]}</button>
          {page && <button className="button" onClick={() => onPage(page)}>Read it first</button>}
          <button className="button quiet" disabled={busy} title={a.do === 'decide' ? 'It comes back tomorrow' : 'It comes back when it gets clearly worse'} onClick={() => act(async () => setA(await cairvio.review.later(project.path, a.id)))}>Not now</button>
        </div>
        {why && <p className="notice" role="status">{why}</p>}
      </div>
      {around && around.usedBy.length > 0 && <Web left={around.usedBy} middle={[around.name]} labels={['Uses it', 'This part', '']} />}
    </section>
  );
}
