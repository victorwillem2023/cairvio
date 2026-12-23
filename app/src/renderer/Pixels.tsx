import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as Keys, type PointerEvent as Press } from 'react';
import { actSprite, around, EMPTY, GROUND, line, mostIn, moveOf, patchAt, pathsOf, pictureOf, placeOf, readSprite, writeSprite, type Area, type Colour, type Movement, type Sprite, type SpriteAct } from '../shared/sprite';
import { TAKES } from '../shared/like';
import { pixelArt, saidOf } from '../shared/pixelart';
import type { Drawing, Like, Version } from '../shared/types';
import { Icon, type IconName } from './Icon';
import { Ask, leaveNote, Notes, readPicture, said, type Example } from './Notes';
import './pixels.css';

const { cairvio } = window;
type Tool = 'area' | 'draw' | 'rub' | 'fill' | 'take';
const TOOLS: [Tool, IconName, string][] = [['area', 'area', 'Point at an area'], ['draw', 'change', 'Draw'], ['rub', 'rub', 'Rub out'], ['fill', 'fill', 'Fill'], ['take', 'take', 'Take a colour from the picture']];
/** Where each drawing was left: a changed version opens at the same picture. */
const left = new Map<string, { id: number; pen: string }>();
type Cell = [number, number];
const STEPS: Record<string, Cell> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const Paths = memo(({ rows, colours }: { rows: string[]; colours: Record<string, Colour> }) => <>{[...pathsOf(rows)].map(([k, path]) => <path key={k} fill={colours[k]?.colour} d={path} />)}</>);
function Small({ s, rows, most }: { s: Sprite; rows: string[]; most: number }) {
  const [w, h] = s.size, scale = Math.min(most / w, most / h);
  return <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} width={w * scale} height={h * scale} shapeRendering="crispEdges"><Paths rows={rows} colours={s.colours} /></svg>;
}

/** A movement that plays, on the ground it will stand on. */
function Plays({ title, s, move, going, dark }: { title: string; s: Sprite; move: Movement; going: boolean; dark: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!going || move.pictures.length < 2) return;
    const tick = setInterval(() => setN((x) => x + 1), 1000 / move.speed);
    return () => clearInterval(tick);
  }, [going, move.speed, move.pictures.length]);
  return <figure><h2>{title}</h2><div className="ground" style={{ background: dark ? GROUND.night : GROUND.day }}><Small s={s} rows={move.pictures[n % move.pictures.length]!.rows} most={112} /></div></figure>;
}

/** The sprite of a version, read again when it changed without the person's hand. What is changed by hand is kept one after the other. */
function useSprite(d: Drawing, v: Version, onTrouble: (why: string) => void, whenRead: () => void) {
  const onRead = useRef(whenRead);
  onRead.current = whenRead;
  const [s, setS] = useState<Sprite | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const count = useRef(0);
  /** What the sprite here was read from. A change on anything older is refused. */
  const base = useRef(v.stamp), stamp = useRef(v.stamp);
  stamp.current = v.stamp;
  const next = (what: () => Promise<unknown>) => { queue.current = queue.current.then(what).catch((e) => onTrouble(said(e))); };
  const read = () => {
    const at = count.current, from = stamp.current;
    // a change made meanwhile is newer than what is read here
    next(async () => { const got = readSprite(await cairvio.studio.read(d.id, v.id)); if (count.current === at) { base.current = from; setS(got); onRead.current(); } });
  };
  useEffect(read, [d.id, v.id, v.stamp]);
  /** Gives back the sprite as it is then, the same one when nothing changed, or null when it can't be. */
  const change = (how: (s: Sprite) => Sprite): Sprite | null => {
    if (!s) return null;
    try {
      const on = base.current, made = how(s), text = writeSprite(made);
      if (made === s) return s;
      count.current++;
      setS(made);
      queue.current = queue.current.then(() => cairvio.studio.edit(d.id, v.id, text, on)).catch((e) => { onTrouble(said(e)); read(); });
      return made;
    } catch (e) { onTrouble(said(e)); return null; }
  };
  return { s, change, act: (a: SpriteAct) => change((now) => actSprite(now, a)), undo: () => next(() => cairvio.studio.undo(d.id, v.id)) };
}

