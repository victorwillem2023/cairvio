import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CHANGED, type InGame } from '../shared/cast';
import { FEELS, inModel, isTake, labelOf, MOVE_NAME, NUDGES, POSES, printOf, pull, PULLS, putBack, SKELETON, soundWalk, TAKES, USUAL, walkOf, type InModel, type Model, type Moves, type Pull, type Walk } from '../shared/moves';
import type { Sprite } from '../shared/sprite';
import type { CastProps } from './CastDrawing';
import { Filmed, Pixels } from './CastFilm';
import { Make } from './CastSheet';
import { bake } from './gait';
import { said } from './Notes';
import { Icon } from './Icon';
import { SIDES, Stage } from './modelstage';
import { useKept } from './useKept';
import './moves.css';

const { cairvio } = window;
type See = 'live' | 'game' | 'pixels';
const SEE: [See, string][] = [['live', 'Preview'], ['game', 'Filmed in the game'], ['pixels', 'As sprites']], PACES: [number, string][] = [[1, 'Normal'], [.5, 'Half speed'], [.25, 'Slow']];
const IN_MODEL: Record<InModel, string> = { none: 'Not in the model', theirs: 'In the model', touched: 'Changed in the model', since: 'Changed since', same: 'In the model' };
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function Switch<T extends string | number>({ label, all, is, onPick }: { label: string; all: [T, string][]; is: T | null; onPick: (v: T) => void }) { return <div className="switch" role="group" aria-label={label}>{all.map(([v, name]) => <button key={v} type="button" aria-pressed={v === is} onClick={() => onPick(v)}>{name}</button>)}</div>; }

/** How someone moves. The person chooses and steers here, Blender puts it in the model, and only the engine shows how it is in the game. */
export default function CastMoves(props: CastProps & { onDrawing: (id: string) => void }) {
  const { m, cast, project, busy, onCard, onBoard, to } = props, isModel = Boolean(m.file) && !m.file!.endsWith('.png');
  if (!isModel) return (
    <div className="t-room bare"><section className="tale-empty"><h2>{m.file ? 'These sprites move in the Studio' : `${m.name} needs a model first`}</h2>
      <p className="soft">{m.file ? 'Movements of pixel sprites are made in the sprite editor of the Studio. Here you make the movements of a 3D model.' : 'A movement is made with the 3D model. As soon as your agent has made it, you can let it walk here.'}</p>
      {!m.file && <div className="btnrow"><Make {...{ m, busy, onCard, onBoard, to }} /></div>}</section></div>
  );
  return <Mover key={`${project} ${m.key}`} {...props} godot={cast.godot === true} />;
}

