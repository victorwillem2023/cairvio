import { useEffect, useMemo, useRef, useState } from 'react';
import { alone, lookOf, nameFor, READY, roomPart, viewText, writeScene, type Act, type Effect, type Material, type Scene, type SceneDo, type SceneTold, type View } from '../shared/scene';
import { SOURCES, type Found } from '../shared/found';
import { TAKES } from '../shared/like';
import type { Drawing, KeptPiece, Like, Version } from '../shared/types';
import { Icon } from './Icon';
import { Ask, leaveNote, Notes, said } from './Notes';

const { cairvio } = window;
/** Where each scene was last looked at from. A changed version is seen from the same place as the one it came from. */
const views = new Map<string, View>();
function viewKey(d: Drawing, v: Version): string {
  const round = d.rounds.find((r) => r.versions.some((x) => x.id === v.id));
  const from = round && !round.three && d.rounds.slice(0, d.rounds.indexOf(round)).flatMap((r) => r.versions).find((x) => x.id === round.from);
  return from ? viewKey(d, from) : v.id;
}
export function viewOf(d: Drawing, v: Version): string | undefined { const view = views.get(viewKey(d, v)); return view && viewText(view); }

/** A 3D scene, alive: turn it, click a thing, and change it yourself or say what should change. */
export function Stage({ d, v, dark, drawing, onTrouble }: { d: Drawing; v: Version; dark: boolean; drawing: boolean; onTrouble: (why: string) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [fetching, setFetching] = useState<string | null>(null);
  const [surfaces, setSurfaces] = useState<Record<string, string[]>>({});
  const [chosen, setChosen] = useState<{ id: number; material: string | null; surface: string | null } | null>(null);
  const [shelf, setShelf] = useState<KeptPiece[]>([]);
  useEffect(() => { cairvio.studio.kept().then(setShelf, () => { /* the scene works without it */ }); }, []);
  const notes = d.notes.filter((n) => n.version === v.id);
  const pins = notes.flatMap((n, i) => (n.at[0] === undefined ? [] : [{ n: i + 1, id: n.at[0] }]));
  const key = viewKey(d, v);
  // the frame is made anew with each stamp, so this is always the version its page was read from
  const now = useRef({ dark, pins, chosen, key, stamp: v.stamp });
  now.current = { dark, pins, chosen, key, stamp: v.stamp };
  const send = (m: SceneDo) => frame.current?.contentWindow?.postMessage(m, '*');

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as SceneTold;
      if (m.cairvio === 'view') views.set(now.current.key, m.view);
      else if (m.cairvio === 'chosen') setChosen(m.id === null ? null : { id: m.id, material: m.material, surface: m.surface });
      else if (m.cairvio === 'trouble') onTrouble(m.why);
      else if (m.cairvio === 'fetching') setFetching(m.what);
      else if (m.cairvio === 'scene') {
        setScene(m.scene);
        setSurfaces(m.surfaces);
        if (m.changed) { cairvio.studio.edit(d.id, v.id, writeScene(m.scene), now.current.stamp).catch((err) => onTrouble(said(err))); return; }
        // it was read (again), and knows nothing yet of how it was looked at
        const { chosen: c } = now.current;
        send({ do: 'theme', dark: now.current.dark });
        send({ do: 'notes', list: now.current.pins });
        if (c && (roomPart(c.id) ? m.scene.room : m.scene.things.some((t) => t.id === c.id))) send({ do: 'choose', id: c.id }); else setChosen(null);
      }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [d.id, v.id]);
  useEffect(() => send({ do: 'theme', dark }), [dark]);
  // a page that is read again starts over with what it was fetching
  useEffect(() => setFetching(null), [v.stamp]);
  const pinned = notes.map((n) => n.id).join();
  useEffect(() => send({ do: 'notes', list: pins }), [pinned]);

  // it opens as it was last seen; what changes after that is told to the page, so it isn't read again
  const src = useMemo(() => { const view = views.get(key); return `cairvio-drawing://${d.id}/${v.id}?s=${v.stamp}${dark ? '&dark' : ''}${view ? `&view=${viewText(view)}` : ''}`; }, [d.id, v.id, v.stamp]);
  const thing = scene?.things.find((t) => t.id === chosen?.id);
  const side = scene?.room && chosen ? roomPart(chosen.id) : null;
  const keep = (what: KeptPiece['what'], key: string) => { if (scene) cairvio.studio.keep(writeScene(scene), what, key).then(setShelf, (e) => onTrouble(said(e))); };
  const same = { d, shelf, keep, onTrouble, drawing, act: send };
  const noteAt = (part: string, at: number) => (text: string, go: boolean, like?: Like) => leaveNote(d, { version: v.id, part, at: [at], text, ...(like ? { like } : {}) }, go, onTrouble);
  const letGo = () => { setChosen(null); send({ do: 'choose', id: null }); };
  return (
    <div className="desk">
      <div className="room canvas whole"><iframe ref={frame} className="scene-view" key={v.stamp} src={src} sandbox="allow-scripts" title={v.name} /></div>
      <aside className="side-of" aria-label="Change it">
        {fetching && <p className="thinking soft" role="status"><span className="spin" />Fetching {fetching}</p>}
        {scene && thing ? <OneThing key={thing.id} {...same} scene={scene} id={thing.id} picked={chosen!.material} surface={chosen!.surface} surfaces={surfaces[thing.blueprint] ?? []} onClose={letGo} onNote={noteAt(scene.blueprints[thing.blueprint]!.name, thing.id)} />
          : scene && side ? <OneSide key={side} {...same} scene={scene} side={side} onClose={letGo} onNote={noteAt(side === 'floor' ? 'Floor' : 'Walls', chosen!.id)} />
          : (
            <>
              <div className="words"><strong>{v.name}</strong><p className="soft">{v.idea}</p><p className="soft">Click a thing, the floor or a wall to change it. Drag to look around, scroll to come closer.</p></div>
              {scene && <div className="part-of"><h3>Place another</h3><div className="hand">{Object.entries(scene.blueprints).map(([k, b]) => <button key={k} className="button" onClick={() => send({ do: 'place', blueprint: k })}>{b.name}</button>)}</div></div>}
            </>
          )}
        {scene && <OnShelf seen={!thing && !side} shelf={shelf} dark={dark} onBring={(k) => send({ do: 'bring', scene: k.scene })} onDrop={(id) => cairvio.studio.unkeep(id).then(setShelf, (e) => onTrouble(said(e)))} />}
        {(v.back ?? 0) > 0 && <div className="choices"><button className="button" onClick={() => void cairvio.studio.undo(d.id, v.id)}><Icon name="undo" size={14} />Undo</button></div>}
        <Notes d={d} notes={notes} />
      </aside>
    </div>
  );
}

