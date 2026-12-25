import { useState } from 'react';
import { priceOf, sumsOf, type CostsFigure, type JobsFigure, type StackFigure, type ViewsFigure, type Wrong } from '../shared/figures';
import { agentSaid } from '../shared/plain';
import { Icon } from './Icon';
import './told.css';

/** Several advisors on one question: every option with what each of them sees in it, and who would take it. */
export function Views({ d }: { d: ViewsFigure }) {
  const all = d.advisors.length, order = [...d.options].sort((a, b) => Number(b.name === d.advise) - Number(a.name === d.advise));
  return (
    <>
      <p className="told-advice"><span className="tag goal">My advice</span><strong>{agentSaid(d.advise)}</strong><span>{agentSaid(d.why)}</span></p>
      <ul className="told-views">{order.map((o) => {
        const by = d.advisors.filter((a) => a.takes === o.name);
        return (
          <li key={o.name} className={o.name === d.advise ? 'lit' : ''}>
            <strong>{agentSaid(o.name)}</strong>{o.says && <span className="soft">{agentSaid(o.says)}</span>}
            <span className="told-votes" role="img" aria-label={`${by.length} of ${all} advisors would take this`}>{d.advisors.map((a) => <i key={a.role} className={by.includes(a) ? 'yes' : ''} />)}<small>{by.length ? `${by.length} of ${all} would take this` : 'Nobody would take this'}</small></span>
            <dl>{d.advisors.map((a) => { const s = a.sees.find((x) => x.option === o.name); return <div key={a.role}><dt>{by.includes(a) && <Icon name="ok" size={13} />}{agentSaid(a.role)}</dt><dd className={s ? '' : 'dim'}>{s ? agentSaid(s.says) : 'Said nothing about this one'}</dd></div>; })}</dl>
          </li>
        );
      })}</ul>
      {d.unsure.length > 0 && <div className="looks-of"><h4>Not known yet</h4><ul className="lines-of">{d.unsure.map((u, i) => <li key={i}>{agentSaid(u)}</li>)}</ul></div>}
    </>
  );
}

