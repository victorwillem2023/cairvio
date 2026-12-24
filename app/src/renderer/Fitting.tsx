import { useEffect, useRef, useState } from 'react';
import type { Fit, FitChoice } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import './wanted.css';

const { cairvio } = window;

/** The one plugin that is suggested here. After Add it, it stays to say so until the page is left. */
export function useFit(project: string) {
  const [fit, setFit] = useState<Fit | null>(null);
  const [added, setAdded] = useState<Fit | null>(null);
  useEffect(() => {
    let here = true;
    const read = () => void cairvio.fits.get(project).then((f) => { if (here) setFit(f); }, () => undefined);
    setFit(null); setAdded(null); read();
    const off = cairvio.fits.onChange((p) => { if (p === project) read(); });
    return () => { here = false; off(); };
  }, [project]);
  return { fit, added, setAdded };
}

const Needs = ({ of: { needs } }: { of: Fit }) => <>{needs.map((n, i) => <span key={n.name}>{i > 0 && (i === needs.length - 1 ? ' and ' : ', ')}<a href={n.web} target="_blank" rel="noreferrer">{n.name}</a></span>)}</>;

/** One line, folded until the person opens it. `session`: only what came after this work. */
export function FitCard({ project, session }: { project: string; session?: string }) {
  return <FitLine project={project} of={useFit(project)} as={session ? 'li' : 'section'} session={session} />;
}
export function FitLine({ project, of: { fit, added, setAdded }, as: Box, session, first = false }: { project: string; of: ReturnType<typeof useFit>; as: 'li' | 'section'; session?: string | undefined; first?: boolean }) {
  const [open, setOpen] = useState(first);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const last = useRef(fit?.id);
  useEffect(() => { if (last.current === fit?.id) return; last.current = fit?.id; setOpen(false); setWhy(''); }, [fit?.id]);
  if (added) return <Box className="report wanted fit"><div className="stored"><span className="green"><Icon name="ok" size={14} />{added.title}<span className="soft">is on in this project. {added.needs.length ? <>It works once you have <Needs of={added} />.</> : 'Your agents can use it from your next message.'}{added.first && ` ${added.first}`}</span></span></div></Box>;
  if (!fit || (session && fit.session !== session)) return null;
  const choose = async (choice: FitChoice) => {
    setBusy(true); setWhy('');
    try { await cairvio.fits.choose(project, fit.id, choice); if (choice === 'add') setAdded(fit); } catch (e) { setWhy(said(e)); }
    setBusy(false);
  };
  return (
    <Box className="report wanted fit">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">A plugin that fits here</span><span className="soft cut">{fit.title}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <div className="idea">
        <div><strong>{fit.why}</strong><p className="soft">{fit.does}</p>{fit.by && <p className="dim">Made by: {fit.by}</p>}{fit.untried && <p className="amber">{fit.untried}</p>}</div>
        <div><small className="dim">What it can do on this computer</small><ul className="can">{fit.reach.map((r) => <li key={r}>{r}</li>)}</ul></div>
        {fit.needs.length > 0 && <p className="soft">It needs <Needs of={fit} />, which Cairvio didn’t find on this computer.</p>}
        {fit.first && <p className="soft">{fit.first}</p>}
        {why && <p className="red" role="alert">{why}</p>}
        <span className="keep-or"><button className="button small quiet" disabled={busy} title="It isn’t suggested here again" onClick={() => void choose('never')}>Not for this project</button><button className="button small" disabled={busy} title="It can come back after two weeks" onClick={() => void choose('later')}>Not now</button><button className="button small main" disabled={busy} onClick={() => void choose('add')}>Add it</button></span>
      </div>}
    </Box>
  );
}
