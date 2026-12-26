import { useEffect, useRef, useState } from 'react';
import type { Listened } from '../shared/sounds';
import { said } from './Studio';

const { cairvio } = window;
/** What was heard stays while the window is open: it cost something. */
const heard = new Map<string, Listened>();

/** Another AI listens, because the agent can't. It costs the person a little and the sound goes to Google, so only a press begins it. */
export function Ear({ project, name, mark }: { project: string; name: string; mark: string }) {
  const id = `${project} ${name} ${mark}`;
  const [can, setCan] = useState<boolean | null>(null), [asking, setAsking] = useState(false), [key, setKey] = useState(''), [wish, setWish] = useState('');
  const [is, setIs] = useState<Listened | null>(heard.get(id) ?? null), [busy, setBusy] = useState(false), [why, setWhy] = useState(''), here = useRef(true);
  useEffect(() => { here.current = true; void cairvio.sounds.canListen().then((c) => { if (here.current) setCan(c); }, () => undefined); return () => { here.current = false; }; }, []);
  if (can === null) return null;
  const run = async (what: () => Promise<void>) => { setBusy(true); setWhy(''); try { await what(); } catch (e) { if (here.current) setWhy(said(e)); } finally { if (here.current) setBusy(false); } };
  const keep = (to: string) => run(async () => { const c = await cairvio.sounds.listenKey(to); if (here.current) { setCan(c); setKey(''); setAsking(false); } });
  const listen = () => run(async () => { const h = await cairvio.sounds.listen(project, name, wish.trim()); heard.set(id, h); if (here.current) setIs(h); });
  return (
    <section className="s-ear" aria-label="Let Gemini listen"><h3>Let Gemini listen</h3>
      {!can ? <>
        <p className="soft">Your agent can measure a sound, but not hear it. Gemini can, with your own key from Google. The sound then goes to Google.</p>
        {!asking ? <button type="button" className="button small" onClick={() => setAsking(true)}>Give your key</button>
          : <form onSubmit={(e) => { e.preventDefault(); if (key.trim() && !busy) void keep(key); }}><label>Your key for Gemini<input type="password" autoComplete="off" autoFocus maxLength={200} value={key} onChange={(e) => setKey(e.target.value)} /></label>
            <p className="soft">Make one on <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com</a>. It is kept in your own folder on this computer, outside your projects.</p>
            <button className="button small main" disabled={busy || !key.trim()}>Keep it</button></form>}
      </> : <>
        {is && <div className="s-heard" role="status"><p>{is.hears}</p><p className="soft">{[is.mood, is.fits === 'yes' ? 'It is what you want.' : is.fits === 'partly' ? 'It is partly what you want.' : is.fits === 'no' ? 'It isn’t what you want yet.' : ''].filter(Boolean).join('. ').replace('..', '.')}</p>
          {is.good && <p>Works best: {is.good}</p>}{is.change.length > 0 && <ul>{is.change.map((c, i) => <li key={i}>{c.at && <b>{c.at}</b>}<span>{c.what}</span></li>)}</ul>}<p className="soft">Gemini can be wrong, above all about exact notes. Your ears decide.</p></div>}
        <form onSubmit={(e) => { e.preventDefault(); if (!busy) void listen(); }}><label>What should it feel like?<input maxLength={1000} value={wish} placeholder="Calm, a little sad, night at sea" onChange={(e) => setWish(e.target.value)} /></label>
          <div className="btnrow"><button className="button small" disabled={busy}>{busy && <span className="spin" />}{busy ? 'Gemini is listening' : is ? 'Listen again' : 'Let Gemini listen'}</button><button type="button" className="button small quiet" disabled={busy} onClick={() => void keep('')}>Forget my key</button></div></form>
      </>}
      {why && <p className="notice" role="alert">{why}</p>}
    </section>
  );
}