const dayOf = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const FEW_COSTS = 6;
/** What it costs, added up here, so the sum is always that of the lines. */
export function Costs({ d }: { d: CostsFigure }) {
  const [all, setAll] = useState(false), sums = sumsOf(d), p = (n: number) => priceOf(d.money, n), most = Math.max(...d.rows.flatMap((r) => [r.now, r.later]), 0);
  // the largest first, because those decide
  const sorted = [...d.rows].sort((a, b) => b.later - a.later || b.now - a.now), folds = sorted.length > FEW_COSTS + 1, rows = all || !folds ? sorted : sorted.slice(0, FEW_COSTS), unsure = d.rows.filter((r) => !r.checked).length, read = d.rows.flatMap((r) => r.checked ?? []).sort();
  const more = (n: number) => (n < 0 ? 'less' : 'more');
  const wide = (n: number) => ({ width: `${most ? Math.max(0, n / most) * 100 : 0}%` });
  return (
    <>
      <div className="told-sums">
        <p><small className="soft">{d.today === undefined ? `${sums.now < 0 ? 'Less' : 'More'} each month` : 'Each month'}</small><strong>{d.today === undefined ? p(Math.abs(sums.now)) : <><span className="soft">{p(d.today)}</span><Icon name="right" size={16} />{p(Math.round((d.today + sums.now) * 100) / 100)}</>}</strong></p>
        <p><small className="soft">With ten times the users</small><strong>{p(Math.abs(sums.later))}<small> {more(sums.later)} each month</small></strong></p>
        {sums.once > 0 && <p><small className="soft">Once, to start</small><strong>{p(sums.once)}</strong></p>}
      </div>
      <ul className="told-costs">{rows.map((r, i) => (
        <li key={i}>
          <span><strong>{agentSaid(r.what)}</strong>{r.who && <small className="soft"> {r.who}</small>}{!r.checked && <span className="tag unsure">Price not checked</span>}</span>
          <i aria-hidden="true"><b className="then" style={wide(r.later)} /><b className="lit" style={wide(r.now)} /></i>
          <small><span className="fig-now">{p(r.now)}</span><span className="soft"> now, {p(r.later)} later{r.once ? `, and ${p(r.once)} once` : ''}</span></small>
        </li>
      ))}</ul>
      {folds && <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${sorted.length - FEW_COSTS} smaller ones`}</button>}
      <p className="dim told-key"><span><i className="lit" />now</span><span><i className="then" />with ten times the users</span></p>
      <p className="dim">{[unsure > 0 && `${unsure === 1 ? 'One price is' : `${unsure} prices are`} a guess.`, read.length > 0 && `The ${read[0] === read.at(-1) ? (unsure ? 'other prices are' : 'prices are') : 'oldest price is'} from ${dayOf(read[0]!)}.`].filter(Boolean).join(' ')}</p>
    </>
  );
}

/** What an app is built with. Why stands beside each choice, and what would change it after a press. */
export function Stack({ d }: { d: StackFigure }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <ul className="told-stack">{d.rows.map((r) => (
        <li key={r.part}>
          <span className="soft">{agentSaid(r.part)}</span>
          <div><strong>{agentSaid(r.choice)}</strong><p className="soft">{agentSaid(r.why)}</p>
            {r.until && <button className="more" aria-expanded={open === r.part} onClick={() => setOpen(open === r.part ? null : r.part)}>{open === r.part ? 'Hide this' : 'When this would change'}</button>}
            {r.until && open === r.part && <p>{agentSaid(r.until)}</p>}
          </div>
        </li>
      ))}</ul>
      {d.left.length > 0 && <div className="looks-of"><h4>Left out on purpose</h4><ul>{d.left.map((l, i) => <li key={i}><span className="soft">{agentSaid(l.what)}</span><span>{agentSaid(l.when)}</span></li>)}</ul></div>}
    </>
  );
}

const WRONG: Record<Wrong, string> = { two: 'Done in more than one place', flag: 'A shared step has to ask about it', none: 'No place of its own', name: 'The name says something else' };
/** The steps of one way through the app, each with where it is done: today, or as it would be. */
export function Jobs({ d }: { d: JobsFigure }) {
  const [then, setThen] = useState(false), wrong = d.jobs.filter((j) => j.wrong).length, moves = d.jobs.filter((j) => j.to).length;
  return (
    <>
      <div className="told-top"><p><strong>{then ? `${moves} of ${d.jobs.length} steps ${moves === 1 ? 'gets' : 'get'} a better place` : wrong ? `${wrong} of ${d.jobs.length} steps ${wrong === 1 ? 'has' : 'have'} no good place yet` : `Each of the ${d.jobs.length} steps has its own place`}</strong></p>{moves > 0 && <div className="told-two" role="group" aria-label="Which shape">{[false, true].map((t) => <button key={String(t)} aria-pressed={then === t} onClick={() => setThen(t)}>{t ? 'How it would be' : 'Now'}</button>)}</div>}</div>
      <ol className="told-jobs">{d.jobs.map((j, i) => {
        const fixed = then && Boolean(j.to), homes = fixed ? [j.to!] : j.home, bad = !fixed && j.wrong;
        return (
          <li key={i} className={bad ? 'hard' : fixed ? 'lit' : ''}>
            <span className="told-step">{i + 1}</span><span>{agentSaid(j.job)}</span>
            <span className="told-homes">{homes.length ? homes.map((h) => <span key={h} className="told-home">{agentSaid(h)}</span>) : <span className="told-home none">Nowhere</span>}{bad && <small className="amber">{WRONG[bad]}</small>}</span>
          </li>
        );
      })}</ol>
      {(then || !moves) && <p>{agentSaid(d.end)}</p>}
    </>
  );
}