function Mover({ m, project, busy, ask, onBoard, godot, onDrawing }: CastProps & { godot: boolean; onDrawing: (id: string) => void }) {
  const api = useMemo(() => ({ get: (p: string) => cairvio.moves.get(p, m.key), save: (p: string, it: Moves) => cairvio.moves.save(p, m.key, it), leave: (p: string) => cairvio.moves.leave(p) }), [m.key]);
  const { is, why, change, undo, flush, merge, waits } = useKept(project, `moves ${m.key}`, api, CHANGED);
  const [model, setModel] = useState<Model | null | undefined>(undefined), [blind, setBlind] = useState(false), [stage, setStage] = useState<Stage | null>(null), [loaded, setLoaded] = useState(''), [wrong, setWrong] = useState('');
  const [name, setName] = useState('walk'), [see, setSee] = useState<See>('live'), [film, setFilm] = useState<InGame | null>(null), [scene, setScene] = useState(''), [filmWhy, setFilmWhy] = useState('');
  const [answer, setAnswer] = useState('');
  const walk = useMemo(() => is?.walk ?? walkOf('cheerful'), [is?.walk]), isWalk = name === 'walk', latest = useRef(walk);
  latest.current = walk;
  const put = useCallback((how: (w: Walk) => Walk, tag = '') => { setAnswer(''); change((x) => ({ ...x, walk: soundWalk(how(x.walk ?? walkOf('cheerful'))) }), tag); }, [change]);
  const read = useCallback(() => cairvio.moves.model(project, m.key).then((x) => setModel((was) => (was && was.stamp === x?.stamp && was.blend === x.blend ? was : x)), (e: unknown) => setWrong(said(e))), [project, m.key]);
  useEffect(() => { void read(); const again = () => void read(); window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, [read]);
  useEffect(() => { if (!stage || !model) return; let on = true; stage.load(model.glb).then(() => { if (on) { setLoaded(model.stamp); setWrong(''); } }, () => { if (on) setWrong('Cairvio can’t open this model. Ask your agent to look at it.'); }); return () => { on = false; }; }, [stage, model]);
  const clips = loaded && stage ? stage.clips.map((c) => c.name).filter((n) => MOVE_NAME.test(n)) : [], has = clips.includes(name), stamp = model?.stamp;
  useEffect(() => { let on = true; setFilm(null); setFilmWhy(''); if (godot) cairvio.moves.film(project, m.key, scene, name, false).then((f) => { if (on) setFilm(f); }, (e: unknown) => { if (on) setFilmWhy(said(e)); }); return () => { on = false; }; }, [project, m.key, godot, name, scene, stamp]);
  if (!is) return <p className="thinking soft">{why || <><span className="spin" />Opening the movements</>}</p>;
  const now = printOf(walk), state = inModel(is, has ? model ?? null : null, now), theirs = state === 'theirs' && !is.walk, canWalk = Boolean(loaded && stage?.body);
  const makeFilm = () => cairvio.moves.film(project, m.key, film?.scene ?? scene, name, true);
  const save = async () => { await flush(); if (waits()) throw Error(CHANGED); };
  const intoGame = () => void ask('put', async () => {
    if (!is.walk) put((w) => w);
    await save();
    // a slider can have moved while it was saved
    const last = latest.current, { moves: got, kept, open } = await cairvio.moves.put(project, m.key, bake(last, stage!.body!, stage!.boneNames), printOf(last));
    merge((x) => ({ ...x, print: got.print!, ...(got.stamp ? { stamp: got.stamp } : {}) }), false); await read();
    setAnswer([kept && `The walk that was in the model is still there, as “${labelOf(kept)}”.`, open && 'Somebody is still working in this model, so Cairvio didn’t save a version of it yet.'].filter(Boolean).join(' '));
    return godot && film?.scenes.length ? makeFilm() : null;
  }, (f) => { if (f) { setFilm(f); setSee('game'); } });
  const card = (which: string, wish: string) => void ask('move-card', () => cairvio.moves.card(project, m.key, which, wish), (n) => merge((x) => ({ ...x, asked: { ...x.asked, [which]: n } })));
  const names = [...new Set(['walk', ...USUAL.map(([k]) => k), ...clips, ...Object.keys(is.asked).filter((k) => k !== SKELETON)])];
  const asked = (which: string, children: React.ReactNode) => (is.asked[which] ? <Asked key={`${which} ${is.asked[which]}`} card={is.asked[which]} onBoard={onBoard}>{children}</Asked> : children);
  const bones = asked(SKELETON, <button className="button main" disabled={busy !== ''} onClick={() => card(SKELETON, '')}>Ask your agent for it</button>);
  return (
    <div className="t-work c-moves">
      <nav aria-label="Movements"><h2>Moves</h2>{names.map((n) => <button key={n} aria-pressed={n === name} onClick={() => { setName(n); setSee('live'); }}>{labelOf(n)}<small>{clips.includes(n) ? n === 'walk' ? IN_MODEL[state] : 'In the model' : is.asked[n] ? `Card ${is.asked[n]}` : n === 'walk' ? 'Not in the model' : 'Not made'}</small></button>)}
        <Another taken={names} onAdd={(n) => { setName(n); setSee('live'); }} here={name} /></nav>
      <div className="scroll c-mid">
        {[why, wrong, filmWhy, blind && 'This computer can’t show the preview, because it needs the graphics card. Films of the game still work.', model === null && `Cairvio finds no 3D model beside ${m.file}. It looks for a .glb file with the same name. If ${m.name} is made of sprites, their movements are made in the Studio.`, ...(is.odd ?? [])].filter((t) => typeof t === 'string' && t !== '').map((t) => <p key={t as string} className="notice" role="alert">{t}</p>)}
        {isWalk && loaded && !canWalk && <div className="notice"><p>{m.name} can’t walk here yet. This needs two legs, two arms, and a skeleton with the bones Cairvio knows. An animal can still get movements from your agent: choose one on the left.</p>{bones}</div>}
        {isWalk && canWalk && (theirs || state === 'touched') && <p className="notice">{theirs ? `${m.name} already has a walk that wasn’t made here. You see it below.` : 'Somebody changed the walk in the model after you put it in.'} Putting yours in the game keeps that one too, under another name.</p>}
        {isWalk && canWalk && <div className="c-takes" role="group" aria-label="Three takes">{Object.entries(TAKES).map(([k, t]) => <button key={k} aria-pressed={!theirs && k === walk.take} onClick={() => put(() => walkOf(k))}><strong>{t.name}</strong><span className="soft">{t.why}</span></button>)}</div>}
        <Show {...{ stage, onStage: setStage, onBlind: setBlind, opening: !blind && !wrong && model !== null, theirs, loaded, see, onSee: setSee, walk, put, isWalk, name, has, film, godot, who: m.name, canWalk, before: !isWalk ? '' : state === 'since' ? 'You changed the walk since it was put in the game, so this is the one from before.' : state === 'theirs' && is.walk ? 'Your walk isn’t in the game yet, so this is the one the model already had.' : state === 'touched' ? 'Somebody changed the walk in the model, so it can differ from your preview.' : '', busy }}
          onScene={setScene} onFilm={() => void ask('film', async () => { await save(); return makeFilm(); }, setFilm)} onSprite={(s) => void ask('sprite', () => cairvio.moves.sprite(project, `${m.name}, walking`, JSON.stringify(s)), onDrawing)} />
      </div>
      <aside className="t-side"><div className="t-in">
        {isWalk ? canWalk && <Steer {...{ walk, put, busy, answer, size: stage!.body!.size }} onAsk={(wish, done) => void ask('walk', async () => { if (!is.walk) put((w) => w); await save(); return cairvio.moves.change(project, m.key, wish); }, (r) => { put(() => r.walk); setAnswer(r.said); setSee('live'); done(); })} />
          : <Wanted key={name} label={labelOf(name)} has={has} busy={busy} asked={asked} name={name} onAsk={(wish) => card(name, wish)} />}
      </div>
      {isWalk && canWalk && <footer>{!model?.blend ? <><p className="soft">{m.key}.blend isn’t in the project, and Blender needs it to change the model.</p>{bones}</>
        : theirs ? <p className="soft">Choose one of the three takes, or move a slider, to make another walk.</p>
        : state === 'same' ? <><p className="soft">{m.name} walks like this in the game.</p>{godot && <button className="button" onClick={() => setSee('game')}>See it in the game</button>}</>
        : <button className="button main" disabled={busy !== ''} onClick={intoGame}>{busy === 'put' && <span className="spin" />}{busy === 'put' ? 'Blender is putting it in' : 'Put it in the game'}</button>}
        <button className="button" disabled={!undo} onClick={() => undo?.()}><Icon name="undo" size={14} />Undo</button></footer>}</aside>
    </div>
  );
}

function Another({ taken, onAdd, here }: { taken: string[]; onAdd: (name: string) => void; here: string }) {
  const [text, setText] = useState(''), key = text.trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^[_0-9]+|_+$/g, '').slice(0, 40);
  return <>{!taken.includes(here) && <button aria-pressed>{labelOf(here)}<small>Not made</small></button>}<form onSubmit={(e) => { e.preventDefault(); if (MOVE_NAME.test(key) && key !== SKELETON) { onAdd(key); setText(''); } }}><input aria-label="Another movement" placeholder="Another one" maxLength={40} value={text} onChange={(e) => setText(e.target.value)} /></form></>;
}

