import { useState } from 'react';
import type { PlanNote } from '../shared/types';
import { pointsOf } from '../shared/planpoints';
import { Icon } from './Icon';
import { useUnsent } from './unsent';
import './planfirst.css';

const { cairvio } = window;

/** Beside the box: for the words that go now, the agent shows its plan before it changes anything. */
export function PlanFirst({ on, onSet }: { on: boolean; onSet: (on: boolean) => void }) {
  return <button type="button" className="opens quiet planfirst" aria-pressed={on} title={on ? 'You see the plan before anything changes. Press again to let it start right away.' : 'See what it will do before it changes anything'} onClick={() => onSet(!on)}><Icon name={on ? 'ok' : 'read'} size={14} /><span className="name">Plan first</span></button>;
}

interface Notes { said: Record<string, string>; more: string }
const some = (n: Notes) => Object.values(n.said).filter((w) => w.trim()).length + (n.more.trim() ? 1 : 0);

/** Goes through a plan that waits: a word at each point the person wants differently, and all of them in one message. */
export function ReviewPlan({ session, plan }: { session: string; plan: string }) {
  const [notes, setNotes, clear] = useUnsent<Notes>(`review ${session}`, () => ({ said: {}, more: '' }));
  const [open, setOpen] = useState(() => some(notes) > 0);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const now = new Set(pointsOf(plan));
  // the plan can change before the notes went: those about a point that is gone still stand here, until they are sent or forgotten
  const points = [...now, ...Object.keys(notes.said).filter((p) => !now.has(p) && notes.said[p]!.trim())], many = some(notes);
  if (!open) return <div className="under"><button className="button" onClick={() => setOpen(true)}><Icon name="change" />Change something first</button><span className="soft">Say it at the points themselves. Nothing is built yet.</span></div>;
  const say = (point: string, want: string) => setNotes({ ...notes, said: { ...notes.said, [point]: want } });
  const send = async () => {
    if (!many || busy) return;
    setBusy(true); setWhy('');
    const all: PlanNote[] = Object.entries(notes.said).map(([point, want]) => ({ point, want }));
    try { await cairvio.planReviewed(session, plan, all, notes.more); clear(); setOpen(false); } catch (e) { setWhy((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '')); } finally { setBusy(false); }
  };
  return (
    <form className="swap reviewplan" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <h3>What do you want differently?</h3>
      <ul>{points.map((p) => {
        const said = notes.said[p] ?? '', wide = at === p || Boolean(said.trim());
        return (
          <li key={p}>
            <button type="button" aria-expanded={wide} onClick={() => setAt(at === p ? null : p)}><span className="name">{p}{!now.has(p) && <span className="dim"> (from an earlier plan)</span>}</span><Icon name="change" size={14} /></button>
            {wide && <input autoFocus={at === p} value={said} onChange={(e) => say(p, e.target.value)} onFocus={() => setAt(p)} placeholder="How do you want it? Or “leave this out”" aria-label={`What you want instead of: ${p}`} />}
          </li>
        );
      })}</ul>
      <div className="own"><input value={notes.more} onChange={(e) => setNotes({ ...notes, more: e.target.value })} placeholder="Something that isn’t in it yet, or about all of it" aria-label="Something that isn’t in the plan, or about all of it" /></div>
      <div className="choices">
        <button type="button" className="button quiet" onClick={() => { clear(); setNotes({ said: {}, more: '' }); clear(); setOpen(false); }}>{many ? 'Forget these' : 'Never mind'}</button>
        <button className="button main" disabled={!many || busy}>{many > 1 ? `Send my ${many} changes` : 'Send my change'}</button>
      </div>
      <p className="soft" role={why ? 'alert' : undefined}>{why || 'You get the whole plan again before anything is built. A yes to this plan leaves your changes out.'}</p>
    </form>
  );
}
