import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Drawing, Project, Shape, Version } from '../shared/types';
import type { Do, Move, Told, Touched } from '../main/touch';
import { Composer } from './Composer';
import { Icon } from './Icon';

const { cairvio } = window;
type Size = { width: number; height: number };
const BROWSER: Size = { width: 1280, height: 800 }, PHONE: Size = { width: 390, height: 844 };
const PICTURE: Record<Exclude<Shape, 'screen'>, Size> = { post: { width: 1080, height: 1080 }, story: { width: 1080, height: 1920 }, banner: { width: 1500, height: 500 } };
const SHAPES: [Shape, string, string][] = [['screen', 'Screen', 'Describe the screen you want to see'], ['post', 'Post', 'Describe the picture you want to share'], ['story', 'Story', 'Describe the picture you want to share'], ['banner', 'Banner', 'Describe the banner you want to see']];
export const mainSize = (shape: Shape) => (shape === 'screen' ? BROWSER : PICTURE[shape]);
const MOVES: [Move | null, string][] = [[null, 'At once'], ['fade', 'Fade'], ['rise', 'Rise'], ['slide', 'Slide'], ['pop', 'Pop']];
export const said = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '') : 'That didn’t work.');

/** Where you see something before it is built: ask for it, pick one, change it, and have it built. */
export function Studio({ project, onSession }: { project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Drawing[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    void cairvio.studio.list(project.path).then((l) => { if (here) setAll(l); });
    const off = cairvio.studio.onChange((d) => { if (d.project === project.path) setAll((l) => [d, ...(l ?? []).filter((x) => x.id !== d.id)]); });
    return () => { here = false; off(); };
  }, [project.path]);
  const open = all?.find((d) => d.id === openId);
  if (open) return <Easel key={open.id} d={open} onBack={() => { setOpenId(null); void cairvio.studio.list(project.path).then(setAll); }} onSession={onSession} />;
  return (
    <main className="main">
      <header className="top"><h1>Studio</h1></header>
      <div className="scroll"><div className="column wide">
        <Start project={project} onMade={setOpenId} />
        {all && all.length > 0 && (
          <section className="made drawings">
            <h2>Your drawings</h2>
            <ul>{all.map((d) => (
              <li key={d.id}><button className="tile" onClick={() => setOpenId(d.id)}>
                <span className="face">{d.rounds.at(-1)?.versions[0] ? <Sheet d={d} v={d.rounds.at(-1)!.versions[0]!} /> : d.state === 'drawing' ? <span className="spin" /> : <Icon name="studio" size={26} />}</span>
                <span className="name">{d.name}{d.state === 'drawing' ? <small className="blue">Drawing</small> : d.state === 'stopped' ? <small className="amber">It stopped</small> : null}</span>
              </button></li>
            ))}</ul>
          </section>
        )}
      </div></div>
    </main>
  );
}

function Start({ project, onMade }: { project: Project; onMade: (id: string) => void }) {
  const [shape, setShape] = useState<Shape>('screen');
  const [why, setWhy] = useState('');
  return (
    <section className="begin">
      <h2>What do you want to see?</h2>
      <div className="kinds" role="group" aria-label="Kind">{SHAPES.map(([s, label]) => <button key={s} className="button quiet" aria-pressed={shape === s} onClick={() => setShape(s)}>{label}</button>)}</div>
      <Composer placeholder={SHAPES.find(([s]) => s === shape)![2]} onSend={(t) => { cairvio.studio.make(project.path, shape, t).then(onMade, (e) => setWhy(said(e))); }} />
      <p className="soft">{why || 'You get three versions in the style of your app. Nothing in your project changes until you say “Build this”.'}</p>
    </section>
  );
}