/** It is on the board. The person can throw a card away, or want it once more. */
function Asked({ card, onBoard, children }: { card: number; onBoard: () => void; children: React.ReactNode }) {
  const [again, setAgain] = useState(false);
  return again ? <>{children}</> : <div className="c-want"><p className="soft">This is card {card} in What’s next.</p><div className="btnrow"><button className="button small" onClick={onBoard}>Open What’s next</button><button className="button small" onClick={() => setAgain(true)}>Ask for it again</button></div></div>;
}

/** A movement that an agent makes in Blender. */
function Wanted({ label, name, has, busy, asked, onAsk }: { label: string; name: string; has: boolean; busy: string; asked: (which: string, children: React.ReactNode) => React.ReactNode; onAsk: (wish: string) => void }) {
  const [wish, setWish] = useState('');
  const form = <form className="c-want" onSubmit={(e) => { e.preventDefault(); onAsk(wish); }}><label>{has ? 'What should change?' : 'How should it feel?'}<textarea rows={3} maxLength={1000} placeholder="Curious, looks around, shifts from one foot to the other" value={wish} onChange={(e) => setWish(e.target.value)} /></label><button className="button main" disabled={busy !== '' || (has && !wish.trim())}>{has ? 'Ask for a new version' : 'Ask your agent to make it'}</button></form>;
  return <section className="c-want"><h2>{label}</h2><p className="soft">{has ? 'This movement is in the model. Your agent made it in Blender.' : 'Your agent makes this movement in Blender, from what you say here. Sliders and poses are only there for walking, for now.'}</p>{has ? form : asked(name, form)}</section>;
}

