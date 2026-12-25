import { useEffect, useState } from 'react';
import type { Compass } from '../shared/compass';
import type { Brief } from '../shared/types';
import { BriefLines } from './Brief';
import { Icon } from './Icon';
import { said } from './Notes';
import { useUnsent } from './unsent';
import './wanted.css';

const { cairvio } = window;
/** Lines that aren't saved, and the ones that stood on the page when they were begun. */
interface Unsaved { to: Brief; on: Brief | null }
const EMPTY: Brief = { for: '', good: '', not: '' };

/** What the project is, folded in one line. The agents hold every new idea against it. */
export function CompassCard({ project }: { project: string }) {
  const [now, setNow] = useState<Compass | null>(null);
  /** Lines that aren't kept yet: a proposal, or what the person types themselves. */
  const [kept, setKept, clear] = useUnsent<Unsaved | null>(`compass-draft ${project}`, () => null);
  const draft = kept?.to ?? null;
  const [open, setOpen] = useState(Boolean(draft));
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let here = true;
    cairvio.compass.get(project).then((c) => { if (here) setNow(c); }, () => undefined);
    return () => { here = false; };
  }, [project]);
  if (!now) return null;
  const setDraft = (to: Brief, on = kept ? kept.on : now.lines) => setKept({ to, on });
  const drop = () => { setKept(null); clear(); };
  const run = async (what: () => Promise<void>) => { setBusy(true); setWhy(''); try { await what(); } catch (e) { setWhy(said(e)); } setBusy(false); };
  const save = (to: Brief) => run(async () => {
    // what an agent wrote there while the draft waited is never replaced unseen
    const on = kept ? kept.on : now.lines;
    try { setNow(await cairvio.compass.save(project, to, on)); drop(); } catch (e) {
      const fresh = await cairvio.compass.get(project);
      // what they typed stays, and the other lines are the ones that stand there now
      const typed = (['for', 'good', 'not'] as const).filter((k) => to[k] !== (on?.[k] ?? ''));
      setDraft({ ...(fresh.lines ?? to), ...Object.fromEntries(typed.map((k) => [k, to[k]])) }, fresh.lines); setNow(fresh);
      throw e;
    }
  });
  const { lines } = now, whole = (b: Brief | null) => !!b && !!b.for && !!b.good && !!b.not;
  /** One of the three can be missing on the page: then it is a draft, with what is there. */
  const mine = draft ?? (lines && !whole(lines) ? lines : null);
  return (
    <section className="report wanted">
      <div className="head"><button className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><span className="blue"><Icon name="light" /></span><span className="name">What this project is</span><span className="soft cut">{lines ? lines.for : 'Three lines, so your agent can say when an idea doesn’t fit'}</span><span className={open ? 'flip' : ''}><Icon name="down" size={14} /></span></button></div>
      {open && lines && whole(lines) && (!draft || why) && <BriefLines brief={lines} onChange={busy || draft ? undefined : save} />}
      {open && mine && <BriefLines brief={mine} onChange={busy ? undefined : async (to) => setDraft(to)} />}
      {open && (mine || !lines || why) && <div className="idea">
        <p className="soft">{mine ? 'Press a line to change it. Nothing is kept until you save it.' : 'Your agents hold every new idea against these lines, and tell you once when one doesn’t fit. You still decide.'}</p>
        {why && <p className="red" role="alert">{why}</p>}
        <span className="keep-or">{mine
          ? <>{draft && <button className="button small quiet" disabled={busy} onClick={() => { drop(); setWhy(''); }}>Not now</button>}<button className="button small main-one" disabled={busy || !whole(mine)} onClick={() => void save(mine)}>Save</button></>
          : !lines && <><button className="button small quiet" disabled={busy} onClick={() => setDraft(EMPTY)}>Write them myself</button>{now.ready && <button className="button small" disabled={busy} title="It uses a little of your Claude plan" onClick={() => void run(async () => setDraft(await cairvio.compass.guess(project)))}>{busy && <span className="spin" />}{busy ? 'Reading your project' : 'Propose three lines'}</button>}</>}</span>
      </div>}
    </section>
  );
}
