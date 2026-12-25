import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BothSide, Start } from '../shared/types';
import { canCompare, WAY_NAME, wayOf } from '../shared/ways';
import { Icon } from './Icon';
import { said } from './Studio';
import { HowFar } from './Ways';

const { cairvio } = window;

/** Two versions beside each other, both playable with the same keys. 1, 2 and 3 choose what is shown. Leaving it changes nothing. */
export function Both({ s, pair, busy, onBack, onTake }: { s: Start; pair: [string, string]; /** These are still being worked on. */ busy: string[]; onBack: () => void; onTake: (session: string) => Promise<void> }) {
  const [sides, setSides] = useState<BothSide[] | null>(null), [show, setShow] = useState<1 | 2 | 3>(3), [why, setWhy] = useState(''), [taking, setTaking] = useState(false);
  const boxes = useRef<(HTMLDivElement | null)[]>([]), page = useRef<HTMLDivElement>(null);
  const versions = pair.map((id) => s.quick!.versions.find((v) => v.session === id)!), differ = wayOf(s, versions[0]!) !== wayOf(s, versions[1]!);
  const nameOf = (i: number) => (differ ? WAY_NAME[wayOf(s, versions[i]!)] : `Version ${s.quick!.versions.indexOf(versions[i]!) + 1}`);
  const open = () => { setSides(null); setWhy(''); cairvio.both.open(pair).then(setSides, (e) => setWhy(said(e))); };
  useEffect(() => { open(); return () => void cairvio.both.close(); }, [pair.join()]);

  const key = useRef<(k: string) => void>(() => undefined);
  key.current = (k) => { if (k === 'Escape') onBack(); else if (k === '1' || k === '2' || k === '3') setShow(Number(k) as 1 | 2 | 3); };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // a dialog, a menu or a box to type in has the keys then
      if (document.querySelector('dialog:modal, :popover-open') || (e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;
      const k = e.key === 'Escape' ? 'Escape' : /^(?:Digit|Numpad)([1-3])$/.exec(e.code)?.[1]; if (k && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) key.current(k);
    }, off = cairvio.both.onKey((k) => key.current(k));
    window.addEventListener('keydown', down);
    return () => { window.removeEventListener('keydown', down); off(); };
  }, []);

  const ready = sides?.every((x) => x.ok) ?? false;
  // the games are pages of their own on top of this one, so they follow their boxes; one that is scrolled out of sight steps aside
  useLayoutEffect(() => {
    if (!ready || !page.current) return;
    const around = page.current;
    const lay = () => {
      const top = around.getBoundingClientRect().top;
      void cairvio.both.put(pair.map((_, i) => { const r = boxes.current[i]?.getBoundingClientRect(); return r && r.width > 0 && r.top >= top - 1 ? { x: r.left, y: r.top, width: r.width, height: r.height, phone: false } : null; }));
    };
    const watch = new ResizeObserver(lay);
    watch.observe(around);
    for (const b of boxes.current) if (b) watch.observe(b);
    around.addEventListener('scroll', lay, { passive: true });
    lay();
    return () => { watch.disconnect(); around.removeEventListener('scroll', lay); };
  }, [ready, show]);
  const take = (id: string) => { setWhy(''); setTaking(true); onTake(id).catch((e) => { setWhy(said(e)); setTaking(false); }); };
  const working = pair.some((id) => busy.includes(id));
  return (
    <main className="main">
      <header className="top"><button className="tool" aria-label="Back to the talk" onClick={onBack}><Icon name="back" /></button><h1>{differ ? 'The same, made two ways' : 'Two versions'}</h1>
        <div className="switch" role="group" aria-label="What is shown">{([1, 2, 3] as const).map((n) => <button key={n} aria-pressed={show === n} onClick={() => setShow(n)}><kbd>{n}</kbd> {n === 3 ? 'Both' : nameOf(n - 1)}</button>)}</div>
        <button className="button quiet" disabled={!ready} onClick={() => void cairvio.both.again()}>Start both again</button></header>
      <div className="scroll" ref={page}><div className="both-page">
        <p className="soft">Click in one of them. The keys then steer both, and the mouse steers the one it is over.{working ? ' The agent is still working, so one of them can change meanwhile.' : ''}</p>
        <div className={`both-games ${show === 3 ? '' : 'one'}`}>{pair.map((id, i) => {
          const side = sides?.[i];
          return <figure key={id} hidden={show !== 3 && show !== i + 1}><figcaption>{nameOf(i)}</figcaption><div className="both-game" ref={(el) => { boxes.current[i] = el; }}>{side && !side.ok ? <p role="alert">{side.why || 'This one doesn’t run now.'}</p> : !why && <p className="thinking soft"><span className="spin" />{side ? 'It plays here. Scroll up to see it' : 'Starting. A game in Godot takes a little longer the first time.'}</p>}</div></figure>;
        })}</div>
        {sides && !ready && <div className="choices"><button className="button" onClick={open}>Try again</button></div>}
        {ready && <table className="both-facts"><thead><tr><td /><th scope="col">{nameOf(0)}</th><th scope="col">{nameOf(1)}</th></tr></thead><tbody>
          <tr><th scope="row">Lines of code</th>{sides!.map((x) => <td key={x.session}>{x.lines || 'Not counted'}</td>)}</tr>
          {differ && <><tr><th scope="row">To install</th>{versions.map((v) => <td key={v.session}>{wayOf(s, v) === 'godot' ? 'Godot, once' : 'Nothing'}</td>)}</tr>
            <tr><th scope="row">Moving something by hand</th>{versions.map((v) => <td key={v.session}>{wayOf(s, v) === 'godot' ? 'Drag it in Godot, or ask the agent' : 'Ask the agent'}</td>)}</tr></>}
        </tbody></table>}
        {differ && canCompare(s) && <HowFar />}
        {differ && <p className="soft">If you change to the other way later, the rules, numbers, places and colours come along. The code is built again, so changing early costs the least.</p>}
        {why && <p className="notice" role="alert">{why}</p>}
        <section className="both-take" aria-label="Which one do you go on with?"><div><h3>Which one do you go on with?</h3><p className="soft">The other one stays in your project’s history.</p></div>
          <div className="choices">{pair.map((id, i) => <button key={id} className="button main" disabled={working || taking} onClick={() => take(id)}>Go on {differ ? WAY_NAME[wayOf(s, versions[i]!)].replace('From', 'with').replace('In', 'in') : `with ${nameOf(i).toLowerCase()}`}</button>)}<button className="button" onClick={onBack}>Decide later</button></div></section>
      </div></div>
    </main>
  );
}
