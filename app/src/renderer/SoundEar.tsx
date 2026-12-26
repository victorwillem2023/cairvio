import { useEffect, useRef, useState } from 'react';
import { isMusic, type Judged, type Listened, type Listeners, type Opinion, type Sound } from '../shared/sounds';
import { said } from './Studio';

const { cairvio } = window;
/** What was said stays while the window is open: it cost something. */
const heard = new Map<string, Listened>(), judged = new Map<string, Judged>();

function Points({ is }: { is: Opinion }) {
  return <>{is.good && <p>Works best: {is.good}</p>}{is.change.length > 0 && <ul>{is.change.map((c, i) => <li key={i}>{c.at && <b>{c.at}</b>}<span>{c.what}</span></li>)}</ul>}</>;
}
const FITS: Record<string, string> = { yes: 'It is what you want.', partly: 'It is partly what you want.', no: 'It isn’t what you want yet.' };

/** What is known about a sound besides the person's own ears: a script measures it, Claude reads the notes, and another AI listens. Each says where it comes from, and only a press begins what costs something. */
export function Ear({ project, x }: { project: string; x: Sound }) {
  const id = `${project} ${x.name} ${x.mark!}`, music = x.song !== undefined && isMusic(x.song);
  const [ears, setEars] = useState<Listeners | null>(null), [asking, setAsking] = useState(false), [key, setKey] = useState(''), [wish, setWish] = useState('');
  const [busy, setBusy] = useState(''), [why, setWhy] = useState(''), [measured, setMeasured] = useState<string[]>([]), [, again] = useState(0), here = useRef(true);
  useEffect(() => {
    here.current = true;
    void cairvio.sounds.listeners().then((e) => { if (here.current) setEars(e); }, () => undefined);
    if (music) void cairvio.sounds.measured(project, x.name).then((m) => { if (here.current) setMeasured(m); }, () => undefined);
    return () => { here.current = false; };
  }, []);
  const ear = ears?.all.find((e) => e.id === ears.on);
  if (!ears || !ear) return null;
  const run = async (what: string, how: () => Promise<void>) => { setBusy(what); setWhy(''); try { await how(); } catch (e) { if (here.current) setWhy(said(e)); } finally { if (here.current) setBusy(''); } };
  const change = (how: () => Promise<Listeners>) => run('key', async () => { const e = await how(); if (here.current) { setEars(e); setKey(''); setAsking(false); } });
  const listen = () => run('listen', async () => { heard.set(`${id} ${ear.id}`, await cairvio.sounds.listen(project, x.name, wish.trim(), ear.id)); if (here.current) again((n) => n + 1); });
  const read = () => run('read', async () => { judged.set(id, await cairvio.sounds.judge(project, x.name, wish.trim())); if (here.current) again((n) => n + 1); });
  const was = heard.get(`${id} ${ear.id}`), notes = judged.get(id);
  return (
    <section className="s-ear" aria-label="What others think of it"><h3>What others think of it</h3>
      <p className="soft">Your own ears decide. An AI can make things up, so each opinion says where it comes from.</p>
      <label>What should it feel like?<input maxLength={1000} value={wish} placeholder="Calm, a little sad, night at sea" onChange={(e) => setWish(e.target.value)} /></label>
      {measured.length > 0 && <div className="s-heard"><h4>Measured by a script</h4><ul>{measured.map((m) => <li key={m}><span>{m}</span></li>)}</ul></div>}
      {music && <div className="s-heard" role="status"><h4>Read from the notes by Claude</h4>
        {notes ? <><p>{notes.says}</p><Points is={notes} /></> : <p className="soft">Claude can’t hear it, but reads every note. That is the best way for the melody, the chords and how it is built. It uses some of your Claude plan.</p>}
        <button type="button" className="button small" disabled={busy !== ''} onClick={() => void read()}>{busy === 'read' && <span className="spin" />}{busy === 'read' ? 'Claude is reading' : notes ? 'Read them again' : 'Let Claude read the notes'}</button></div>}
      <div className="s-heard" role="status"><h4>Heard by another AI</h4>
        <label>Who listens<select value={ear.id} disabled={busy !== ''} onChange={(e) => { const to = e.target.value; void change(() => cairvio.sounds.listener(to)); }}>{ears.all.map((e) => <option key={e.id} value={e.id}>{e.title}, by {e.by}</option>)}</select></label>
        {was && <><p>{was.hears}</p><p className="soft">{[was.mood && `${was.mood.replace(/\.$/, '')}.`, FITS[was.fits]].filter(Boolean).join(' ')}</p><Points is={was} /></>}
        <p className="soft">For the instruments, the balance and the mood. The sound goes to {ear.by}. {ear.cost} {ear.note}{!ear.tried && ' We haven’t tried this one with a real key yet.'}</p>
        {ear.has ? <div className="btnrow"><button type="button" className="button small" disabled={busy !== ''} onClick={() => void listen()}>{busy === 'listen' && <span className="spin" />}{busy === 'listen' ? `${ear.title} is listening` : was ? 'Listen again' : `Let ${ear.title} listen`}</button><button type="button" className="button small quiet" disabled={busy !== ''} onClick={() => void change(() => cairvio.sounds.listenKey(ear.id, ''))}>Forget my key</button></div>
          : !asking ? <button type="button" className="button small" onClick={() => setAsking(true)}>Give your key</button>
            : <form onSubmit={(e) => { e.preventDefault(); if (key.trim() && !busy) void change(() => cairvio.sounds.listenKey(ear.id, key)); }}><label>Your key for {ear.title}<input type="password" autoComplete="off" autoFocus maxLength={300} value={key} onChange={(e) => setKey(e.target.value)} /></label>
              <p className="soft">Make one on <a href={ear.page} target="_blank" rel="noreferrer">{new URL(ear.page).host}</a>. It is kept in your own folder on this computer, outside your projects.</p>
              <button className="button small main" disabled={busy !== '' || !key.trim()}>Keep it</button></form>}
      </div>
      {why && <p className="notice" role="alert">{why}</p>}
    </section>
  );
}
