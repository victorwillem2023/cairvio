import { useEffect, useMemo, useRef, useState } from 'react';
import { READY, viewText, writeScene, type Act, type Effect, type Material, type Scene, type SceneDo, type SceneTold, type View } from '../shared/scene';
import type { Drawing, Version } from '../shared/types';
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
  const [chosen, setChosen] = useState<{ id: number; material: string | null } | null>(null);
  const notes = d.notes.filter((n) => n.version === v.id);
  const pins = notes.flatMap((n, i) => (n.at[0] === undefined ? [] : [{ n: i + 1, id: n.at[0] }]));
  const key = viewKey(d, v);
  const now = useRef({ dark, pins, chosen, key });
  now.current = { dark, pins, chosen, key };
  const send = (m: SceneDo) => frame.current?.contentWindow?.postMessage(m, '*');

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data as SceneTold;
      if (m.cairvio === 'view') views.set(now.current.key, m.view);
      else if (m.cairvio === 'chosen') setChosen(m.id === null ? null : { id: m.id, material: m.material });
      else if (m.cairvio === 'trouble') onTrouble(m.why);
      else if (m.cairvio === 'scene') {
        setScene(m.scene);
        if (m.changed) { cairvio.studio.edit(d.id, v.id, writeScene(m.scene)).catch((err) => onTrouble(said(err))); return; }
        // it was read (again), and knows nothing yet of how it was looked at
        const { chosen: c } = now.current;
        send({ do: 'theme', dark: now.current.dark });
        send({ do: 'notes', list: now.current.pins });
        if (c && m.scene.things.some((t) => t.id === c.id)) send({ do: 'choose', id: c.id }); else setChosen(null);
      }
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [d.id, v.id]);
  useEffect(() => send({ do: 'theme', dark }), [dark]);
  const pinned = notes.map((n) => n.id).join();
  useEffect(() => send({ do: 'notes', list: pins }), [pinned]);

  // it opens as it was last seen; what changes after that is told to the page, so it isn't read again
  const src = useMemo(() => { const view = views.get(key); return `cairvio-drawing://${d.id}/${v.id}?s=${v.stamp}${dark ? '&dark' : ''}${view ? `&view=${viewText(view)}` : ''}`; }, [d.id, v.id, v.stamp]);
  const thing = scene?.things.find((t) => t.id === chosen?.id);
  const letGo = () => { setChosen(null); send({ do: 'choose', id: null }); };
  return (
    <div className="desk">
      <div className="room canvas whole"><iframe ref={frame} className="scene-view" key={v.stamp} src={src} sandbox="allow-scripts" title={v.name} /></div>
      <aside className="side-of" aria-label="Change it">
        {scene && thing ? <OneThing key={thing.id} scene={scene} id={thing.id} picked={chosen!.material} drawing={drawing} act={send} onClose={letGo}
          onNote={(text, go) => leaveNote(d, { version: v.id, part: scene.blueprints[thing.blueprint]!.name, at: [thing.id], text }, go, onTrouble)} />
          : (
            <>
              <div className="words"><strong>{v.name}</strong><p className="soft">{v.idea}</p><p className="soft">Click a thing to change it. Drag to look around, scroll to come closer.</p></div>
              {scene && <div className="part-of"><h3>Place another</h3><div className="hand">{Object.entries(scene.blueprints).map(([k, b]) => <button key={k} className="button" onClick={() => send({ do: 'place', blueprint: k })}>{b.name}</button>)}</div></div>}
            </>
          )}
        {(v.back ?? 0) > 0 && <div className="choices"><button className="button" onClick={() => void cairvio.studio.undo(d.id, v.id)}><Icon name="undo" size={14} />Undo</button></div>}
        <Notes d={d} notes={notes} />
      </aside>
    </div>
  );
}

const LOOK: [keyof Pick<Material, 'metal' | 'rough' | 'clear' | 'shine'>, string][] = [['metal', 'Metal'], ['rough', 'Dull'], ['clear', 'See-through'], ['shine', 'Gives light']];
const GRAIN: [Material['grain'], string][] = [['none', 'Plain'], ['wood', 'Wood'], ['cloth', 'Cloth'], ['stone', 'Stone']];
const MOVE: [keyof Pick<Effect, 'amount' | 'size' | 'speed'>, string, number, number][] = [['amount', 'How much', 0, 1], ['size', 'How far', 0.1, 6], ['speed', 'Speed', 0.1, 3]];

