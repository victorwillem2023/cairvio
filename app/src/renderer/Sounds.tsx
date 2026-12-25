import { useEffect, useRef, useState } from 'react';
import { listed, mayReplace, placesOf, readable, type Offer, type Sound } from '../shared/sounds';
import { fixed } from '../shared/tale';
import type { Project } from '../shared/types';
import { Icon } from './Icon';
import { Before, Hear, Three, useSounds, type Sounds as All } from './SoundPick';

const { cairvio } = window;

/** All sounds of a game: what you hear, where, and what is still silent. */
export function Sounds({ project, onBack, onStory }: { project: Project; onBack: () => void; onStory?: (() => void) | undefined }) {
  const s = useSounds(project.path);
  const [open, setOpen] = useState('');
  const [adding, setAdding] = useState(false);
  // a moment later, so what a row still has to save goes first
  useEffect(() => () => { setTimeout(() => void cairvio.sounds.leave(project.path).catch(() => undefined)); }, [project.path]);
  const there = s.shelf?.sounds.filter((x) => x.file) ?? [], missing = s.shelf?.sounds.filter((x) => !x.file) ?? [], silent = s.shelf?.silent ?? [];
  const row = (x: Sound) => <Row key={x.name} s={s} x={x} project={project.path} open={open === x.name} onOpen={(on) => setOpen(on ? x.name : '')} />;
  return (
    <main className="main soundpage">
      <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Sounds</h1>{s.shelf && <button className="button s-new" aria-pressed={adding} onClick={() => setAdding(!adding)}><Icon name="plus" size={14} />New sound</button>}</header>
      {s.why && <p className="notice" role="alert">{s.why}</p>}
      {s.shelf?.why && <p className="notice">The scenes of the story are left out here. {s.shelf.why}</p>}
      {!s.shelf ? !s.why && <p className="thinking soft"><span className="spin" />Looking for the sounds</p> : <div className="scroll"><div className="column wide s-all">
        <Before s={s} />
        {adding && <Add s={s} project={project.path} onDone={() => setAdding(false)} />}
        {!there.length && !missing.length && !adding && <section className="s-empty"><h2>Nothing sounds yet</h2><p className="soft">Say when you want to hear something, and pick one of three. The game plays it by its name, so you can always pick another one later.</p><button className="button main" onClick={() => setAdding(true)}>Make the first sound</button></section>}
        {missing.length > 0 && <section><h2>Not made yet</h2><p className="soft">These have a name or notes, and there is no sound file for them.</p><ul className="s-list">{missing.map(row)}</ul></section>}
        {there.length > 0 && <section><h2>What you hear</h2><ul className="s-list">{there.map(row)}</ul></section>}
        {silent.length > 0 && <section><h2>Scenes that are still silent</h2><ul className="s-list">{silent.map((x) => <li key={x.key}><div className="s-top"><span><strong>{x.title}</strong><span className="soft">{x.hear}</span></span>{onStory && <button className="button small" onClick={onStory}>Open the story</button>}</div></li>)}</ul></section>}
      </div></div>}
    </main>
  );
}

function Row({ s, x, project, open, onOpen }: { s: All; x: Sound; project: string; open: boolean; onOpen: (on: boolean) => void }) {
  const title = readable(x.name), where = placesOf(x.used), loop = x.song?.loop ?? x.used.some((u) => u.how === 'under' || u.on), may = mayReplace(x);
  /** Where the person holds the slider, until that is saved. */
  const [loud, setLoud] = useState<number | null>(null);
  const save = useRef<() => void>(() => undefined);
  save.current = () => { if (loud !== null) void s.loud(x.name, loud).then(() => setLoud((now) => (now === loud ? null : now))); };
  useEffect(() => { if (loud === null) return; const t = setTimeout(() => save.current(), 500); return () => clearTimeout(t); }, [loud]);
  useEffect(() => () => save.current(), []);
  return (
    <li><div className="s-top">{x.file ? <Hear id={x.name} title={title} get={s.get(x.name)} loop={loop} onWhy={s.setWhy} /> : <span className="s-hear amber"><Icon name="mute" size={16} /></span>}
      <span><strong>{title}</strong><span className="soft">{where.length ? `Heard in ${listed(where)}` : 'Not used yet'}{loop ? '. It repeats.' : ''}</span></span>
      {x.file && x.song && <label className="s-loud">How loud<input type="range" min={.1} max={1} step={.05} value={loud ?? x.song.loud ?? 1} onChange={(e) => setLoud(Number(e.target.value))} /></label>}
      {may ? <button className="button small" aria-expanded={open} onClick={() => onOpen(!open)}>{x.file ? 'Another sound' : 'Make it'}</button> : !x.file ? <button className="button small" onClick={() => void s.keep(x.name, x.song!, true)}>Make it from its notes</button> : <span className="soft s-own" title="It wasn’t made here, so Cairvio leaves it alone. Look yourself whether you may sell a game with it.">Your own file</span>}</div>
      {open && may && <Three project={project} words="" loop={loop} onWhy={s.setWhy} onClose={() => onOpen(false)} uses={[{ say: where.length > 1 ? 'Change it everywhere' : 'Use this one', use: (o: Offer) => void s.keep(x.name, o.song).then((ok) => { if (ok) onOpen(false); }) }, ...(x.file ? [{ say: 'Keep both', use: (o: Offer) => void s.keep(fixed(x.name, s.shelf!.sounds.map((y) => y.name), 'sound'), o.song).then((ok) => { if (ok) onOpen(false); }) }] : [])]} />}</li>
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
      <Three project={project} words="" loop={loop} onWhy={s.setWhy} onClose={onDone} uses={when.trim() ? [{ say: 'Use this one', use: (o: Offer) => void s.keep(name, o.song).then((ok) => { if (ok) onDone(); }) }] : []} /></section>
  );
}
