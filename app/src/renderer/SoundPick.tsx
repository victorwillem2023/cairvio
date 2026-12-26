import { useEffect, useRef, useState } from 'react';
import { listed, mayReplace, placesOf, readable, type Offer, type Shelf, type Song, type Sound, type Used } from '../shared/sounds';
import { MANY, placeKey } from '../shared/soundparts';
import { fixed, type Placed } from '../shared/tale';
import { Fetch } from './SoundBand';
import { goOn, hear, hush, useNow } from './hear';
import { Icon } from './Icon';
import { said } from './Studio';
import { Wave } from './Wave';
import './sounds.css';

const { cairvio } = window;

export function Hear({ id, title, get, loop, onWhy }: { id: string; title: string; get: () => Promise<Uint8Array>; loop?: boolean | undefined; onWhy: (why: string) => void }) {
  const on = useNow() === id;
  return <button type="button" className="tool s-hear" aria-label={on ? `Stop “${title}”` : `Listen to “${title}”`} onClick={() => { if (on) hush(); else hear(id, get, loop).catch((e: unknown) => onWhy(said(e))); }}><Icon name={on ? 'stop' : 'run'} size={14} /></button>;
}

/** The sounds of the project, and what the person does with them. */
export function useSounds(project: string) {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [why, setWhy] = useState('');
  /** The sound that stood under a name before, to put back. */
  const [was, setWas] = useState<{ name: string; song: Song } | null>(null);
  const here = useRef(true);
  const look = () => void cairvio.sounds.get(project).then((s) => { if (here.current) setShelf(s); }, (e: unknown) => { if (here.current) setWhy(said(e)); });
  useEffect(() => { here.current = true; look(); window.addEventListener('focus', look); return () => { here.current = false; window.removeEventListener('focus', look); hush(); }; }, [project]);
  const by = (name: string) => shelf?.sounds.find((s) => s.name === name);
  /** Gives whether it worked. `plain`: there is no old one to offer. */
  const keep = async (name: string, song: Song, plain = false): Promise<boolean> => {
    const before = by(name)?.song;
    setWhy('');
    try { const s = await cairvio.sounds.keep(project, name, song); if (here.current) { setShelf(s); setWas(before && !plain ? { name, song: before } : null); } return true; } catch (e) { if (here.current) setWhy(said(e)); return false; }
  };
  const loud = async (name: string, to: number) => { setWhy(''); try { const s = await cairvio.sounds.loud(project, name, to); if (here.current) setShelf(s); } catch (e) { if (here.current) setWhy(said(e)); } };
  return { shelf, why, setWhy, by, keep, loud, look, was, back: () => { if (was) void keep(was.name, was.song, true); }, get: (name: string) => () => cairvio.sounds.hear(project, name) };
}
export type Sounds = ReturnType<typeof useSounds>;

export function Before({ s }: { s: Sounds }) {
  return s.was && <p className="s-was" role="status">“{readable(s.was.name)}” sounds different now.<button type="button" className="button small" onClick={s.back}><Icon name="undo" size={14} />Put the old one back</button></p>;
}

