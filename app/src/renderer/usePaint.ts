import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Done } from './hands';
import { said } from './Notes';
import type { PaintStage } from './paintstage';

const { cairvio } = window;
export interface SavedNote { text: string; undo: () => unknown }

/** Bakes the painted model to textures and writes `<model name> painted.glb` beside it, with one undo. */
export async function savePainted(project: string, model: string, bake: () => Promise<Uint8Array>): Promise<Done & { file: string }> {
  const glb = await bake();
  const { file } = await cairvio.paint.save(project, model, glb);
  return { file, say: `Saved in your project as ${file}`, made: file, undo: () => cairvio.paint.unsave(project, model) };
}

/** Runs Blender without a window to make a UV-unwrapped copy beside the model, with one undo. */
export async function unwrapModel(project: string, model: string): Promise<Done & { file: string }> {
  const { file } = await cairvio.paint.unwrap(project, model);
  return { file, say: `Made a copy with a UV layout: ${file}`, made: file, undo: () => cairvio.paint.ununwrap(project, file) };
}

interface OutOptions {
  savedNote?: SavedNote | null;
  onSavedNote?: (note: SavedNote | null) => void;
  onModel?: (pick?: string) => void;
}

/** Holds the save / Blender-unwrap actions and their undo for one open model on the Paint stage. */
export function usePaintOut(project: string, model: string, stage: RefObject<PaintStage | null>, setWhy: (s: string) => void, opts: OutOptions = {}) {
  const [busy, setBusy] = useState(''), [localNote, setLocalNote] = useState<SavedNote | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const savedNote = opts.onSavedNote ? (opts.savedNote ?? null) : localNote;
  const setNote = opts.onSavedNote ?? setLocalNote;

  const run = async (label: string, work: () => Promise<void>) => {
    if (busy) return;
    setWhy(''); setBusy(label);
    try { await work(); } catch (e) { if (alive.current) setWhy(said(e)); } finally { if (alive.current) setBusy(''); }
  };
  const save = () => void run('Baking textures…', async () => {
    if (!stage.current) return;
    const done = await savePainted(project, model, () => stage.current!.bake());
    if (!alive.current) return;
    setNote({ text: done.say, undo: done.undo! });
    opts.onModel?.();
  });
  const unwrap = () => void run('Making UV layout…', async () => {
    const done = await unwrapModel(project, model);
    if (!alive.current) return;
    setNote({ text: done.say, undo: done.undo! });
    opts.onModel?.(done.file);
  });
  const undoSave = () => void run('Taking it back…', async () => {
    if (!savedNote) return;
    await savedNote.undo();
    if (!alive.current) return;
    setNote(null);
    opts.onModel?.();
  });
  return { busy, savedNote, save, unwrap, undoSave };
}
