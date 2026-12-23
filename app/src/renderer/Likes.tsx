import { useEffect, useState } from 'react';
import type { LikedLine, LikedPick, LikeKind, Likes as All } from '../shared/types';
import { Icon } from './Icon';
import { said } from './Notes';
import './likes.css';

const { cairvio } = window;
const KINDS: [LikeKind, string][] = [['all', 'Everything'], ['screen', 'Screens'], ['picture', 'Pictures'], ['scene', '3D scenes'], ['sprite', 'Sprites'], ['video', 'Videos'], ['music', 'Music']];
const FIRST = 5;
const date = (at: number) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'long' });
/** True when it is kept. */
type Act = (run: Promise<All>) => Promise<boolean>;

/** What the agents remember about the person's taste, in every project. All of it can be changed or thrown away here. */
export function Likes() {
  const [all, setAll] = useState<All | null>(null);
  const [why, setWhy] = useState('');
  const act: Act = (run) => { setWhy(''); return run.then((l) => { setAll(l); return true; }, (e) => { setWhy(said(e)); return false; }); };
  useEffect(() => { let here = true; cairvio.likes.list().then((l) => { if (here) setAll(l); }, () => undefined); return () => { here = false; }; }, []);
  if (!all) return null;
  const { lines, picks } = all;
  return (
    <section className="likes">
      <h2>What you like, in all your projects</h2>
      <form onSubmit={(e) => { e.preventDefault(); const box = e.currentTarget.elements.namedItem('text') as HTMLInputElement; if (!box.value.trim()) return; void act(cairvio.likes.add(box.value)).then((ok) => { if (ok) box.value = ''; }); }}>
        <input name="text" maxLength={240} placeholder="Add something, like “no pop-ups” or “big, warm letters”" aria-label="Add something you like or don’t like" /><button className="button">Add</button>
      </form>
      <Rows all={lines} row={(l) => <Line key={l.id} l={l} act={act} />} />
      <Rows all={picks} row={(p) => <Pick key={p.id} p={p} act={act} />} />
      <p className="soft">{why || (lines.length || picks.length ? 'It’s kept on this computer and in your own backup. Your agent, and so its AI service, reads what fits the work. From another app that is only why you chose something.' : 'What you pick, turn down and say about it lands here by itself. It’s kept on this computer, and your agent, and so its AI service, reads what fits the work.')}</p>
    </section>
  );
}

function Rows<T>({ all, row }: { all: T[]; row: (t: T) => React.ReactNode }) {
  if (!all.length) return null;
  return <><ul className="liked">{all.slice(0, FIRST).map(row)}</ul>{all.length > FIRST && <details className="more"><summary>{all.length - FIRST} more</summary><ul className="liked">{all.slice(FIRST).map(row)}</ul></details>}</>;
}

const Drop = ({ what, onDrop }: { what: string; onDrop: () => void }) => <button className="tool" title="Throw it away" aria-label={`Throw away: ${what}`} onClick={onDrop}><Icon name="close" size={13} /></button>;

function Line({ l, act }: { l: LikedLine; act: Act }) {
  const [open, setOpen] = useState(false);
  if (open) return (
    <li><form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void act(cairvio.likes.change(l.id, String(f.get('text')), String(f.get('about')) as LikeKind)).then((ok) => { if (ok) setOpen(false); }); }} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <input name="text" autoFocus maxLength={240} defaultValue={l.text} aria-label="What you like" />
      <select name="about" defaultValue={l.about} aria-label="For">{KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select><button className="button">Keep</button>
    </form></li>
  );
  return (
    <li><Icon name="light" size={15} /><button className="grow words" title="Change it" onClick={() => setOpen(true)}>{l.text}{l.heard && <small>You said this in “{l.heard}”</small>}</button>
      {l.about !== 'all' && <span className="tag">{KINDS.find(([k]) => k === l.about)![1]}</span>}<span className="dim">{date(l.at)}</span><Drop what={l.text} onDrop={() => void act(cairvio.likes.drop(l.id))} /></li>
  );
}

function Pick({ p, act }: { p: LikedPick; act: Act }) {
  const [open, setOpen] = useState(false);
  const names = p.not.map((n) => n.name);
  const sum = p.picked.length ? `You picked ${p.picked.map((n) => n.name).join(' and ')}${names.length ? `, not ${names.slice(0, 2).join(' or ')}` : ''}` : names.length ? `You turned down ${names.slice(0, 3).join(', ')}` : `You asked for “${p.said[0]?.text ?? ''}”`;
  return (
    <li className="pick">
      <div><Icon name="studio" size={15} /><button className="grow words" aria-expanded={open} onClick={() => setOpen(!open)}>{p.name}<small>{sum}</small></button><span className="dim">{date(p.at)}</span><Drop what={p.name} onDrop={() => void act(cairvio.likes.drop(p.id))} /></div>
      {open && <ul>
        {[...p.picked.map((n) => ({ ...n, yes: true })), ...p.not.map((n) => ({ ...n, yes: false }))].map((w) => (
          <li key={w.name}><span className={w.yes ? 'green' : 'dim'}><Icon name={w.yes ? 'ok' : 'close'} size={13} /></span><span className="grow">{w.name}{w.idea && <small>{w.idea}</small>}</span>
            <input key={w.why ?? ''} defaultValue={w.why ?? ''} maxLength={240} placeholder={w.yes ? 'Why this one?' : 'Why not?'} aria-label={`${w.yes ? 'Why' : 'Why not'}: ${w.name}`} onBlur={(e) => { if (e.currentTarget.value.trim() !== (w.why ?? '')) void act(cairvio.likes.why(p.id, w.name, e.currentTarget.value)); }} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.value = w.why ?? ''; if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }} /></li>
        ))}
        {p.said.map((a, i) => <li key={i}><span className="dim"><Icon name="talk" size={13} /></span><span className="grow">{a.text}{(a.part || a.shown) && <small>{[a.part && `At ${a.part}`, a.shown && 'with an example'].filter(Boolean).join(', ')}</small>}</span><Drop what={a.text} onDrop={() => void act(cairvio.likes.drop(p.id, a.text))} /></li>)}
      </ul>}
    </li>
  );
}
