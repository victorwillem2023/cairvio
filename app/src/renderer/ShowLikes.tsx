import { useEffect, useRef, useState } from 'react';
import { TAKES } from '../shared/like';
import type { ShownExample } from '../shared/examples';
import { Icon } from './Icon';
import { readPicture, said } from './Notes';
import './showlikes.css';

const { cairvio } = window;
const picturesIn = (all: DataTransfer | null) => [...(all?.files ?? [])].filter((f) => f.type.startsWith('image/'));

/** What they like, for the looks that are drawn next: a picture, or a page on the web. `drawn`: there are looks already, that didn't know of it. */
export function ShowLikes({ start, drawn }: { start: string; drawn: boolean }) {
  const [all, setAll] = useState<ShownExample[]>([]);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState('');
  const [why, setWhy] = useState('');
  const [over, setOver] = useState(false);
  const [near, setNear] = useState<string | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => { void cairvio.examples.list(start).then(setAll, () => {}); return cairvio.examples.onChange((now) => { if (now.start === start) setAll(now.all); }); }, [start]);
  const go = async (what: string, run: () => Promise<unknown>) => {
    setBusy(what); setWhy('');
    try { await run(); return true; } catch (e) { setWhy(said(e)); return false; } finally { setBusy(''); }
  };
  const add = (files: File[]) => files.length > 0 && !busy && void go('Adding your picture', async () => {
    for (const f of files) {
      const p = await readPicture(f), image = /^image\.\w+$/i.test(p.name) ? 'A picture you pasted' : p.name;
      await cairvio.examples.add(start, { name: image, small: p.url!, measured: p.measured }, p.jpg!);
    }
  });
  if (!open && !all.length) return <button className="button quiet show-likes" onClick={() => setOpen(true)}><Icon name="plus" size={14} />Show what you like</button>;
  const chosen = all.find((e) => e.id === near);
  return (
    <section className={`likes-shown ${over ? 'over' : ''}`} aria-label="Show what you like" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(picturesIn(e.dataTransfer)); }}
      onPaste={(e) => { const f = picturesIn(e.clipboardData); if (f.length) { e.preventDefault(); add(f); } }}>
      <div className="words"><strong>Show what you like</strong><span className="soft">{drawn ? 'The next three looks take it along.' : 'Your three looks take it along.'} The style, not the design itself.</span></div>
      {all.length > 0 && <ul>{all.map((e) => (
        <li key={e.id} className={e.id === near ? 'chosen-one' : ''}>
          <button className="face" aria-pressed={e.id === near} title={e.link ?? e.name} onClick={() => setNear(e.id === near ? null : e.id)}><img src={e.small} alt="" /><span>{e.name}</span><small className="soft">{e.take.join(', ') || 'All of it'}</small></button>
          <button className="tool" disabled={!!busy} aria-label={`Take away: ${e.name}`} onClick={() => void go('', () => cairvio.examples.drop(start, e.id))}><Icon name="close" size={13} /></button>
        </li>
      ))}</ul>}
      {chosen && <div className="made-of" role="group" aria-label={`What do you like about ${chosen.name}?`}><span className="soft">What do you like about it?</span>{TAKES.page.map((t) => <button key={t} type="button" className="button small" disabled={!!busy} aria-pressed={chosen.take.includes(t)} onClick={() => void go('', () => cairvio.examples.take(start, chosen.id, chosen.take.includes(t) ? chosen.take.filter((x) => x !== t) : [...chosen.take, t]))}>{t}</button>)}</div>}
      {busy ? <p className="thinking soft"><span className="spin" />{busy}</p> : all.length < 4 && (
        <form onSubmit={(e) => { e.preventDefault(); if (link.trim()) void go('Opening the page', () => cairvio.examples.link(start, link)).then((ok) => { if (ok) setLink(''); }); }}>
          <input value={link} autoFocus={!all.length} maxLength={2000} placeholder="Paste a link or a picture" aria-label="Paste a link or a picture" onChange={(e) => setLink(e.target.value)} />
          {link.trim() ? <button className="button">Add</button> : <button type="button" className="button" onClick={() => pick.current?.click()}>Choose a picture</button>}
        </form>
      )}
      <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; add(f); }} />
      {why && <p className="notice" role="status">{why}</p>}
    </section>
  );
}