/** Pixel art, alive: draw in it, or point at a picture or a piece of it and say what should change. */
export function Pixels({ d, v, dark, drawing, onTrouble }: { d: Drawing; v: Version; dark: boolean; drawing: boolean; onTrouble: (why: string) => void }) {
  const { s, change, act, undo } = useSprite(d, v, onTrouble, () => setArea(null));
  const [id, setId] = useState(left.get(d.id)?.id ?? 0);
  const [pen, setPen] = useState(left.get(d.id)?.pen ?? '');
  const [tool, setTool] = useState<Tool>('area');
  const [area, setArea] = useState<Area | null>(null);
  /** Counts what was chosen, so words that are being typed stay with it while it is moved. */
  const [choice, setChoice] = useState(0);
  const choose = (a: Area | null) => { setArea(a); setChoice((n) => n + 1); };
  /** A piece that is on its way: what it was before, so it leaves what it passes over as it was. */
  const lift = useRef<{ before: Sprite; now: Sprite; area: Area; by: Cell; ids: string } | null>(null);
  /** What is said or done counts for every picture of the movement. */
  const [every, setEvery] = useState(false);
  const [ghost, setGhost] = useState(false);
  const [going, setGoing] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [before, setBefore] = useState<Sprite | null>(null);

  // a changed version stands beside the one it came from
  const round = d.rounds.find((r) => r.versions.some((x) => x.id === v.id)), from = round && !round.three ? round.from : undefined;
  useEffect(() => {
    let here = true;
    if (from) cairvio.studio.read(d.id, from).then((t) => { if (here) setBefore(readSprite(t)); }, () => undefined);
    return () => { here = false; };
  }, [d.id, from]);

  const move = s ? moveOf(s, id) ?? s.moves[0]! : null, picture = s && move ? pictureOf(s, id) ?? move.pictures[0]! : null;
  const colour = s && Object.hasOwn(s.colours, pen) ? pen : Object.keys(s?.colours ?? {})[0] ?? '';
  useEffect(() => { if (picture) left.set(d.id, { id: picture.id, pen: colour }); }, [d.id, picture?.id, colour]);

  const ids = move && picture ? (every ? move.pictures.map((p) => p.id) : [picture.id]) : [];
  const shift = (step: Cell) => {
    if (!area || !s) return;
    const on = lift.current?.now === s && lift.current.ids === ids.join() && clipped(moved(lift.current.area, lift.current.by), s.size).join() === area.join() ? lift.current : { before: s, now: s, area, by: [0, 0] as Cell, ids: ids.join() };
    if (!ids.some((x) => mostIn(pictureOf(s, x)?.rows ?? [], area))) return;
    const by: Cell = [on.by[0] + step[0], on.by[1] + step[1]];
    // back where it came from is the sprite as it was
    const home = by[0] === 0 && by[1] === 0;
    let blocked = false;
    const made = change(() => { const x = home ? { ...on.before } : actSprite(on.before, { do: 'shift', ids, area: on.area, by }); blocked = x === on.before; return blocked ? s : x; });
    if (!made || blocked) return;
    lift.current = { ...on, now: made, by };
    setArea(clipped(moved(on.area, by), s.size));
  };
  const key = useRef<(e: KeyboardEvent) => void>(() => undefined);
  key.current = (e) => {
    if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
    const by = STEPS[e.key];
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); if (v.back) undo(); }
    else if (area && by) { e.preventDefault(); shift(by); }
    else if (area && e.key === 'Escape') choose(null);
    else if (area && (e.key === 'Delete' || e.key === 'Backspace')) act({ do: 'clear', ids, area });
  };
  useEffect(() => { const hear = (e: KeyboardEvent) => key.current(e); window.addEventListener('keydown', hear); return () => window.removeEventListener('keydown', hear); }, []);

  if (!s || !move || !picture) return <div className="desk"><div className="room canvas"><span className="spin" /></div></div>;
  const notes = d.notes.filter((n) => n.version === v.id);
  const pins = notes.flatMap((n, i) => (n.at[0] === picture.id || (n.at[1] && move.pictures.some((p) => p.id === n.at[0])) ? [{ n: i + 1, area: n.at.length === 6 ? n.at.slice(2) as Area : null }] : []));
  const at = move.pictures.indexOf(picture), many = move.pictures.length > 1, old = before?.moves.find((m) => m.name === move.name);
  const most = area && mostIn(picture.rows, area), name = !area ? placeOf(s, picture.id) : most ? s.colours[most]!.name : 'An empty spot';
  const where = every && many ? `every picture of ${move.name}` : placeOf(s, picture.id).replace('Picture', 'picture');
  const note = (text: string, now: boolean, like?: Like) => leaveNote(d, { version: v.id, part: area ? `${name}, ${where}` : where.replace(/^./, (c) => c.toUpperCase()), at: [picture.id, every && many ? 1 : 0, ...(area ?? [])], text, ...(like ? { like } : {}) }, now, onTrouble);
  const used = (i: number) => { const p = move.pictures[i]!; return notes.some((n) => n.at[0] === p.id || (n.at[1] && move.pictures.some((x) => x.id === n.at[0]))); };

  return (
    <div className="desk">
      <div className="pixels">
        <div className="bench">
          <div className="kit" role="group" aria-label="Tools">{TOOLS.map(([t, icon, label]) => <button key={t} aria-pressed={tool === t} aria-label={label} title={label} onClick={() => { setTool(t); if (t !== 'area') setArea(null); }}><Icon name={icon} size={18} /></button>)}</div>
          <Grid s={s} rows={picture.rows} under={ghost && many ? move.pictures[(at + move.pictures.length - 1) % move.pictures.length]!.rows : null} dark={dark} tool={tool} pen={colour} area={area} pins={pins} label={placeOf(s, picture.id)}
            onArea={choose} onTake={(k) => { setPen(k); setTool('draw'); }} onPaint={(cells, k) => act({ do: 'paint', id: picture.id, cells, colour: k })} />
          <div className="plays">
            <Plays title={before && old ? 'Now' : 'How it moves'} s={s} move={move} going={going} dark={dark} />
            {before && old && <Plays title="Before" s={before} move={old} going={going} dark={dark} />}
            {many && <button className="button" onClick={() => setGoing(!going)}><Icon name={going ? 'pause' : 'run'} size={14} />{going ? 'Pause' : 'Play'}</button>}
          </div>
        </div>
        <div className="pixels-moves" role="group" aria-label="Movements">
          {s.moves.map((m, i) => <button key={i} className="button small quiet" aria-pressed={m === move} onClick={() => setId(m.pictures[0]!.id)}>{m.name}</button>)}
          <button className="button small quiet" title="Starts from the picture you see now" onClick={() => { const made = act({ do: 'add-move', id: picture.id }); if (made && made !== s) setId(made.last); }}><Icon name="plus" size={13} />Movement</button>
        </div>
        <div className="strip">
          <div className="about-move">
            <input key={`${s.moves.indexOf(move)} ${move.name}`} defaultValue={move.name} maxLength={40} aria-label="Name of this movement" onBlur={(e) => { const to = e.currentTarget.value.trim(); if (to && to !== move.name) act({ do: 'move', at: s.moves.indexOf(move), set: { name: to } }); else e.currentTarget.value = move.name; }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            {many && <Speed key={s.moves.indexOf(move)} value={move.speed} onSet={(speed) => act({ do: 'move', at: s.moves.indexOf(move), set: { speed } })} />}
          </div>
          <ol className="shots" aria-label={`Pictures of ${move.name}`}>
            {move.pictures.map((p, i) => <li key={p.id}><button aria-pressed={p === picture} aria-label={placeOf(s, p.id)} onClick={() => setId(p.id)}><Small s={s} rows={p.rows} most={62} />{i + 1}</button>{used(i) && <b>!</b>}</li>)}
            <li><button className="more" aria-label="Add a picture" title="Adds a copy of this picture after it" onClick={() => { const made = act({ do: 'copy', id: picture.id }); if (made && pictureOf(made, made.last)) setId(made.last); }}><Icon name="plus" /></button></li>
          </ol>
          {many && <button className="button small" aria-pressed={ghost} title="Shows the picture before this one faintly, so you can draw on from it" onClick={() => setGhost(!ghost)}>Show the one before</button>}
        </div>
      </div>
      <aside className="side-of" aria-label="Change it">
        <div className="part-of">
          <h2><span className="name">{name}</span>{area && <button className="tool" onClick={() => choose(null)} aria-label="Let go of this area"><Icon name="close" size={14} /></button>}</h2>
          {area ? <p className="soft">{area[2]} by {area[3]} pixels, in {where}</p> : <p className="soft">{tool === 'area' ? 'Click a colour or drag over some pixels to point at them.' : v.idea}</p>}
          {many && <div className="hand" role="group" aria-label="Where it counts"><button className="button" aria-pressed={!every} onClick={() => setEvery(false)}>This picture</button><button className="button" aria-pressed={every} onClick={() => setEvery(true)}>All of {move.name}</button></div>}
          <Ask key={`${choice} ${every && many ? move.name : picture.id}`} d={d} drawing={drawing} takes={TAKES.sprite} read={readPixels} onNote={note} onTrouble={onTrouble} />
          <h3>Or do it yourself</h3>
          {area ? (
            <div className="hand">
              <button className="button" onClick={() => shift([-1, 0])}>Left</button><button className="button" onClick={() => shift([1, 0])}>Right</button>
              <button className="button" onClick={() => shift([0, -1])}>Up</button><button className="button" onClick={() => shift([0, 1])}>Down</button>
              <button className="button" onClick={() => act({ do: 'flip', ids, area })}>Mirror</button><button className="button" onClick={() => act({ do: 'clear', ids, area })}>Remove</button>
              {many && <button className="button" style={{ gridColumn: '1 / -1' }} onClick={() => act({ do: 'spread', id: picture.id, area })}>Make it so in all of {move.name}</button>}
            </div>
          ) : (
            <div className="hand">
              <button className="button" disabled={at === 0} onClick={() => act({ do: 'order', id: picture.id, by: -1 })}>Earlier</button><button className="button" disabled={at === move.pictures.length - 1} onClick={() => act({ do: 'order', id: picture.id, by: 1 })}>Later</button>
              <button className="button" onClick={() => act({ do: 'flip', ids, area: [0, 0, ...s.size] })}>Mirror</button><button className="button" disabled={s.moves.length < 2 && !many} onClick={() => { const to = move.pictures[at + 1] ?? move.pictures[at - 1]; act({ do: 'remove', id: picture.id }); setId(to?.id ?? 0); }}>Remove picture</button>
            </div>
          )}
          <h3>Colours</h3>
          <div className="paints" role="group" aria-label="Colour to draw with">
            {Object.entries(s.colours).map(([k, c]) => <button key={k} style={{ background: c.colour }} aria-pressed={k === colour} aria-label={c.name} title={c.name} onClick={() => { setPen(k); setArea(null); if (tool !== 'fill') setTool('draw'); }} />)}
            <button className="plus" aria-label="Add a colour" title="Add a colour" onClick={() => { const made = act({ do: 'add-colour', colour: s.colours[colour]!.colour }), k = made && Object.keys(made.colours).find((x) => !Object.hasOwn(s.colours, x)); if (k) { setPen(k); setTool('draw'); } }}><Icon name="plus" size={13} /></button>
          </div>
          <OneColour key={`${colour} ${s.colours[colour]!.colour} ${s.colours[colour]!.name}`} c={s.colours[colour]!} onSet={(set) => act({ do: 'colour', key: colour, set })} />
        </div>
        {(v.back ?? 0) > 0 && <div className="choices"><button className="button" onClick={undo}><Icon name="undo" size={14} />Undo</button></div>}
        <Notes d={d} notes={notes} />
      </aside>
    </div>
  );
}

