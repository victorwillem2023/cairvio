import { ThrowAway } from './ThrowAway';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Drawing, OwnKind, Project, Shape, Version, Like } from '../shared/types';
import type { Style } from '../shared/scene';
import { TIDY } from '../shared/kinds';
import type { Do, Move, Piece, Told, Touched } from '../main/touch';
import { Composer } from './Composer';
import { FromApp } from './FromApp';
import { filmOf } from './studiofilm';
import { Icon } from './Icon';
import { TAKES } from '../shared/like';
import { around, originOf, comesUp, openedOn, roundWith } from './easel';
import { Pixels } from './Pixels';
import { Ask, leaveNote, Notes, said } from './Notes';
import { Menu } from './Menu';
import { Others } from './Others';
import { Timeline } from './Reel';
import { Sketching } from './Sketching';
import { Listen } from './Listen';
import { useSaved } from './saved';
import { Stage, viewOf } from './Stage';
import { Trouble } from './SignIn';
import { faceOf, waitsFor } from '../shared/face';

const { cairvio } = window;
type Size = { width: number; height: number };
const BROWSER: Size = { width: 1280, height: 800 }, PHONE: Size = { width: 390, height: 844 };
const PICTURE: Record<Exclude<Shape, 'screen' | 'own'>, Size> = { post: { width: 1080, height: 1080 }, story: { width: 1080, height: 1920 }, banner: { width: 1500, height: 500 }, scene: { width: 1280, height: 800 }, sprite: { width: 1280, height: 800 }, video: { width: 1280, height: 720 }, music: { width: 1280, height: 720 } };
const SHAPES: [Shape, string, string][] = [['screen', 'Screen', 'Describe the screen you want to see'], ['post', 'Post', 'Describe the picture you want to share'], ['story', 'Story', 'Describe the picture you want to share'], ['banner', 'Banner', 'Describe the banner you want to see'], ['scene', '3D scene', 'Describe the room or the thing you want to see in 3D'], ['sprite', 'Sprite', 'Describe the character or the thing you want in pixels, and what it does'], ['video', 'Video', 'Describe the video you want, and how long it lasts'], ['music', 'Music', 'Describe the music or sound you want to hear']];
/** What is offered at once. The rest stands under "More", and what was drawn here before stays in sight. */
const FITS: Record<'app' | 'game', Shape[]> = { app: ['screen', 'post', 'story', 'banner'], game: ['sprite', 'scene', 'screen', 'music'] };
export const offered = (game: boolean, seen: Shape[]): Shape[] => {
  const first = FITS[game ? 'game' : 'app'];
  return [...first, ...SHAPES.map(([s]) => s).filter((s) => !first.includes(s) && seen.includes(s))];
};
/** What stands picked before the person chose: for a game the thing itself, in 3D when it was drawn like that here before. */
export const firstShape = (game: boolean, drawn: Shape[]): Shape => (!game ? 'screen' : drawn.includes('scene') && !drawn.includes('sprite') ? 'scene' : 'sprite');
const STYLES: [Style | undefined, string][] = [[undefined, 'As my app'], ['soft', 'Soft'], ['cartoon', 'Cartoony'], ['real', 'Realistic']];
export const mainSize = ({ shape, own }: Pick<Drawing, 'shape' | 'own'>): Size => (shape === 'screen' ? BROWSER : shape === 'own' ? own ?? PICTURE.post : PICTURE[shape]);
const MOVES: [Move | null, string][] = [[null, 'At once'], ['fade', 'Fade'], ['rise', 'Rise'], ['slide', 'Slide'], ['pop', 'Pop'], ['draw', 'Draw like a pen']];
const PIECES: [Piece, string][] = [['title', 'Title'], ['text', 'Text'], ['button', 'Button'], ['choices', 'Choices'], ['slider', 'Slider'], ['numbers', 'Numbers'], ['card', 'Card'], ['photo', 'Photo']];
export { said };

