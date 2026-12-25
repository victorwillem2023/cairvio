import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MANY } from '../shared/soundparts';
import type { Offer } from '../shared/sounds';
import { fixed, MOVED, waysOf, type Placed } from '../shared/tale';
import type { Project } from '../shared/types';
import { hush } from './hear';
import { Icon } from './Icon';
import { AllParts, Moments, partOf, START, type Look } from './SoundParts';
import { Before, Three, useSounds, type Sounds as All } from './SoundPick';
import { SceneStage, SoundStage } from './SoundStage';
import { isSilent, StoryStrip, type Part } from './SoundStrip';
import { spoke } from './Tale';
import { useKept } from './useKept';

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
  const [open, setOpen] = useState<{ scene: string; part: Part; /** The scenes beside it. */ row: string[] } | { sound: string } | null>(null);
  const [look, setLook] = useState<Look>(START), page = useRef<HTMLDivElement>(null), was = useRef([0, 0]);
  const [adding, setAdding] = useState(false), [picked, setPicked] = useState(0);
  // what the story says now can be a moment before its file does
  const scene = open && 'scene' in open ? scenes.find((x) => x.key === open.scene) : undefined, sound = open && 'sound' in open ? s.by(open.sound) : undefined;
  // one that only a scene on no shown way names still has to be found
  const inStory = new Set((scenes.length > MANY ? scenes : ways.flat()).flatMap((x) => [x.sound, x.under])), moments = s.shelf?.sounds.filter((x) => !inStory.has(x.name) || x.used.some((u) => u.how === 'code')) ?? [];
  const silent = scenes.filter(isSilent).length, missing = s.shelf?.sounds.filter((x) => !x.file).length ?? 0;
  // a small game is seen whole; a larger one a part at a time
  const many = scenes.length > MANY || moments.length > MANY;
  const show = (to: NonNullable<typeof open>) => { hush(); was.current = [page.current?.scrollTop ?? 0, page.current?.querySelector('.s-reel')?.scrollLeft ?? 0]; setOpen(to); };
  // back from a moment, the page is where the person left it
  useLayoutEffect(() => { if (open || !page.current) return; page.current.scrollTop = was.current[0]!; const reel = page.current.querySelector('.s-reel'); if (reel) reel.scrollLeft = was.current[1]!; }, [open]);
  const close = () => { setOpen(null); s.look(); };
  const whole = scenes.length > 0 && scenes.length <= MANY && <StoryStrip {...{ s, scenes, ways, picked }} onPicked={setPicked} onOpen={(key, part) => show({ scene: key, part, row: scenes.map((x) => x.key) })} />;
  return (
    <main className="main soundpage">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Sounds</h1>{s.shelf && <span className="soft s-count">{!many && [silent > 0 && `${silent} still silent`, missing > 0 && `${missing} not made yet`].filter(Boolean).join(', ')}</span>}{story?.undo && <button className="button quiet" title="Of what you changed in the scenes" onClick={() => story.undo?.()}><Icon name="undo" size={14} />Undo</button>}{s.shelf && <button className="button s-new" aria-pressed={adding} onClick={() => { was.current = [0, 0]; setOpen(null); setAdding(!adding); page.current?.scrollTo(0, 0); }}><Icon name="plus" size={14} />New sound</button>}</header>
      {[s.why, story?.why, s.shelf?.why && `The scenes of the story are left out here. ${s.shelf.why}`].map((t, i) => t && <p key={i} className="notice" role="alert">{t}</p>)}
      {!s.shelf ? !s.why && <p className="thinking soft"><span className="spin" />Looking for the sounds</p>
        : scene && open && 'scene' in open ? <SceneStage {...{ s, scene, scenes }} project={project.path} part={open.part} onPart={(part) => setOpen({ ...open, part })} put={(how) => story!.put(scene.key, how)} draw={() => story!.draw(scene.key)} by={(n) => { const row = open.row.filter((k) => scenes.some((x) => x.key === k)); const to = scenes.find((x) => x.key === row[(row.indexOf(scene.key) + n + row.length) % row.length])!; setOpen({ ...open, scene: to.key, part: many ? partOf(s, look, to, open.part) : open.part }); }} onClose={close} />
        : sound ? <SoundStage s={s} project={project.path} x={sound} onClose={close} />
        : <div className="scroll" ref={page}><div className="s-all">
          <Before s={s} />
          {adding && <Add s={s} project={project.path} onDone={() => setAdding(false)} />}
          {!s.shelf.sounds.length && !scenes.length && !adding && <section className="s-empty"><h2>Nothing sounds yet</h2><p className="soft">Say when you want to hear something, and pick one of three. The game plays it by its name, so you can always pick another one later.</p><button className="button main" onClick={() => setAdding(true)}>Make the first sound</button></section>}
          {many ? <AllParts {...{ s, scenes, moments, look }} story={whole || null} onLook={setLook} onScene={(key, part, row) => show({ scene: key, part, row })} onSound={(name) => show({ sound: name })} /> : <>
            {whole}
            {moments.length > 0 && <section><h2>While you play</h2><Moments s={s} all={moments} onOpen={(name) => show({ sound: name })} /></section>}</>}
          {scenes.length > 0 && <p className="dim">The pictures are sketches of the story, not the game itself.</p>}
        </div></div>}
    </main>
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
