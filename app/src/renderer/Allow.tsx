import { useEffect, useState } from 'react';
import type { Allowing, AllowPlan, Gauge, LooseRule, OldOnes, Project, Source } from '../shared/types';
import { Icon } from './Icon';
import { Markdown } from './Markdown';

const { cairvio } = window;
const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
const day = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const COLOUR = { good: 'green', look: 'amber', no: 'red' } as const;
/** Does something for the page, and shows the page as it is afterwards. */
type Act = (run: () => Promise<Allowing | string>) => Promise<boolean>;

/** What the app reaches outside itself, the limits it stays under, and the names of its parts, in one place. */
export function Allow({ project, onSession, onBack }: { project: Project; onBack: () => void; onSession: (id: string) => void }) {
  const [all, setAll] = useState<Allowing | null>(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const act: Act = async (run) => {
    setBusy(true); setWhy('');
    try { const got = await run(); if (typeof got === 'string') onSession(got); else setAll(got); return true; } catch (e) { setWhy(said(e)); return false; } finally { setBusy(false); }
  };
  useEffect(() => {
    let here = true;
    cairvio.allow.get(project.path).then((a) => { if (!here) return; setAll(a); if (a.measuring) void act(() => cairvio.allow.measure(project.path)); }, (e) => { if (here) setWhy(said(e)); });
    return () => { here = false; };
  }, [project.path]);
  const top = <header className="top"><button className="tool" aria-label="Back to the project" onClick={onBack}><Icon name="back" /></button><h1>What it may do</h1></header>;
  if (!all) return <main className="main">{top}{why && <div className="scroll"><div className="column wide"><p className="notice">{why}</p></div></div>}</main>;
  return (
    <main className="main" data-by-hand>{top}
      <div className="scroll"><div className="column wide may">
        {(why || all.why) && <p className="notice" role="alert">{why || all.why}</p>}
        {!all.on ? <p className="soft">Switch Cairvio on in Settings first. Then this shows what your app reaches, and what it may.</p> : <>
          {all.loose.map((l) => (
            <section key={l.session} className="report open waits"><div className="head"><span className="amber"><Icon name="alert" size={15} /></span><span className="name">{l.rules.length === 1 ? 'A rule waits for your yes' : `${l.rules.length} rules wait for your yes`}</span><span className="soft note-of">{l.title}</span><button className="button small" onClick={() => onSession(l.session)}>Open it</button></div>
              <div className="body"><Looser rules={l.rules} /></div></section>
          ))}
          <Outside all={all} project={project} act={act} busy={busy} />
          <Limits all={all} project={project} act={act} busy={busy} />
          <Parts all={all} project={project} act={act} busy={busy} />
        </>}
      </div></div>
    </main>
  );
}

/** Rules before and after, one under the other. */
export function Looser({ rules }: { rules: LooseRule[] }) {
  return <ul className="looser">{rules.map((r) => <li key={r.id}><span>{r.say}</span>{r.before !== undefined && <b className="dim">{r.before}</b>}{r.after !== undefined && <><Icon name="right" size={13} /><b className="amber">{r.after}</b></>}</li>)}</ul>;
}

const ROW = 62;
/** The app in the middle, with a line to everything it uses. The lines run between two columns, so none can cross a name. */
function Outside({ all, project, act, busy }: { all: Allowing; project: Project; act: Act; busy: boolean }) {
  const [id, setId] = useState<string | null>(null);
  const { sources } = all;
  const data = sources.filter((s) => s.kind === 'data'), web = sources.filter((s) => s.kind === 'web');
  const half = Math.ceil(sources.length / 2);
  // with one kind only, both sides are used
  const [left, right] = data.length && web.length ? [data, web] : [sources.slice(half), sources.slice(0, half)];
  const high = Math.max(left.length, right.length, 2) * ROW;
  const y = (i: number, n: number) => high / 2 + (i - (n - 1) / 2) * ROW;
  const open = sources.find((s) => s.id === id);
  if (!sources.length) return <section className="report"><div className="nothing"><span className="green"><Icon name="lock" size={22} /></span><strong>Your app uses nothing from outside</strong></div></section>;
  const side = (list: Source[], at: 'left' | 'right') => (
    <ul className={at} style={{ height: high }}>{list.map((s, i) => (
      <li key={s.id} style={{ top: y(i, list.length) }}>
        <button className={s.tone} aria-expanded={id === s.id} onClick={() => setId(id === s.id ? null : s.id)}>
          <span className={COLOUR[s.tone]}><Icon name={s.kind === 'web' ? 'web' : 'data'} size={16} /></span>
          <span className="duo"><strong>{s.name}</strong><small>{s.say}</small></span>
        </button>
      </li>
    ))}</ul>
  );
  const lines = (list: Source[], from: 0 | 100) => list.map((s, i) => <path key={s.id} className={`${s.tone} ${id === s.id ? 'on' : ''}`} d={`M50 ${high / 2} C${from ? 76 : 24} ${high / 2} ${from ? 74 : 26} ${y(i, list.length)} ${from} ${y(i, list.length)}`} />);
  return (
    <section className="report outside" aria-label="What your app uses">
      <div className="web-of">
        {side(left, 'left')}
        <div className="middle" style={{ height: high }}>
          <svg viewBox={`0 0 100 ${high}`} preserveAspectRatio="none" aria-hidden="true">{lines(left, 0)}{lines(right, 100)}</svg>
          <span className="app"><b>{project.name[0]?.toUpperCase()}</b><small>{project.name}</small></span>
        </div>
        {side(right, 'right')}
      </div>
      {open && <One key={open.id} s={open} all={all} project={project} act={act} busy={busy} />}
    </section>
  );
}

function One({ s, all, project, act, busy }: { s: Source; all: Allowing; project: Project; act: Act; busy: boolean }) {
  const [plan, setPlan] = useState<{ all: boolean; plan: AllowPlan } | null>(null);
  const others = all.sources.filter((x) => x.id !== s.id && x.can.includes('allow')).length;
  const show = (every: boolean) => act(async () => { setPlan({ all: every, plan: await cairvio.allow.plan(project.path, every ? null : s.id) }); return all; });
  const start = (what: 'look' | 'out') => void act(() => cairvio.allow.source(project.path, s.id, what));
  const licence = s.may === 'free' ? 'Only for you, so it needs no yes' : s.may === 'none' ? 'Your app takes nothing from it' : s.licence;
  const yes = plan && <button className="button main" disabled={busy || Boolean(all.why)} onClick={() => void act(() => cairvio.allow.yes(project.path, plan.all ? null : s.id, plan.plan.stamp)).then((ok) => { if (ok) setPlan(null); })}>Yes, allow {plan.all ? 'them all' : 'it'}</button>;
  return (
    <div className="facts-of" aria-live="polite">
      <dl>
        {s.parts.length > 0 && <div><dt>Used by</dt><dd>{s.parts.slice(0, 5).map((p) => <span key={p} className="tag">{p}</span>)}{s.parts.length > 5 && <span className="soft">and {s.parts.length - 5} more</span>}</dd></div>}
        {s.hosts.length > 0 && <div><dt>Goes to</dt><dd>{s.hosts.map((h) => <span key={h.host} className={h.ok ? 'green' : 'amber'}><Icon name={h.ok ? 'ok' : 'clock'} size={14} />{h.host}</span>)}</dd></div>}
        {s.files.length > 0 && <div><dt>Files</dt><dd>{s.files.slice(0, 4).map((f) => <span key={f} className="tag">{f.split('/').at(-1)}</span>)}{s.files.length > 4 && <span className="soft">and {s.files.length - 4} more</span>}</dd></div>}
        <div><dt>Licence</dt><dd>{licence ? <span>{licence}</span> : <span className="amber">Nobody looked</span>}{s.terms && <Markdown text={`[The page that says so](${s.terms})`} />}</dd></div>
        {s.credit && <div><dt>Asks for</dt><dd><span>“{s.credit}” shown in your app</span></dd></div>}
      </dl>
      {plan ? (
        <div className="writes">
          <p>{plan.plan.left ? `This is written in your project. ${plan.plan.left} ${plan.plan.left === 1 ? 'other service still waits' : 'other services still wait'}${all.listed ? '' : ', and Cairvio stops new work until you answer'}.` : 'This is written in your project, as one commit.'}</p>
          <pre>{plan.plan.gone.map((l, i) => <span key={`a${i}`} className="gone">{l}{'\n'}</span>)}{plan.plan.came.map((l, i) => <span key={`b${i}`} className="came">{l}{'\n'}</span>)}</pre>
          <div className="choices"><button className="button" disabled={busy} onClick={() => setPlan(null)}>Not now</button>{!all.listed && others > 0 && !plan.all && <button className="button" disabled={busy} onClick={() => void show(true)}>Allow all it uses today</button>}{yes}</div>
        </div>
      ) : (
        <div className="choices">
          {s.can.includes('out') && <button className="button" disabled={busy} onClick={() => start('out')}>Take it out</button>}
          {s.can.includes('look') && <button className={`button ${s.can.includes('allow') ? '' : 'main'}`} disabled={busy} onClick={() => start('look')}>Look it up for me</button>}
          {s.can.includes('allow') && <button className="button main" disabled={busy} onClick={() => void show(false)}>Allow it</button>}
        </div>
      )}
    </div>
  );
}

const NAME = { weight: 'Page weight', speed: 'Ready to use', size: 'Longest file' } as const;
const OLD: Record<OldOnes['id'], [name: string, none: string]> = { layers: ['Mixed-up parts', 'No part uses one it shouldn’t'], sizes: ['Files too big', 'No file is too big'], copies: ['Code twice', 'Nothing is there twice'], unused: ['Unused code', 'Everything is used'] };
const amount = (n: number, unit: string) => (unit === 'ms' ? (n >= 1000 ? `${Math.round(n / 100) / 10} s` : `${Math.round(n)} ms`) : `${Math.round(n)} ${unit}`);

/** A half circle that fills up to the limit. Without a measurement it stays empty, and says so. */
function Dial({ g }: { g: Gauge }) {
  const full = g.value !== undefined && g.limit ? Math.min(1, g.value / g.limit) : 0;
  const tone = g.value === undefined || g.stale || !g.limit ? 'dim' : g.value > g.limit ? 'amber' : 'green';
  return (
    <span className={`dial ${tone}`}>
      <svg viewBox="0 0 120 66" aria-hidden="true"><path className="track" d="M10 60a50 50 0 0 1 100 0" pathLength="100" />{full > 0 && <path className="fill" d="M10 60a50 50 0 0 1 100 0" pathLength="100" strokeDasharray={`${full * 100} 200`} />}</svg>
      <b>{g.value === undefined ? '?' : amount(g.value, g.unit)}</b>
    </span>
  );
}

function Limits({ all, project, act, busy }: { all: Allowing; project: Project; act: Act; busy: boolean }) {
  const [open, setOpen] = useState<Gauge['id'] | OldOnes['id'] | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const gauge = all.gauges.find((g) => g.id === open), old = all.old.find((o) => o.id === open);
  const measured = all.gauges.find((g) => g.at)?.at;
  const slow = async (run: () => Promise<Allowing>) => { setMeasuring(true); await act(run); setMeasuring(false); };
  const working = measuring || all.measuring;
  const most = (g: Gauge) => (g.value === undefined ? g.note ?? 'Not measured yet' : g.stale ? 'Your app changed since' : g.limit ? `${g.value > g.limit ? 'the most is' : 'of'} ${amount(g.limit, g.unit)}` : 'No limit yet');
  return (
    <section className="report limits" aria-label="Limits">
      <div className="head"><span className="name">Limits</span><span className="soft note-of">{working ? <><span className="spin" />Building and timing your app</> : measured ? `Measured on ${day(measured)}` : ''}</span>
        {all.gauges.some((g) => g.id !== 'size') && <button className="button small" disabled={busy || working} onClick={() => void slow(() => cairvio.allow.measure(project.path))}>Measure now</button>}</div>
      <ul className="dials">
        {all.gauges.map((g) => <li key={g.id}><button aria-expanded={open === g.id} disabled={!g.rows.length} onClick={() => setOpen(open === g.id ? null : g.id)}><Dial g={g} /><strong>{NAME[g.id]}</strong><small>{most(g)}</small></button></li>)}
      </ul>
      {gauge && <div className="unfold">
        <ul className="gaugebars">{gauge.rows.map((r) => <li key={r.name}><span className="duo">{r.name}</span><i><b className={r.limit && r.value! > r.limit ? 'over' : ''} style={{ width: `${Math.min(100, (r.value ?? 0) / Math.max(...gauge.rows.map((x) => Math.max(x.value ?? 0, x.limit ?? 0))) * 100)}%` }} />{r.limit !== undefined && <u style={{ left: `${r.limit / Math.max(...gauge.rows.map((x) => Math.max(x.value ?? 0, x.limit ?? 0))) * 100}%` }} />}</i><span>{amount(r.value!, gauge.unit)}</span></li>)}</ul>
        {gauge.take && <div className="choices"><ul className="looser">{gauge.rows.map((r) => <li key={r.name}><span>Limit for {r.name}</span><b className="dim">{r.limit ? amount(r.limit, 'ms') : 'none'}</b><Icon name="right" size={13} /><b>{amount(r.next!, 'ms')}</b></li>)}</ul><button className="button" title="Cairvio times your app once more, so the new limit can differ a little." disabled={busy || working || Boolean(all.why)} onClick={() => void slow(() => cairvio.allow.take(project.path, 'speed'))}>Take today as the new limit</button></div>}
      </div>}
      <h2>Old exceptions <small>These only go down</small></h2>
      <ul className="olds">
        {all.old.map((o) => <li key={o.id}><button aria-expanded={open === o.id} disabled={!o.items?.length} onClick={() => setOpen(open === o.id ? null : o.id)}>
          <b className={!o.items ? 'dim' : o.items.length ? 'amber' : 'green'}>{o.items ? o.items.length : '?'}</b><span className="duo"><strong>{OLD[o.id][0]}</strong>{under(o) && <small>{under(o)}</small>}</span><Steps was={o.was} />
        </button></li>)}
      </ul>
      {old?.items && <div className="unfold">
        {old.now !== undefined && <div className="choices"><ul className="looser"><li><span>Accepted</span><b className="dim">{old.items.length}</b><Icon name="right" size={13} /><b className="green">{old.now}</b></li></ul><button className="button" disabled={busy || working || Boolean(all.why)} onClick={() => void slow(() => cairvio.allow.take(project.path, 'unused'))}>Take today as the new limit</button></div>}
        <ul className="ones">{old.items.slice(0, 12).map((i) => <li key={i.id}><span className="duo"><strong>{i.say}</strong><small>{i.where.join(old.id === 'layers' ? ' uses ' : ' and ')}</small></span><button className="button small" disabled={busy} onClick={() => void act(() => cairvio.allow.clean(project.path, old.id, i.id))}>Clean it up</button></li>)}</ul>
        {old.items.length > 12 && <p className="soft">And {old.items.length - 12} more. These come first.</p>}
      </div>}
    </section>
  );
}
const under = (o: OldOnes) => { const top = Math.max(...o.was, 0); return !o.items ? 'Not counted yet' : top > o.items.length ? `There were ${top}` : o.items.length ? '' : OLD[o.id][1]; };
/** How the number went, as a small row of bars. One moment is no history, so it gets none. */
function Steps({ was }: { was: number[] }) {
  const top = Math.max(...was);
  return new Set(was).size > 1 ? <span className="fell" role="img" aria-label={`It went from ${was[0]} to ${was.at(-1)}`}>{was.map((n, i) => <i key={i} style={{ height: `${8 + (n / top) * 92}%` }} />)}</span> : null;
}

/** The parts of the app with the names everything else calls them by. A press changes one where it stands. */
function Parts({ all, project, act, busy }: { all: Allowing; project: Project; act: Act; busy: boolean }) {
  const [at, setAt] = useState<string | null>(null);
  const [name, setName] = useState('');
  if (!all.parts.length) return null;
  const save = () => void act(() => cairvio.allow.rename(project.path, at!, name)).then((ok) => { if (ok) setAt(null); });
  return (
    <section className="report names" aria-label="Names">
      <div className="head"><span className="name">Names</span><span className="soft note-of">{all.parts.some((p) => !p.own) ? 'A dotted one has no name of its own yet' : ''}</span></div>
      <ul>{all.parts.map((p) => <li key={p.path}>{at === p.path ? (
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && name.trim() !== p.name) save(); else setAt(null); }}>
          <input autoFocus value={name} maxLength={60} aria-label={`A new name for ${p.name}`} disabled={busy} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setAt(null); }} />
          <button className="button small main" disabled={busy || !name.trim()}>Save</button><button type="button" className="tool" aria-label="Leave it" onClick={() => setAt(null)}><Icon name="close" size={14} /></button>
        </form>
      ) : <button className={`chip ${p.own ? '' : 'loose'}`} title={p.path} disabled={busy || Boolean(all.why)} onClick={() => { setAt(p.path); setName(p.name); }}>{p.name}<small>{p.files}</small></button>}</li>)}</ul>
    </section>
  );
}