function OneThing({ scene, id, picked, drawing, act, onNote, onClose }: { scene: Scene; id: number; picked: string | null; drawing: boolean; act: (a: Act) => void; onNote: (text: string, go: boolean) => void; onClose: () => void }) {
  const t = scene.things.find((x) => x.id === id)!, b = scene.blueprints[t.blueprint]!;
  const materials = [...new Set(b.parts.map((p) => p.material))], effects = [...new Set(b.effects.map((e) => e.effect))];
  const [open, setOpen] = useState<string | null>(picked);
  useEffect(() => { if (picked) setOpen(picked); }, [picked]);
  const [effect, setEffect] = useState<string | null>(null);
  const used = scene.things.filter((x) => x.blueprint === t.blueprint).length;
  const m = open !== null && materials.includes(open) ? scene.materials[open]! : null, e = effect !== null && effects.includes(effect) ? scene.effects[effect]! : null;
  const others = [...Object.entries(scene.materials), ...Object.entries(READY).filter(([k]) => !Object.hasOwn(scene.materials, k))].filter(([k]) => k !== open);
  const switches = effects.length > 0 || materials.some((k) => scene.materials[k]!.shine > 0);
  return (
    <div className="part-of">
      <h2><span className="name">{b.name}</span><button className="tool" onClick={onClose} aria-label="Let go of this thing"><Icon name="close" size={14} /></button></h2>
      <Ask drawing={drawing} onNote={onNote} />
      <h3>Only this one</h3>
      <div className="hand">
        <button className="button" onClick={() => act({ do: 'size', id, by: 1 / 1.1 })}>Smaller</button><button className="button" onClick={() => act({ do: 'size', id, by: 1.1 })}>Bigger</button>
        <button className="button" onClick={() => act({ do: 'turn', id, by: 15 })}>Turn</button>{switches && <button className="button" onClick={() => act({ do: 'switch', id })}>{t.on ? 'Switch off' : 'Switch on'}</button>}
        <button className="button" onClick={() => act({ do: 'copy', id })}>Copy</button><button className="button" disabled={scene.things.length < 2} onClick={() => act({ do: 'remove', id })}>Remove</button>
      </div>
      <h3>{used > 1 ? `All ${used} of these` : 'What it is made of'}</h3>
      <div className="made-of" role="group" aria-label="Materials">{materials.map((k) => <button key={k} className="button" aria-pressed={open === k} onClick={() => setOpen(open === k ? null : k)}><i style={{ background: scene.materials[k]!.colour }} />{scene.materials[k]!.name}</button>)}</div>
      {m && open && (
        <div className="tune">
          <Colour label={`Colour of ${m.name}`} value={m.colour} onPick={(colour) => act({ do: 'material', key: open, set: { colour } })} />
          {LOOK.map(([k, label]) => <Slide key={k} label={label} value={m[k]} min={0} max={1} onSet={(n) => act({ do: 'material', key: open, set: { [k]: n } })} />)}
          <div className="hand">{GRAIN.map(([g, label]) => <button key={g} className="button" aria-pressed={m.grain === g} onClick={() => act({ do: 'material', key: open, set: { grain: g } })}>{label}</button>)}</div>
          <p className="soft">This changes {m.name} everywhere. To give only {used > 1 ? 'these' : 'this'} something else:</p>
          <div className="paints" role="group" aria-label="Another material">{others.map(([k, o]) => <button key={k} style={{ background: o.colour }} aria-label={o.name} title={o.name} onClick={() => { act({ do: 'dress', blueprint: t.blueprint, from: open, to: k }); setOpen(k); }} />)}</div>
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

/** Says its value when you let go, so one pull is one step back. */
function Slide({ label, value, min, max, onSet }: { label: string; value: number; min: number; max: number; onSet: (n: number) => void }) {
  const set = (e: { currentTarget: HTMLInputElement }) => { const n = Number(e.currentTarget.value); if (n !== value) onSet(n); };
  return <label className="wait"><span>{label}</span><input key={value} type="range" min={min} max={max} step="any" defaultValue={value} onPointerUp={set} onKeyUp={(e) => { if (e.key.startsWith('Arrow')) set(e); }} /></label>;
}
const Colour = ({ label, value, onPick }: { label: string; value: string; onPick: (colour: string) => void }) => (
  <div className="paints"><label style={{ background: value }} title={label}><input key={value} type="color" aria-label={label} defaultValue={value} onBlur={(e) => { if (e.currentTarget.value !== value) onPick(e.currentTarget.value); }} /></label></div>
);
