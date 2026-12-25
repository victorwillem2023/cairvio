import { useEffect, useRef } from 'react';
import type { InGame, Shot } from '../shared/cast';
import type { Sprite } from '../shared/sprite';

/** Counts on in rounds from 0 to 1, for as long as it plays. */
function useRound(on: (at: number) => void, playing: boolean, seconds: number) {
  const at = useRef(0), now = useRef(on);
  now.current = on;
  useEffect(() => {
    now.current(at.current);
    if (!playing) return undefined;
    let last = performance.now(), id = 0;
    const tick = (t: number) => { at.current = (at.current + Math.max(0, t - last) / 1000 / seconds) % 1; last = t; now.current(at.current); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, seconds]);
}

/** A movement in a scene of the game. Only what the engine filmed is shown here. */
export function Filmed({ film, godot, has, who, name, playing, pace, changed, busy, onScene, onFilm }: { film: InGame | null; godot: boolean; has: boolean; who: string; name: string; playing: boolean; pace: number; changed: boolean; busy: string; onScene: (s: string) => void; onFilm: () => void }) {
  const shot = film?.shot;
  if (!godot || !has) return <div className="c-none"><p className="soft">{godot ? `This movement isn’t in the model yet, so there is nothing of the game to show.${name === 'walk' ? ' Press “Put it in the game” first.' : ''}` : 'Cairvio can only have Godot film this, and this game uses something else.'}</p></div>;
  return <>
    <div className="btnrow">{film && film.scenes.length > 0 && <label className="c-pick">Scene<select value={film.scene} onChange={(e) => onScene(e.target.value)}>{film.scenes.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>}
      <button className="button" disabled={busy !== '' || !film?.scenes.length} onClick={onFilm}>{busy === 'film' && <span className="spin" />}{busy === 'film' ? 'Godot is filming it' : shot ? 'Film it again' : 'Film it in this scene'}</button></div>
    {film && !film.scenes.length && <p className="soft">This game has no scene yet to walk in.</p>}
    {shot?.seconds ? <><Reel shot={shot} who={who} playing={playing} seconds={shot.seconds / pace} />
      <p className="soft"><span className="c-tag game">In the game</span> Filmed by {shot.by} in {film!.scene}. {shot.note}</p>
      {changed && <p className="amber">You changed the walk since it was put in the game, so this is the one from before.</p>}{shot.old && <p className="amber">The game changed after this film. Film it again to see how it is now.</p>}</> : null}
  </>;
}
function Reel({ shot, who, playing, seconds }: { shot: Shot; who: string; playing: boolean; seconds: number }) {
  const box = useRef<HTMLDivElement>(null), rows = Math.ceil(shot.frames / shot.columns);
  useRound((at) => { const i = Math.floor(at * shot.frames) % shot.frames, x = i % shot.columns, y = Math.floor(i / shot.columns); if (box.current) box.current.style.backgroundPosition = `${shot.columns > 1 ? (x / (shot.columns - 1)) * 100 : 0}% ${rows > 1 ? (y / (rows - 1)) * 100 : 0}%`; }, playing, seconds);
  return <div ref={box} className="c-shot" role="img" aria-label={`${who} moving in the game`} style={{ aspectRatio: `${shot.width} / ${shot.height}`, backgroundImage: `url("${shot.src}")`, backgroundSize: `${shot.columns * 100}% ${rows * 100}%` }} />;
}

export function Pixels({ sprite, playing, pace }: { sprite: Sprite; playing: boolean; pace: number }) {
  const canvas = useRef<HTMLCanvasElement>(null), [wide, high] = sprite.size, move = sprite.moves[0]!, n = move.pictures.length;
  useRound((at) => {
    const x = canvas.current?.getContext('2d'); if (!x) return;
    x.clearRect(0, 0, wide, high);
    move.pictures[Math.floor(at * n) % n]!.rows.forEach((r, y) => [...r].forEach((c, i) => { const of = sprite.colours[c]; if (of) { x.fillStyle = of.colour; x.fillRect(i, y, 1, 1); } }));
  }, playing, n / move.speed / pace);
  return <div className="c-pixels"><canvas ref={canvas} width={wide} height={high} role="img" aria-label="The walk as small pixel pictures" /></div>;
}
