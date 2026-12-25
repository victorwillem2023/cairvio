import { useEffect, useMemo, useState } from 'react';
import { listed, placesOf, readable, type Offer, type Sound } from '../shared/sounds';
import { fixed, MOVED, waysOf, type Placed } from '../shared/tale';
import type { Project } from '../shared/types';
import { hush } from './hear';
import { Icon } from './Icon';
import { Before, Three, useSounds, type Sounds as All } from './SoundPick';
import { SceneStage, SoundStage } from './SoundStage';
import { isSilent, SoundStrip, type Part } from './SoundStrip';
import { spoke } from './Tale';
import { useKept } from './useKept';
import { Wave } from './Wave';

const { cairvio } = window;
type Story = { scenes: Placed[]; why: string; put: (key: string, how: Partial<Placed>) => void; draw: (key: string) => Promise<void>; undo: (() => void) | null };
type Page = { project: Project; onBack: () => void };

/** All sounds of a game. `story`: the plugin with the scenes is on. */
export function Sounds({ story, ...page }: Page & { story: boolean }) { return story ? <WithStory {...page} /> : <Alone {...page} />; }
function WithStory(page: Page) {
  // it commits the sounds too, when the person leaves
  const { path } = page.project, { is, why, change, flush, merge, undo } = useKept(path, 'story', cairvio.tale, MOVED, spoke, true);
  // the agent reads the scene from the project, so what was just picked goes there first
  const draw = async (key: string) => { await flush(); const pic = await cairvio.tale.draw(path, key); merge((t) => ({ ...t, scenes: t.scenes.map((x) => (x.key === key ? { ...x, pic } : x)) }), false); };
  return <Place {...page} story={{ scenes: is?.scenes ?? [], why, draw, undo, put: (key, how) => change((t) => ({ ...t, scenes: t.scenes.map((x) => (x.key === key ? { ...x, ...how } : x)) })) }} />;
}
function Alone(page: Page) {
  const { path } = page.project;
  // a moment later, so what the page still has to save goes first
  useEffect(() => () => { setTimeout(() => void cairvio.sounds.leave(path).catch(() => undefined)); }, [path]);
  return <Place {...page} />;
}

function Place({ project, onBack, story }: Page & { story?: Story }) {
  const s = useSounds(project.path), told = story?.scenes, scenes = told ?? [], ways = useMemo(() => waysOf(told ?? [], 12), [told]);
  const [open, setOpen] = useState<{ scene: string; part: Part } | { sound: string } | null>(null);
  const [adding, setAdding] = useState(false), [picked, setPicked] = useState(0);
  // what the story says now can be a moment before its file does
  const scene = open && 'scene' in open ? scenes.find((x) => x.key === open.scene) : undefined, sound = open && 'sound' in open ? s.by(open.sound) : undefined;
  // one that only a scene on no shown way names still has to be found
  const inStory = new Set(ways.flat().flatMap((x) => [x.sound, x.under])), moments = s.shelf?.sounds.filter((x) => !inStory.has(x.name) || x.used.some((u) => u.how === 'code')) ?? [];
  const silent = scenes.filter(isSilent).length, missing = s.shelf?.sounds.filter((x) => !x.file).length ?? 0;
  const close = () => { setOpen(null); s.look(); };
  return (
    <main className="main soundpage">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Sounds</h1>{s.shelf && <span className="soft s-count">{[silent > 0 && `${silent} still silent`, missing > 0 && `${missing} not made yet`].filter(Boolean).join(', ')}</span>}{story?.undo && <button className="button quiet" title="Of what you changed in the scenes" onClick={() => story.undo?.()}><Icon name="undo" size={14} />Undo</button>}{s.shelf && <button className="button s-new" aria-pressed={adding} onClick={() => { setOpen(null); setAdding(!adding); }}><Icon name="plus" size={14} />New sound</button>}</header>
      {[s.why, story?.why, s.shelf?.why && `The scenes of the story are left out here. ${s.shelf.why}`].map((t, i) => t && <p key={i} className="notice" role="alert">{t}</p>)}
      {!s.shelf ? !s.why && <p className="thinking soft"><span className="spin" />Looking for the sounds</p>
        : scene && open && 'scene' in open ? <SceneStage {...{ s, scene, scenes }} project={project.path} part={open.part} onPart={(part) => setOpen({ ...open, part })} put={(how) => story!.put(scene.key, how)} draw={() => story!.draw(scene.key)} by={(n) => setOpen({ ...open, scene: scenes[(scenes.indexOf(scene) + n + scenes.length) % scenes.length]!.key })} onClose={close} />
        : sound ? <SoundStage s={s} project={project.path} x={sound} onClose={close} />
        : <div className="scroll"><div className="s-all">
          <Before s={s} />
          {adding && <Add s={s} project={project.path} onDone={() => setAdding(false)} />}
          {!s.shelf.sounds.length && !scenes.length && !adding && <section className="s-empty"><h2>Nothing sounds yet</h2><p className="soft">Say when you want to hear something, and pick one of three. The game plays it by its name, so you can always pick another one later.</p><button className="button main" onClick={() => setAdding(true)}>Make the first sound</button></section>}
          {scenes.length > 0 && <SoundStrip {...{ s, scenes, ways, picked }} onPicked={setPicked} onOpen={(key, part) => setOpen({ scene: key, part })} />}
          {moments.length > 0 && <section><h2>While you play</h2><div className="s-moments">{moments.map((x) => <Moment key={x.name} s={s} x={x} onOpen={() => { hush(); setOpen({ sound: x.name }); }} />)}</div></section>}
          {scenes.length > 0 && <p className="dim">The pictures are sketches of the story, not the game itself.</p>}
        </div></div>}
    </main>
  );
}

function Moment({ s, x, onOpen }: { s: All; x: Sound; onOpen: () => void }) {
  const where = placesOf(x.used);
  return (
    <button className={`s-moment ${x.file ? '' : 'none'}`} onClick={onOpen}>{x.file ? <Wave id={x.name} mark={`${x.name} ${x.mark!}`} get={s.get(x.name)} /> : <span className="s-gap">Not made yet</span>}
      <strong>{readable(x.name)}</strong><span className="soft">{where.length ? listed(where, 2) : 'Not used yet'}</span></button>
  );
}

/** A new sound gets its name from the moment it belongs to, once. */
function Add({ s, project, onDone }: { s: All; project: string; onDone: () => void }) {
  const [when, setWhen] = useState('');
  const [loop, setLoop] = useState(false);
  const name = fixed(when.replace(/^\s*(?:you|when you|the player)\s+/i, ''), s.shelf!.sounds.map((x) => x.name), 'sound');
  return (
    <section className="s-add"><h2>New sound</h2>
      <label>When do you hear it?<input autoFocus maxLength={60} value={when} placeholder="You hit a rock" onChange={(e) => setWhen(e.target.value)} /></label>
      {when.trim() && <p className="soft">Your agent and the game call it <code>{name}</code>. That never changes, also when you pick another sound.</p>}
      <label className="s-tick"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />It goes on, such as wind or music</label>
      <Three project={project} of="new" words="" loop={loop} onWhy={s.setWhy} onClose={onDone} uses={when.trim() ? [{ say: 'Use this one', use: (o: Offer) => void s.keep(name, o.song).then((ok) => { if (ok) onDone(); }) }] : []} /></section>
  );
}
