import { useEffect, useMemo, useState } from 'react';
import { lookIn, type MapNow } from '../shared/partmap';
import { helperName, rolesNow, type Helper } from '../shared/roles';
import type { SessionInfo } from '../shared/types';
import { callInBar } from './callin';
import { useBaseHands } from './hands';
import { said } from './Notes';
import { Into } from './slots';
import { staffOf, teamCan } from './TeamHands';
import { useMapInk } from './useMapInk';
import { useTeam } from './useTeam';
import { WhoIsHere } from './WhoIsHere';

const { cairvio } = window;
const run = async <T,>(what: () => Promise<T>): Promise<T | undefined> => { try { return await what(); } catch { return undefined; /* the row of agents stays away then, and the page itself still works */ } };

/** The agents of a project on the pages that have no map: they stand in the same bar, and can be called there too. */
export function Everywhere({ project, sessions, page, onSession, onMap }: { project: string; sessions: readonly SessionInfo[]; /** The page brings its own agents. */ page: boolean; onSession: (id: string) => void; onMap: () => void }) {
  const [now, setNow] = useState<{ of: string; map: MapNow } | null>(null), ink = useMapInk(project, run), { team, change: changeTeam, ...ofTeam } = useTeam({ project, run, tell: () => undefined, hush: () => undefined, pace: '' });
  useEffect(() => { let here = true; void run(() => cairvio.map.get(project)).then((map) => { if (here && map) setNow({ of: project, map }); }); return () => { here = false; }; }, [project, page]);
  const map = now?.of === project ? now.map : null, pieces = useMemo(() => map?.pieces ?? [], [map]), looked = useMemo(() => lookIn(pieces), [pieces]), game = map?.game ?? false;
  useBaseHands(!map || !ofTeam.ready ? null : {
    things: [], picked: [], roles: rolesNow(game, team), staff: staffOf({ game, team }),
    can: { ...teamCan({ game, team, changeTeam, ofTeam }), call: async (d) => {
      const by = d.role as Helper;
      let id: string;
      try { id = await cairvio.mapInk.call(project, { role: by, words: d.text, on: [] }); } catch (e) { throw Error(said(e)); }
      return { say: `${helperName(by, game, team).replace(/^./, (c) => c.toUpperCase())} answers on your map`, undo: () => cairvio.mapInk.change(project, { drop: id }) };
    } },
  });
  return page || !map ? null : <Into name="tools"><WhoIsHere map={{ team, game, ink, looked, pieces, ofTeam }} sessions={sessions} you="Here, on this page" onCall={callInBar} onMark={onMap} onSession={onSession} /></Into>;
}