function Steer({ walk, put, busy, answer, size, onAsk }: { walk: Walk; put: (how: (w: Walk) => Walk, tag?: string) => void; busy: string; answer: string; size: number; onAsk: (wish: string, done: () => void) => void }) {
  const [wish, setWish] = useState('');
  return <>
    <section className="c-want"><h2>Say it in words</h2><form className="c-ask" onSubmit={(e) => { e.preventDefault(); if (wish.trim() && !busy) onAsk(wish, () => setWish('')); }}><input aria-label="What should change?" placeholder="As if the bag is heavy" maxLength={1000} value={wish} onChange={(e) => setWish(e.target.value)} /><button className="button" disabled={!wish.trim() || busy !== ''}>{busy === 'walk' && <span className="spin" />}Try</button></form>
      {answer && <p role="status">{answer}</p>}<div className="btnrow">{NUDGES.map(([label, how]) => <button key={label} className="button small" onClick={() => put(how)}>{label}</button>)}</div></section>
    <section className="c-want"><h2>Or by feel</h2>{FEELS.map((f) => { const v = f.get(walk), words = f.words(v, size); return <label key={f.name} className="c-feel"><span>{f.name}</span><span>{words}</span><input type="range" min={f.least} max={f.most} step={f.step} value={v} aria-valuetext={words} onChange={(e) => { const to = Number(e.target.value); put((w) => f.set(w, to), f.name); }} /></label>; })}</section>
  </>;
}

