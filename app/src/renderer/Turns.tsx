import { useEffect, useState } from 'react';
import type { TurnNow } from '../shared/types';
import { lasted } from '../shared/lasted';
import { Icon } from './Icon';
import './turns.css';

/** So many of who waits stand in the list; of the rest only how many. */
const SHOWN = 3;

/** Who has this computer now, and who waits for it, as one line until the person opens it. Only what waits for them stands under it by itself. Nothing is there while nobody needs it. */
export function Turns() {
  const [all, setAll] = useState<TurnNow[]>([]), [gone, setGone] = useState<string[]>([]);
  const [, tick] = useState(0);
  useEffect(() => { void window.cairvio.turns.now().then(setAll); return window.cairvio.turns.onChange(setAll); }, []);
  useEffect(() => { if (!all.length) return; const t = setInterval(() => tick((n) => n + 1), 15_000); return () => clearInterval(t); }, [all.length > 0]);
  const [open, setOpen] = useState(false);
  if (!all.length) return null;
  const busy = all.filter((t) => t.state === 'busy'), waits = all.filter((t) => t.state !== 'busy'), yours = all.filter((t) => t.state === 'you');
  const row = (t: TurnNow) => (
    <li key={t.id}>
      {t.state === 'busy' ? <span className="spin" role="img" aria-label="Busy" /> : <span className="dim"><Icon name="clock" size={15} /></span>}
      <span className="name" title={t.what}>{t.what}<small>{t.where} · {t.state === 'busy' ? `for ${lasted(Date.now() - t.since)}` : t.state === 'you' ? 'starts when you’re away' : 'waits its turn'}</small></span>
      {t.state === 'you' && <button className="button small" disabled={gone.includes(t.id)} title="It opens windows on your screen" onClick={() => { setGone((g) => [...g, t.id]); window.cairvio.turns.go(t.id).catch(() => setGone((g) => g.filter((x) => x !== t.id))); }}>Start now</button>}
    </li>
  );
  return (
    <section className="turns" aria-label="Who uses this computer">
      <button className="row" aria-expanded={open} title={all.map((t) => `${t.what}, ${t.where}`).join('\n')} onClick={() => setOpen(!open)}>
        {busy.length ? <span className="spin" role="img" aria-label="Busy" /> : <span className="dim"><Icon name="clock" size={15} /></span>}
        <span className="name">Uses your computer</span><span className="dim">{all.length}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span>
      </button>
      {open ? <><ul>{busy.map(row)}{waits.slice(0, SHOWN).map(row)}</ul>{waits.length > SHOWN && <p className="dim">{waits.length - SHOWN} more {waits.length === SHOWN + 1 ? 'waits' : 'wait'}</p>}</>
        // what the person can let go on is never behind a press
        : yours.length > 0 && <ul>{yours.slice(0, 1).map(row)}</ul>}
    </section>
  );
}
