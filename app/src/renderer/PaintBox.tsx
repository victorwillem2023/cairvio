import { useEffect, useRef, useState } from 'react';
import { aged, ageOf, canMore, more, NO_PAINT, shown, takenBack, withStroke, type Painted, type Stroke } from '../shared/paint';
import { NO_UV } from '../shared/painted';
import { said } from './Notes';
import { PAINTS } from './paint-materials';
import { PaintStage } from './paintstage';
import { usePaintOut, type SavedNote } from './usePaint';
import './paint.css';

const { cairvio } = window;

function PaintOutBanner({ hasUv, hasBlender, busy, savedNote, onUnwrap, onUndo }: {
  hasUv: boolean; hasBlender: boolean; busy: string; savedNote: SavedNote | null; onUnwrap: () => void; onUndo: () => void;
}) {
  if (!hasUv) {
    return (
      <div className="paintout" role="status">
        <span>{NO_UV}</span>
        {hasBlender
          ? <button className="button small" disabled={Boolean(busy)} onClick={onUnwrap}>{busy || 'Make UV layout in Blender'}</button>
          : <span className="soft">Install Blender to make one.</span>}
      </div>
    );
  }
  if (!savedNote) return null;
  return (
    <div className="paintout" role="status">
      <span>{savedNote.text}</span>
      <button className="button small" disabled={Boolean(busy)} onClick={onUndo}>Undo save</button>
    </div>
  );
}

/** A model with a brush: stroke over it and a material appears there. Every stroke is kept, so it can be left out, taken back or done again. */
export function PaintBox({ project, model, savedNote, onSavedNote, onModel }: {
  project: string; model: string; savedNote?: SavedNote | null; onSavedNote?: (n: SavedNote | null) => void; onModel?: (pick?: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<PaintStage | null>(null), now = useRef<Painted>(NO_PAINT);
  const [painted, setPainted] = useState<Painted>(NO_PAINT), [gone, setGone] = useState<Stroke[]>([]), [ready, setReady] = useState(false), [why, setWhy] = useState(''), [speed, setSpeed] = useState(0);
  const [hasUv, setHasUv] = useState(true), [hasBlender, setHasBlender] = useState(false), [material, setMaterial] = useState(PAINTS[0]?.name ?? ''), [size, setSize] = useState(.028);
  const out = usePaintOut(project, model, stage, setWhy, { savedNote, onSavedNote, onModel });
  /** What it is now, on the stage and kept. `again`: the strokes changed, so they are all done again. */
  const put = (p: Painted, again: boolean) => { now.current = p; setPainted(p); if (again) stage.current?.show(p); else stage.current?.amounts(p); void cairvio.paint.keep(project, model, p).catch((e: unknown) => setWhy(said(e))); };
  const tried = (what: () => void) => { try { setWhy(''); what(); } catch (e) { setWhy(said(e)); stage.current?.show(now.current); } };
  useEffect(() => {
    let here = true;
    const s = stage.current = new PaintStage(canvas.current!, PAINTS, { stroke: (st) => { setGone([]); tried(() => put(withStroke(now.current, st), false)); }, speed: setSpeed });
    void Promise.all([cairvio.paint.model(project, model), cairvio.paint.get(project, model), cairvio.paint.blender().catch(() => false)]).then(async ([glb, kept, blender]) => {
      await s.load(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer);
      if (!here) return;
      now.current = kept; setPainted(kept); setHasUv(s.hasUv); setHasBlender(blender); s.show(kept); s.start(); setReady(true);
    }).catch((e: unknown) => { if (here) setWhy(said(e)); });
    return () => { here = false; s.dispose(); stage.current = null; };
  }, [project, model]);
  useEffect(() => { if (stage.current) stage.current.brush = { material, size, power: 1 }; }, [material, size, ready]);
  const undo = () => { const back = takenBack(painted); if (back) { setGone((g) => [...g, back.stroke]); put(back.painted, true); } };
  const redo = () => { const s = gone.at(-1); if (s) tried(() => { put(withStroke(painted, s), true); setGone((g) => g.slice(0, -1)); }); };
  const names = painted.strokes.map((s, i) => `${s.material} ${painted.strokes.slice(0, i + 1).filter((x) => x.material === s.material).length}`);
  return (
    <div className="paintstage">
      <canvas ref={canvas} aria-label={`${model}, to paint on`} />
      <div className="paintstack">
        <p className="paintnote"><b>Example. Not in your game yet.</b><span>Drag over the model to paint. Drag beside it, or with the right button, to turn it.</span></p>
        {ready && <PaintOutBanner hasUv={hasUv} hasBlender={hasBlender} busy={out.busy} savedNote={out.savedNote} onUnwrap={out.unwrap} onUndo={out.undoSave} />}
        {!ready && !why && <p className="thinking soft"><span className="spin" />Opening the model</p>}
        {why && <p className="notice" role="alert">{why}</p>}
      </div>
      {ready && speed > 0 && <span className="paintspeed">{speed} pictures a second</span>}
      {ready && <div className="paintstrokes" role="group" aria-label="Strokes">{painted.strokes.map((s, i) => <button key={s.id} className="button small" aria-pressed={!s.hidden} title={s.hidden ? 'Show this stroke' : 'Leave this stroke out'} onClick={() => put(shown(painted, s.id, Boolean(s.hidden)), true)}>{names[i]}</button>)}</div>}
      {ready && <div className="paintbar" role="toolbar" aria-label="Brush">
        {PAINTS.map((m) => <button key={m.name} className="button" aria-pressed={m.name === material} title={m.description} onClick={() => setMaterial(m.name)}>{m.name}</button>)}
        <i />
        <button className="button" disabled={!canMore(painted, material, -1)} onClick={() => put(more(painted, material, -1), false)}>A bit less</button>
        <button className="button" disabled={!canMore(painted, material, 1)} onClick={() => put(more(painted, material, 1), false)}>A bit more</button>
        <label>Brush size<input type="range" min={.008} max={.09} step={.002} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
        <label>Age<input type="range" min={0} max={1} step={.02} value={ageOf(painted, material)} onChange={(e) => put(aged(painted, material, Number(e.target.value)), false)} /></label>
        <i />
        <button className="button" disabled={!painted.strokes.length} onClick={undo}>Undo</button>
        <button className="button" disabled={!gone.length} onClick={redo}>Redo</button>
        {hasUv && <><i /><button className="button" disabled={Boolean(out.busy)} onClick={out.save}>{out.busy || 'Save for Blender & Godot'}</button></>}
      </div>}
    </div>
  );
}
