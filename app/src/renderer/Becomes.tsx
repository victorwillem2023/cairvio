import { useEffect, useState } from 'react';
import { BECOMES, becomesOf, type Becomes, type BecomesNow } from '../shared/becomes';
import { Icon } from './Icon';
import { Menu, type Item } from './Menu';
import { said } from './Notes';
import './becomes.css';

const { cairvio } = window;
/** The five things words can become, with the word that says the same. */
export const BECOMES_ITEMS: Item[] = BECOMES.map((b) => ({ value: b.kind, label: b.name, mark: <Icon name={b.icon} />, after: b.word }));

/** Under the first words of new work: what the agent makes of them. A press changes it, as long as nothing is committed. */
export function BecomesLabel({ session, done }: { session: string; done: boolean }) {
  const [now, setNow] = useState<BecomesNow | null>(null);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    const read = () => void cairvio.becomes.get(session).then((b) => { if (here) setNow(b); }, () => undefined);
    setNow(null); setWhy(''); read();
    const off = cairvio.becomes.onChange((id) => { if (id === session) read(); });
    return () => { here = false; off(); };
  }, [session]);
  const b = becomesOf(now?.kind);
  if (!now || !b || done) return null;
  return (
    <li className="becomes">
      <Menu label="Making this" className="button small" items={BECOMES_ITEMS} value={now.kind} onPick={(kind) => { setWhy(''); cairvio.becomes.pick(session, kind as Becomes).catch((e) => setWhy(said(e))); }}><Icon name={b.icon} size={14} /><span>Making this: <strong>{b.as}</strong></span><Icon name="down" size={14} /></Menu>
      {(why || now.why) && <span className={why ? 'red' : 'soft'} {...(why ? { role: 'alert' } : {})}>{why || now.why}</span>}
    </li>
  );
}
