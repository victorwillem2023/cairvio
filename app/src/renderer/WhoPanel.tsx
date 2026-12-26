import { useEffect, useLayoutEffect, useSyncExternalStore, type CSSProperties } from 'react';
import { Icon } from './Icon';
import { everybody, pressSays, type WhoProps } from './WhoIsHere';
import { ownWhoPanel, WHO_FOLD_KEY, whoFold } from './who-where';
import './whopanel.css';

/** Whether only the faces show. It stays as the person left it, on every page. */
export function useWhoFold() {
  const folded = useSyncExternalStore(whoFold.subscribe, whoFold.get);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (!e.key || e.key === WHO_FOLD_KEY) whoFold.sync(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return { folded, turn: whoFold.toggle, /** How much of the map it covers, with the space around it. */ covers: folded ? 82 : 222 };
}

/** True while the current page renders its own Working together list (such as the map). */
export const usePageHasOwnPanel = () => useSyncExternalStore(ownWhoPanel.subscribe, ownWhoPanel.get);

/** Who works on what lies here: the person, and then everybody else with what they do now. */
export function WhoPanel({ you, fold: { folded, turn }, floating = false, ...who }: WhoProps & { fold: ReturnType<typeof useWhoFold>; /** Floats over any project page, rather than sitting inside the map. */ floating?: boolean }) {
  useLayoutEffect(() => (floating ? undefined : ownWhoPanel.enter()), [floating]);
  if (!who.map.ofTeam.ready) return null;
  return (
    <aside className={`whopanel ${folded ? 'small' : ''} ${floating ? 'floating' : ''}`} data-still aria-label="Who works on this">
      <header><h2>Working together</h2><button type="button" className="tool" aria-expanded={!folded} aria-label={folded ? 'Show what everybody does' : 'Show only the faces'} onClick={turn}><Icon name={folded ? 'back' : 'next'} size={14} /></button></header>
      <ul className="who">
        <li className="whoyou" title={`You: ${you}`}><i>Y</i><span><strong>You</strong><small>{you}</small></span></li>
        {everybody(who).map((o) => <li key={o.key}><button type="button" className={o.now && `is-${o.now}`} style={{ '--hue': o.hue } as CSSProperties} title={pressSays(o)} aria-label={`${o.name}: ${o.says}`} onClick={o.press}><i>{o.face}</i><span><strong>{o.name}</strong><small>{o.says}</small></span></button></li>)}
      </ul>
    </aside>
  );
}
