import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { agentNow, listed, type AgentNow } from '../shared/agent-now';
import { here, rolesNow, type Helper } from '../shared/roles';
import { partsAfter } from '../shared/team';
import type { SessionInfo } from '../shared/types';
import { Icon } from './Icon';
import type { PartMapNow } from './usePartMap';
import { hueOf } from './useTeam';
import './whoishere.css';

const FACES = 4, FIRST = ['busy', 'next', 'asks', 'offers'];
export interface WhoProps {
  map: PartMapNow; sessions: readonly SessionInfo[];
  /** What the person does now. */ you: string;
  /** Calls somebody. */ onCall: (id: Helper) => void;
  /** Opens what it says. */ onMark: (mark: NonNullable<AgentNow['mark']>) => void;
  onSession: (id: string) => void;
}
export interface One { key: string; name: string; face: ReactNode; hue: string; now: string; says: string; calls: boolean; press: () => void }
/** One letter, or two when somebody else starts with the same one. */
const letters = (name: string, all: string[]) => { const [a, b = ''] = name; return all.filter((n) => n[0]!.toLowerCase() === a!.toLowerCase()).length > 1 ? a!.toUpperCase() + b : a!.toUpperCase(); };

/** The agents and the talks that run, with what each does. Who is at work or waits for the person comes first. */
export function everybody({ map, sessions, onCall, onMark, onSession }: Omit<WhoProps, 'you'>): One[] {
  const { team, game, ink: { ink }, looked, pieces } = map;
  const roles = rolesNow(game, team), names = roles.map((r) => r.name), rank = (o: One) => (FIRST.indexOf(o.now) + 1 || 9);
  const agents = here(team).map((m): One => {
    const { name } = roles.find((r) => r.id === m.id)!, now = agentNow(ink, m.id, (k) => looked.of.get(k)?.name), after = partsAfter(m, pieces).map((p) => p.name);
    return { key: m.id, name, face: letters(name, names), hue: hueOf(m.id, team), now: now?.is ?? '', says: now?.says ?? (after.length ? `Looks after ${listed(after)}` : 'Ready when you call'), calls: !now?.mark, press: () => (now?.mark ? onMark(now.mark) : onCall(m.id)) };
  });
  const talks = sessions.filter((s) => !s.closed && (s.state === 'working' || s.state === 'needs-you')).map((s): One => ({ key: s.id, name: s.title, face: <Icon name="talk" size={13} />, hue: '#9a9aa6', now: s.state === 'working' ? 'busy' : 'asks', says: s.state === 'working' ? 'At work in its own talk' : 'Waits for you', calls: false, press: () => onSession(s.id) }));
  // the order of the team stays, apart from who is at work or waits for the person
  return [...agents, ...talks].sort((a, b) => rank(a) - rank(b));
}
/** What pressing somebody does, in words. */
export const pressSays = (o: One) => (o.calls ? `Call the ${o.name.toLowerCase()}` : `${o.name}: ${o.says}`);

/** Who works along, as a row of faces: who is busy stands first. The whole list, with what everybody does, opens above it. */
export function WhoIsHere({ map, sessions, you, onCall, onMark, onSession }: WhoProps) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  if (!map.ofTeam.ready) return null;
  const all = everybody({ map, sessions, onCall, onMark, onSession }), shown = all.slice(0, FACES), more = all.length - shown.length;
  const press = (o: One) => { setOpen(false); o.press(); };
  return (
    <div className="who" ref={box} data-still role="group" aria-label="Who works with you" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      {shown.map((o) => <button key={o.key} type="button" className={`whoface ${o.now && `is-${o.now}`}`} style={{ '--hue': o.hue } as CSSProperties} title={pressSays(o)} aria-label={`${o.name}: ${o.says}`} onClick={() => press(o)}><i>{o.face}</i></button>)}
      <button type="button" className="whomore" aria-expanded={open} aria-label="Everybody, and what they do now" title="Everybody, and what they do now" onClick={() => setOpen(!open)}>{more > 0 ? `+${more}` : <Icon name="more" size={14} />}</button>
      {open && <ul className="wholist">
        <li className="whoyou"><i>Y</i><span><strong>You</strong><small>{you}</small></span></li>
        {all.map((o) => <li key={o.key}><button type="button" className={o.now && `is-${o.now}`} style={{ '--hue': o.hue } as CSSProperties} onClick={() => press(o)}><i>{o.face}</i><span><strong>{o.name}</strong><small>{o.says}</small></span></button></li>)}
      </ul>}
    </div>
  );
}
