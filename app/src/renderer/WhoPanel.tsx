import { useState, type CSSProperties } from 'react';
import { Icon } from './Icon';
import { everybody, pressSays, type WhoProps } from './WhoIsHere';
import './whopanel.css';

const PLACE = 'who-panel';
/** Whether only the faces show. It stays as the person left it. */
export function useWhoFold() {
  const [folded, setFolded] = useState(() => localStorage.getItem(PLACE) === 'small');
  return { folded, turn: () => { localStorage.setItem(PLACE, folded ? 'wide' : 'small'); setFolded(!folded); }, /** How much of the map it covers, with the space around it. */ covers: folded ? 82 : 222 };
}
/** Who works on what lies here, at the right of the map: the person, and then everybody else with what they do now. */
export function WhoPanel({ you, fold: { folded, turn }, ...who }: WhoProps & { fold: ReturnType<typeof useWhoFold> }) {
  if (!who.map.ofTeam.ready) return null;
  return (
    <aside className={`whopanel ${folded ? 'small' : ''}`} data-still aria-label="Who works on this">
      <header><h2>Working together</h2><button className="tool" aria-expanded={!folded} aria-label={folded ? 'Show what everybody does' : 'Show only the faces'} onClick={turn}><Icon name={folded ? 'back' : 'next'} size={14} /></button></header>
      <ul className="who">
        <li className="whoyou" title={`You: ${you}`}><i>Y</i><span><strong>You</strong><small>{you}</small></span></li>
        {everybody(who).map((o) => <li key={o.key}><button className={o.now && `is-${o.now}`} style={{ '--hue': o.hue } as CSSProperties} title={pressSays(o)} aria-label={`${o.name}: ${o.says}`} onClick={o.press}><i>{o.face}</i><span><strong>{o.name}</strong><small>{o.says}</small></span></button></li>)}
      </ul>
    </aside>
  );
}
