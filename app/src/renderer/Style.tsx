import { useEffect, useRef, useState } from 'react';
import { makeLook, NAME_COLOURS } from '../engine/style-ask';
import { BLENDS, nameOf, stylesWith, type Mix, type Style, type Tried } from '../shared/style';
import type { Pointed } from '../shared/types';
import { Icon } from './Icon';
import { readPicture, said, type Example } from './Notes';
import './style.css';

const { cairvio } = window;
const FAR = ['A hint', 'Clear', 'All the way'];
/** So a slider that is pulled doesn't ask for a new look at every step. */
const PULLED = 60;

const Drops = ({ of }: { of: Style }) => {
  const c = of.dark ?? of.light;
  return <span className="drops" aria-hidden="true">{c ? [c.paper, ...c.accents, c.ink].map((x, i) => <i key={i} style={{ background: x }} />) : <i className="mine" />}</span>;
};

/** Whole styles, laid over the app that is open. Closing this takes them off, and nothing of them stays. `page`: what is open now, so a new page is looked at again. */
export function StylePanel({ session, busy, page, onSay }: { session: string; busy: boolean; page: string; onSay?: ((text: string, look: Pointed | null) => void) | undefined }) {
  const [own, setOwn] = useState<Style[]>([]);
  const [mix, setMix] = useState<Mix | null>(null);
  const [bare, setBare] = useState(false);
  const [tried, setTried] = useState<Tried | null>(null);
  const [words, setWords] = useState('');
  const [picture, setPicture] = useState<Example | null>(null);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [making, setMaking] = useState(false);
  const [handing, setHanding] = useState(false);
  const [why, setWhy] = useState('');
  const here = useRef(true);
  const all = stylesWith(own);

  useEffect(() => {
    here.current = true;
    void Promise.all([cairvio.style.own(), cairvio.style.last(session)]).then(([o, m]) => { if (here.current) { setOwn(o); setMix((now) => now ?? m); } }, () => undefined);
    return () => { here.current = false; void cairvio.style.wear(session, null); };
  }, [session]);
  // while the agent works on it, one sees what is really there
  const off = bare || busy;
  useEffect(() => {
    let newest = true;
    const t = setTimeout(() => { void cairvio.style.wear(session, off ? null : mix).then((r) => { if (newest && r) setTried(r); }, () => undefined); }, PULLED);
    if (!mix) setTried(null);
    return () => { newest = false; clearTimeout(t); };
  }, [session, mix, off, page, own]);

  const change = (to: Partial<Mix>) => { setBare(false); setMix((m) => (m ? { ...m, ...to } : m)); };
  /** One more press takes a style out again; a third one takes the place of the second. */
  const pick = (id: string) => {
    setBare(false); setWhy('');
    setMix((m) => {
      const styles = m?.styles.includes(id) ? m.styles.filter((s) => s !== id) : [...(m?.styles.slice(0, 1) ?? []), id];
      return styles.length ? { styles, blend: styles.length > 1 ? 50 : 0, shape: 0, letters: 0, far: m?.far ?? 2 } : null;
    });
  };
  const make = async (from?: string) => {
    setMaking(true); setWhy('');
    try {
      const s = await cairvio.style.make(session, words, from, picture?.jpg ? { jpg: picture.jpg, colours: picture.measured.match(/#[\da-f]{6}/g) ?? [] } : undefined);
      const now = await cairvio.style.own();
      if (!here.current) return;
      setOwn(now); setWords(''); setPicture(null); setBare(false);
      if (!from) setMix({ styles: [s.id], blend: 0, shape: 0, letters: 0, far: 2 });
    } catch (e) { if (here.current) setWhy(said(e)); } finally { if (here.current) setMaking(false); }
  };
  /** A picture that is dropped, pasted or chosen. `all`: what came along with it. */
  const show = (all: Iterable<File>) => {
    const f = [...all].find((x) => x.type.startsWith('image/'));
    if (making) return;
    setWhy('');
    if (!f) { setWhy('That isn’t a picture. Make a screenshot of it, and drop that here.'); return; }
    readPicture(f).then((p) => { if (here.current) setPicture(p); }, (e) => { if (here.current) setWhy(said(e)); });
  };
  const forget = async (id: string) => { setOwn(await cairvio.style.forget(id)); setMix((m) => (m?.styles.includes(id) ? null : m)); };
  const hand = async () => {
    if (!mix || !onSay) return;
    setHanding(true); setWhy('');
    try { const look = await cairvio.style.hand(session, mix); onSay(makeLook(nameOf(mix, all)), look); if (here.current) setMix(null); } catch (e) { if (here.current) setWhy(said(e)); } finally { if (here.current) setHanding(false); }
  };

  const [a, b] = [0, 1].map((i) => all.find((s) => s.id === mix?.styles[i])), mine = [a, b].find((s) => s?.words !== undefined);
  const ready = Boolean(words.trim() || picture);
  const none = tried !== null && tried.reached < 3;
  const row = (s: Style) => (
    <li key={s.id}>
      <button aria-pressed={mix?.styles.includes(s.id) ?? false} title={s.what} disabled={busy} onClick={() => pick(s.id)}><Drops of={s} /><span className="name">{s.name}</span></button>
      {s.words !== undefined && <button className="tool" aria-label={`Remove ${s.name}`} title="Remove this style" onClick={() => void forget(s.id)}><Icon name="bin" size={14} /></button>}
    </li>
  );
  const from = (what: 'shape' | 'letters', label: string) => a && b && mix && (
    <div className="from"><span className="soft">{label}</span>
      <div className="switch" role="group" aria-label={label}>{[a, b].map((s, i) => <button key={s.id} title={s.name} aria-pressed={mix[what] === i} onClick={() => change({ [what]: i as 0 | 1 })}>{s.name}</button>)}</div></div>
  );

  return (
    <aside className="inside style" aria-label="Try a look">
      <div className="goings">
        <section>
          <div className="headed"><h2>Try a look</h2>
            {mix && !busy && <div className="switch" role="group" aria-label="What you see"><button aria-pressed={bare} onClick={() => setBare(true)}>Now</button><button aria-pressed={!bare} onClick={() => setBare(false)}>Preview</button></div>}
          </div>
          <p className="soft">{busy ? 'Your agent is working, so you see your app as it really is.' : mix ? 'Only a preview. Your app itself hasn’t changed.' : 'Pick one style, or two to blend them.'}</p>
        </section>
        <section><ul className="styles">{all.map(row)}</ul></section>
        {!mix && <section><h2>Good together</h2><div className="jumps">{BLENDS.map((x) => <button key={x.name} className="button small" disabled={busy} onClick={() => { setBare(false); setMix(x.mix); }}>{x.name}</button>)}</div></section>}
        {mix && (
          <section className="mixing">
            {a && b && <label><span className="soft">Colours</span><input type="range" min={0} max={100} value={mix.blend} aria-valuetext={`${100 - mix.blend}% ${a.name}, ${mix.blend}% ${b.name}`} onChange={(e) => change({ blend: Number(e.target.value) })} /><span className="two-names dim"><span>{a.name}</span><span>{b.name}</span></span></label>}
            {from('shape', 'Shapes from')}{from('letters', 'Letters from')}
            <div className="from"><span className="soft">How far</span><div className="switch" role="group" aria-label="How far">{FAR.map((f, i) => <button key={f} aria-pressed={mix.far === i} onClick={() => change({ far: i as Mix['far'] })}>{f}</button>)}</div></div>
          </section>
        )}
        <section>
          <h2>Your own style</h2>
          <form className={`own-style ${over ? 'over' : ''}`} onSubmit={(e) => { e.preventDefault(); if (ready && !making) void make(); }}
            onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); show(e.dataTransfer.files); } }}
            onPaste={(e) => { if (e.clipboardData.files.length && !e.clipboardData.types.includes('text/plain')) { e.preventDefault(); show(e.clipboardData.files); } }}>
            <textarea rows={2} maxLength={300} value={words} disabled={making} onChange={(e) => setWords(e.target.value)} placeholder={picture ? 'What you like about it, if you want to say' : 'Old school console, but psychedelic'} aria-label={picture ? 'Say what you like about it' : 'Say how it should look'} />
            {picture ? <div className="shown">{picture.url && <img src={picture.url} alt="" />}<span className="grow">Only its style is taken over, not what is on it.</span>{!making && <button type="button" className="tool" aria-label="Take the picture away" title="Take the picture away" onClick={() => setPicture(null)}><Icon name="close" size={14} /></button>}</div>
              : <button type="button" className="show" disabled={making} onClick={() => file.current?.click()}><Icon name="studio" size={15} />Or drop, paste or pick a picture</button>}
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const all = [...(e.target.files ?? [])]; e.target.value = ''; if (all.length) show(all); }} />
            <div className="jumps"><button className="button small" disabled={making || !ready}>{making ? <><span className="spin" />{picture ? 'Looking at it' : 'Making it'}</> : 'Make this style'}</button>
              {mine && !making && <button type="button" className="button small quiet" disabled={!ready} title="Say what should be different" onClick={() => void make(mine.id)}>Change “{mine.name}”</button>}</div>
            <p className="dim">Making one uses a little of your Claude limits. Trying it is free.</p>
          </form>
        </section>
        {mix && !off && none && (
          <section className="care"><h2>The colours stay as they are</h2><p className="soft">A style can’t reach them here. In a game or on a map they are part of the picture. In another app, your agent can put them in one list first, and it looks the same afterwards.</p>
            {onSay && <button className="button small" onClick={() => onSay(NAME_COLOURS, null)}>Make the list</button>}</section>
        )}
        {mix && !off && tried && !none && (tried.hard.length > 0 ? (
          <section className="care"><h2><Icon name="alert" size={14} />Hard to read on this screen</h2>
            <ul>{tried.hard.slice(0, 5).map((h) => <li key={h.text}><span className="cut">{h.text}</span></li>)}</ul>
            <p className="soft">{tried.hard.length > 5 ? `And ${tried.hard.length - 5} more. ` : ''}Your agent solves this when you choose this look.</p></section>
        ) : <p className="fine"><Icon name="ok" size={14} />{tried.onPicture ? 'Text on this screen can be read. Text on pictures or maps wasn’t measured.' : 'All text on this screen can be read.'}</p>)}
      </div>
      <div className="keeps">
        {why ? <span className="red grow">{why}</span> : <span className="grow" />}
        <button className="button small main" disabled={!mix || busy || handing || making || none || !onSay} title="Your agent builds this look in your app" onClick={() => void hand()}>{handing && <span className="spin" />}Make this my look</button>
      </div>
    </aside>
  );
}
