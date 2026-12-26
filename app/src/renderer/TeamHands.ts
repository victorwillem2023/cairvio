import { helperName, here, rolesAll, rolesNow, type Helper } from '../shared/roles';
import type { Named } from '../shared/sounds-like';
import { useHands, type Done, type Hands } from './hands';
import type { PartMapNow } from './usePartMap';

/** What of a project is needed to say something about its team. */
export type TeamHere = Pick<PartMapNow, 'game' | 'team' | 'changeTeam'> & { ofTeam: Pick<PartMapNow['ofTeam'], 'idea' | 'wayBack'> };
/** Everybody in the team, also who is paused: those can be woken out loud. */
export const staffOf = (map: Pick<PartMapNow, 'game' | 'team'>): Named[] => rolesAll(map.game, map.team);
/** What can be said about the team itself, on every page that shows it. `onAdded`: somebody new is there. */
export function teamCan(map: TeamHere, onAdded?: (id: Helper) => void): Pick<Hands['can'], 'agent' | 'staff'> {
  const sure = <T,>(v: T | undefined): T => { if (v === undefined) throw Error('That didn’t work.'); return v; };
  const way = () => { const undo = map.ofTeam.wayBack(); return undo ? { undo } : {}; };
  return {
    agent: async (d): Promise<Done> => {
      const words = await map.ofTeam.idea(d.text), team = sure(await map.changeTeam({ own: words })), id = here(team).find((m) => m.name === words.name)!.id;
      onAdded?.(id);
      return { say: `“${words.name}” is in your team now. ${words.does.split(/(?<=[.!?])\s/)[0]!}`, ...way() };
    },
    staff: async (d): Promise<Done> => {
      const of = d.role as Helper, name = helperName(of, map.game, map.team).replace(/^t/, 'T');
      if (d.to === 'rename') { const to = d.name?.trim().replace(/[.!?]+$/, '').slice(0, 40); if (!to) throw Error(`What should ${name} be called?`); sure(await map.changeTeam({ set: of, name: to })); return { say: `${name} is called “${to}” now`, ...way() }; }
      if (d.to === 'out') { sure(await map.changeTeam({ out: of })); return { say: `${name} is out of your team`, ...way() }; }
      sure(await map.changeTeam({ pause: of, on: d.to === 'pause' }));
      return { say: d.to === 'pause' ? `${name} is paused` : `${name} is back at work`, ...way() };
    },
  };
}
/** The Team page, out loud. */
export function useTeamHands(map: PartMapNow, onAdded: (id: Helper) => void) {
  useHands(!map.ofTeam.ready ? null : { things: [], picked: [], roles: rolesNow(map.game, map.team), staff: staffOf(map), can: teamCan(map, onAdded) });
}
