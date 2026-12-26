import { useEffect, useState } from 'react';
import type { MapMark } from '../shared/mapink';
import { Drawn3dRow } from './Drawn3dRow';
import type { Done } from './hands';
import { said } from './Notes';
import { pageDrawn, promptDrawn, saveDrawn, stepDrawn, useDrawn } from './useDrawn';
import { buildDrawn, raiseDrawn, useBlender } from './useDrawn3d';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;

/** What can be done with something that was drawn. The buttons have the words that people say, so they can be said too. */
export function DrawnRow({ map, m }: { map: PartMapNow; m: MapMark }) {
  const project = map.project!, { change } = map.ink, { thing, saved, paged, read } = useDrawn(project, m), blender = useBlender(), [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  useEffect(() => {
    if (!m.of) return;
    const stop = window.cairvio.onSessions(() => void read()), focus = () => void read();
    window.addEventListener('focus', focus);
    return () => { stop(); window.removeEventListener('focus', focus); };
  }, [m.of, read]);
  const back = (d: Done) => void Promise.resolve(d.undo?.()).then(read, (e: unknown) => map.tell(said(e)));
  const run = (what: Promise<Done>) => { setBusy(true); setWhy(''); void what.then(async (d) => { await read(); map.tell(`${d.say}.`, d.undo && (() => back(d))); }).catch((e: unknown) => setWhy(said(e))).finally(() => setBusy(false)); };
  const step = thing?.now ?? 0, last = (thing?.steps.length ?? 1) - 1, to = (n: number) => run(stepDrawn(thing, n, m, change));
  return <>
    <div className="drawnrow" role="group" aria-label="Use this drawing">
      <button className="button" disabled={busy} onClick={() => run(promptDrawn(project, m, change))}>Add to my prompt</button>
      <button className="button" disabled={busy || saved} title={thing?.files ? thing.files.svg : 'In the folder drawings of your project'} onClick={() => run(saveDrawn(project, m, change))}>{saved ? 'Saved' : thing?.files ? 'Save again' : 'Save it'}</button>
      {paged ? <button className="button" disabled={busy} title={thing!.page!.file} onClick={() => { setWhy(''); void cairvio.drawn.show(project, thing!.id).catch((e: unknown) => setWhy(said(e))); }}>Open the page</button> : <button className="button" disabled={busy} title="One file in the folder drawings of your project, that opens in any browser" onClick={() => run(pageDrawn(project, m, change))}>{thing?.page ? 'Update the page' : 'Make a page'}</button>}
      {last > 0 && <span className="drawnsteps"><button className="tool" aria-label="How it was before" title="How it was before" disabled={busy || step === 0} onClick={() => to(step - 1)}>‹</button><small>{step + 1} of {last + 1}</small><button className="tool" aria-label="How it was after" title="How it was after" disabled={busy || step === last} onClick={() => to(step + 1)}>›</button></span>}
    </div>
    <Drawn3dRow blender={blender} busy={busy} thing={thing} onRaise={() => run(raiseDrawn(project, m, change))} onBuild={() => run(buildDrawn(project, m, change))} />
    {why && <p className="amber" role="alert">{why}</p>}
  </>;
}
