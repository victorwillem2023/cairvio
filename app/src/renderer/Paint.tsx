import { useEffect, useState } from 'react';
import type { Project } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import { PaintBox } from './PaintBox';
import type { SavedNote } from './usePaint';

const { cairvio } = window;

/** The 3D models of a project, to paint on. What is painted here is an example: it is in the game only once the game engine shows it. */
export function Paint({ project, onBack }: { project: Project; onBack: () => void }) {
  const [models, setModels] = useState<string[] | null>(null), [model, setModel] = useState(''), [why, setWhy] = useState('');
  const [savedNote, setSavedNote] = useState<SavedNote | null>(null);
  const refresh = (pick?: string) => {
    void cairvio.paint.models(project.path).then((all) => {
      setModels(all);
      setModel((m) => (pick && all.includes(pick) ? pick : all.includes(m) ? m : all[0] ?? ''));
    }, (e: unknown) => setWhy(said(e)));
  };
  useEffect(() => {
    let here = true;
    setSavedNote(null);
    cairvio.paint.models(project.path).then((all) => { if (here) { setModels(all); setModel((m) => (all.includes(m) ? m : all[0] ?? '')); } }, (e: unknown) => { if (here) setWhy(said(e)); });
    return () => { here = false; };
  }, [project.path]);
  return (
    <main className="main paintpage">
      <header className="top">
        <button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>Paint</h1>
        {models && models.length > 1 && <label className="soft">Model <select value={model} onChange={(e) => { setSavedNote(null); setModel(e.target.value); }}>{models.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>}
        {models?.length === 1 && <span className="soft">{model}</span>}
      </header>
      {why && <p className="notice" role="alert">{why}</p>}
      {!models ? !why && <p className="thinking soft"><span className="spin" />Looking for 3D models</p>
        : model ? <PaintBox key={model} project={project.path} model={model} savedNote={savedNote} onSavedNote={setSavedNote} onModel={refresh} />
        : <div className="empty"><h2>No 3D model here yet</h2><p className="soft">Cairvio paints on models that are in your project as a .glb file. Ask your agent to make one, or export one from Blender into the project.</p></div>}
    </main>
  );
}