/** Keys for the whole page, as long as the person isn't typing or on a button. By their place, because 1 is another sign on a Belgian keyboard. */
export function useKeys(take: (code: string) => boolean) {
  const now = useRef(take); now.current = take;
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input, textarea, select, [contenteditable], dialog') || (e.code === 'Space' && (e.target as Element).closest?.('button'))) return; if (now.current(e.code)) e.preventDefault(); };
    window.addEventListener('keydown', down); return () => window.removeEventListener('keydown', down);
  }, []);
}
let batches = 0;
/** Three cost a minute or two and some of the plan, so they wait here when the person looks at another moment first. */
const waiting = new Map<string, { what: string; three: Offer[]; batch: string }>();
const wait = (id: string, it: { what: string; three: Offer[]; batch: string }) => { waiting.delete(id); waiting.set(id, it); if (waiting.size > 8) waiting.delete(waiting.keys().next().value!); };
/** Three sounds made from words. `uses`: what the person can do with the one they pick; the first is what fits best. */
export function Three({ project, of, words, loop, uses, onClose, onWhy }: { project: string; /** What they are for. */ of: string; words: string; loop: boolean; uses: { say: string; use: (o: Offer) => void }[]; onClose?: (() => void) | undefined; onWhy: (why: string) => void }) {
  const id = `${project} ${of}`, had = waiting.get(id);
  const [what, setWhat] = useState(had?.what ?? words);
  const [made, setThree] = useState<Offer[] | null>(had?.three ?? null);
  // three that sound once are no answer anymore when it should go on
  const three = made && (made[0]?.song.loop === true) === loop ? made : null;
  const [on, setOn] = useState(-1);
  const [batch, setBatch] = useState(had?.batch ?? '');
  const [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; hush(); }; }, []);
  const make = async () => {
    setBusy(true); onWhy('');
    try { const all = await cairvio.sounds.three(project, what, loop), batch = `three ${++batches}`; wait(id, { what, three: all, batch }); if (here.current) { hush(); setThree(all); setBatch(batch); setOn(-1); } } catch (e) { if (here.current) onWhy(/reading|There were no/.test(said(e)) ? 'That didn’t work this time. You can try again.' : said(e)); } finally { if (here.current) setBusy(false); }
  };
  const get = (o: Offer) => () => Promise.resolve(o.wav);
  const play = (i: number) => { const o = three?.[i]; if (o) hear(`offer ${i}`, get(o), o.song.loop).catch((e: unknown) => onWhy(said(e))); };
  useKeys((code) => { const i = ['1', '2', '3'].indexOf(code.replace(/^(?:Digit|Numpad)/, '')); if (i < 0 || !three?.[i]) return false; setOn(i); play(i); return true; });
  return (
    <div className="s-three">
      <label>What do you hear?<textarea rows={2} maxLength={1000} value={what} placeholder={loop ? 'Calm waves against a wooden boat' : 'Wood that cracks on stone'} onChange={(e) => setWhat(e.target.value)} /></label>
      {three && <div className="s-takes" onPointerLeave={hush}>{three.map((o, i) => <button key={`${o.title} ${i}`} type="button" className="s-take" aria-pressed={on === i} onPointerEnter={(e) => { if (e.pointerType === 'mouse') play(i); }} onClick={() => { setOn(i); play(i); }}><Wave id={`offer ${i}`} mark={`${batch} ${i}`} get={get(o)} /><span><kbd>{i + 1}</kbd>{o.title}</span></button>)}</div>}
      {three && <p className="soft">Hover over one to hear it, and press the one you like. Your agent can’t hear, so your ears decide.</p>}
      {loop && <Fetch onWhy={onWhy} />}
      {!three && <p className="soft">Your agent makes three to choose from. That takes a minute or two and some of your plan.</p>}
      <div className="btnrow">
        {three && on >= 0 && uses.map((u, i) => <button key={u.say} type="button" className={`button small ${i ? '' : 'main'}`} onClick={() => { hush(); waiting.delete(id); u.use(three[on]!); }}>{u.say}</button>)}
        <button type="button" className={`button small ${three ? '' : 'main'}`} disabled={busy || !what.trim()} onClick={() => void make()}>{busy && <span className="spin" />}{busy ? 'Making three' : three ? 'Three others' : 'Make three'}</button>
        {onClose && <button type="button" className="button small quiet" onClick={onClose}>Close</button>}
      </div>
    </div>
  );
}

