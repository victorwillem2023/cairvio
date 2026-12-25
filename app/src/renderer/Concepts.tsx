import { useEffect, useState } from 'react';
import type { Drawing, Shape } from '../shared/types';
import { changesOf } from '../shared/starting';
import { Icon } from './Icon';
import { Listen } from './Listen';
import { Sketching } from './Sketching';
import { Sheet } from './Studio';
import { Trouble } from './SignIn';

const { cairvio } = window;

/** The drawing that belongs to a session, as it grows. */
export function useDrawing(project: string, id: string | undefined): Drawing | undefined {
  const [d, setD] = useState<Drawing>();
  useEffect(() => {
    if (!id) return;
    let here = true;
    void cairvio.studio.list(project).then((l) => { if (here) setD((now) => (now?.id === id ? now : l.find((x) => x.id === id))); });
    const off = cairvio.studio.onChange((x) => { if (x.id === id) setD(x); });
    return () => { here = false; off(); };
  }, [project, id]);
  return d?.id === id ? d : undefined;
}

/** Where each kind is made, and what it is called there. */
const EDITOR: Record<Shape, string> = { sprite: 'Sprite editor', video: 'Timeline', music: 'Timeline', scene: 'Studio, in 3D', screen: 'Studio', post: 'Studio', story: 'Studio', banner: 'Studio', own: 'Studio' };
/** Three ways a card can look, in the timeline. `asked`: the agent started it for something this work needs. A click opens one large, where it can be changed too. */
export function Concepts({ d, picked, onOpen, asked = false }: { asked?: boolean; d: Drawing; picked: string | undefined; onOpen: (version: string) => void }) {
  const round = d.rounds.findLast((r) => r.versions.some((v) => v.id === picked)) ?? d.rounds.findLast((r) => r.three) ?? d.rounds.at(-1);
  const drawing = d.state === 'drawing';
  const shown = picked ? round?.versions.filter((v) => v.id === picked) ?? [] : round?.versions ?? [];
  return (
    <li className="report concepts">
      <div className="head"><span className="name">{asked ? EDITOR[d.shape] : picked ? 'How it will look' : 'Three ways it can look'}</span>{asked && <span className="soft cut">{d.name}</span>}{drawing ? <span className="teal mark"><span className="spin" />{d.doing ?? 'Starting'}</span> : picked ? <span className="green mark"><Icon name="ok" size={14} />You picked it</span> : shown.length > 0 && <span className="amber mark">{asked ? 'Open one to change or pick it' : 'Open one to pick it'}</span>}</div>
      <ul className={picked ? 'one' : ''}>
        {shown.map((v) => <li key={v.id}><button onClick={() => onOpen(v.id)}><Sheet d={d} v={v} /><span className="words"><strong>{v.name}</strong>{!picked && changesOf(d, v.id).length > 0 && <span className="blue">Changed: {changesOf(d, v.id).at(-1)!.asked}. Open it to pick that one.</span>}<span className="soft">{v.idea}</span></span></button>{d.shape === 'music' && <Listen key={v.stamp} d={d} v={v} />}</li>)}
        {!picked && drawing && round?.three && round === d.rounds.at(-1) && Array.from({ length: Math.max(0, 3 - shown.length) }, (_, i) => <li key={`w${i}`} className="waiting"><Sketching /></li>)}
      </ul>
      {d.state === 'stopped' && <Trouble role="status" why={d.why ?? ''} onAgain={() => void cairvio.studio.redo(d.id).catch(() => undefined)} />}
      {asked && !drawing && !shown.length && d.session && <Again session={d.session} />}
      {d.state === 'stopped' && !shown.length && d.session && !asked && <Draw session={d.session} />}
    </li>
  );
}

/** What the agent asked for came to nothing: once more, or the work goes on with the person's words. */
function Again({ session }: { session: string }) {
  const [why, setWhy] = useState('');
  return <div className="under"><button className="button" onClick={() => { setWhy(''); cairvio.concepts.again(session).catch((e: Error) => setWhy(e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''))); }}><Icon name="change" />Try again</button><span className="soft">{why || 'Nothing was drawn. Or say below how to go on without it.'}</span></div>;
}

/** Offered under a plan as long as nothing is drawn for it, and when the drawing came to nothing. */
export function Draw({ session }: { session: string }) {
  const [why, setWhy] = useState('');
  return <div className="under"><button className="button" onClick={() => cairvio.concepts.draw(session).catch((e: Error) => setWhy(e.message))}><Icon name="studio" />Show me three ways it can look</button><span className="soft">{why || 'For a card with a screen in it. Takes a few minutes.'}</span></div>;
}