const LOOK: [keyof Pick<Material, 'metal' | 'rough' | 'clear' | 'shine'>, string][] = [['metal', 'Metal'], ['rough', 'Dull'], ['clear', 'See-through'], ['shine', 'Gives light']];
const GRAIN: [Material['grain'], string][] = [['none', 'Plain'], ['wood', 'Wood'], ['cloth', 'Cloth'], ['stone', 'Stone']];
const MOVE: [keyof Pick<Effect, 'amount' | 'size' | 'speed'>, string, number, number][] = [['amount', 'How much', 0, 1], ['size', 'How far', 0.1, 6], ['speed', 'Speed', 0.1, 3]];

interface Same { d: Drawing; scene: Scene; shelf: KeptPiece[]; keep: (what: KeptPiece['what'], key: string) => void; onTrouble: (why: string) => void; drawing: boolean; act: (a: Act) => void }
type Noted = (text: string, go: boolean, like?: Like) => void;

function OneThing({ id, picked, surface, surfaces, onNote, onClose, ...same }: Same & { id: number; picked: string | null; surface: string | null; surfaces: string[]; onNote: Noted; onClose: () => void }) {
  const { d, scene, onTrouble, drawing, act, keep, shelf } = same;
  const t = scene.things.find((x) => x.id === id)!, b = scene.blueprints[t.blueprint]!;
  const materials = [...new Set(b.parts.map((p) => p.material))], effects = [...new Set(b.effects.map((e) => e.effect))];
  const mine = useMemo(() => lookOf(alone(scene, id)), [scene, id]);
  const [open, setOpen] = useState<string | null>(picked);
  useEffect(() => { if (picked) setOpen(picked); }, [picked]);
  const [effect, setEffect] = useState<string | null>(null);
  const used = scene.things.filter((x) => x.blueprint === t.blueprint).length;
  const m = open !== null && materials.includes(open) ? scene.materials[open]! : null, e = effect !== null && effects.includes(effect) ? scene.effects[effect]! : null;
  const switches = effects.length > 0 || materials.some((k) => scene.materials[k]!.shine > 0);
  return (
    <div className="part-of">
      <h2><span className="name">{b.name}</span><button className="tool" onClick={onClose} aria-label="Let go of this thing"><Icon name="close" size={14} /></button></h2>
      <Ask d={d} drawing={drawing} takes={TAKES.scene} onNote={onNote} onTrouble={onTrouble} />
      <h3>Only this one</h3>
      <div className="hand">
        <button className="button" onClick={() => act({ do: 'size', id, by: 1 / 1.1 })}>Smaller</button><button className="button" onClick={() => act({ do: 'size', id, by: 1.1 })}>Bigger</button>
        <button className="button" onClick={() => act({ do: 'turn', id, by: 15 })}>Turn</button>{switches && <button className="button" onClick={() => act({ do: 'switch', id })}>{t.on ? 'Switch off' : 'Switch on'}</button>}
        <button className="button" onClick={() => act({ do: 'copy', id })}>Copy</button><button className="button" disabled={scene.things.length < 2} onClick={() => act({ do: 'remove', id })}>Remove</button>
        <Keeps on={shelf.some((k) => k.what === 'thing' && lookOf(k.scene) === mine)} onKeep={() => keep('thing', String(id))} />
      </div>
      <h3>{used > 1 ? `All ${used} of these` : 'What it is made of'}</h3>
      {b.model && <OneModel {...same} blueprint={t.blueprint} picked={surface} surfaces={surfaces} />}
      <div className="made-of" role="group" aria-label="Materials">{materials.map((k) => <button key={k} className="button" aria-pressed={open === k} onClick={() => setOpen(open === k ? null : k)}><i style={{ background: scene.materials[k]!.colour }} />{scene.materials[k]!.name}</button>)}</div>
      {m && open && (
        <div className="tune">
          <Tune {...same} name={open} />
          <p className="soft">This changes {m.name} everywhere. To give only {used > 1 ? 'these' : 'this'} something else:</p>
          <Others {...same} not={open} onPick={(to, own) => { act({ do: 'dress', blueprint: t.blueprint, from: open, to, ...(own ? { own } : {}) }); setOpen(to); }} />
        </div>
      )}
      {effects.length > 0 && <div className="made-of" role="group" aria-label="Effects">{effects.map((k) => <button key={k} className="button" aria-pressed={effect === k} onClick={() => setEffect(effect === k ? null : k)}><i style={{ background: scene.effects[k]!.colour }} />{scene.effects[k]!.name}</button>)}</div>}
      {e && effect && (
        <div className="tune">
          <Colour label={`Colour of ${e.name}`} value={e.colour} onPick={(colour) => act({ do: 'effect', key: effect, set: { colour } })} />
          {MOVE.filter(([k]) => k !== 'speed' || e.kind !== 'glow').map(([k, label, min, max]) => <Slide key={k} label={label} value={e[k]} min={Math.min(min, e[k])} max={Math.max(max, e[k])} onSet={(n) => act({ do: 'effect', key: effect, set: { [k]: n } })} />)}
        </div>
      )}
      <h3>What it does in your app</h3>
      <input key={b.does} defaultValue={b.does} maxLength={120} placeholder="For example: on when the real lamp is on" aria-label="What it does in your app" onBlur={(x) => { const text = x.currentTarget.value.trim(); if (text !== b.does) act({ do: 'does', blueprint: t.blueprint, text }); }} onKeyDown={(x) => { if (x.key === 'Enter') x.currentTarget.blur(); }} />
    </div>
  );
}