/** How much of the room the browser gets, with the phone beside it. */
export const SHARE = 0.755;
/** A drawing that only stands there, as big as the room it gets. */
export function Sheet({ d, v, dark = false }: { d: Drawing; v: Version; dark?: boolean }) {
  const room = useRef<HTMLSpanElement>(null);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const el = room.current!;
    const watch = new ResizeObserver(() => setWide(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const size = mainSize(d.shape);
  const src = `cairvio-drawing://${d.id}/${v.id}?still&s=${v.stamp}.${v.back ?? 0}${dark ? '&dark' : ''}`;
  const high = (wide * SHARE * size.height) / size.width;
  return (
    <span className={`sheet-of ${d.shape}`} ref={room} style={{ aspectRatio: d.shape === 'screen' ? `${size.width} / ${size.height * SHARE}` : `${size.width} / ${size.height}` }}>
      {wide > 0 && [size, ...(d.shape === 'screen' ? [PHONE] : [])].map((s, i, l) => {
        // beside each other, both as high as fits
        const scale = l.length > 1 ? (i ? high / s.height : (wide * SHARE) / s.width) : wide / s.width;
        return <i key={`${i} ${src}`} style={{ width: s.width * scale, height: s.height * scale }}><iframe src={src} sandbox="" scrolling="no" tabIndex={-1} title={i ? `${v.name} on a phone` : v.name} style={{ ...s, transform: `scale(${scale})` }} /></i>;
      })}
    </span>
  );
}

/** `onUse`: the drawing is for something else than being built, so that button comes instead. `first`: the version to open on. */
export function Easel({ d, onBack, onSession, onUse, first }: { d: Drawing; onBack: () => void; onSession: (id: string) => void; onUse?: (version: string) => void; first?: string }) {
  const last = d.rounds.at(-1);
  const [picked, setPicked] = useState<string | null>(first ?? (last && !last.three ? last.versions[0]?.id ?? null : null));
  const [round, setRound] = useState(last?.id);
  const [dark, setDark] = useState(false);
  const [on, setOn] = useState<'both' | 'browser' | 'phone'>('both');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const drawing = d.state === 'drawing';

  // A new round comes into view by itself: three beside each other, or the one that was changed.
  const seen = useRef(last?.id);
  useEffect(() => {
    if (!last || last.id === seen.current) return;
    if (last.three) { seen.current = last.id; setRound(last.id); setPicked(null); }
    else if (last.versions[0]) { seen.current = last.id; setRound(last.id); setPicked(last.versions[0].id); }
  }, [last]);

  const shown = d.rounds.find((r) => r.id === round) ?? last;
  const v = d.rounds.flatMap((r) => r.versions).find((x) => x.id === picked);
  const from = v ?? null;
  const notes = d.notes.filter((n) => n.version === v?.id);
  const run = (what: Promise<unknown>) => { setWhy(''); what.catch((e) => setWhy(said(e))); };
  const build = async () => { setBusy(true); try { onSession(await cairvio.studio.build(d.id, v!.id)); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };

  return (
    <main className="main studio">
      <header className="top">
        <button className="tool" onClick={() => (v && shown?.three && !first ? setPicked(null) : onBack())} aria-label="Back"><Icon name="back" /></button>
        <h1 className="grow">{d.name}</h1>
        {v && d.shape === 'screen' && (
          <div className="switch" role="group" aria-label="Show it on">
            {(['both', 'browser', 'phone'] as const).map((x) => <button key={x} aria-pressed={on === x} onClick={() => setOn(x)}>{x === 'both' ? 'Both' : x === 'browser' ? 'Browser' : 'Phone'}</button>)}
          </div>
        )}
        <button className="tool" aria-pressed={dark} onClick={() => setDark(!dark)} aria-label={dark ? 'Show it by day' : 'Show it by night'} title={dark ? 'By day' : 'By night'}><Icon name="light" /></button>
        {v && <button className={`button ${d.shape === 'screen' ? 'quiet' : 'main'}`} onClick={() => run(cairvio.studio.save(d.id, v.id, { phone: on === 'phone', dark }))}>Save as picture</button>}
        {v && onUse ? <button className="button main" onClick={() => onUse(v.id)}>Use this one</button> : v && d.shape === 'screen' && <button className="button main" disabled={drawing || busy} onClick={build}>{busy ? <span className="spin" /> : null}Build this</button>}
      </header>
      {v ? <Touch key={v.id} d={d} v={v} dark={dark} on={d.shape === 'screen' ? on : 'browser'} drawing={drawing} onTrouble={setWhy} />
        : (
          <div className="scroll"><div className="column wide">
            <ul className={`versions ${d.shape}`}>
              {(shown?.three || !shown ? ['A', 'B', 'C'] : [shown.versions[0]?.letter ?? 'A']).map((letter) => {
                const x = shown?.versions.find((y) => y.letter === letter);
                if (!x) return drawing && shown === last ? <li key={letter} className="waiting" style={{ aspectRatio: `${mainSize(d.shape).width} / ${mainSize(d.shape).height * (d.shape === 'screen' ? SHARE : 1)}` }}><span className="spin" /></li> : null;
                return <li key={letter}><button onClick={() => setPicked(x.id)}><Sheet d={d} v={x} dark={dark} /><span className="words"><strong>{x.name}</strong><span className="soft">{x.idea}</span></span></button></li>;
              })}
            </ul>
          </div></div>
        )}
      <footer className="dock"><div className="column">
        {(why || d.state === 'stopped') && <p className="notice" role="status">{why || d.why}</p>}
        {d.rounds.length > 1 && (
          <ol className="rounds" aria-label="What you had">
            {d.rounds.map((r) => (
              <li key={r.id} className={r.id === shown?.id ? 'here' : ''} title={r.asked}>
                <button onClick={() => { setRound(r.id); setPicked(r.three ? null : r.versions[0]?.id ?? null); }}><span className="name">{r.asked}</span></button>
              </li>
            ))}
          </ol>
        )}
        {drawing ? <p className="thinking soft"><span className="spin" /><span className="grow">{d.doing ?? 'Starting'}</span><button className="button" onClick={() => run(cairvio.studio.stop(d.id))}>Stop</button></p>
          : from ? (
            <div className="go-on">
              <Composer placeholder={notes.length ? 'Add something, or send only the notes' : 'Say what should change, or click a part'} onSend={(t) => run(cairvio.studio.again(d.id, from.id, t, false))} />
              {notes.length > 0 && <button className="button main" onClick={() => run(cairvio.studio.again(d.id, from.id, '', false))}>{notes.length === 1 ? 'Do the note' : `Do the ${notes.length} notes`}</button>}
              <button className="button" onClick={() => run(cairvio.studio.again(d.id, from.id, '', true))}>Three more like this</button>
            </div>
          ) : last?.versions.length ? <p className="soft center">Click the one you like best to go on with it.</p>
          : <p className="center"><button className="button" onClick={() => void cairvio.studio.drop(d.id).then(onBack)}>Throw it away</button></p>}
      </div></footer>
    </main>
  );
}

/** One version, alive: click a part and change it yourself, or say what should change. */
function Touch({ d, v, dark, on, drawing, onTrouble }: { d: Drawing; v: Version; dark: boolean; on: 'both' | 'browser' | 'phone'; drawing: boolean; onTrouble: (why: string) => void }) {
  const room = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const frames = useRef<(HTMLIFrameElement | null)[]>([]);
  /** The page the person works in. A change happens there, and the other one reads it again. */
  const at = useRef(0);
  const [part, setPart] = useState<Touched | null>(null);
  const [colours, setColours] = useState<{ name: string; value: string }[]>([]);
  const [moving, setMoving] = useState(false);
  /** How often each page was read again, because the other one was changed. */
  const [reads, setReads] = useState([0, 0]);
  const notes = d.notes.filter((n) => n.version === v.id);
  const now = useRef({ part, dark, notes });
  now.current = { part, dark, notes };

  useLayoutEffect(() => {
    const el = room.current!;
    const watch = new ResizeObserver(() => setBox({ width: el.clientWidth, height: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const send = (i: number, m: Do) => frames.current[i]?.contentWindow?.postMessage(m, '*');
  const all = (m: Do) => { send(0, m); send(1, m); };
  const pins = () => now.current.notes.map((n, i) => ({ n: i + 1, at: n.at }));
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const i = frames.current.findIndex((f) => f && f.contentWindow === e.source);
      if (i < 0) return;
      const m = e.data as Told;
      if (m.cairvio === 'ready') {
        setColours(m.colours);
        send(i, { do: 'theme', dark: now.current.dark });
        send(i, { do: 'notes', list: pins() });
        send(i, { do: 'pick', at: now.current.part?.at ?? null });
      } else if (m.cairvio === 'moves') setMoving(m.any);
      else if (m.cairvio === 'pick') {
        at.current = i;
        setPart(m.part);
        send(1 - i, { do: 'pick', at: m.part?.at ?? null });
      } else if (m.cairvio === 'html') {
        cairvio.studio.edit(d.id, v.id, m.html).then(() => setReads((r) => r.map((n, j) => (j === i ? n : n + 1))), (err) => onTrouble(said(err)));
      }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [d.id, v.id]);
  useEffect(() => all({ do: 'theme', dark }), [dark]);
  const pinned = notes.map((n) => n.id).join();
  useEffect(() => all({ do: 'notes', list: pins() }), [pinned]);
  const act = useCallback((m: Do) => send(frames.current[at.current] ? at.current : on === 'phone' ? 1 : 0, m), [on]);

  const browser = mainSize(d.shape), gap = 28;
  const both = on === 'both', grow = 1.3;
  const fit = both ? Math.min((box.width - gap * 3) / (browser.width + PHONE.width * grow), (box.height - gap * 2) / (PHONE.height * grow), 1)
    : on === 'phone' ? Math.min((box.height - gap * 2) / PHONE.height, 1) : Math.min((box.width - gap * 2) / browser.width, (box.height - gap * 2) / browser.height, 1);
  const pages: [Size, number][] = [[browser, on === 'phone' ? 0 : fit], [PHONE, on === 'browser' ? 0 : both ? Math.min(1, fit * grow) : fit]];

  return (
    <div className="desk">
      <div className="room canvas" ref={room} style={{ gap }}>
        {fit > 0 && pages.map(([size, scale], i) => scale > 0 && (
          <span key={i} className={i ? 'page phone' : 'page'} style={{ width: size.width * scale, height: size.height * scale }}>
            <iframe ref={(f) => { frames.current[i] = f; }} key={`${v.stamp} ${reads[i]}`} src={`cairvio-drawing://${d.id}/${v.id}?s=${v.stamp}.${reads[i]}`} sandbox="allow-scripts" title={i ? `${v.name} on a phone` : v.name} style={{ ...size, transform: `scale(${scale})` }} />
          </span>
        ))}
      </div>
      <aside className="side-of" aria-label="Change it">
        {part ? <Part key={part.at.join()} part={part} colours={colours} drawing={drawing} act={act} onClose={() => { setPart(null); all({ do: 'pick', at: null }); }}
          onNote={(text, go) => {
            const ask = cairvio.studio.note(d.id, { version: v.id, part: part.name, at: part.at, text });
            (go ? ask.then(() => cairvio.studio.again(d.id, v.id, '', false)) : ask).catch((e) => onTrouble(said(e)));
          }} />
          : <div className="words"><strong>{v.name}</strong><p className="soft">{v.idea}</p><p className="soft">Click a part to change it.</p></div>}
        {(moving || (v.back ?? 0) > 0) && (
          <div className="choices">
            {moving && <button className="button" onClick={() => all({ do: 'play' })}><Icon name="run" size={14} />Play</button>}
            {(v.back ?? 0) > 0 && <button className="button" onClick={() => { setPart(null); void cairvio.studio.undo(d.id, v.id); }}><Icon name="undo" size={14} />Undo</button>}
          </div>
        )}
        {notes.length > 0 && <ol className="notes">{notes.map((n, i) => <li key={n.id}><b>{i + 1}</b><span><small>{n.part}</small>{n.text}</span><button className="tool" aria-label="Remove this note" onClick={() => cairvio.studio.unnote(d.id, n.id)}><Icon name="close" size={13} /></button></li>)}</ol>}
      </aside>
    </div>
  );
}

function Part({ part, colours, drawing, act, onNote, onClose }: { part: Touched; colours: { name: string; value: string }[]; drawing: boolean; act: (m: Do) => void; onNote: (text: string, go: boolean) => void; onClose: () => void }) {
  const [words, setWords] = useState(part.text ?? '');
  const [note, setNote] = useState('');
  useEffect(() => setWords(part.text ?? ''), [part.text]);
  const { at } = part;
  const keep = () => { if (part.text !== null && words.trim() && words !== part.text) act({ do: 'text', at, value: words }); };
  const leave = (go: boolean) => { if (note.trim()) { onNote(note, go); setNote(''); } };
  return (
    <div className="part-of">
      <h2><span className="name">{part.name}</span><button className="tool" onClick={onClose} aria-label="Let go of this part"><Icon name="close" size={14} /></button></h2>
      <textarea rows={2} value={note} placeholder="What should change here?" aria-label="What should change here?" onChange={(e) => setNote(e.target.value)} />
      <div className="choices"><button className="button main" disabled={!note.trim() || drawing} onClick={() => leave(true)}>Change it</button><button className="button" disabled={!note.trim()} onClick={() => leave(false)}>Leave as note</button></div>
      <h3>Or do it yourself</h3>
      {part.text !== null && <input value={words} aria-label="Words" onChange={(e) => setWords(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter') keep(); }} />}
      {colours.length > 0 && <div className="paints" role="group" aria-label="Colour">{colours.map((c) => <button key={c.name} style={{ background: c.value }} aria-label={c.name.replace(/^--/, '').replace(/-/g, ' ')} title={c.name.replace(/^--/, '').replace(/-/g, ' ')} onClick={() => act({ do: 'colour', at, value: `var(${c.name})` })} />)}</div>}
      <div className="hand">
        <button className="button" onClick={() => act({ do: 'size', at, by: 1 / 1.1 })}>Smaller</button><button className="button" onClick={() => act({ do: 'size', at, by: 1.1 })}>Bigger</button>
        <button className="button" onClick={() => act({ do: 'move', at, by: -1 })}>Earlier</button><button className="button" onClick={() => act({ do: 'move', at, by: 1 })}>Later</button>
        <button className="button" onClick={() => act({ do: 'copy', at })}>Copy</button><button className="button" onClick={() => act({ do: 'remove', at })}>Remove</button>
      </div>
      <h3>How it appears</h3>
      <div className="hand">{MOVES.map(([how, label]) => <button key={label} className="button" aria-pressed={(part.move?.how ?? null) === how} onClick={() => act({ do: 'come', at, how, wait: part.move?.wait ?? 0 })}>{label}</button>)}</div>
      {part.move && <label className="wait">After <input type="range" min="0" max="3" step="0.1" defaultValue={part.move.wait} onPointerUp={(e) => act({ do: 'come', at, how: part.move!.how, wait: Number(e.currentTarget.value) })} onKeyUp={(e) => act({ do: 'come', at, how: part.move!.how, wait: Number(e.currentTarget.value) })} /> {part.move.wait} s</label>}
      {part.outer && <button className="more" onClick={() => act({ do: 'outer' })}>Take the part around it</button>}
    </div>
  );
}