const moved = ([x, y, w, h]: Area, [dx, dy]: Cell): Area => [x + dx, y + dy, w, h];
function clipped([x, y, w, h]: Area, [wide, high]: [number, number]): Area {
  const l = Math.min(wide - 1, Math.max(0, x)), t = Math.min(high - 1, Math.max(0, y));
  return [l, t, Math.max(1, Math.min(wide, x + w) - l), Math.max(1, Math.min(high, y + h) - t)];
}

/** The colour you draw with. Changing it changes it everywhere in the sprite. */
function OneColour({ c, onSet }: { c: Colour; onSet: (set: Partial<Colour>) => void }) {
  const box = useRef<HTMLInputElement>(null), set = useRef(onSet);
  set.current = onSet;
  // React hears every step in the colour box; the browser's own "change" comes once, when it closes
  useEffect(() => {
    const el = box.current!, hear = () => { if (el.value !== c.colour) set.current({ colour: el.value }); };
    el.addEventListener('change', hear);
    return () => el.removeEventListener('change', hear);
  }, [c.colour]);
  return (
    <div className="one-colour" title="Changes this colour everywhere">
      <div className="paints"><label style={{ background: c.colour }}><input type="color" aria-label={`Change ${c.name} everywhere`} defaultValue={c.colour} ref={box} /></label></div>
      <input defaultValue={c.name} maxLength={40} aria-label="Name of this colour" onBlur={(e) => { const name = e.currentTarget.value.trim(); if (name && name !== c.name) onSet({ name }); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    </div>
  );
}
/** An example, read as pixel art when it is that: with its real colours, and made larger with hard pixels, or the agent would see a blur. */
async function readPixels(file: File): Promise<Example> {
  const picture = await createImageBitmap(file).catch(() => null);
  // too large to be pixel art, or not a picture: the usual way says what is wrong
  if (!picture || picture.width * picture.height > 9_000_000) { picture?.close(); return readPicture(file); }
  const c = document.createElement('canvas'), pen = c.getContext('2d', { willReadFrequently: true })!;
  c.width = picture.width; c.height = picture.height;
  pen.drawImage(picture, 0, 0);
  const { data } = pen.getImageData(0, 0, c.width, c.height), art = pixelArt(data, c.width, c.height), measured = saidOf(art, data);
  if (!art) { picture.close(); return { ...await readPicture(file), measured }; }
  const k = Math.max(1, Math.floor(1200 / Math.max(...art.size)));
  c.width = art.size[0] * k; c.height = art.size[1] * k;
  pen.imageSmoothingEnabled = false;
  pen.drawImage(picture, 0, 0, c.width, c.height);
  picture.close();
  const large = await new Promise<Blob | null>((done) => c.toBlob(done));
  return { ...await readPicture(large ? new File([large], file.name) : file), measured };
}

function Speed({ value, onSet }: { value: number; onSet: (n: number) => void }) {
  const [now, setNow] = useState(value);
  useEffect(() => setNow(value), [value]);
  const set = () => { if (now !== value) onSet(now); };
  return <label className="wait" title="Pictures in a second">Speed <input type="range" min={1} max={Math.max(24, value)} step={1} value={now} onChange={(e) => setNow(Number(e.currentTarget.value))} onPointerUp={set} onKeyUp={set} onBlur={set} /></label>;
}

/** The pixels themselves, as big as fits. One stroke is one change, so it is one step back. */
function Grid({ s, rows, under, dark, tool, pen, area, pins, label, onArea, onTake, onPaint }: { s: Sprite; rows: string[]; under: string[] | null; dark: boolean; tool: Tool; pen: string; area: Area | null; pins: { n: number; area: Area | null }[]; label: string; onArea: (a: Area | null) => void; onTake: (key: string) => void; onPaint: (cells: Cell[], colour: string) => void }) {
  const room = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = room.current!, watch = new ResizeObserver(() => setBox([el.clientWidth, el.clientHeight]));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const [w, h] = s.size, one = Math.max(2, Math.floor(Math.min((box[0]! - 24) / w, (box[1]! - 24) / h, 48)));
  /** The stroke or the area that is being made: the pixels so far. */
  const [wet, setWet] = useState<Cell[]>([]);
  const cells = useRef<Cell[]>([]);
  const start = useRef<Cell | null>(null);
  const show = (list: Cell[]) => { cells.current = list; setWet(list); };
  const cellAt = (e: Press): Cell => { const r = paper.current!.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / one), Math.floor((e.clientY - r.top) / one)]; };
  /** Where you are with the keyboard, while the picture has the focus. */
  const [spot, setSpot] = useState<Cell | null>(null);
  const near = ([x, y]: Cell): Cell => [Math.min(w - 1, Math.max(0, x)), Math.min(h - 1, Math.max(0, y))];

  /** Tools that are done in one press. */
  const once = ([x, y]: Cell) => {
    const here = rows[y]![x]!;
    if (tool === 'take') { if (here !== EMPTY) onTake(here); } else if (tool === 'fill') { if (here !== pen) onPaint(patchAt(rows, x, y), pen); } else return false;
    return true;
  };
  const patchOf = ([x, y]: Cell) => (rows[y]![x] === EMPTY ? null : around(patchAt(rows, x, y)));
  const typed = (e: Keys) => {
    const by = STEPS[e.key], at = spot ?? [0, 0];
    if (by && !e.ctrlKey && !e.metaKey) {
      const to = near([at[0] + by[0], at[1] + by[1]]);
      setSpot(to);
      if (e.shiftKey && tool === 'area') { from.current ??= at; onArea(around([from.current, to])); } else from.current = null;
    } else if (e.key === ' ' || e.key === 'Enter') {
      from.current = null;
      if (!once(at)) { if (tool === 'area') onArea(patchOf(at)); else onPaint([at], tool === 'rub' ? EMPTY : pen); }
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const from = useRef<Cell | null>(null);

  const down = (e: Press) => {
    if (e.button !== 0) return;
    const c = near(cellAt(e));
    if (once(c)) return;
    paper.current!.setPointerCapture(e.pointerId);
    start.current = c;
    show([c]);
  };
  const drag = (e: Press) => {
    if (!start.current) return;
    if (tool === 'area') { show([start.current, near(cellAt(e))]); return; }
    const last = cells.current.at(-1)!, c = cellAt(e);
    if (c[0] !== last[0] || c[1] !== last[1]) show([...cells.current, ...line(last, c).slice(1)]);
  };
  const up = () => {
    const began = start.current, made = cells.current;
    start.current = null;
    show([]);
    if (!began) return;
    if (tool !== 'area') { onPaint(made, tool === 'rub' ? EMPTY : pen); return; }
    const to = made.at(-1)!, dragged = to[0] !== began[0] || to[1] !== began[1];
    // a click takes the whole patch of that colour; a click beside the figure lets go
    onArea(dragged ? around([began, to]) : patchOf(began));
  };
  const stop = () => { start.current = null; show([]); };

  const box4 = wet.length && tool === 'area' ? around(wet) : area;
  const place = ([x, y, wide, high]: Area) => ({ left: x * one, top: y * one, width: wide * one, height: high * one });
  const lines = dark ? 'rgb(255 255 255 / 8%)' : 'rgb(0 0 0 / 10%)';
  return (
    <div className="paper" ref={room}>
      {box[0]! > 0 && (
        <div className="grid" ref={paper} role="application" tabIndex={0} aria-label={`${label}, ${w} by ${h} pixels. Arrow keys go over the pixels, the space bar uses the tool.`}
          onFocus={() => setSpot((x) => x ?? [Math.floor(w / 2), Math.floor(h / 2)])} onBlur={() => setSpot(null)} onKeyDown={typed}
          onMouseDown={(e) => { e.preventDefault(); if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }}
          style={{ width: w * one, height: h * one }} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={stop}>
          <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} width={w * one} height={h * one} shapeRendering="crispEdges" style={{ background: dark ? GROUND.night : GROUND.day }}>
            {under && <g className="ghost"><Paths rows={under} colours={s.colours} /></g>}
            <Paths rows={rows} colours={s.colours} />
            {tool !== 'area' && wet.map(([x, y], i) => <rect key={i} x={x} y={y} width="1" height="1" fill={tool === 'rub' ? (dark ? GROUND.night : GROUND.day) : s.colours[pen]?.colour} />)}
            {one > 5 && <path d={`${Array.from({ length: w - 1 }, (_, i) => `M${i + 1} 0V${h}`).join('')}${Array.from({ length: h - 1 }, (_, i) => `M0 ${i + 1}H${w}`).join('')}`} fill="none" stroke={lines} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          </svg>
          {spot && <><span className="spot" style={place([...near(spot), 1, 1])} /><span className="unseen" role="status">{`Column ${near(spot)[0] + 1}, row ${near(spot)[1] + 1}: ${s.colours[rows[near(spot)[1]]![near(spot)[0]]!]?.name ?? 'empty'}`}</span></>}
          {box4 && <span className="chosen" style={place(box4)} />}
          {pins.map((p) => <b key={p.n} style={p.area ? { left: (p.area[0] + p.area[2]) * one - 10, top: p.area[1] * one - 10 } : { left: -10, top: -10 }}>{p.n}</b>)}
        </div>
      )}
    </div>
  );
}
