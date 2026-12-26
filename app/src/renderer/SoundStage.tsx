import { useEffect, useRef, useState } from 'react';
import { listed, mayReplace, placesOf, readable, type Offer, type Sound } from '../shared/sounds';
import { fixed, type Placed } from '../shared/tale';
import { Face } from './Face';
import { hear, hush, useNow } from './hear';
import { Icon } from './Icon';
import { Ear } from './SoundEar';
import { Players } from './SoundBand';
import { Before, Choice, Three, useKeys, type Sounds } from './SoundPick';
import type { Part } from './SoundStrip';
import { said } from './Studio';
import { Wave } from './Wave';

/** How loud a sound is. It is kept a moment after the person lets go, and also when they leave at once. */
function Loud({ s, x }: { s: Sounds; x: Sound }) {
  /** Where the person holds the slider, until that is saved. */
  const [loud, setLoud] = useState<number | null>(null);
  const save = useRef<() => void>(() => undefined);
  save.current = () => { if (loud !== null) void s.loud(x.name, loud).then(() => setLoud((now) => (now === loud ? null : now))); };
  useEffect(() => { if (loud === null) return; const t = setTimeout(() => save.current(), 500); return () => clearTimeout(t); }, [loud]);
  useEffect(() => () => save.current(), []);
  return <label className="s-loud">How loud<input type="range" min={.1} max={1} step={.05} value={loud ?? x.song?.loud ?? 1} onChange={(e) => setLoud(Number(e.target.value))} /></label>;
}

/** One moment, as large as it can be: its picture, its sound over it, and other sounds to choose from below. `by`: goes to the one beside it. */
function Stage({ s, title, says, none, face, name, loop, by, onClose, children }: { s: Sounds; title: string; says: string; /** What it says without a sound. */ none?: string | undefined; face?: Placed; name: string; loop: boolean; by?: ((n: number) => void) | undefined; onClose: () => void; children: React.ReactNode }) {
  const x = name ? s.by(name) : undefined, id = `stage ${name}`, on = useNow() === id;
  useEffect(() => hush, [id, face?.key]);
  const play = () => { if (on) hush(); else if (x?.file) hear(id, s.get(name), loop).catch((e: unknown) => s.setWhy(said(e))); };
  useKeys((code) => { if (code === 'Space') play(); else if (code === 'Escape') onClose(); else if (by && (code === 'ArrowLeft' || code === 'ArrowRight')) by(code === 'ArrowLeft' ? -1 : 1); else return false; return true; });
  return (
    <div className="s-stage"><section className={`s-big ${face ? '' : 'bare'}`}>{face && <div className="s-face" key={face.key}><Face s={face} /></div>}
      <button className="button s-back" onClick={onClose}><Icon name="back" size={14} />All sounds</button>
      {by && <><button className="s-turn" aria-label="The scene before" onClick={() => by(-1)}><Icon name="back" /></button><button className="s-turn after" aria-label="The next scene" onClick={() => by(1)}><Icon name="next" /></button></>}
      <div className="s-over"><h2>{title}</h2><p>{says}</p></div>
      {x?.file ? <><Wave id={id} mark={`${name} ${x.mark!}`} get={s.get(name)} /><span className="s-play">{x.song && <Loud key={name} s={s} x={x} />}<button className="button main" onClick={play}><Icon name={on ? 'stop' : 'run'} size={14} />{on ? 'Stop' : 'Listen'}</button></span></> : <p className="s-hole">{name ? 'There is no sound file for this yet' : none ?? 'Still silent'}</p>}
    </section><section className="s-choose">{children}</section></div>
  );
}

export function SceneStage({ s, project, scene, scenes, part, onPart, put, draw, by, onClose }: { s: Sounds; project: string; scene: Placed; scenes: Placed[]; part: Part; onPart: (p: Part) => void; put: (how: Partial<Placed>) => void; draw: () => Promise<void>; by: (n: number) => void; onClose: () => void }) {
  const [drawing, setDrawing] = useState('');
  const drawIt = () => { setDrawing(scene.key); s.setWhy(''); draw().catch((e: unknown) => s.setWhy(said(e))).finally(() => setDrawing('')); };
  const name = scene[part] === 'none' ? '' : scene[part];
  return (
    <Stage {...{ s, name, by, onClose }} title={scene.title} says={scene.hear || scene.text} face={scene} loop={part === 'under'} none={part === 'sound' ? undefined : scene.under ? 'Silence' : 'The same as before this scene'}>
      <div className="s-bar"><div className="switch" role="group" aria-label="Which sound">{([['sound', 'At the start'], ['under', 'Goes on below']] as const).map(([p, t]) => <button key={p} aria-pressed={part === p} onClick={() => { hush(); onPart(p); }}>{t}</button>)}</div>
        {!scene.pic && <button className="button small quiet" disabled={drawing !== ''} title="An agent draws a simple picture of this scene. It uses some of your plan." onClick={drawIt}>{drawing === scene.key && <span className="spin" />}{drawing === scene.key ? 'Drawing it' : 'Draw this scene'}</button>}</div>
      {scene.own ? <p className="soft">This scene was written by hand, with more in it than fits here. Change its sound in story/story.ink, or ask your agent.</p> : <Choice key={`${scene.key} ${part}`} {...{ s, project, scene, scenes, put }} f={part} />}
      <Before s={s} />
    </Stage>
  );
}

export function SoundStage({ s, project, x, onClose }: { s: Sounds; project: string; x: Sound; onClose: () => void }) {
  const where = placesOf(x.used), loop = x.song?.loop ?? x.used.some((u) => u.how === 'under' || u.on);
  /** Once one is picked, the three have done their work. */
  const [round, setRound] = useState(0), done = (ok: boolean) => { if (ok) { hush(); setRound((n) => n + 1); } };
  return (
    <Stage {...{ s, loop, onClose }} name={x.name} title={readable(x.name)} says={`${where.length ? `Heard in ${listed(where)}` : 'Not used yet'}${loop ? '. It repeats.' : ''}`}>
      {x.file && x.song && <Players key={`who ${x.name}`} s={s} name={x.name} song={x.song} />}
      {mayReplace(x) ? <Three key={round} project={project} of={`sound ${x.name}`} words="" loop={loop} onWhy={s.setWhy} uses={[{ say: where.length > 1 ? 'Change it everywhere' : 'Use this one', use: (o: Offer) => void s.keep(x.name, o.song).then(done) }, ...(x.file ? [{ say: 'Keep both', use: (o: Offer) => void s.keep(fixed(x.name, s.shelf!.sounds.map((y) => y.name), 'sound'), o.song).then(done) }] : [])]} />
        : !x.file ? <p><button className="button main" onClick={() => void s.keep(x.name, x.song!, true)}>Make it from its notes</button></p>
        : <p className="soft">This is your own file. It wasn’t made here, so Cairvio leaves it alone. Look yourself whether you may sell a game with it.</p>}
      {x.file && <Ear key={`ear ${x.name} ${x.mark!}`} project={project} name={x.name} mark={x.mark!} />}
      <Before s={s} />
    </Stage>
  );
}
