import { useState } from 'react';
import type { Brief } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import './likes.css';

const LINES = [['for', 'What it is for'], ['good', 'What good looks like'], ['not', 'What it must not become']] as const;

/** Three lines the agent filled in. A press on one changes it. `onChange` left out: it stands as it is. */
export function BriefLines({ brief, onChange }: { brief: Brief; onChange?: ((to: Brief) => Promise<unknown>) | undefined }) {
  const [at, setAt] = useState<(typeof LINES)[number][0] | null>(null);
  const [why, setWhy] = useState('');
  const keep = (key: 'for' | 'good' | 'not', text: string) => {
    setAt(null); setWhy('');
    if (onChange && text.trim() && text.trim() !== brief[key]) onChange({ ...brief, [key]: text.trim() }).catch((e) => setWhy(said(e)));
  };
  return (
    <dl className="brief">
      {LINES.map(([key, label]) => (
        <div key={key}><dt>{label}</dt><dd>{at === key
          ? <textarea autoFocus rows={2} maxLength={200} defaultValue={brief[key]} aria-label={label} onBlur={(e) => keep(key, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === 'Escape') { e.stopPropagation(); setAt(null); } }} />
          : onChange ? <button title="Change it" onClick={() => setAt(key)}>{brief[key] || <span className="dim">Say it in one sentence</span>}</button> : brief[key]}</dd></div>
      ))}
      {why && <p className="red" role="alert">{why}</p>}
    </dl>
  );
}

/** The brief of a session, under the person's first words. It folds once there is something to look at. */
export function BriefCard({ session, brief, done, folded }: { session: string; brief: Brief; done: boolean; folded: boolean }) {
  const [pressed, setPressed] = useState<boolean | null>(null);
  const open = pressed ?? !folded;
  return (
    <li className="report">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setPressed(!open)}><span className="blue"><Icon name="light" /></span><span className="name">In short</span><span className="soft cut">{open ? (brief.own?.length ? 'As you corrected it' : done ? '' : 'Press a line that isn’t right') : brief.for}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && <BriefLines brief={brief} onChange={done ? undefined : (to) => window.cairvio.brief.correct(session, to)} />}
    </li>
  );
}
