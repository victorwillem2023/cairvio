import { useCallback, useEffect, useState } from 'react';
import { NO_INK, type Called, type InkChange, type MapInk } from '../shared/mapink';
import type { Helper } from '../shared/roles';

const { cairvio } = window;
/** What is marked on the map of a project, and who is answering now. `run`: does it, and says why when it didn't work. */
export function useMapInk(project: string | undefined, run: <T>(what: () => Promise<T>) => Promise<T | undefined>) {
  const [at, setAt] = useState<{ of: string; ink: MapInk } | null>(null);
  useEffect(() => {
    if (!project) return;
    let here = true;
    const off = cairvio.mapInk.onChange((now) => { if (now.project === project) setAt({ of: project, ink: now.ink }); });
    void run(async () => { const ink = await cairvio.mapInk.get(project); if (here) setAt({ of: project, ink }); });
    return () => { here = false; off(); };
  }, [project]);
  const ink = at && at.of === project ? at.ink : NO_INK;
  return {
    ink, /** It was read. */ ready: at?.of === project,
    change: useCallback((c: InkChange) => run(() => cairvio.mapInk.change(project!, c)), [project]),
    ask: (ids: string[], by: Helper, seen?: Record<string, string>) => run(() => cairvio.mapInk.ask(project!, ids, by, seen)),
    call: (asked: Called) => run(() => cairvio.mapInk.call(project!, asked)),
    look: () => run(() => cairvio.mapInk.look(project!)),
    stop: () => run(() => cairvio.mapInk.stop(project!)),
  };
}
export type MapInkNow = ReturnType<typeof useMapInk>;
