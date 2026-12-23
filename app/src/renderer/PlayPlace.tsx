import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { along, farNow, MOST_GPX, readGpx, readSpot, spotAt, SPEEDS, thin, type Play, type Played, type Spot } from '../shared/played';
import { Icon } from './Icon';

const km = (m: number) => (m / 1000).toFixed(m < 9950 ? 1 : 0);
const WIDE = 300, HIGH = 110, EDGE = 10;
/** How many metres the drawing field is wide. */
const FIELD = 3000;

/** The location the app on the phone gets: nothing, a point, or a route that plays. */
export function PlayPlace({ played, onPlay, onRoutes }: { played: Played | null; onPlay: (what: Play) => Promise<void>; onRoutes: () => Promise<string[]> }) {
  const [choosing, setChoosing] = useState(false);
  const [wrong, setWrong] = useState('');
  const play = (what: Play) => onPlay(what).then(() => { setWrong(''); setChoosing(false); }, (e: Error) => setWrong(/That|There/.test(e.message) ? e.message.replace(/^.*?(?=That|There)/, '') : 'That didn’t work.'));
  if (played && !choosing) return <Playing p={played} play={play} onOther={() => setChoosing(true)} />;
  return (
    <div className="playing">
      <button className="line-of" aria-expanded={choosing} onClick={() => { setWrong(''); setChoosing(!choosing); }}><Icon name="pin" size={14} /><span className="name">Play a location</span><Icon name="down" size={12} /></button>
      {choosing && <Choose play={play} onRoutes={onRoutes} wrong={wrong} setWrong={setWrong} />}
    </div>
  );
}