interface ShowProps {
  stage: Stage | null; onStage: (s: Stage | null) => void; onBlind: (v: boolean) => void; opening: boolean; /** The model has a walk of its own, and the person made none yet. */ theirs: boolean; loaded: string; see: See; onSee: (s: See) => void; walk: Walk; put: (how: (w: Walk) => Walk, tag?: string) => void; isWalk: boolean; name: string; has: boolean; film: InGame | null; godot: boolean;
  who: string; canWalk: boolean; before: string; busy: string; onScene: (s: string) => void; onFilm: () => void; onSprite: (s: Sprite) => void;
}
function Show({ stage, onStage, onBlind, opening, theirs, loaded, see, onSee, walk, put, isWalk, name, has, film, godot, who, canWalk, before, busy, onScene, onFilm, onSprite }: ShowProps) {
  const [playing, setPlaying] = useState(() => !calm()), [pace, setPace] = useState(1), [side, setSide] = useState(SIDES['3/4']), [pose, setPose] = useState<number | null>(null), [both, setBoth] = useState(true), [old, setOld] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), at = useRef(0), line = useRef<HTMLElement>(null), small = useRef<(HTMLCanvasElement | null)[]>([]), [spots, setSpots] = useState<ReturnType<Stage['spots']>>(null);
  useEffect(() => { let s: Stage | null = null; try { s = new Stage(canvas.current!); onStage(s); onBlind(false); } catch { onBlind(true); } return () => { onStage(null); s?.close(); }; }, [onStage, onBlind]);
  const shown = useMemo(() => (!isWalk || theirs ? name : old ? walkOf(walk.take) : walk), [isWalk, theirs, name, old, walk]), hand = isWalk && canWalk && pose !== null && !playing && !old && see === 'live';
  const long = typeof shown === 'string' ? stage?.clips.find((c) => c.name === shown)?.duration ?? 1 : shown.frames / 30;
  const picture = useCallback(() => { if (stage && loaded && see === 'live') { stage.show(shown, at.current, side); if (hand) setSpots(stage.spots()); } if (line.current) line.current.style.left = `${at.current * 100}%`; }, [stage, loaded, see, shown, side, hand]);
  useEffect(() => { setPose(null); setPlaying(!calm()); }, [name]);
  // a film or the sprites play, also when a pose was held
  useEffect(() => { if (see !== 'live') { setPose(null); setPlaying(!calm()); } }, [see]);
  useEffect(() => {
    picture();
    const seen = new ResizeObserver(picture); seen.observe(canvas.current!);
    if (!playing || see !== 'live') return () => seen.disconnect();
    let last = performance.now(), id = 0;
    const tick = (t: number) => { at.current = (at.current + (Math.min(.1, Math.max(0, t - last) / 1000) * pace) / long) % 1; last = t; picture(); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => { seen.disconnect(); cancelAnimationFrame(id); };
  }, [picture, playing, pace, long, see]);
  useEffect(() => { if (!stage || !loaded || !isWalk || !canWalk) return; const t = window.setTimeout(() => { stage.small(walk, POSES.map((_, i) => i / 8), small.current); picture(); }, 80); return () => window.clearTimeout(t); }, [stage, loaded, isWalk, canWalk, walk, picture]);
  const sprite = useMemo(() => { if (!stage || !loaded || see !== 'pixels' || !canWalk) return null; const s = stage.pixels(walk, 'Walk'); return s; }, [stage, loaded, see, canWalk, walk]);
  const stop = (i: number) => { onSee('live'); setPose(i); at.current = i / 8; setPlaying(false); };
  const grab = useRef<number | null>(null), mine = !isWalk || isTake(walk);
  const tag = theirs ? 'The walk in the model, not the game itself' : old ? 'The take as it was' : mine ? 'Preview, not the game itself' : 'Preview with your changes, not the game itself';
  return <>
    <div className="btnrow"><Switch label="What to see" all={isWalk && canWalk && !theirs ? SEE : SEE.slice(0, 2)} is={see} onPick={(v) => { onSee(v); setPose(null); }} />
      <button className="button small" onClick={() => { setPlaying(!playing); setPose(null); }}>{playing ? 'Pause' : 'Play'}</button><Switch label="How fast to play it" all={PACES} is={pace} onPick={setPace} />
      {see === 'live' && <Switch label="From where" all={Object.keys(SIDES).map((k) => [k, k])} is={Object.entries(SIDES).find(([, a]) => Math.abs(a - side) < .01)?.[0] ?? null} onPick={(k) => setSide(SIDES[k as keyof typeof SIDES])} />}
      {see === 'live' && isWalk && !theirs && !mine && <button className="button small" onPointerDown={() => setOld(true)} onPointerUp={() => setOld(false)} onPointerLeave={() => setOld(false)} onBlur={() => setOld(false)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setOld(true); } }} onKeyUp={() => setOld(false)}>Hold to see the take</button>}</div>
    <div className="c-live" hidden={see !== 'live'}>
      <canvas ref={canvas} role="img" tabIndex={0} aria-label={`${who} on a stage`} aria-keyshortcuts="ArrowLeft ArrowRight" data-at={Math.round(side * 100)} onKeyDown={(e) => { const by = e.key === 'ArrowLeft' ? -.4 : e.key === 'ArrowRight' ? .4 : 0; if (by) { e.preventDefault(); setSide((s) => s + by); } }} onPointerDown={(e) => { grab.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }} onPointerMove={(e) => { if (grab.current === null) return; const d = e.clientX - grab.current; grab.current = e.clientX; setSide((s) => s - d * .01); }} />
      <span className="c-tag">{!loaded ? (opening ? 'Opening the model' : 'No preview') : !isWalk && !has ? `${labelOf(name)} isn’t made yet` : tag}</span>
      {hand && spots && (Object.keys(PULLS) as Pull[]).map((k) => <Grip key={k} name={PULLS[k]} at={spots[k]} on={Boolean(walk.pulled[pose!]?.[k])} onPull={(x, y, t) => { const d = stage!.drag(k, x, y); put((w) => pull(w, pose!, k, d, both), t); }} />)}
    </div>
    {see === 'game' && <Filmed {...{ film, godot, has, who, name, playing, pace, before, busy, onScene, onFilm }} />}
    {see === 'pixels' && sprite && <><Pixels sprite={sprite} playing={playing} pace={pace} /><div className="btnrow"><span className="soft">Eight small pictures of this walk, from the side.</span><button className="button" disabled={busy !== ''} onClick={() => onSprite(sprite)}>Go on in the sprite editor</button></div></>}
    {isWalk && canWalk && !theirs && <section className="c-poses"><div className="btnrow"><h2>Eight poses make this walk</h2><span className="soft">{pose === null ? 'Click one to stop there and change it by hand.' : 'Drag a white dot: a hand, a foot, the hips or the head.'}</span>
      {pose !== null && <button className="button small" aria-pressed={both} onClick={() => setBoth(!both)}>Both sides the same</button>}{pose !== null && walk.pulled[pose] && <button className="button small" onClick={() => put((w) => putBack(w, pose, both))}>Put this pose back</button>}</div>
      <div className="c-eight">{POSES.map((p, i) => <button key={i} aria-pressed={i === pose} onClick={() => stop(i)}><canvas ref={(c) => { small.current[i] = c; }} /><span className={walk.pulled[i] ? 'amber' : ''}>{p}{walk.pulled[i] ? ', by hand' : ''}</span></button>)}</div>
      {see === 'live' && <div className="c-line"><i ref={line} /></div>}</section>}
  </>;
}

function Grip({ name, at, on, onPull }: { name: string; at: [number, number]; on: boolean; onPull: (x: number, y: number, tag: string) => void }) {
  const from = useRef<{ x: number; y: number; tag: string } | null>(null), drop = () => { from.current = null; };
  const keys = (e: KeyboardEvent) => { const d = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]; if (d) { e.preventDefault(); onPull(d[0]!, d[1]!, `${name} keys`); } };
  return <button className={`c-grip ${on ? 'on' : ''}`} title={name} aria-label={`${name}: drag it, or use the arrow keys`} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown" style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }} onKeyDown={keys} onPointerUp={drop} onPointerCancel={drop}
    onPointerDown={(e: PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY, tag: `${name} ${Date.now()}` }; }}
    onPointerMove={(e) => { const f = from.current; if (!f) return; onPull(e.clientX - f.x, e.clientY - f.y, f.tag); f.x = e.clientX; f.y = e.clientY; }} />;
}