/** The floor or the walls of the room. */
function OneSide({ side, onNote, onClose, ...same }: Same & { side: 'floor' | 'walls'; onNote: Noted; onClose: () => void }) {
  const { d, scene, drawing, act, onTrouble } = same, key = scene.room![side], m = scene.materials[key]!;
  return (
    <div className="part-of">
      <h2><span className="name">{side === 'floor' ? 'Floor' : 'Walls'}</span><button className="tool" onClick={onClose} aria-label={`Let go of the ${side}`}><Icon name="close" size={14} /></button></h2>
      <Ask d={d} drawing={drawing} takes={TAKES.scene.filter((t) => t !== 'Shape')} onNote={onNote} onTrouble={onTrouble} />
      <h3>What it is made of</h3>
      <p className="soft">{m.name}{m.photo && `, from ${SOURCES[m.photo.from].name}`}</p>
      <div className="tune">
        <Tune {...same} name={key} />
        <p className="soft">Something else here:</p>
        <Others {...same} not={key} onPick={(to, own) => act({ do: 'room', part: side, to, ...(own ? { own } : {}) })} />
      </div>
    </div>
  );
}

/** One material: its colour, how it shines, its pattern, and a way to keep it. */
function Tune({ scene, name, act, shelf, keep }: Same & { name: string }) {
  const m = scene.materials[name]!, set = (to: Partial<Material>) => act({ do: 'material', key: name, set: to });
  return (
    <>
      <Colour label={`Colour of ${m.name}`} value={m.colour} onPick={(colour) => set({ colour })} />
      {LOOK.filter(([k]) => !m.photo || k !== 'rough').map(([k, label]) => <Slide key={k} label={label} value={m[k]} min={0} max={1} onSet={(n) => set({ [k]: n })} />)}
      {m.photo ? <Slide label="Pattern size" value={m.photo.across} min={Math.min(0.2, m.photo.across)} max={Math.max(6, m.photo.across)} onSet={(across) => set({ photo: { ...m.photo!, across } })} />
        : <div className="hand">{GRAIN.map(([g, label]) => <button key={g} className="button" aria-pressed={m.grain === g} onClick={() => set({ grain: g })}>{label}</button>)}</div>}
      <Keeps on={shelf.some((k) => k.what === 'material' && JSON.stringify(Object.values(k.scene.materials)) === JSON.stringify([m]))} onKeep={() => keep('material', name)} />
    </>
  );
}
const Keeps = ({ on, onKeep }: { on: boolean; onKeep: () => void }) => <button className="button" disabled={on} onClick={onKeep}>{on ? 'On your shelf' : 'Keep'}</button>;

