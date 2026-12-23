import { useEffect, useState } from 'react';
import type { Project, Shipped as One } from '../shared/types';
import { Icon } from './Icon';

const { cairvio } = window;
const day = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });

/** What went to main lately. Each one can be taken back, as a new change with its own checks. */
export function Shipped({ project, onOpen }: { project: Project; onOpen: (id: string) => void }) {
  const [all, setAll] = useState<One[]>([]);
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let here = true;
    void cairvio.shipped.list(project.path).catch(() => []).then((l) => { if (here) setAll(l); });
    return () => { here = false; };
  }, [project.path]);
  if (!all.length) return null;
  const back = async (id: string, later: boolean) => {
    setBusy(true);
    try { onOpen(await cairvio.shipped.back(project.path, id, later)); } catch (e) { setWhy((e as Error).message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')); setBusy(false); }
  };
  return (
    <section className="rest shipped">
      <button className="row" aria-expanded={shown} onClick={() => setShown(!shown)}><span className={shown ? 'flip' : ''}><Icon name="down" /></span><span className="name">Shipped lately <span className="dim">{all.length}</span></span></button>
      {shown && <ul>{all.map((s) => (
        <li key={s.id} className={open === s.id ? 'open' : ''}>
          <button className="row" aria-expanded={open === s.id} onClick={() => { setOpen(open === s.id ? null : s.id); setWhy(''); }}><span className="name">{s.name}</span>{!s.online && <span className="amber">Only on this computer</span>}<span className="dim">{day(s.at)}</span><span className={open === s.id ? 'flip' : ''}><Icon name="down" size={14} /></span></button>
          {open === s.id && (
            <div className="back">
              {s.onTop.length > 0 && <div><p className="soft">Later work changed the same files:</p><ul>{s.onTop.slice(-5).map((t, i) => <li key={i}>{t}</li>)}{s.onTop.length > 5 && <li className="dim">and {s.onTop.length - 5} earlier</li>}</ul></div>}
              <p className="soft">Taking it back becomes a new change with its own plan and checks. Nothing is erased, and you say yes before it goes to main.</p>
              {why && <p className="red">{why}</p>}
              <div className="choices">
                {s.onTop.length > 0 && <button className="button" disabled={busy} onClick={() => void back(s.id, true)}>Take back all of it</button>}
                <button className="button main" disabled={busy} onClick={() => void back(s.id, false)}>{s.onTop.length ? 'Take back only this' : 'Take it back'}</button>
              </div>
            </div>
          )}
        </li>
      ))}</ul>}
    </section>
  );
}