/** Where you see something before it is built: ask for it, pick one, change it, and have it built. */
export function Studio({ project, first = null, kind = null, onSession, onBack }: { /** To where the first drawing was opened from. */ onBack?: (() => void) | undefined; kind?: string | null; first?: string | null; project: Project; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Drawing[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(first);
  const [app, setApp] = useState(false);
  useEffect(() => {
    let here = true;
    void cairvio.studio.list(project.path).then((l) => { if (here) setAll(l); });
    const off = cairvio.studio.onChange((d) => { if (d.project === project.path) setAll((l) => [d, ...(l ?? []).filter((x) => x.id !== d.id)]); });
    return () => { here = false; off(); };
  }, [project.path]);
  const open = all?.find((d) => d.id === openId);
  if (open) return <Easel key={open.id} d={open} onBack={() => { if (onBack && openId === first) { onBack(); return; } setOpenId(null); void cairvio.studio.list(project.path).then(setAll); }} onSession={onSession} />;
  if (app) return <FromApp project={project} onMade={(id) => { setApp(false); setOpenId(id); }} onClose={() => setApp(false)} />;
  return (
    <main className="main">
      <header className="top"><h1>Studio</h1></header>
      <div className="scroll"><div className="column wide">
        <Start project={project} kind={kind} drawn={(all ?? []).map((d) => d.shape)} onMade={setOpenId} onApp={() => setApp(true)} />
        {all && all.length > 0 && (
          <section className="made drawings">
            <h2>Your drawings</h2>
            <ul>{all.map((d) => (
              <li key={d.id}><button className="tile" onClick={() => setOpenId(d.id)}>
                <span className="face">{faceOf(d) ? <Sheet d={d} v={faceOf(d)!} /> : d.state === 'drawing' ? <Sketching /> : <Icon name="studio" size={26} />}</span>
                <span className="name">{d.name}{d.state === 'drawing' ? <small>Drawing</small> : d.state === 'stopped' ? <small className="amber">It stopped</small> : null}</span>
              </button></li>
            ))}</ul>
          </section>
        )}
      </div></div>
    </main>
  );
}

function Start({ project, kind, drawn, onMade, onApp }: { kind: string | null; drawn: Shape[]; onApp: () => void; project: Project; onMade: (id: string) => void }) {
  const [picked, setShape] = useState<Shape | null>(kind ? 'own' : null);
  const [style, setStyle] = useState<Style | undefined>();
  const [game, setGame] = useState(false);
  useEffect(() => { let here = true; void cairvio.studio.game(project.path).then((g) => { if (here) setGame(g); }, () => undefined); return () => { here = false; }; }, [project.path]);
  const shape = picked ?? firstShape(game, drawn), now = offered(game, [...drawn, shape]);
  /** The kinds the person added, and the one that is picked. */
  const [kinds, setKinds] = useState<OwnKind[]>([]);
  const [ownId, setOwnId] = useState(kind);
  useEffect(() => { let here = true; void cairvio.studio.kinds().then((l) => { if (here) setKinds(l); }); return () => { here = false; }; }, []);
  const own = shape === 'own' ? kinds.find((k) => k.id === ownId) : undefined;
  const [why, setWhy] = useState('');
  return (
    <section className="begin">
      <h2>What do you want to see?</h2>
      <div className="kinds" role="group" aria-label="Kind">{now.flatMap((n) => SHAPES.filter(([s]) => s === n)).map(([s, label]) => <button key={s} className="button quiet" aria-pressed={shape === s} onClick={() => setShape(s)}>{label}</button>)}{kinds.map((k) => <button key={k.id} className="button quiet" aria-pressed={own === k} onClick={() => { setShape('own'); setOwnId(k.id); }}>{k.name}</button>)}{now.length < SHAPES.length && <Menu label="More to draw" className="quiet" items={SHAPES.filter(([s]) => !now.includes(s)).map(([value, label]) => ({ value, label }))} onPick={(s) => setShape(s as Shape)}>More<Icon name="down" size={14} /></Menu>}<button className="button quiet from-app" onClick={onApp}><Icon name="app" />From your app</button></div>
      {shape === 'scene' && <div className="kinds" role="group" aria-label="Style">{STYLES.map(([s, label]) => <button key={label} className="button quiet" aria-pressed={style === s} onClick={() => setStyle(s)}>{label}</button>)}</div>}
      <Composer placeholder={own ? `Say what this one is about: ${own.name}` : (SHAPES.find(([s]) => s === shape) ?? SHAPES[0]!)[2]} onSend={(t) => { cairvio.studio.make(project.path, shape, t, shape === 'scene' ? style : undefined, shape === 'own' ? ownId ?? undefined : undefined).then(onMade, (e) => setWhy(said(e))); }} />
      {own && <p className="own-kind soft"><span>{own.gives}</span>{own.holds.map((h) => <span key={h} className="slot">{h}</span>)}<button className="link" onClick={() => { void cairvio.studio.dropKind(own.id).then(setKinds); setShape(null); }}>Remove this kind</button></p>}
      <p className="soft">{why || `You get three versions in the style of your ${game ? 'game' : 'app'}. ${shape === 'video' ? 'The pictures in it are drawn, not filmed. You can put your own film in it afterwards.' : 'Nothing in your project changes until you say so.'}`}</p>
    </section>
  );
}

/** How much of the room the browser gets, with the phone beside it. */
export const SHARE = 0.755;
/** How wide a drawing stands for its height, with the phone beside it when it is a screen. */
export const ratio = (d: Pick<Drawing, 'shape' | 'own'>) => { const s = mainSize(d); return s.width / (s.height * (d.shape === 'screen' ? SHARE : 1)); };

/** A drawing that only stands there, as big as the room it gets. `near`: drawn only while it is in sight or almost, for a long list. */
export function Sheet({ d, v, dark = false, near = false }: { d: Drawing; v: Version; dark?: boolean; near?: boolean }) {
  const [sight, setSight] = useState(!near);
  const room = useRef<HTMLSpanElement>(null);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const el = room.current!;
    const watch = new ResizeObserver(() => setWide(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    const look = new IntersectionObserver((l) => setSight(l.at(-1)!.isIntersecting), { root: room.current!.closest('.scroll'), rootMargin: '500px 0px' });
    look.observe(room.current!);
    return () => look.disconnect();
  }, [near]);
  const size = mainSize(d);
  const scene = d.shape === 'scene';
  const src = `cairvio-drawing://${d.id}/${v.id}?${scene ? 'picture' : 'still'}&s=${v.stamp}.${v.back ?? 0}${dark ? '&dark' : ''}`;
  const high = (wide * SHARE * size.height) / size.width;
  return (
    <span className={`sheet-of ${d.shape === 'own' ? 'own-size' : d.shape}`} ref={room} style={{ aspectRatio: ratio(d) }}>
      {sight && wide > 0 && [size, ...(d.shape === 'screen' ? [PHONE] : [])].map((s, i, l) => {
        // beside each other, both as high as fits
        const scale = l.length > 1 ? (i ? high / s.height : (wide * SHARE) / s.width) : wide / s.width;
        return <i key={`${i} ${src}`} style={{ width: s.width * scale, height: s.height * scale }}>{scene ? <Still src={src} name={v.name} /> : <iframe src={src} sandbox={TIDY[d.shape] ? 'allow-scripts' : ''} scrolling="no" tabIndex={-1} title={i ? `${v.name} on a phone` : v.name} style={{ ...s, transform: `scale(${scale})` }} />}</i>;
      })}
    </span>
  );
}
/** A 3D scene as one picture: a live one in each place of a list would take a program of its own. */
function Still({ src, name }: { src: string; name: string }) {
  const [now, setNow] = useState<'comes' | 'here' | 'gone'>('comes');
  if (now === 'gone') return <span className="soft">No picture of this scene</span>;
  return <>{now === 'comes' && <span className="spin" />}<img src={src} alt={name} loading="lazy" onLoad={() => setNow('here')} onError={() => setNow('gone')} /></>;
}

/** `onUse`: the drawing is for something else than being built, so that button comes instead. `first`: the version to open on. */
export function Easel({ d, onBack, onSession, onUse, use = 'Use this one', notYet = 'Drawn for an earlier plan', anytime = false, first, night = false, onNight }: { /** Opens by night, and says when that changes, so the page it was opened from shows the same. */ night?: boolean; onNight?: (night: boolean) => void; use?: string; /** Said when it can't be used now. */ notYet?: string; /** It can be used while something else is still being drawn. */ anytime?: boolean; d: Drawing; onBack: () => void; onSession: (id: string) => void; onUse?: (version: string, made?: { name: string; bytes: Uint8Array }[]) => void | Promise<void>; first?: string }) {
  const last = d.rounds.at(-1);
  const [picked, setPicked] = useState<string | null>(first ?? (last && !last.three ? last.versions[0]?.id ?? null : null));
  const [round, setRound] = useState(first ? roundWith(d, first) : last?.id);
  const [light, setLight] = useState<'day' | 'night' | 'sun'>(night ? 'night' : 'day');
  const dark = light === 'night';
  const [on, setOn] = useState<'both' | 'browser' | 'phone'>('both');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const drawing = d.state === 'drawing';
  const buildable = d.shape === 'screen' || d.shape === 'scene' || d.shape === 'sprite' || d.shape === 'own';
  const [kept, save] = useSaved(d.id, picked);
  const plays = d.shape === 'video' || d.shape === 'music';
  const usable = d.shape === 'post' || d.shape === 'story' || d.shape === 'banner';
  /** Where a viewer puts buttons of its own. */
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  const shown = d.rounds.find((r) => r.id === round) ?? last;
  /** The look that everything in view goes back to. */
  const origin = first ? originOf(d, picked ?? shown?.from ?? first) : null;
  // A new round comes into view by itself: three beside each other, or the one that was changed.
  const seen = useRef(openedOn(d)), before = useRef<string | null>(null);
  useEffect(() => {
    // three that came to nothing are gone again: back to what was open, not on to something older
    if (seen.current && !d.rounds.some((r) => r.id === seen.current)) {
      const gone = seen.current;
      seen.current = openedOn(d);
      const was = picked ?? (round === gone ? before.current : null);
      if (was) { setPicked(was); setRound(roundWith(d, was)); }
      return;
    }
    const comes = comesUp(d, seen.current);
    if (!comes) return;
    seen.current = comes.round;
    // what was asked of another look stays with that one
    const its = d.rounds.find((r) => r.id === comes.round)?.from;
    if (first && its && originOf(d, its) !== origin) return;
    before.current = comes.version ? null : picked;
    setRound(comes.round);
    setPicked(comes.version);
  }, [d]);
  /** The change that is asked for but not drawn yet, and the version it is made on. */
  const coming = drawing && last && !last.three && !last.versions.length ? last : null;

  const v = d.rounds.flatMap((r) => r.versions).find((x) => x.id === picked);
  const from = v ?? null;
  /** Opened from a page that shows one look: what belongs to that one. */
  const near = first ? around(d, origin!) : null;
  const added = coming && near && originOf(d, coming.from!) === origin ? coming : null;
  /** Every three that were drawn beside each other, so an earlier look is never out of reach. */
  const looks = d.rounds.filter((r) => r.three && !r.from);
  const notes = d.notes.filter((n) => n.version === v?.id);
  const run = (what: Promise<unknown>) => { setWhy(''); what.catch((e) => setWhy(said(e))); };
  const take = async (version: string) => { setBusy(true); setWhy(''); try { await onUse!(version); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };
  const begin = async (what: 'build' | 'taste') => { setBusy(true); try { onSession(await cairvio.studio[what](d.id, v!.id)); } catch (e) { setWhy(said(e)); } finally { setBusy(false); } };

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
        <span className="reel-slot" ref={setSlot} />
        {!plays && <div className="switch" role="group" aria-label="Light">{([['day', 'Day'], ['night', 'Night'], ['sun', 'Full sun']] as const).filter(([x]) => x !== 'sun' || (d.shape !== 'scene' && d.shape !== 'sprite')).map(([x, label]) => <button key={x} aria-pressed={light === x} onClick={() => { setLight(x); onNight?.(x === 'night'); }}>{label}</button>)}</div>}
        {v && !plays && <button className={`button ${buildable || usable ? 'quiet' : 'main'}`} onClick={() => run(save({ phone: on === 'phone', dark, ...(d.shape === 'scene' ? { view: viewOf(d, v) } : {}) }))}>Save as picture</button>}
        {!onUse && !first && !drawing && last?.versions.length ? <ThrowAway what={d.name} onDrop={() => run(cairvio.studio.drop(d.id).then(onBack))} /> : null}
        {v && !onUse && d.shape === 'screen' && <button className="button quiet" disabled={drawing || busy} title="New screens then start from this look" onClick={() => void begin('taste')}>Make this my style</button>}
        {v && onUse && !plays ? <button className="button main" disabled={(waitsFor(d, v.id) && !anytime) || !use || busy} onClick={() => void take(v.id)}>{busy ? <span className="spin" /> : null}{use || notYet}</button> : v && (buildable || usable) && <button className="button main" disabled={waitsFor(d, v.id) || busy} onClick={() => void begin('build')}>{busy ? <span className="spin" /> : null}{d.shape === 'sprite' ? 'Put it in my game' : usable ? 'Use it in my app' : 'Build this'}</button>}
      </header>
      {v && plays ? <Timeline key={v.id} d={d} v={v} drawing={drawing} slot={slot} onTrouble={setWhy} onPick={setPicked} onSession={onSession} notYet={onUse && !use ? notYet : undefined} onMade={onUse && (async (files) => { await onUse(v.id, files); })} /> : v && d.shape === 'scene' ? <Stage key={v.id} d={d} v={v} dark={dark} drawing={drawing} onTrouble={setWhy} /> : v && d.shape === 'sprite' ? <Pixels key={v.id} d={d} v={v} dark={dark} drawing={drawing} onTrouble={setWhy} /> : v ? <Touch key={v.id} d={d} v={v} dark={dark} sun={light === 'sun'} on={d.shape === 'screen' ? on : 'browser'} drawing={drawing} changing={coming?.from === v.id} onTrouble={setWhy} />
        : (
          <div className="scroll"><div className="column wide">
            <ul className={`versions ${d.shape === 'own' ? 'own-size' : d.shape}`}>
              {(shown?.three || !shown ? ['A', 'B', 'C'] : [shown.versions[0]?.letter ?? 'A']).map((letter) => {
                const x = shown?.versions.find((y) => y.letter === letter);
                if (!x) return drawing && shown === last ? <li key={letter} className="waiting" style={{ aspectRatio: `${mainSize(d).width} / ${mainSize(d).height * (d.shape === 'screen' ? SHARE : 1)}` }}><Sketching /></li> : null;
                return <li key={letter}><button onClick={() => setPicked(x.id)}><Sheet d={d} v={x} dark={dark} /><span className="words"><strong>{x.name}</strong><span className="soft">{x.idea}</span></span></button>{d.shape === 'music' && <Listen key={x.stamp} d={d} v={x} />}</li>;
              })}
            </ul>
          </div></div>
        )}
      <footer className="dock"><div className="column">
        {(why || d.state === 'stopped') && <Trouble role="status" why={why || d.why || ''} onAgain={why ? undefined : () => void run(cairvio.studio.redo(d.id))} />}
        {kept && !why && <p className="notice" role="status">{kept}</p>}
        {near && (near.length > 1 || added || looks.length > 1) && (
          <ol className="rounds near" aria-label="The original and what was made from it">
            {near.map(({ round: r, version: x }, i) => (
              <li key={x?.id ?? r.id} className={(x ? x.id === v?.id : !v && r.id === shown?.id) ? 'here' : ''} title={i ? r.asked : x?.name}>
                <button onClick={() => { setRound(r.id); setPicked(x?.id ?? null); }}>{x ? <Sheet d={d} v={x} dark={dark} /> : <Icon name="studio" />}<span className="name">{i ? r.asked : 'The original'}</span></button>
              </li>
            ))}
            {added && <li><button disabled><Sketching /><span className="name">{added.asked}</span></button></li>}
            {looks.length > 1 && looks.map((r) => (
              <li key={r.id} className={!v && r.id === shown?.id ? 'here' : ''} title={r.asked}>
                <button onClick={() => { setRound(r.id); setPicked(null); }}><Icon name="studio" /><span className="name">{r.asked}</span></button>
              </li>
            ))}
          </ol>
        )}
        {!near && d.rounds.length > 1 && (
          <ol className="rounds" aria-label="What you had">
            {d.rounds.map((r) => (
              <li key={r.id} className={r.id === shown?.id ? 'here' : ''} title={r.asked}>
                <button disabled={r === coming} onClick={() => { setRound(r.id); setPicked(r.three ? null : r.versions[0]?.id ?? null); }}>{r === coming && <span className="spin" />}<span className="name">{r.asked}</span></button>
              </li>
            ))}
          </ol>
        )}
        {drawing ? <p className="thinking soft"><span className="spin" /><span className="grow">{d.doing ?? 'Starting'}</span><button className="button" onClick={() => run(cairvio.studio.stop(d.id))}>Stop</button></p>
          : from ? (
            <div className="go-on">
              <Composer placeholder={notes.length ? 'Add something, or send only the notes' : d.shape === 'scene' ? 'Say what should change, or click a thing' : d.shape === 'sprite' ? 'Say what should change, or point at some pixels' : plays ? 'Say what should change, or point at a moment' : 'Say what should change, or click a part'} onSend={(t) => run(cairvio.studio.again(d.id, from.id, t, false))} />
              {notes.length > 0 && <button className="button main" onClick={() => run(cairvio.studio.again(d.id, from.id, '', false))}>{notes.length === 1 ? 'Do the note' : `Do the ${notes.length} notes`}</button>}
              <button className="button" onClick={() => run(cairvio.studio.again(d.id, from.id, '', true))}>Three more like this</button>
            </div>
          ) : last?.versions.length ? <div className="none-of"><span className="soft">Click the one you like best to go on with it.</span>{shown === last && last.three && !d.looks && <Others key={last.id} label="None of these" onOthers={(w) => run(cairvio.studio.others(d.id, w))} />}</div>
          : <p className="center"><button className="button" onClick={() => run(cairvio.studio.drop(d.id).then(onBack))}>Throw it away</button></p>}
      </div></footer>
    </main>
  );
}

/** One version, alive: click a part and change it yourself, or say what should change. */
function Touch({ d, v, dark, sun, on, drawing, changing, onTrouble }: { d: Drawing; v: Version; dark: boolean; sun: boolean; on: 'both' | 'browser' | 'phone'; drawing: boolean; /** A change to this version is being drawn. */ changing: boolean; onTrouble: (why: string) => void }) {
  const room = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const frames = useRef<(HTMLIFrameElement | null)[]>([]);
  /** The page the person works in. A change happens there, and the other one reads it again. */
  const at = useRef(0);
  const [part, setPart] = useState<Touched | null>(null);
  const [colours, setColours] = useState<{ name: string; value: string }[]>([]);
  const [whole, setWhole] = useState({ corners: false, spaces: false });
  const [moving, setMoving] = useState(false);
  /** How far the film is, or what went wrong. */
  const [film, setFilm] = useState<number | null>(null);
  /** The page answers to a press as the app would, instead of giving its parts to change. */
  const [trying, setTrying] = useState(false);
  /** How often each page was read again, because the other one was changed. */
  const [reads, setReads] = useState([0, 0]);
  const notes = d.notes.filter((n) => n.version === v.id);
  // the pages are made anew with each stamp, so this is always the version they were read from
  const now = useRef({ part, dark, notes, trying, stamp: v.stamp });
  now.current = { part, dark, notes, trying, stamp: v.stamp };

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
      // under "Try it" the page runs a script of its own, and that has nothing to say here
      if (i < 0 || now.current.trying) return;
      const m = e.data as Told;
      if (m.cairvio === 'ready') {
        setWhole({ corners: m.corners, spaces: m.spaces });
        send(i, { do: 'theme', dark: now.current.dark });
        send(i, { do: 'notes', list: pins() });
        send(i, { do: 'pick', at: now.current.part?.at ?? null });
      // each page says them once it knows whether it is day or night, and after each change
      } else if (m.cairvio === 'colours') setColours(m.list);
      else if (m.cairvio === 'moves') setMoving(m.any);
      else if (m.cairvio === 'pick') {
        at.current = i;
        setPart(m.part);
        send(1 - i, { do: 'pick', at: m.part?.at ?? null });
      } else if (m.cairvio === 'html') {
        cairvio.studio.edit(d.id, v.id, m.html, now.current.stamp).then(() => setReads((r) => r.map((n, j) => (j === i ? n : n + 1))), (err) => onTrouble(said(err)));
      }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [d.id, v.id]);
  useEffect(() => all({ do: 'theme', dark }), [dark]);
  const pinned = notes.map((n) => n.id).join();
  useEffect(() => all({ do: 'notes', list: pins() }), [pinned]);
  const act = useCallback((m: Do) => send(frames.current[at.current] ? at.current : on === 'phone' ? 1 : 0, m), [on]);

  const add = async (what: Piece) => {
    try {
      const src = what === 'photo' ? await cairvio.studio.photo(d.id) : undefined;
      if (src !== null) act({ do: 'add', what, at: part?.at ?? null, ...(src ? { src } : {}) });
    } catch (e) { onTrouble(said(e)); }
  };
  const save = async () => {
    setFilm(0);
    const off = cairvio.studio.onFilm(setFilm);
    try {
      const made = await filmOf(await cairvio.studio.film(d.id, v.id, { phone: on === 'phone', dark }));
      await cairvio.studio.keepFilm(d.id, made.bytes, made.kind);
    } catch (e) { onTrouble(said(e)); } finally { off(); setFilm(null); }
  };

  const browser = mainSize(d), gap = 28;
  const both = on === 'both', grow = 1.3;
  const fit = both ? Math.min((box.width - gap * 3) / (browser.width + PHONE.width * grow), (box.height - gap * 2) / (PHONE.height * grow), 1)
    : on === 'phone' ? Math.min((box.height - gap * 2) / PHONE.height, 1) : Math.min((box.width - gap * 2) / browser.width, (box.height - gap * 2) / browser.height, 1);
  const pages: [Size, number][] = [[browser, on === 'phone' ? 0 : fit], [PHONE, on === 'browser' ? 0 : both ? Math.min(1, fit * grow) : fit]];

  return (
    <div className="desk">
      <div className="room canvas" ref={room} style={{ gap }}>
        {fit > 0 && pages.map(([size, scale], i) => scale > 0 && (
          <span key={i} className={`page ${i ? 'phone' : ''} ${sun ? 'sun' : ''} ${changing ? 'changing' : ''}`} style={{ width: size.width * scale, height: size.height * scale }}>
            <iframe ref={(f) => { frames.current[i] = f; }} key={`${v.stamp} ${reads[i]} ${trying}`} src={`cairvio-drawing://${d.id}/${v.id}?s=${v.stamp}.${reads[i]}${trying ? `&live${dark ? '&dark' : ''}` : ''}`} sandbox="allow-scripts" title={i ? `${v.name} on a phone` : v.name} style={{ ...size, transform: `scale(${scale})` }} />
          </span>
        ))}
      </div>
      <aside className="side-of" aria-label="Change it">
        {part ? <Part key={part.at.join()} part={part} colours={colours} drawing={drawing} act={act} onClose={() => { setPart(null); all({ do: 'pick', at: null }); }}
          d={d} onTrouble={onTrouble} onNote={(text, go, like) => leaveNote(d, { version: v.id, part: part.name, at: part.at, text, ...(like ? { like } : {}) }, go, onTrouble)} />
          : <div className="words"><strong>{v.name}</strong><p className="soft">{v.idea}</p><p className="soft">{trying ? 'Press its buttons. Some of it may only be drawn.' : 'Click a part to change it.'}</p></div>}
        <div className="choices"><button className="button" aria-pressed={trying} onClick={() => { setPart(null); setTrying(!trying); }}>{trying ? 'Change it again' : 'Try it'}</button></div>
        {!trying && !part && (colours.length > 0 || whole.corners || whole.spaces) && (
          <div className="part-of">
            <h3>The whole look</h3>
            <div className="paints">{colours.map((c) => <Paint key={`${c.name} ${c.value}`} c={c} onPick={(value) => act({ do: 'paint', name: c.name, value })} />)}</div>
            <div className="hand">
              {whole.corners && <><button className="button" onClick={() => act({ do: 'all', what: 'corners', by: 1 / 1.4 })}>Sharper</button><button className="button" onClick={() => act({ do: 'all', what: 'corners', by: 1.4 })}>Rounder</button></>}
              {whole.spaces && <><button className="button" onClick={() => act({ do: 'all', what: 'spaces', by: 1 / 1.15 })}>Closer</button><button className="button" onClick={() => act({ do: 'all', what: 'spaces', by: 1.15 })}>Airier</button></>}
            </div>
          </div>
        )}
        {!trying && <details className="add"><summary><Icon name="plus" size={14} />Add something{part ? ' after this' : ''}</summary><div className="hand">{PIECES.map(([what, label]) => <button key={what} className="button" onClick={() => void add(what)}>{label}</button>)}</div></details>}
        {!trying && (moving || (v.back ?? 0) > 0) && (
          <div className="choices">
            {moving && <button className="button" onClick={() => all({ do: 'play' })}><Icon name="run" size={14} />Play</button>}
            {moving && <button className="button" disabled={film !== null} onClick={() => void save()}>{film === null ? 'Save as film' : `${Math.round(film * 100)}%`}</button>}
            {(v.back ?? 0) > 0 && <button className="button" onClick={() => { setPart(null); void cairvio.studio.undo(d.id, v.id); }}><Icon name="undo" size={14} />Undo</button>}
          </div>
        )}
        <Notes d={d} notes={notes} />
      </aside>
    </div>
  );
}

const plain = (name: string) => name.replace(/^--/, '').replace(/-/g, ' ');
/** One colour of the whole page. It follows the hand, and the page follows once the colour box closes. */
function Paint({ c, onPick }: { c: { name: string; value: string }; onPick: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null), pick = useRef(onPick);
  pick.current = onPick;
  const [now, setNow] = useState(c.value);
  // React's onChange is the browser's 'input', which comes with every move of the hand
  useEffect(() => {
    const el = input.current!, done = () => { if (el.value !== hex(c.value)) pick.current(el.value); else setNow(c.value); };
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);
  return <label style={{ background: now }} title={plain(c.name)}><input ref={input} type="color" aria-label={plain(c.name)} defaultValue={hex(c.value)} onInput={(e) => setNow(e.currentTarget.value)} /></label>;
}
/** A colour the way a colour box wants it. */
function hex(value: string): string {
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.fillStyle = value;
  return /^#[\da-f]{6}$/i.test(pen.fillStyle) ? pen.fillStyle : '#808080';
}

function Part({ d, part, colours, drawing, act, onNote, onTrouble, onClose }: { d: Drawing; onTrouble: (why: string) => void; part: Touched; colours: { name: string; value: string }[]; drawing: boolean; act: (m: Do) => void; onNote: (text: string, go: boolean, like?: Like) => void; onClose: () => void }) {
  const [words, setWords] = useState(part.text ?? '');
  useEffect(() => setWords(part.text ?? ''), [part.text]);
  const { at } = part;
  const keep = () => { if (part.text !== null && words.trim() && words !== part.text) act({ do: 'text', at, value: words }); };
  return (
    <div className="part-of">
      <h2><span className="name">{part.name}</span><button className="tool" onClick={onClose} aria-label="Let go of this part"><Icon name="close" size={14} /></button></h2>
      <Ask d={d} drawing={drawing} takes={TAKES.page} onNote={onNote} onTrouble={onTrouble} />
      <h3>Or do it yourself</h3>
      {part.text !== null && <input value={words} aria-label="Words" onChange={(e) => setWords(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter') keep(); }} />}
      {colours.length > 0 && <div className="paints" role="group" aria-label="Colour">{colours.map((c) => <button key={c.name} style={{ background: c.value }} aria-label={plain(c.name)} title={plain(c.name)} onClick={() => act({ do: 'colour', at, value: `var(${c.name})` })} />)}</div>}
      <div className="hand">
        <button className="button" onClick={() => act({ do: 'size', at, by: 1 / 1.1 })}>Smaller</button><button className="button" onClick={() => act({ do: 'size', at, by: 1.1 })}>Bigger</button>
        <button className="button" onClick={() => act({ do: 'move', at, by: -1 })}>Earlier</button><button className="button" onClick={() => act({ do: 'move', at, by: 1 })}>Later</button>
        <button className="button" onClick={() => act({ do: 'copy', at })}>Copy</button><button className="button" onClick={() => act({ do: 'remove', at })}>Remove</button>
      </div>
      <h3>How it appears</h3>
      <div className="hand">{MOVES.filter(([how]) => how !== 'draw' || part.lines).map(([how, label]) => <button key={label} className="button" aria-pressed={(part.move?.how ?? null) === how} onClick={() => act({ do: 'come', at, how, wait: part.move?.wait ?? 0, long: part.move?.long ?? (how === 'draw' ? 1.6 : 0.6) })}>{label}</button>)}</div>
      {part.move && ([['After', 'wait', 0, 3], ['Takes', 'long', 0.2, 4]] as const).map(([label, key, min, max]) => {
        const now = part.move!, set = (e: { currentTarget: HTMLInputElement }) => act({ do: 'come', at, ...now, [key]: Number(e.currentTarget.value) });
        return <label key={key} className="wait">{label} <input type="range" min={min} max={max} step="0.1" defaultValue={now[key]} onPointerUp={set} onKeyUp={set} /> {now[key]} s</label>;
      })}
      {part.outer && <button className="more" onClick={() => act({ do: 'outer' })}>Take the part around it</button>}
    </div>
  );
}