/** Another material: one of the scene, one that is always there, one from your shelf, or a real one that was photographed. */
function Others({ scene, shelf, not, onPick, onTrouble }: Same & { not: string | null; onPick: (key: string, own?: Material) => void }) {
  const [words, setWords] = useState<string | null>(null);
  const [real, setReal] = useState<Found[] | null>(null);
  const has = (m: Material) => Object.values(scene.materials).some((x) => JSON.stringify(x) === JSON.stringify(m));
  const all: [string, Material, Material?][] = [
    ...Object.entries(scene.materials), ...Object.entries(READY).filter(([k]) => !Object.hasOwn(scene.materials, k)),
    ...shelf.flatMap((k) => { const m = k.what === 'material' ? Object.values(k.scene.materials)[0] : undefined; return m && !has(m) ? [[`kept-${k.id.slice(0, 8)}`, m, m] as [string, Material, Material]] : []; }),
  ];
  const look = () => { if (words?.trim()) cairvio.studio.models(words, undefined, 'surface').then(setReal, (e) => onTrouble(said(e))); };
  const bring = (k: string, own: Material) => onPick(nameFor(scene.materials, k, own), own);
  const take = (f: Found) => bring(f.name.replaceAll('_', '-').slice(0, 40), { name: f.title.slice(0, 40), colour: '#ffffff', metal: 0, rough: 0.8, clear: 0, shine: 0, grain: 'none', photo: { from: f.from, name: f.name, across: Math.min(50, Math.max(0.05, f.size[0] || 1)) } });
  return (
    <>
      <div className="paints" role="group" aria-label="Another material">{all.filter(([k]) => k !== not).map(([k, m, own]) => <button key={k} style={{ background: m.colour }} aria-label={m.name} title={m.name} onClick={() => (own ? bring(k, own) : onPick(k))} />)}</div>
      {words === null ? <button className="more" onClick={() => setWords('')}>Find a real material</button>
        : <input autoFocus value={words} placeholder="For example: oak floor" aria-label="Find a real material" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') look(); }} />}
      {real && (real.length ? <div className="made-of" role="group" aria-label="Real materials">{real.map((f) => <button key={f.name} className="button" title={f.about} onClick={() => take(f)}>{f.title}</button>)}</div> : <p className="soft">Nothing found. Try one simple English word, like “marble”.</p>)}
    </>
  );
}

/** What was kept from this scene and others. Out of sight it stays, because each picture costs a while to draw. */
function OnShelf({ seen, shelf, dark, onBring, onDrop }: { seen: boolean; shelf: KeptPiece[]; dark: boolean; onBring: (k: KeptPiece) => void; onDrop: (id: string) => void }) {
  const [sure, setSure] = useState<string | null>(null);
  // a picture that is drawn out of sight has no size to draw itself in
  const drawn = useRef(new Set<string>());
  if (seen) for (const k of shelf) drawn.current.add(k.id);
  const things = shelf.filter((k) => k.what === 'thing'), rest = shelf.filter((k) => k.what === 'material');
  return (
    <div className="part-of" style={seen ? undefined : { display: 'none' }}>
      <h3>Your shelf</h3>
      {!shelf.length && <p className="soft">Press “Keep” at a thing or a material, and you can use it in every scene.</p>}
      <div className="on-shelf">{[...things, ...rest].map((k) => (
        <div key={k.id}>
          <button className="button" disabled={k.what === 'material'} onClick={() => onBring(k)} title={k.what === 'thing' ? 'Put it in this scene' : 'Click a floor or a thing to use it there'}>
            {drawn.current.has(k.id) ? <iframe src={`cairvio-drawing://shelf/${k.id}?still${dark ? '&dark' : ''}`} sandbox="allow-scripts" tabIndex={-1} title={k.name} /> : <i />}<span className="name">{k.name}</span>
          </button>
          <button className="tool" aria-label={sure === k.id ? `Yes, take ${k.name} off your shelf` : `Take ${k.name} off your shelf`} onBlur={() => setSure(null)} onClick={() => (sure === k.id ? onDrop(k.id) : setSure(k.id))}>{sure === k.id ? 'Remove?' : <Icon name="close" size={12} />}</button>
        </div>
      ))}</div>
    </div>
  );
}

/** A ready-made model: where it is from, another one like it, and what is changed about it. */
function OneModel({ blueprint, picked, surfaces, ...same }: Same & { blueprint: string; picked: string | null; surfaces: string[] }) {
  const { scene, act, onTrouble } = same;
  const b = scene.blueprints[blueprint]!, model = b.model!, from = SOURCES[model.from];
  const [others, setOthers] = useState<Found[] | null>(null);
  const [open, setOpen] = useState(picked);
  useEffect(() => { if (picked) setOpen(picked); }, [picked]);
  const one = open !== null && surfaces.includes(open) ? open : surfaces.length === 1 ? surfaces[0]! : null;
  const now = one !== null && Object.hasOwn(model.changed, one) ? model.changed[one]! : null;
  const set = (tint: string | null, material: string | null, own?: Material) => { if (one !== null) act({ do: 'surface', blueprint, surface: one, tint, material, ...(own ? { own } : {}) }); };
  const look = () => {
    if (others) { setOthers(null); return; }
    cairvio.studio.models(b.name, model.from).then(async (l) => (l.length > 1 ? l : cairvio.studio.models(model.title, model.from))).then((l) => setOthers(l), (e) => onTrouble(said(e)));
  };
  return (
    <>
      <p className="soft">{model.title}, {model.from === 'own' ? 'a model of your own' : `a free model from ${from.name}`}.</p>
      <button className="button" aria-expanded={!!others} onClick={look}>Another like this</button>
      {others && (others.some((f) => f.name !== model.name) ? <div className="made-of">{others.filter((f) => f.name !== model.name).map((f) => <button key={f.name} className="button" title={f.about} onClick={() => act({ do: 'swap', blueprint, model: { from: f.from, name: f.name, title: f.title } })}>{f.title}</button>)}</div> : <p className="soft">There is no other one like this.</p>)}
      {surfaces.length > 1 && <div className="made-of" role="group" aria-label="Surfaces">{surfaces.map((s, i) => <button key={s} className="button" title={s} aria-pressed={one === s} onClick={() => setOpen(s)}>{`Part ${i + 1}`}</button>)}</div>}
      {one !== null && (
        <div className="tune">
          <Colour label="Colour over it" value={now?.tint ?? '#ffffff'} onPick={(c) => set(c, null)} />
          <Others {...same} not={now?.material ?? null} onPick={(k, own) => set(null, k, own)} />
          {now && <button className="button" onClick={() => set(null, null)}>As it came</button>}
        </div>
      )}
    </>
  );
}

/** Says its value when you let go, so one pull is one step back. */
function Slide({ label, value, min, max, onSet }: { label: string; value: number; min: number; max: number; onSet: (n: number) => void }) {
  const set = (e: { currentTarget: HTMLInputElement }) => { const n = Number(e.currentTarget.value); if (n !== value) onSet(n); };
  return <label className="wait"><span>{label}</span><input key={value} type="range" min={min} max={max} step="any" defaultValue={value} onPointerUp={set} onKeyUp={(e) => { if (e.key.startsWith('Arrow')) set(e); }} /></label>;
}
const Colour = ({ label, value, onPick }: { label: string; value: string; onPick: (colour: string) => void }) => (
  <div className="paints"><label style={{ background: value }} title={label}><input key={value} type="color" aria-label={label} defaultValue={value} onBlur={(e) => { if (e.currentTarget.value !== value) onPick(e.currentTarget.value); }} /></label></div>
);
