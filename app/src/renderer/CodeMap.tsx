import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import { CodeAtlas, type Link } from '../shared/code-map';
import type { CodeAt, Idea } from '../shared/types';
import { ACROSS, DOT, lay, line, spread, type Frame, type Tile } from './code-layout';
import { numbersAt, stopsOf } from './code-way';
import { Icon } from './Icon';
import { useCamera, type Camera } from './useCamera';
import './codemap.css';

/** What the panel at the right takes. */
const PANEL = 336;
const FREE = { left: 28, top: 56, right: 28, bottom: 84 };
const count = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : more}`;
/** One folder can be written in two ways on Windows. */
const spelled = (folder: string) => folder.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase();
const cut = <T,>(all: T[], most: number) => [all.slice(0, most), all.length - most] as const;

/** A folder or file in the code: the folder of its repo, and the path in that ('' for all of it). */
export interface CodeSpot { folder: string; path: string }

/** Everything the app is made of, from the repos to the lines of code. All of it is counted in the code, and `ideas` only light up a way over it. */
export function CodeMap({ map, project, from, ideas, away, asking, ask, onAsk, onIdea, onFile }: {
  map: CodeAtlas; project: string; /** Where it opens; left out: with everything together. */ from?: CodeSpot; ideas: Idea[]; /** One idea stands in front of it. */ away: boolean; /** Said about the ideas, with the button beside it. */ asking?: string; ask?: string; onAsk?: () => void; onIdea: (name: string) => void; onFile: (folder: string, path: string) => Promise<CodeAt>;
}) {
  const alone = map.map.repos.length === 1 && !map.map.repos[0]!.unread;
  const repoIn = (folder: string) => map.map.repos.findIndex((r) => r.folder && spelled(r.folder) === spelled(folder));
  const [at, setAt] = useState<number | null>(() => (from && map.holding(repoIn(from.folder), from.path)) ?? (alone ? 0 : null));
  const [picked, setPicked] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [way, setWay] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** Measured once, when it is first in sight: a map that is laid again while the window changes would lose the person. */
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => { if (room || away) return; const b = box.current!; setRoom({ width: Math.max(500, b.clientWidth - FREE.left - FREE.right), height: Math.max(320, b.clientHeight - FREE.top - FREE.bottom) }); }, [room, away]);
  const place = at === null ? null : map.place(at);
  const go = (to: number | null, pick: number | null = null) => { setAt(to); setPicked(pick); setOver(null); };
  const into = (id: number) => { const some = Boolean(map.place(id).file || map.inside[id]!.length); if (some) go(id); return some; };
  const home = repoIn(project);
  // the button that was pressed can be gone after it, and the keyboard would start at the top of the page again
  const first = useRef(true);
  useEffect(() => { if (first.current) first.current = false; else if (document.activeElement === document.body) box.current!.querySelector<HTMLElement>('.crumb [aria-current]')?.focus({ preventScroll: true }); }, [at, picked, way]);
  const out = () => { if (at === null || (alone && at === 0)) return false; go(place!.up ?? null, at); return true; };
  const idea = ideas.find((i) => i.name === way);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (away || e.key !== 'Escape' || e.defaultPrevented || (e.target as Element).closest('input, textarea') || document.querySelector('dialog[open], [role="dialog"], :popover-open')) return;
      if (picked !== null) setPicked(null); else if (!out()) setWay(null);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  const crumbs: (number | null)[] = [...(alone ? [] : [null]), ...(at === null ? [] : map.way(at))];
  return (
    <div className="codemap" ref={box} hidden={away}>
      <nav className="crumb" aria-label="Where you are">{crumbs.map((c, i) => (
        <span key={c ?? 'all'}>{i > 0 && <Icon name="next" size={12} />}<button aria-current={c === at ? 'page' : undefined} onClick={() => go(c)}>{c === null ? 'Everything together' : map.place(c).name}</button></span>
      ))}{place && !place.file && picked !== at && <button className="cm-outside" onClick={() => setPicked(at)}><Icon name="fork" size={13} />What it hangs together with</button>}</nav>
      {place?.file ? <File map={map} id={place.id} onGo={(id) => go(map.place(id).file ? id : map.place(id).up ?? null, id)} onFile={onFile} />
        : room && <Ground room={room} key={at ?? 'all'} map={map} at={at} name={`code ${project} ${place ? `${map.map.repos[place.repo]!.name} ${place.path} ${place.name}` : ''}`} seen={over ?? picked} picked={picked} idea={idea} home={home} onOver={setOver} onPick={(id) => (id !== null && id === picked ? into(id) : setPicked(id))} onIn={into} onOut={out} />}
      {!place?.file && picked !== null && <About map={map} id={picked} inside={picked === at} onGo={(id) => go(map.place(id).up ?? null, id)} onIn={into} onClose={() => setPicked(null)} />}
      {!place?.file && picked === null && idea && <Way map={map} idea={idea} home={home} onGo={(id) => go(map.place(id).up ?? null, id)} onOpen={() => onIdea(idea.name)} onClose={() => setWay(null)} />}
      {!place?.file && <div className="cm-ways" data-still>
        {ideas.length > 0 && <><span className="dim">Follow</span>{ideas.map((i) => <button key={i.name} aria-pressed={way === i.name} onClick={() => { setPicked(null); setWay(way === i.name ? null : i.name); }}>{i.name}</button>)}</>}
        {asking && <span className="soft cm-asking">{asking}</span>}{onAsk && <button onClick={onAsk}>{ask}</button>}
      </div>}
    </div>
  );
}

interface GroundProps { map: CodeAtlas; at: number | null; name: string; seen: number | null; picked: number | null; idea: Idea | undefined; home: number; /** What the page has for it. */ room: { width: number; height: number }; onOver: (id: number | null) => void; onPick: (id: number | null) => void; onIn: (id: number) => boolean; onOut: () => boolean }

/** One layer: every place in it as a frame, with what is in that. */
function Ground({ map, at, name, seen, picked, idea, home, room, onOver, onPick, onIn, onOut }: GroundProps) {
  const laid = useMemo(() => lay(map, at, room), [map, at, room]);
  const ends = useMemo(() => spread(laid.frames, laid.links), [laid]);
  const spots = useMemo(() => new Map<number, Tile>(laid.frames.flatMap((f) => [[f.id, f], ...f.tiles.map((t) => [t.id, t] as const)])), [laid]);
  const cam = useCamera({ name, whole: laid.whole, free: FREE, onIn: (el) => { const id = el.closest('[data-zoom]')?.getAttribute('data-zoom'); return Boolean(id) && onIn(Number(id)); }, onOut });
  const here = seen !== null && spots.has(seen) ? seen : null;
  const lit = useMemo(() => (here === null ? [] : linesOf(map, laid.frames, here)), [map, laid, here]);
  const near = here === null ? null : new Set([here, ...lit.flatMap((l) => [l.from, l.to])]);
  const stops = idea ? stopsOf(map, idea, home, new Set(spots.keys())) : [];
  const down = useRef([0, 0] as [number, number]);
  const about = picked !== null ? [picked] : stops.map((s) => s.at);
  useBesidePanel(cam, Math.max(...about.flatMap((id) => { const t = spots.get(id); return t ? [t.x + t.wide] : []; })));
  const passes = numbersAt(stops);
  const on = here !== null ? near : stops.length ? new Set(passes.keys()) : null;
  const dim = (id: number, inner: number[] = []) => (on && !on.has(id) && !inner.some((i) => on.has(i)) && !(here !== null && map.place(id).up === here) ? ' off' : '');
  // a repo that belongs to the app, while no code says how
  const root = at === null ? map.map.repos.findIndex((r) => r.root) : -1;
  const loose = root < 0 ? [] : laid.frames.filter((f) => f.id !== root && !laid.links.some((l) => (l.from === f.id && l.to === root) || (l.from === root && l.to === f.id)));
  // the keyboard can reach what lies outside the window
  const wide = cam.size.width - (picked !== null || idea ? PANEL : 0);
  const bring = (t: Pick<Tile, 'x' | 'y' | 'wide' | 'high'>) => { const c = cam.cam; if (c && (c.x + t.x * c.k < 0 || c.y + t.y * c.k < 0 || c.x + (t.x + t.wide) * c.k > wide || c.y + Math.min(t.y + t.high, t.y + 60) * c.k > cam.size.height)) cam.to(t.x + t.wide / 2 + (cam.size.width - wide) / 2 / Math.max(.9, c.k), t.y + 30); };
  const press = (id: number) => ({ onClick: () => onPick(id), onPointerMove: (e: PointerEvent) => { if (seen !== id && (e.movementX || e.movementY)) onOver(id); }, onPointerLeave: () => onOver(null), onFocus: (e: FocusEvent) => { onOver(id); if (e.target.matches(':focus-visible')) bring(spots.get(id)!); }, onBlur: () => onOver(null) });
  const badge = (id: number) => { const n = passes.get(id); return n && here === null && <b className="cm-nr">{n.join(', ')}</b>; };
  return (
    <div className="cm-ground" ref={cam.box} {...cam.hold} onPointerDownCapture={(e) => { down.current = [e.clientX, e.clientY]; }} onClick={(e) => { if (e.target === e.currentTarget && Math.hypot(e.clientX - down.current[0], e.clientY - down.current[1]) < 5) onPick(null); }}>
      <div className="cm-world" style={cam.world}>
        <svg className="cm-ties" aria-hidden="true">
          {loose.map((f) => <path key={f.id} className={`named${on ? ' off' : ''}`} d={line(spots.get(root)!, f)} />)}
          {laid.links.map((l) => <path key={`${l.from} ${l.to}`} className={on ? 'off' : ''} d={line(spots.get(l.from)!, spots.get(l.to)!, ends.get(l))} strokeWidth={Math.min(1.2 + Math.sqrt(l.files) * 0.55, 7)} />)}
        </svg>
        {laid.frames.map((f) => {
          const p = map.place(f.id), repo = p.up === undefined ? map.map.repos[f.id] : undefined;
          return (
            <section key={f.id} data-zoom={f.id} className={`cm-frame${p.file ? ' is-file' : ''}${here === f.id ? ' here' : ''}${picked === f.id ? ' picked' : ''}${dim(f.id, f.tiles.map((t) => t.id))}`} style={{ left: f.x, top: f.y, width: f.wide, height: f.high }}>
              <button className="cm-title" title={p.name} {...press(f.id)}><strong>{p.name}</strong><span className="dim">{p.file ? '' : repo && !repo.folder ? 'Not on this computer' : repo?.unread ? 'Cairvio couldn’t read this repo' : count(map.files[f.id]!, 'file')}</span></button>
              {repo?.about && <p className="cm-about-it">{repo.about}</p>}
              {badge(f.id)}
              {f.tiles.map((t) => (
                <button key={t.id} data-zoom={t.id} title={map.place(t.id).name} className={`cm-tile${here === null && passes.has(t.id) ? ' has-nr' : ''}${map.place(t.id).file ? ' is-file' : ''}${here === t.id ? ' here' : ''}${picked === t.id ? ' picked' : ''}${on && !on.has(t.id) && here !== f.id ? ' off' : ''}`} style={{ left: t.x - f.x, top: t.y - f.y, width: t.wide, height: t.high }} {...press(t.id)}>
                  <span>{map.place(t.id).name}</span>{badge(t.id)}{t.dots > 0 && <Dots n={t.dots} />}
                </button>
              ))}
              {f.rest && <button className="cm-tile rest" style={{ left: f.rest.x - f.x, top: f.rest.y - f.y, width: f.rest.wide, height: f.rest.high }} onFocus={(e) => { if (e.target.matches(':focus-visible')) bring(f.rest!); }} onClick={() => onIn(f.id)}><span>and {f.more} more</span></button>}
            </section>
          );
        })}
        <svg className="cm-ties over" aria-hidden="true">
          {lit.map((l) => <path key={`${l.from} ${l.to}`} className={l.from === here ? 'uses' : 'used'} d={line(spots.get(l.from)!, spots.get(l.to)!)} strokeWidth={Math.min(1.4 + Math.sqrt(l.files) * 0.5, 6)} />)}
          {here === null && stops.slice(1).map((s, i) => s.line !== 'person' && <path key={i} className={s.line === 'code' ? 'way' : 'way told'} d={line(spots.get(stops[i]!.at)!, spots.get(s.at)!)} />)}
        </svg>
      </div>
      <div className="cm-closer-by" data-still>
        <button aria-label="Further away" onClick={() => cam.zoom(0.8)}><Icon name="less" size={15} /></button><button aria-label="Closer" onClick={() => cam.zoom(1.25)}><Icon name="plus" size={15} /></button><button onClick={cam.all}>Show all</button>
      </div>
      <Legend lit={here !== null} way={Boolean(idea)} loose={loose.length > 0} />
    </div>
  );
}

/** The lines of one place, to the finest places there are on the map now, and this one as a whole. */
function linesOf(map: CodeAtlas, frames: Frame[], here: number): Link[] {
  const among = frames.flatMap((f) => (f.id === here || !f.tiles.length ? [f.id] : [...f.tiles.map((t) => t.id), ...(f.more ? [f.id] : [])]));
  return map.between(among).filter((l) => l.from === here || l.to === here);
}

/** What the lines and dots on it mean now. */
function Legend({ lit, way, loose }: { lit: boolean; way: boolean; loose: boolean }) {
  return (
    <p className="cm-legend dim" data-still>
      {lit ? <><i className="uses" />It uses <i className="used" />Uses it</>
        : way ? <><i className="way" />In the code <i className="told" />Not confirmed in the code</>
        : <>Each dot is a file. A thicker line is more files that use the other side.{loose && <> <i className="named" />Belongs to it. Cairvio found no code that uses it</>}</>}
    </p>
  );
}

/** Keeps what the panel is about from staying under it, and brings all of it back when the panel closes. `right` is where that ends on the map, below 0 for nothing. It waits a moment, so a second press comes first. */
function useBesidePanel(cam: ReturnType<typeof useCamera>, right: number): void {
  const moved = useRef<{ from: Camera; to: Camera } | null>(null), cams = useRef(cam);
  cams.current = cam;
  useEffect(() => {
    const wait = setTimeout(() => {
      const { cam: c, size, go } = cams.current;
      if (!c) return;
      if (right < 0) { if (moved.current?.to === c) go(moved.current.from); moved.current = null; return; }
      const under = c.x + right * c.k - (size.width - PANEL);
      if (under > 0) { const to = { ...c, x: c.x - under }; moved.current = { from: moved.current?.to === c ? moved.current.from : c, to }; go(to); }
    }, 320);
    return () => clearTimeout(wait);
  }, [right]);
  // going into a place closes the panel too, and the layer is found again as it was before
  useEffect(() => () => { const m = moved.current; if (m && cams.current.cam === m.to) cams.current.go(m.from); }, []);
}

/** One dot for every file. */
function Dots({ n }: { n: number }) {
  const rows = Math.floor(n / ACROSS), rest = n % ACROSS;
  return <span className="cm-dots" aria-label={count(n, 'file')}>{rows > 0 && <i style={{ width: ACROSS * DOT, height: rows * DOT }} />}{rest > 0 && <i style={{ width: rest * DOT, height: DOT }} />}</span>;
}

/** The place that is pressed: how much is in it, and what it hangs together with, also outside this layer. */
function About({ map, id, inside, onGo, onIn, onClose }: { map: CodeAtlas; id: number; /** The person is in it. */ inside: boolean; onGo: (id: number) => void; onIn: (id: number) => void; onClose: () => void }) {
  const p = map.place(id), repo = p.up === undefined ? map.map.repos[id] : undefined;
  const { uses, usedBy } = useMemo(() => map.around(id), [map, id]);
  return (
    <aside className="cm-side" data-still aria-label={p.name}>
      <header><h2>{p.name}</h2><button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={15} /></button></header>
      {repo?.about && <p className="soft">{repo.about}</p>}
      {repo?.at && <p className="dim">Your app uses {repo.at}. The map shows the code as it is on this computer.</p>}
      {repo && !repo.folder ? <p className="soft">This repo isn’t on this computer, so there is nothing to look into.</p> : repo?.unread ? <p className="soft">Cairvio couldn’t read this repo, so what is in it isn’t on the map.</p> : !p.file && <p className="soft">{[map.inside[id]!.filter((i) => !map.place(i).file).length ? count(map.inside[id]!.filter((i) => !map.place(i).file).length, 'part') : '', count(map.files[id]!, 'file')].filter(Boolean).join(', ')}</p>}
      {!inside && (p.file || map.inside[id]!.length > 0) && <button className="button main" onClick={() => onIn(id)}>{p.file ? 'Show its code' : 'Look inside'}</button>}
      {!(repo && (!repo.folder || repo.unread)) && <Ties title="It uses" kind="uses" map={map} links={uses} end="to" none="Cairvio found nothing else on the map that it uses." onGo={onGo} />}
      <Ties title="Uses it" kind="used" map={map} links={usedBy} end="from" none="Cairvio found nothing else on the map that uses it." onGo={onGo} />
    </aside>
  );
}

function Ties({ title, kind, map, links, end, none, onGo }: { title: string; kind: string; map: CodeAtlas; links: Link[]; end: 'from' | 'to'; none: string; onGo: (id: number) => void }) {
  const [few, more] = cut(links, 9);
  return (
    <section>
      <h3><i className={kind} />{title}</h3>
      {links.length ? <ul>{few.map((l) => <li key={l[end]}><button className="row" onClick={() => onGo(l[end])}><span className="name">{map.place(l[end]).name}</span><span className="dim">{count(l.files, 'file')}</span></button></li>)}</ul> : <p className="dim">{none}</p>}
      {more > 0 && <p className="dim">and {more} more</p>}
    </section>
  );
}

/** Something the app does, told by the agent that read it, with where each step stands in the code. */
function Way({ map, idea, home, onGo, onOpen, onClose }: { map: CodeAtlas; idea: Idea; home: number; onGo: (id: number) => void; onOpen: () => void; onClose: () => void }) {
  return (
    <aside className="cm-side" data-still aria-label={idea.name}>
      <header><h2>{idea.name}</h2><button className="tool" aria-label="Close" onClick={onClose}><Icon name="close" size={15} /></button></header>
      <p className="soft">{idea.idea}</p>
      <ol className="cm-told-steps">{idea.steps.map((s, i) => {
        const id = map.find(home, s.where);
        return <li key={i}><b className="cm-nr">{i + 1}</b><div><strong>{s.who}</strong><p>{s.say}</p>{id !== undefined && <button className="cm-quietly" onClick={() => onGo(id)}>{map.way(id).slice(1).map((w) => map.place(w).name).slice(-2).join(' › ')}</button>}</div></li>;
      })}</ol>
      <button className="button" onClick={onOpen}>Show its steps and choices</button>
    </aside>
  );
}

/** The last layer: one file, with what it hangs together with. */
function File({ map, id, onGo, onFile }: { map: CodeAtlas; id: number; onGo: (id: number) => void; onFile: (folder: string, path: string) => Promise<CodeAt> }) {
  const p = map.place(id), folder = map.map.repos[p.repo]!.folder!;
  const [code, setCode] = useState<CodeAt | 'gone' | null>(null);
  useEffect(() => { let here = true; setCode(null); onFile(folder, p.path).then((c) => { if (here) setCode(c); }, () => { if (here) setCode('gone'); }); return () => { here = false; }; }, [folder, p.path]);
  const { uses, usedBy } = useMemo(() => {
    const own = (l: [number, number][], end: 0 | 1) => [...new Set(l.map((x) => x[end]))].map((o): Link => (end ? { from: id, to: o, files: 1 } : { from: o, to: id, files: 1 }));
    return { uses: own(map.map.uses.filter(([f]) => f === id), 1), usedBy: own(map.map.uses.filter(([, t]) => t === id), 0) };
  }, [map, id]);
  const list = (title: string, links: Link[], end: 'from' | 'to', kind: string, none: string) => {
    const [few, more] = cut(links, 14);
    return <section><h3><i className={kind} />{title}</h3>{links.length ? <ul>{few.map((l) => <li key={l[end]}><button className="row" title={map.place(l[end]).path} onClick={() => onGo(l[end])}><span className="name">{map.place(l[end]).name}</span><span className="dim">{map.place(l[end]).up !== undefined && map.place(map.place(l[end]).up!).name}</span></button></li>)}</ul> : <p className="dim">{none}</p>}{more > 0 && <p className="dim">and {more} more</p>}</section>;
  };
  return (
    <div className="cm-one-file">
      <div className="cm-ties-of">{list('Uses it', usedBy, 'from', 'used', 'Cairvio found no other file on the map that uses it.')}</div>
      <section className="behind" aria-label="The code">
        {code === 'gone' ? <p className="soft">This code isn’t there anymore.</p> : code && <><span className="dim">{code.path}</span><ol start={code.from}>{code.text.split('\n').map((l, i) => <li key={i} value={code.from + i}><code>{l || ' '}</code></li>)}</ol>{code.more && <p className="dim">The file goes on after this.</p>}</>}
      </section>
      <div className="cm-ties-of">{list('It uses', uses, 'to', 'uses', 'Cairvio found no other file on the map that it uses.')}</div>
    </div>
  );
}