function Playing({ p, play, onOther }: { p: Played; play: (what: Play) => void; onOther: () => void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { setNow(Date.now()); if (!p.playing) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [p]);
  const at = farNow(p, now), over = p.kind === 'route' && at >= p.length, going = p.playing && !over;
  return (
    <div className="playing on">
      <div className="line-of"><Icon name="pin" size={14} /><span className="name" title={p.name}>{p.name}</span><span className="tag">Played location</span>
        <button className="button small quiet" onClick={onOther}>Other</button><button className="button small quiet" onClick={() => play({ do: 'off' })}>Off</button></div>
      {p.kind === 'route' && (
        <>
          <Route p={p} at={at} onJump={(to) => play({ do: 'jump', to })} />
          <div className="steer">
            <button className="tool" aria-label={going ? 'Pause' : over ? 'Play again' : 'Play'} onClick={() => play({ do: going ? 'pause' : 'go' })}><Icon name={going ? 'pause' : over ? 'reload' : 'run'} /></button>
            <input type="range" aria-label="Where on the route" min={0} max={Math.round(p.length)} value={Math.round(at)} onChange={(e) => play({ do: 'jump', to: Number(e.target.value) })} />
            <span className="far">{km(at)} of {km(p.length)} km</span>
          </div>
        </>
      )}
      <div className="steer">
        {p.kind === 'route' && <div className="switch" role="group" aria-label="Speed">{SPEEDS.map((v) => <button key={v} aria-pressed={p.kmh === v} onClick={() => play({ do: 'speed', kmh: v })}>{v} km/h</button>)}</div>}
        <button className={`button small ${p.signal ? '' : 'on'}`} aria-pressed={!p.signal} title="As in a tunnel: the app gets no location" onClick={() => play({ do: 'signal', on: !p.signal })}>No signal</button>
      </div>
    </div>
  );
}

/** Puts a line in a box with its own shape kept. */
function frame(line: Spot[]) {
  const lats = line.map((s) => s[0]), squeeze = Math.cos((Math.min(...lats) + Math.max(...lats)) / 2 * Math.PI / 180);
  const xs = line.map((s) => s[1] * squeeze), left = Math.min(...xs), top = Math.max(...lats), w = Math.max(...xs) - left, h = top - Math.min(...lats);
  const k = Math.min((WIDE - 2 * EDGE) / (w || 1e-9), (HIGH - 2 * EDGE) / (h || 1e-9));
  return ([lat, lon]: Spot) => [(WIDE - w * k) / 2 + (lon * squeeze - left) * k, (HIGH - h * k) / 2 + (top - lat) * k] as const;
}
const drawn = (at: (readonly [number, number])[]) => at.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

function Route({ p, at, onJump }: { p: Played; at: number; onJump: (to: number) => void }) {
  const { d, dots, far, put } = useMemo(() => { const put = frame(p.line), dots = p.line.map(put); return { put, dots, d: drawn(dots), far: along(p.line) }; }, [p.line]);
  // the line in sight has fewer bends than the real one, so it is a little shorter
  const scale = (far.at(-1) || 1) / (p.length || 1);
  const [x, y] = put(spotAt(p.line, far, at * scale).spot);
  const jump = (e: PointerEvent<SVGSVGElement>) => {
    const to = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    let best = 0, near = Infinity;
    dots.forEach(([a, b], i) => { const off = (a - to.x) ** 2 + (b - to.y) ** 2; if (off < near) { near = off; best = i; } });
    onJump(far[best]! / scale);
  };
  return <svg className="route" viewBox={`0 0 ${WIDE} ${HIGH}`} aria-hidden="true" onPointerDown={jump}><path d={d} /><circle className={p.signal ? '' : 'lost'} cx={x} cy={y} r="5" /></svg>;
}

function Choose({ play, onRoutes, wrong, setWrong }: { play: (what: Play) => void; onRoutes: () => Promise<string[]>; wrong: string; setWrong: (s: string) => void }) {
  const [routes, setRoutes] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [drawing, setDrawing] = useState(false);
  useEffect(() => { let here = true; onRoutes().then((r) => { if (here) setRoutes(r); }, () => undefined); return () => { here = false; }; }, []);
  const spot = readSpot(text);
  const read = async (file: File | undefined) => {
    if (!file) return;
    const found = file.size <= MOST_GPX ? readGpx(await file.text()) : null;
    if (found) play({ do: 'route', name: found.name ?? file.name.replace(/\.gpx$/i, ''), line: found.line }); else setWrong('There is no route in that file.');
  };
  return (
    <div className="choose">
      {routes.length > 0 && <div className="routes">{routes.map((r) => <button key={r} className="row" title={r} onClick={() => play({ do: 'file', path: r })}><Icon name="goes" size={14} /><span className="name">{r.split('/').at(-1)!.replace(/\.gpx$/i, '')}</span></button>)}</div>}
      <label className="button small pick">Open a GPX file<input type="file" accept=".gpx" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <form className="spot" onSubmit={(e) => { e.preventDefault(); if (spot) play({ do: 'point', spot }); }}>
        <input aria-label="A point: latitude, longitude" placeholder="51.2093, 3.2247" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="button small" disabled={!spot}>Stand here</button>
        <button type="button" className="button small" disabled={!spot} aria-pressed={drawing} title="Draw a route from this point" onClick={() => setDrawing(!drawing)}>Draw from here</button>
      </form>
      {drawing && spot && <Draw from={spot} onDone={(line) => play({ do: 'route', name: 'Drawn route', line })} />}
      {wrong && <p className="amber" role="alert">{wrong}</p>}
    </div>
  );
}

function Draw({ from, onDone }: { from: Spot; onDone: (line: Spot[]) => void }) {
  const [at, setAt] = useState<[number, number][]>([[WIDE / 2, HIGH]]);
  const down = useRef(false);
  const add = (e: PointerEvent<SVGSVGElement>) => {
    if (!down.current) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    setAt((l) => (Math.hypot(p.x - l.at(-1)![0], p.y - l.at(-1)![1]) < 3 ? l : [...l, [p.x, p.y]]));
  };
  const done = () => {
    if (!down.current) return;
    down.current = false;
    const m = FIELD / WIDE;
    if (at.length > 2) onDone(thin(at.map(([x, y]) => [from[0] - (y - HIGH) * m / 111_320, from[1] + (x - WIDE / 2) * m / (111_320 * Math.cos(from[0] * Math.PI / 180))]), 2000));
    else setAt([[WIDE / 2, HIGH]]);
  };
  return (
    <>
      <svg className="route draw" viewBox={`0 0 ${WIDE} ${HIGH * 2}`} role="img" aria-label="Draw a route here" onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); setAt([[WIDE / 2, HIGH]]); add(e); }} onPointerMove={add} onPointerUp={done} onPointerCancel={() => { down.current = false; }}>
        <path className="scale" d="M10 210v4h50v-4" /><path d={drawn(at)} /><circle cx={WIDE / 2} cy={HIGH} r="5" />
      </svg>
      <p className="dim">Draw with the mouse. The dot is your point, the small bar is 500 m.</p>
    </>
  );
}
