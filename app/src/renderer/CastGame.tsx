import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { isOlder, type InGame, type Shot } from '../shared/cast';
import { Make } from './CastSheet';
import type { CastProps } from './CastDrawing';

const { cairvio } = window;
/** One of them in a scene of the game. Every picture here is made by the engine itself; without one there is no picture. */
export function CastGame({ m, cast, project, busy, ask, onCard, onBoard, to }: CastProps) {
  const [is, setIs] = useState<InGame | null>(null);
  const [scene, setScene] = useState('');
  const [why, setWhy] = useState('');
  useEffect(() => {
    let on = true;
    if (m.file && cast.godot) cairvio.cast.seen(project, m.key, scene).then((g) => { if (on) setIs(g); }, () => { if (on) setWhy('Cairvio couldn’t read the scenes of this game.'); });
    return () => { on = false; };
  }, [project, m.key, m.file, cast.godot, scene]);
  if (!m.file || !cast.godot) return (
    <div className="t-room bare"><section className="tale-empty"><h2>{m.file ? 'Look in the game itself' : `${m.name} isn’t in the game yet`}</h2>
      <p className="soft">{m.file ? 'Cairvio can only have Godot make these pictures, and this game uses something else.' : 'The sheet is a drawing. What you see here is made by the game engine, so there is nothing to show before the model or the sprites are there.'}</p>
      {!m.file && <div className="btnrow"><Make {...{ m, busy, onCard, onBoard, to }} /></div>}</section></div>
  );
  const make = () => void ask('show', () => cairvio.cast.show(project, m.key, is?.scene ?? scene), setIs);
  return (
    <div className="scroll"><div className="c-game">
      <div className="btnrow">{is && is.scenes.length > 0 && <label className="c-pick">Scene<select value={is.scene} onChange={(e) => setScene(e.target.value)}>{is.scenes.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>}
        <button className={`button ${is?.shot && !is.shot.old ? '' : 'main'}`} disabled={busy !== '' || !is?.scenes.length} onClick={make}>{busy === 'show' && <span className="spin" />}{busy === 'show' ? 'Godot is making it' : is?.shot ? 'Make it again' : 'Show it in this scene'}</button></div>
      {why && <p className="notice" role="alert">{why}</p>}
      {isOlder(m) && <p className="amber">The model is older than the sheet, so this is not how {m.name} looks on the sheet.</p>}
      {!m.from && <p className="soft">{m.file} doesn’t say which look it was made from, so it can differ from the sheet.</p>}
      {is && !is.scenes.length && <p className="soft">This game has no scene yet to stand in.</p>}
      {is?.shot && <>
        <Turn shot={is.shot} name={m.name} />
        <p className="soft"><span className="c-tag game">In the game</span> Made by {is.shot.by} in {is.scene}, {new Date(is.shot.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. {is.shot.note}</p>
        {is.shot.errors && <details className="amber"><summary>Godot found something wrong while it made this, so the picture can miss a part.</summary><ul>{is.shot.errors.map((t) => <li key={t}>{t}</li>)}</ul></details>}
        {is.shot.old && <p className="amber">The game changed after this picture. Make it again to see how it is now.</p>}
      </>}
    </div></div>
  );
}

/** A picture with all sides in it. Dragging turns to another side, and so do the arrow keys. */
function Turn({ shot, name }: { shot: Shot; name: string }) {
  const [at, setAt] = useState(0), grip = useRef<{ x: number; at: number } | null>(null), n = shot.frames, wrap = (i: number) => ((Math.round(i) % n) + n) % n;
  const rows = Math.ceil(n / shot.columns), x = at % shot.columns, y = Math.floor(at / shot.columns), side = `${name} in the game, turned ${Math.round(at * 360 / n)} degrees`;
  const face = { aspectRatio: `${shot.width} / ${shot.height}`, backgroundImage: `url("${shot.src}")`, backgroundSize: `${shot.columns * 100}% ${rows * 100}%`, backgroundPosition: `${shot.columns > 1 ? x / (shot.columns - 1) * 100 : 0}% ${rows > 1 ? y / (rows - 1) * 100 : 0}%` };
  if (n < 2) return <div className="c-shot" role="img" aria-label={`${name} in the game`} style={face} />;
  const keys = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); setAt(wrap(at + by)); } };
  return (
    <div className="c-shot turns" role="slider" tabIndex={0} aria-label="Turn around" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={at} aria-valuetext={side} style={face} onKeyDown={keys}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); grip.current = { x: e.clientX, at }; }} onPointerUp={() => { grip.current = null; }} onPointerCancel={() => { grip.current = null; }}
      onPointerMove={(e: PointerEvent<HTMLDivElement>) => { const g = grip.current; if (g) setAt(wrap(g.at + (e.clientX - g.x) / e.currentTarget.clientWidth * n)); }}><span>Drag to turn</span></div>
  );
}