/** One sound of a scene: what starts with it (`sound`), or what goes on below it (`under`). `onAsk`: the three to choose from can be opened and closed; without it they are always there. */
export function Choice({ s, project, scene, scenes, f, put, asking = true, onAsk }: { s: Sounds; project: string; scene: Placed; /** The story as it is in the window: the files can be a moment behind. */ scenes: Placed[]; f: 'sound' | 'under'; put: (how: Partial<Placed>) => void; asking?: boolean; onAsk?: (on: boolean) => void }) {
  const [round, setRound] = useState(0);
  if (!s.shelf) return null;
  const all = s.shelf.sounds, code = (name: string) => s.by(name)?.used.filter((u) => u.how === 'code') ?? [];
  const name = scene[f] === 'none' ? '' : scene[f], is = s.by(name), loop = f === 'under', legend = loop ? 'What goes on below it' : 'The sound it starts with';
  const also = !name ? [] : placesOf([...scenes.flatMap((x): Used[] => (x.key !== scene.key && (x.sound === name || x.under === name) ? [{ how: 'scene', at: x.title }] : [])), ...code(name)]), alone = () => fixed(loop ? scene.place || scene.title : scene.title, all.map((x) => x.name), 'sound');
  // in a long list, the ones of the same place stand on top
  const here = new Set(scenes.flatMap((x) => (x.key !== scene.key && placeKey(x.place) && placeKey(x.place) === placeKey(scene.place) ? [x.sound, x.under] : []))), near = all.length > MANY ? all.filter((x) => here.has(x.name)) : [];
  const option = (x: Sound) => <option key={x.name} value={x.name}>{readable(x.name)}{x.file ? '' : ', not made yet'}</option>;
  // the scene says the name first: when the person leaves while the sound is made, both are still kept together
  const use = (to: string) => async (o: Offer) => { const was = scene[f]; if (to !== was) put({ [f]: to }); if (await s.keep(to, o.song)) { onAsk?.(false); setRound((n) => n + 1); } else if (to !== was) put({ [f]: was }); };
  const uses = !name ? [{ say: 'Use this one', use: (o: Offer) => void use(alone())(o) }]
    : [...(mayReplace(is) ? [{ say: also.length ? 'Change it everywhere' : 'Use this one', use: (o: Offer) => void use(name)(o) }] : []), { say: loop ? 'Only from this scene on' : also.length ? 'Only in this scene' : 'Keep both', use: (o: Offer) => void use(alone())(o) }];
  return (
    <fieldset className="s-row"><legend>{legend}</legend>
      <div className="s-line"><select aria-label={legend} value={scene[f]} onChange={(e) => { hush(); put({ [f]: e.target.value }); }}>
        <option value="">{loop ? 'The same as before this scene' : 'Nothing'}</option>{loop && <option value="none">Silence</option>}{name && !is && <option value={name}>{readable(name)}</option>}{near.length ? <><optgroup label={`Also in ${scene.place}`}>{near.map(option)}</optgroup><optgroup label="All the others">{all.filter((x) => !near.includes(x)).map(option)}</optgroup></> : all.map(option)}</select>
        {is?.file && <Hear id={`${f} ${name}`} title={readable(name)} get={s.get(name)} loop={loop} onWhy={s.setWhy} />}</div>
      {name && !is?.file && <p className="amber">There is no file for this sound yet.</p>}
      {also.length > 0 && <p className="soft">Also heard in {listed(also)}. It is one sound, so a change to it is heard everywhere.</p>}
      {asking ? <Three key={round} project={project} of={`${scene.key} ${f}`} words={loop ? '' : scene.hear} loop={loop} uses={uses} onWhy={s.setWhy} onClose={onAsk && (() => onAsk(false))} />
        : <div><button type="button" className="button small quiet" onClick={() => onAsk?.(true)}><Icon name="plus" size={14} />{name ? 'Another sound' : 'Make a sound'}</button></div>}
    </fieldset>
  );
}
/** The sounds of one scene on the page of the story. */
export function SceneSounds({ project, scene, scenes, put }: { project: string; scene: Placed; scenes: Placed[]; put: (how: Partial<Placed>) => void }) {
  const s = useSounds(project), [asking, setAsking] = useState(''), same = (f: 'sound' | 'under') => ({ s, project, scene, scenes, put, f, asking: asking === f, onAsk: (on: boolean) => setAsking(on ? f : '') });
  if (!s.shelf) return s.why ? <p className="notice" role="alert">{s.why}</p> : null;
  return <><Choice {...same('sound')} /><Choice {...same('under')} />{s.why && <p className="notice" role="alert">{s.why}</p>}<Before s={s} /></>;
}
/** Lets a story sound while the person reads it, as far as there are files. `way`: the scenes so far, with the one they read last. Gives the button that makes it silent. */
export function useReading(project: string, way: (Placed | undefined)[]) {
  const { shelf, get } = useSounds(project), [quiet, setQuiet] = useState(false), s = way.at(-1);
  const there = (name: string | undefined) => (!quiet && name && shelf?.sounds.find((x) => x.name === name)?.file ? name : '');
  // what the last scene says that says something about it
  const starts = there(s?.sound), below = there(way.findLast((x) => x?.under)?.under);
  useEffect(() => { if (starts) hear(`read ${starts}`, get(starts)).catch(() => undefined); return hush; }, [starts, way.length, s?.key]);
  useEffect(() => { goOn(below ? get(below) : null).catch(() => undefined); }, [below]);
  useEffect(() => () => void goOn(null), []);
  return shelf?.sounds.some((x) => x.file) ? <button className="button small quiet" aria-pressed={quiet} onClick={() => setQuiet(!quiet)}><Icon name={quiet ? 'mute' : 'sound'} size={14} />{quiet ? 'Turn the sound on' : 'Turn the sound off'}</button> : null;
}
