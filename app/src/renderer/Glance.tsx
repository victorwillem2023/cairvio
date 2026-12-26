import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { readsIn, shotsIn, type Shot } from '../shared/glance';
import type { LastWords, Made, SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import { Markdown } from './Markdown';
import { day } from './Scripts';
import { note } from './sight';
import './glance.css';

const { cairvio } = window;
/** Long enough that a mouse on its way to something else opens nothing, and that it can cross from the list to the card. */
const REST = 260, LEAVE = 220;
const WIDTH = 420, NARROW = 280, EDGE = 10;
/** So many pages stand on the card. The session holds the others. */
const READS = 3;

interface On { onOpen: () => void; onPage: (project: string, path: string) => void; onDiscard?: (() => void) | undefined }

/** A closed session in the list, with a card beside it while the person points at it or comes to it with the keys. `off`: it is on the screen already. */
export function Glanced({ s, off, onOpen, onPage, onDiscard, children }: On & { s: SessionInfo; off: boolean; children: ReactNode }) {
  const [box, setBox] = useState<DOMRect | null>(null);
  const row = useRef<HTMLDivElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The keys went back from the card to its row, and that opens nothing again. */
  const back = useRef(false);
  const soon = (show: boolean) => { clearTimeout(timer.current); timer.current = setTimeout(() => setBox(show ? row.current?.getBoundingClientRect() ?? null : null), show ? REST : LEAVE); };
  const shut = () => { clearTimeout(timer.current); setBox(null); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (off) shut(); }, [off]);
  useEffect(() => {
    if (!box) return;
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; shut(); if (document.activeElement?.closest('.glance')) { back.current = true; row.current?.querySelector<HTMLElement>('.row')?.focus(); back.current = false; } };
    // the row moves away under the card
    const moved = (e: Event) => { if (e.target instanceof Node && e.target.contains(row.current)) shut(); };
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', shut);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('scroll', moved, true); window.removeEventListener('resize', shut); };
  }, [box]);
  const left = (e: FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget) && !row.current?.matches(':hover')) shut(); };
  return (
    <div ref={row} onMouseEnter={() => { if (!off) soon(true); }} onMouseLeave={() => soon(false)} onBlur={left}
      onFocus={(e) => { if (!off && !box && !back.current && e.target.matches(':focus-visible')) soon(true); }}
      onClick={(e) => { if (!(e.target as Element).closest('.glance')) shut(); }}>
      {children}
      {box && !off && <Card s={s} box={box} onOpen={() => { shut(); onOpen(); }} onPage={(project, path) => { shut(); onPage(project, path); }} {...(onDiscard ? { onDiscard: () => { shut(); onDiscard(); } } : {})} />}
    </div>
  );
}

const load = (id: string, shot: Shot): Promise<string> => (shot.from === 'made' ? cairvio.made.open(id, shot.id) : cairvio.seen(id, shot.id).then((all) => all.at(-1) ?? '')).catch(() => '');

/** Its pictures, each as soon as it is there. An empty one isn't saved anymore. */
function useShots(s: SessionInfo) {
  const [shots] = useState(() => shotsIn(s));
  const [src, setSrc] = useState<(string | null)[]>(() => shots.map(() => null));
  useEffect(() => {
    let here = true;
    shots.forEach((shot, i) => void load(s.id, shot).then((got) => { if (here) setSrc((all) => all.with(i, got)); }));
    return () => { here = false; };
  }, [s.id, shots]);
  return shots.map((shot, i) => ({ ...shot, src: src[i]! })).filter((x) => x.src !== '');
}

function Card({ s, box, onOpen, onPage, onDiscard }: On & { s: SessionInfo; box: DOMRect }) {
  const shots = useShots(s);
  const [picked, setPicked] = useState<string | null>(null);
  const [words, setWords] = useState<LastWords | null>(null);
  /** The plan, while the person reads it on the card. */
  const [plan, setPlan] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    cairvio.lastWords(s.id).catch(() => ({})).then((w) => { if (here) setWords(w); });
    return () => { here = false; };
  }, [s.id]);
  const card = useRef<HTMLDivElement>(null), [top, setTop] = useState(box.top);
  // it grows as its pictures and words come in, and stays inside the window
  useLayoutEffect(() => {
    const el = card.current!, place = () => setTop(Math.max(EDGE, Math.min(box.top - 8, innerHeight - el.offsetHeight - EDGE)));
    place();
    const grows = new ResizeObserver(place);
    grows.observe(el);
    return () => grows.disconnect();
  }, [box]);
  // the running app is drawn over everything, so the card stays beside it
  const left = box.right + EDGE + 4, width = Math.min(WIDTH, (document.querySelector('.live')?.getBoundingClientRect().left ?? innerWidth) - left - EDGE);
  /** It never gets smaller while the plan opens or shuts: the mouse would stand beside it, and it would close. */
  const [least, setLeast] = useState(0);
  const show = (text: string | null) => { setLeast(card.current?.offsetHeight ?? 0); setPlan(text); };
  const big = shots.find((x) => x.id === picked) ?? shots.at(-1);
  const reads = readsIn(s), more = reads.length - READS;
  const read = (m: Made) => {
    if (m.kind === 'page') onPage(s.project, m.path!);
    else if (m.kind === 'link') window.open(m.url);
    else if (plan !== null) show(null);
    else void cairvio.made.open(s.id, m.id).catch(() => '').then((text) => show(text || 'This plan isn’t saved anymore.'));
  };
  // nothing is being built anymore, and no check passed since: they failed or never ran
  const about = [note({ ...s, state: 'quiet' }).replace(/^Building$/, 'Checks not passed'), s.closed ? day(s.closed) : ''].filter(Boolean).join(', ');
  return (
    <div ref={card} className="glance" role="group" aria-label={`What “${s.title}” worked on`} style={{ left, top, width, minHeight: least, ...(width < NARROW ? { display: 'none' } : {}) }}>
      {plan !== null ? <div className="leaf" tabIndex={0}><Markdown text={plan} /></div>
        : big && (big.src ? <img className="shot" src={big.src} alt={big.name} /> : <div className="shot"><span className="spin" /></div>)}
      {plan === null && shots.length > 1 && (
        <div className="shots">{shots.map((x) => <button key={x.id} aria-label={x.name} title={x.name} aria-pressed={x === big} onMouseEnter={() => setPicked(x.id)} onFocus={() => setPicked(x.id)} onClick={() => setPicked(x.id)}>{x.src && <img src={x.src} alt="" />}</button>)}</div>
      )}
      <header><strong>{s.title}</strong><span>{about}</span></header>
      {!words && <p className="soft"><span className="spin" /></p>}
      {words?.it && !shots.length && <p><small>It said last</small>{words.it}</p>}
      {words?.you && words.you !== s.title && <p><small>You said last</small>“{words.you}”</p>}
      <footer>
        {reads.slice(0, READS).map((m) => <button key={m.id} className="button quiet small" title={m.name} aria-pressed={m.kind === 'plan' ? plan !== null : undefined} onClick={() => read(m)}><Icon name={m.kind === 'plan' ? 'read' : m.kind === 'page' ? 'docs' : 'web'} size={14} /><span>{m.kind === 'plan' ? 'The plan' : m.name}</span></button>)}
        {more > 0 && <small>and {more} more</small>}
        {onDiscard && <button className="button quiet small" onClick={onDiscard}>Discard</button>}
        <button className="button main small" onClick={onOpen}>Go on</button>
      </footer>
    </div>
  );
}
